/**
 * Lo schermo in ufficio della dashboard senza accesso (tavola approvata da Riccardo il 05/12/2026,
 * `docs/proposte/2026-12-05-tavola-dashboard-senza-accesso.html`). Zona rossa: pagina senza accesso.
 *
 * Regola del 02/12, che resta: solo numeri e grafici, niente nomi di macchine, utenti, indirizzi, niente collegamenti.
 * Il 05/12 Riccardo ha accettato le categorie di apparati (computer, server, rete, altro), non i nomi delle reti.
 *
 * I freni, gli stessi dei riquadri (`riquadri.ts`) ma più stretti, perché qui i valori sono tutti contati da noi:
 * 1. ogni valore è un numero finito o `null` (`soloCifra`): nessun testo passa, nemmeno «28/11»;
 * 2. ogni serie è un elenco di soli numeri, lungo al massimo quanto deve (`soloSerie`);
 * 3. ogni parola sullo schermo è scritta nei componenti o in `CANDIDATI_NUMERI`: dalle fonti arrivano solo numeri.
 * Le ore e i giorni sugli assi si ricavano da `ora` (l'orologio del server), non dalle etichette delle fonti.
 * Pura.
 */

export type SegnoStato = "ok" | "attenzione" | "guasto";

/** Un numero finito, altrimenti «non si sa». Niente testi: nemmeno di sole cifre. */
export function soloCifra(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Un elenco di soli numeri (gli altri valori diventano `null`), tenendo gli ultimi `lunghezza`. Non elenco → null. */
export function soloSerie(v: unknown, lunghezza: number): (number | null)[] | null {
  if (!Array.isArray(v)) return null;
  return v.slice(-lunghezza).map(soloCifra);
}

/** I numeri grandi che si possono scegliere in «Componi» (oggetto 2). `cattivo`: se sale è peggio. */
export const CANDIDATI_NUMERI = {
  accesi: { etichetta: "Apparati accesi", cattivo: false },
  salute: { etichetta: "Salute della rete", cattivo: false },
  gravi: { etichetta: "Problemi gravi aperti", cattivo: true },
  alti: { etichetta: "Problemi alti aperti", cattivo: true },
  falliti: { etichetta: "Accessi falliti · 24 h", cattivo: true },
  bloccati: { etichetta: "Account bloccati · 24 h", cattivo: true },
  mail: { etichetta: "Mail fermate · oggi", cattivo: true },
  incidenti: { etichetta: "Incidenti Endpoint aperti", cattivo: true },
  offline: { etichetta: "Apparati spenti da poco", cattivo: true },
  monitorati: { etichetta: "Monitorati accesi", cattivo: false },
} as const;

export type IdNumero = keyof typeof CANDIDATI_NUMERI;
export const ID_NUMERI = Object.keys(CANDIDATI_NUMERI) as IdNumero[];
/** I cinque della tavola: quelli di serie finché l'amministratore non sceglie. */
export const NUMERI_DI_SERIE: readonly IdNumero[] = ["accesi", "salute", "gravi", "falliti", "mail"];
export const NUMERI_MAX = 5;

/** Pura: solo gli id conosciuti, senza doppioni, al massimo cinque. Niente o tutto sbagliato → quelli di serie. */
export function normalizzaNumeri(v: unknown): IdNumero[] {
  if (!Array.isArray(v)) return [...NUMERI_DI_SERIE];
  const out: IdNumero[] = [];
  for (const id of v) {
    if (typeof id === "string" && Object.hasOwn(CANDIDATI_NUMERI, id) && !out.includes(id as IdNumero)) out.push(id as IdNumero);
    if (out.length === NUMERI_MAX) break;
  }
  return out.length > 0 ? out : [...NUMERI_DI_SERIE];
}

export interface NumeroGrande {
  id: IdNumero;
  valore: number | null;
  /** «142 / 150»: il totale accanto. */
  su: number | null;
  /** «96%». */
  percento: boolean;
  /** Valore di oggi meno quello di ieri; null = ieri non si sa. */
  differenza: number | null;
  cattivo: boolean;
}

/**
 * Riquadri di riserva (Riccardo, 05/12: «però se una sezione manca dovremmo riempirla con un altra»). Un riquadro
 * senza dati lascia il posto al primo di questi che ha dati, in quest'ordine: la griglia resta piena.
 */
export const ORDINE_RISERVA = ["salute30", "nuovi8", "gravita", "occupazione", "aggiornamenti", "remoto"] as const;
export type TipoRiserva = (typeof ORDINE_RISERVA)[number];

export type RiservaVetrina =
  | { tipo: "salute30"; serie: (number | null)[] }
  | { tipo: "nuovi8"; serie: (number | null)[] }
  | { tipo: "gravita"; critiche: number | null; alte: number | null; medie: number | null; basse: number | null }
  | { tipo: "occupazione"; sotto50: number | null; da50a80: number | null; da80a95: number | null; oltre95: number | null }
  | { tipo: "aggiornamenti"; computer: number | null; senzaAccesso: number | null; fallite7g: number | null }
  | { tipo: "remoto"; collegati: number | null; installati: number | null };

export interface SchermoVetrina {
  /** Oggetto 1. */
  stato: { segno: SegnoStato; gravi: number | null; occhio: number | null; fermi: number | null };
  /** Oggetto 2: quelli scelti con un valore; i posti vuoti presi dai candidati successivi. */
  numeri: NumeroGrande[];
  /** Oggetto 3: 24 ore, dalla più vecchia a quella in corso. `ore` è l'ora italiana di ogni punto (0-23). */
  accesi24h: { ore: number[]; accesi: (number | null)[]; totale: number | null } | null;
  /** Oggetto 4: solo con server di dominio o SIEM. */
  accessi: { ore: number[]; falliti: (number | null)[]; bloccati: (number | null)[] } | null;
  /** Oggetto 5: solo col modulo Mail Security. `giorni` = giorno del mese. */
  mail: { giorni: number[]; fermate: (number | null)[]; pericolose: (number | null)[]; quarantena: number | null } | null;
  /** Oggetto 6: solo col modulo Endpoint Security. */
  endpoint: { macchine: number | null; protette: number | null; incidenti: number | null; alti: number | null; serie30: (number | null)[]; massimo30: number | null } | null;
  /** Oggetto 7: 8 settimane, dalla più vecchia; `inRaccolta` finché lo storico ne ha meno di due. */
  problemi: { gravi: (number | null)[]; alti: (number | null)[]; inRaccolta: boolean; tendenza: number | null };
  /** Oggetto 8. */
  tipi: { computer: number | null; server: number | null; rete: number | null; altro: number | null } | null;
  /** I riquadri di riserva che hanno dati, nell'ordine di `ORDINE_RISERVA`: riempiono i posti vuoti. */
  riserva: RiservaVetrina[];
  /** Quando sono stati contati (millisecondi), per l'ora nella fascia e l'avviso se è vecchia. */
  calcolatoIl: number;
}

/** Le fonti, come le passa `fonti-schermo.ts`. Larghe di proposito: i freni stanno qui, non nella forma. */
export interface FontiSchermo {
  dash: {
    healthPct: unknown;
    stats: { total_hosts: unknown; online_hosts: unknown };
    offlineSplit: { recenti: unknown };
    monitorStats: { online: unknown; total: unknown };
    daSistemare: { critiche: unknown; alte: unknown } | null;
    accessi: { totale24h: unknown; totale24hPrima: unknown; ore: ReadonlyArray<{ falliti: unknown }> } | null;
    sicurezza: { accessi: { serie24h: ReadonlyArray<{ falliti: unknown; bloccati: unknown }> } | null };
  } | null;
  /** Apparati accesi per ora, 24 valori dal più vecchio. */
  oreAccese: unknown[] | null;
  tipi: { computer: unknown; server: unknown; rete: unknown; altro: unknown } | null;
  esva: { andamento: ReadonlyArray<{ spam: unknown; gravi: unknown }>; inQuarantena: unknown } | null;
  eset: { macchine: unknown; conProblemi: unknown; incidentiAperti: unknown; incidentiAlti: unknown; serie30: unknown[] } | null;
  /** Dallo storico (`storico.ts`): 8 settimane. */
  settimane: { gravi: unknown[]; alti: unknown[] };
  /** Valori di ieri dallo storico, per id. */
  ieri: Readonly<Record<string, unknown>>;
  /** Le fonti dei riquadri di riserva; `null` = quella fonte non c'è (modulo spento, lettura fallita). */
  riserva?: {
    salute30?: unknown[] | null;
    nuovi8?: unknown[] | null;
    gravita?: { critiche: unknown; alte: unknown; medie: unknown; basse: unknown } | null;
    occupazione?: { sotto50: unknown; da50a80: unknown; da80a95: unknown; oltre95: unknown } | null;
    aggiornamenti?: { computer: unknown; senzaAccesso: unknown; fallite7g: unknown } | null;
    remoto?: { collegati: unknown; installati: unknown } | null;
  };
  scelti: readonly IdNumero[];
  ora: Date;
}

const ORE = 24;
const GIORNI_MAIL = 14;
const SETTIMANE = 8;
const FUSO = "Europe/Rome";

function oraItaliana(d: Date): number {
  return Number(new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(d));
}
function giornoDelMese(d: Date): number {
  return Number(new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, day: "numeric" }).format(d));
}
/** Le ore italiane delle ultime 24, dalla più vecchia a quella in corso. */
export function ultimeOre(ora: Date): number[] {
  return Array.from({ length: ORE }, (_, i) => oraItaliana(new Date(ora.getTime() - (ORE - 1 - i) * 3_600_000)));
}
function ultimiGiorni(ora: Date, n: number): number[] {
  return Array.from({ length: n }, (_, i) => giornoDelMese(new Date(ora.getTime() - (n - 1 - i) * 86_400_000)));
}

const somma = (xs: ReadonlyArray<number | null>): number | null => (xs.length === 0 ? null : xs.reduce<number>((n, x) => n + (x ?? 0), 0));
const meno = (a: number | null, b: number | null): number | null => (a == null || b == null ? null : a - b);

/** Fermate del giorno = spam + pericolose (virus, phishing). */
function fermateMail(esva: NonNullable<FontiSchermo["esva"]>): { fermate: (number | null)[]; pericolose: (number | null)[] } {
  const righe = Array.isArray(esva.andamento) ? esva.andamento.slice(-GIORNI_MAIL) : [];
  const pericolose = righe.map((r) => soloCifra(r?.gravi));
  const fermate = righe.map((r, i) => {
    const s = soloCifra(r?.spam);
    const g = pericolose[i];
    return s == null && g == null ? null : (s ?? 0) + (g ?? 0);
  });
  return { fermate, pericolose };
}

const elenco = <T,>(v: ReadonlyArray<T> | unknown): ReadonlyArray<T> => (Array.isArray(v) ? (v as T[]) : []);

/** Tutti i numeri candidati con il loro valore di oggi (servono anche allo storico, scelti o no). Puri numeri. */
export function valoriCandidati(f: FontiSchermo): Record<IdNumero, { valore: number | null; su: number | null; ieri: number | null }> {
  const d = f.dash;
  const bloccati24 = d?.sicurezza.accessi ? somma(elenco<{ bloccati: unknown }>(d.sicurezza.accessi.serie24h).map((o) => soloCifra(o?.bloccati))) : null;
  const mail = f.esva ? fermateMail(f.esva).fermate : null;
  const daIeri = (id: IdNumero) => soloCifra(f.ieri[id]);
  return {
    accesi: { valore: soloCifra(d?.stats.online_hosts), su: soloCifra(d?.stats.total_hosts), ieri: daIeri("accesi") },
    salute: { valore: soloCifra(d?.healthPct), su: null, ieri: daIeri("salute") },
    gravi: { valore: soloCifra(d?.daSistemare?.critiche), su: null, ieri: daIeri("gravi") },
    alti: { valore: soloCifra(d?.daSistemare?.alte), su: null, ieri: daIeri("alti") },
    // Le 24 ore di prima le dà già la fonte: il confronto c'è dal primo giorno.
    falliti: { valore: soloCifra(d?.accessi?.totale24h), su: null, ieri: soloCifra(d?.accessi?.totale24hPrima) },
    bloccati: { valore: bloccati24, su: null, ieri: daIeri("bloccati") },
    mail: { valore: mail && mail.length > 0 ? (mail[mail.length - 1] ?? null) : null, su: null, ieri: mail && mail.length > 1 ? (mail[mail.length - 2] ?? null) : null },
    incidenti: { valore: soloCifra(f.eset?.incidentiAperti), su: null, ieri: daIeri("incidenti") },
    offline: { valore: soloCifra(d?.offlineSplit.recenti), su: null, ieri: daIeri("offline") },
    monitorati: { valore: soloCifra(d?.monitorStats.online), su: soloCifra(d?.monitorStats.total), ieri: daIeri("monitorati") },
  };
}

/** Variazione in percento fra la prima e l'ultima settimana con un valore (gravi + alti). */
function tendenza(gravi: (number | null)[], alti: (number | null)[]): number | null {
  const tot = gravi.map((g, i) => (g == null && alti[i] == null ? null : (g ?? 0) + (alti[i] ?? 0)));
  const pieni = tot.filter((x): x is number => x != null);
  if (pieni.length < 2 || pieni[0] === 0) return null;
  return Math.round(((pieni[pieni.length - 1] - pieni[0]) / pieni[0]) * 100);
}

function serieSettimane(v: unknown): (number | null)[] {
  const s = soloSerie(v, SETTIMANE) ?? [];
  return [...Array<null>(Math.max(0, SETTIMANE - s.length)).fill(null), ...s];
}

const qualcosa = (xs: ReadonlyArray<number | null>, minimo = 1) => xs.filter((x) => x != null).length >= minimo;

/** I riquadri di riserva con dati, in ordine. Solo numeri: ogni valore passa da `soloCifra`/`soloSerie`. */
export function costruisciRiserva(r: FontiSchermo["riserva"]): RiservaVetrina[] {
  if (!r) return [];
  const out: RiservaVetrina[] = [];
  for (const tipo of ORDINE_RISERVA) {
    if (tipo === "salute30" && r.salute30) {
      const serie = soloSerie(r.salute30, 30) ?? [];
      // Due giorni almeno, sennò è un punto solo.
      if (qualcosa(serie, 2)) out.push({ tipo, serie });
    } else if (tipo === "nuovi8" && r.nuovi8) {
      const serie = soloSerie(r.nuovi8, 8) ?? [];
      if (qualcosa(serie)) out.push({ tipo, serie });
    } else if (tipo === "gravita" && r.gravita) {
      const v = { critiche: soloCifra(r.gravita.critiche), alte: soloCifra(r.gravita.alte), medie: soloCifra(r.gravita.medie), basse: soloCifra(r.gravita.basse) };
      if (qualcosa(Object.values(v))) out.push({ tipo, ...v });
    } else if (tipo === "occupazione" && r.occupazione) {
      const o = r.occupazione;
      const v = { sotto50: soloCifra(o.sotto50), da50a80: soloCifra(o.da50a80), da80a95: soloCifra(o.da80a95), oltre95: soloCifra(o.oltre95) };
      if (Object.values(v).some((x) => (x ?? 0) > 0)) out.push({ tipo, ...v });
    } else if (tipo === "aggiornamenti" && r.aggiornamenti) {
      const a = r.aggiornamenti;
      const v = { computer: soloCifra(a.computer), senzaAccesso: soloCifra(a.senzaAccesso), fallite7g: soloCifra(a.fallite7g) };
      if (qualcosa(Object.values(v))) out.push({ tipo, ...v });
    } else if (tipo === "remoto" && r.remoto) {
      const v = { collegati: soloCifra(r.remoto.collegati), installati: soloCifra(r.remoto.installati) };
      if ((v.installati ?? 0) > 0) out.push({ tipo, ...v });
    }
  }
  return out;
}

export function costruisciSchermo(f: FontiSchermo): SchermoVetrina {
  const d = f.dash;
  const candidati = valoriCandidati(f);
  const ore = ultimeOre(f.ora);

  const numeri: NumeroGrande[] = [];
  for (const id of normalizzaNumeri(f.scelti)) {
    const c = candidati[id];
    // Un numero che oggi non si sa (modulo spento, fonte muta) sparisce: gli altri si allargano.
    if (c.valore == null) continue;
    numeri.push({ id, valore: c.valore, su: c.su, percento: id === "salute", differenza: meno(c.valore, c.ieri), cattivo: CANDIDATI_NUMERI[id].cattivo });
  }
  // Riccardo, 05/12: un posto vuoto si riempie. Un numero che oggi non si sa lascia il posto al primo candidato con
  // un valore, nell'ordine di `CANDIDATI_NUMERI`.
  const quanti = normalizzaNumeri(f.scelti).length;
  for (const id of ID_NUMERI) {
    if (numeri.length >= quanti) break;
    const c = candidati[id];
    if (c.valore == null || numeri.some((n) => n.id === id)) continue;
    numeri.push({ id, valore: c.valore, su: c.su, percento: id === "salute", differenza: meno(c.valore, c.ieri), cattivo: CANDIDATI_NUMERI[id].cattivo });
  }

  // Fascia (oggetto 1): ✕ se un apparato monitorato è fermo; ▲ se ci sono problemi gravi da sistemare, incidenti
  // Endpoint aperti o account bloccati nelle 24 ore; altrimenti ✓.
  const gravi = soloCifra(d?.daSistemare?.critiche);
  const mon = d ? meno(soloCifra(d.monitorStats.total), soloCifra(d.monitorStats.online)) : null;
  const fermi = mon == null ? null : Math.max(0, mon);
  const occhioParti = [candidati.incidenti.valore, candidati.bloccati.valore];
  const occhio = occhioParti.every((x) => x == null) ? null : somma(occhioParti);
  const segno: SegnoStato = (fermi ?? 0) > 0 ? "guasto" : (gravi ?? 0) + (occhio ?? 0) > 0 ? "attenzione" : "ok";

  const oreAccese = f.oreAccese ? soloSerie(f.oreAccese, ORE) : null;
  const mail = f.esva ? fermateMail(f.esva) : null;
  const sett = { gravi: serieSettimane(f.settimane.gravi), alti: serieSettimane(f.settimane.alti) };
  const settimanePiene = sett.gravi.filter((g, i) => g != null || sett.alti[i] != null).length;
  const serie30 = f.eset ? (soloSerie(f.eset.serie30, 30) ?? []) : [];
  const macchine = soloCifra(f.eset?.macchine);
  const conProblemi = soloCifra(f.eset?.conProblemi);
  const accessiOre = d?.accessi ? elenco<{ falliti: unknown }>(d.accessi.ore) : null;
  const accessiSerie = d?.sicurezza.accessi ? elenco<{ bloccati: unknown }>(d.sicurezza.accessi.serie24h) : null;

  return {
    stato: { segno, gravi, occhio, fermi },
    numeri,
    accesi24h: oreAccese && oreAccese.length > 0 ? { ore: ore.slice(-oreAccese.length), accesi: oreAccese, totale: soloCifra(d?.stats.total_hosts) } : null,
    accessi: accessiOre && accessiSerie
      ? {
          ore,
          falliti: soloSerie(accessiOre.map((o) => o?.falliti), ORE) ?? [],
          bloccati: soloSerie(accessiSerie.map((o) => o?.bloccati), ORE) ?? [],
        }
      : null,
    mail: mail && f.esva && mail.fermate.length > 0
      ? { giorni: ultimiGiorni(f.ora, mail.fermate.length), fermate: mail.fermate, pericolose: mail.pericolose, quarantena: soloCifra(f.esva.inQuarantena) }
      : null,
    endpoint: f.eset
      ? {
          macchine,
          protette: macchine == null || conProblemi == null ? null : Math.max(0, macchine - conProblemi),
          incidenti: soloCifra(f.eset.incidentiAperti),
          alti: soloCifra(f.eset.incidentiAlti),
          serie30,
          massimo30: serie30.some((x) => x != null) ? Math.max(...serie30.map((x) => x ?? 0)) : null,
        }
      : null,
    problemi: { ...sett, inRaccolta: settimanePiene < 2, tendenza: tendenza(sett.gravi, sett.alti) },
    tipi: f.tipi ? { computer: soloCifra(f.tipi.computer), server: soloCifra(f.tipi.server), rete: soloCifra(f.tipi.rete), altro: soloCifra(f.tipi.altro) } : null,
    riserva: costruisciRiserva(f.riserva),
    calcolatoIl: f.ora.getTime(),
  };
}

/** Le categorie dell'oggetto 8, dalla classificazione degli host. Tutto ciò che non è qui è «altro». */
export const CATEGORIE_TIPI: Readonly<Record<"computer" | "server" | "rete", readonly string[]>> = {
  computer: ["workstation", "notebook", "windows", "desktop", "laptop"],
  server: ["server", "vm", "hypervisor", "nas"],
  rete: ["router", "switch", "access_point", "network_controller", "firewall"],
};
