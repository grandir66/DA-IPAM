/**
 * La casa componibile della vista cliente, sul modello della home di Entra (Riccardo, 11/11/2026:
 * «una modalità simile alla pagina di entra.domarc.it, dove potevo ridimensionare gli oggetti»).
 *
 * Una griglia a 12 colonne con righe di altezza fissa. Ogni riquadro ha una larghezza in colonne e
 * un'altezza in righe e riempie tutta la sua casella. L'ordine è quello dell'elenco: la griglia li
 * dispone da sola e riempie i buchi, quindi due riquadri non si sovrappongono mai. La «libreria» è
 * `RIQUADRI_CASA`: un riquadro nuovo si aggiunge qui e compare da solo fra quelli disponibili.
 * La disposizione è una per cliente (`tenant_settings`, chiave `cliente.casa`) e la compone
 * l'amministratore: il Cliente resta in sola lettura.
 */
import type Database from "better-sqlite3";

export const COLONNE = 12;
/** Le larghezze ammesse, in colonne: un quarto, un terzo, metà, due terzi, tre quarti, tutta. */
export const LARGHEZZE: readonly number[] = [3, 4, 6, 8, 9, 12];
/** 1 dal 12/11/2026: le due fasce della Dashboard (numeri e sicurezza) sono alte una riga. */
export const ALTEZZA_MIN = 1;
export const ALTEZZA_MAX = 8;
/** Altezza di una riga della griglia, in pixel (lo spazio fra le righe è a parte). */
export const RIGA_PX = 84;

export interface RiquadroCasa {
  id: string;
  titolo: string;
  cosa: string;
  /** Misura predefinita: colonne e righe. */
  l: number;
  a: number;
  /** Solo per amministratori: all'utente «Cliente» non si mostra e non si offre (Riccardo, 12/11/2026). */
  soloAmministratori?: boolean;
  /** Se manca da una disposizione già salvata entra in testa, non in coda. */
  inTesta?: boolean;
  /**
   * Il modulo che lo alimenta (02/12/2026): il riquadro esiste solo col modulo acceso. Chiave del registro
   * (`lib/modules/registry.ts`) oppure `zabbix` (DatIA Mon, pannello acquistato) ed `esche` (Honeypot, esche accese).
   */
  modulo?: string;
  /**
   * Può stare nella dashboard senza accesso (tappa 3, 02/12/2026): solo i riquadri con una forma fatta di soli
   * numeri. Lì si rendono con `RiquadriVetrina`, che riceve solo numeri ed etichette fisse (`lib/vetrina/riquadri.ts`).
   */
  senzaAccesso?: true;
  /** Dove si accende il modulo, se non in Impostazioni › Moduli. */
  accensione?: string;
  /**
   * Il gruppo della libreria di «Componi» (02/12/2026): Rete · Sicurezza · Moduli. Tutti i riquadri della casa lo
   * hanno (prova in `casa-moduli.test.ts`); è facoltativo solo per le altre librerie (il cruscotto di DatIA Mon).
   */
  gruppo?: GruppoRiquadro;
}

export type GruppoRiquadro = "rete" | "sicurezza" | "moduli";
export const GRUPPI_RIQUADRI: ReadonlyArray<{ id: GruppoRiquadro; titolo: string }> = [
  { id: "rete", titolo: "Rete" },
  { id: "sicurezza", titolo: "Sicurezza" },
  { id: "moduli", titolo: "Moduli" },
];
/** Dove si accendono i moduli, di serie. */
export const ACCENSIONE_MODULI = "/settings/moduli";

/** La libreria, nell'ordine predefinito. */
export const RIQUADRI_CASA: readonly RiquadroCasa[] = [
  // I widget della Dashboard, gli stessi (Riccardo, 12/11/2026: «i widget completi, semplicemente filtrati»).
  { id: "indicatori", gruppo: "rete", senzaAccesso: true, titolo: "Numeri della rete", cosa: "Health, subnet, host, offline, assenti e monitorati, come in testa alla Dashboard", l: 12, a: 1, inTesta: true },
  { id: "sicurezza", gruppo: "sicurezza", senzaAccesso: true, titolo: "Sicurezza", cosa: "Critiche e alte da sistemare, accessi e alert, Health AD", l: 12, a: 1, inTesta: true },
  // Un riquadro per modulo (Riccardo, 02/12/2026: «moduli installabili in base alle esigenze»): pochi numeri e «Apri →».
  // I numeri vengono dalle funzioni che già alimentano la panoramica di ogni modulo (`lib/dashboard/moduli.ts`).
  { id: "mod-eset", gruppo: "moduli", senzaAccesso: true, modulo: "eset", titolo: "Endpoint Security", cosa: "Macchine protette, incidenti aperti, vulnerabilità alte", l: 3, a: 2 },
  { id: "mod-esva", gruppo: "moduli", senzaAccesso: true, modulo: "esva", titolo: "Mail Security", cosa: "Messaggi in 14 giorni, fermati, in quarantena", l: 3, a: 2 },
  { id: "mod-aggiornamenti", gruppo: "moduli", senzaAccesso: true, modulo: "patch_management", titolo: "Aggiornamenti", cosa: "Computer seguiti, senza accesso, operazioni fallite in 7 giorni", l: 3, a: 2 },
  { id: "mod-va", gruppo: "moduli", senzaAccesso: true, modulo: "edge", titolo: "VA", cosa: "Ultima scansione, vulnerabilità critiche e alte trovate dall'Edge", l: 3, a: 2 },
  { id: "mod-dhcp", gruppo: "moduli", senzaAccesso: true, modulo: "network_services", titolo: "DHCP", cosa: "Ambiti, indirizzi assegnati, prenotazioni", l: 3, a: 2 },
  // Riccardo, 02/12/2026: DatIA Mon ha il suo cruscotto; qui «solo come indicazione sintetica delle anomalie».
  { id: "mod-datiamon", gruppo: "moduli", senzaAccesso: true, modulo: "zabbix", accensione: "/zabbix", titolo: "DatIA Mon", cosa: "Le anomalie aperte e quante sono gravi; il resto nel cruscotto", l: 3, a: 2 },
  { id: "mod-honeypot", gruppo: "moduli", modulo: "esche", accensione: "/protezione/esche", titolo: "Honeypot", cosa: "Contatti sulle esche nelle ultime 24 ore, esche toccate, esche accese", l: 3, a: 2, soloAmministratori: true },
  { id: "indirizzi", gruppo: "rete", titolo: "Stato host nel tempo", cosa: "Online, offline e uptime nelle ultime 24 ore, 7 o 30 giorni", l: 12, a: 5 },
  { id: "accessi-andamento", gruppo: "sicurezza", titolo: "Accessi falliti nel tempo", cosa: "Una barra per ora nelle ultime 24 ore, con i blocchi di account", l: 6, a: 4 },
  { id: "accessi-utenti", gruppo: "sicurezza", titolo: "Accessi falliti per utente", cosa: "Gli account che sbagliano di più nelle ultime 24 ore", l: 3, a: 4 },
  { id: "rischio", gruppo: "sicurezza", titolo: "Rischio del dominio", cosa: "Il punteggio di rischio e i rilievi gravi", l: 3, a: 4 },
  { id: "reti", gruppo: "rete", titolo: "Subnet", cosa: "Online e offline per ogni rete", l: 6, a: 4 },
  { id: "per-rete", gruppo: "sicurezza", titolo: "Cose da sistemare per rete", cosa: "Un software o un rilievo per host, per gravità", l: 6, a: 4 },
  { id: "transizioni", gruppo: "rete", titolo: "Transizioni recenti", cosa: "Chi si è acceso o spento nelle ultime 24 ore", l: 6, a: 4 },
  { id: "moduli", gruppo: "moduli", titolo: "Moduli", cosa: "Lo stato dei moduli e delle integrazioni", l: 6, a: 3, soloAmministratori: true },
  { id: "accessi-origini", gruppo: "sicurezza", titolo: "Accessi falliti: da dove", cosa: "Le postazioni da cui partono i tentativi nelle ultime 24 ore", l: 6, a: 3 },
  // Dal censimento dell'11/11/2026: dati che DA-IPAM raccoglie già (src/lib/cliente/altri-dati.ts).
  { id: "nuovi", gruppo: "rete", titolo: "Apparati nuovi in rete", cosa: "Cosa è comparso in rete negli ultimi 7 giorni", l: 6, a: 4 },
  { id: "importanti", gruppo: "rete", titolo: "Apparati importanti spenti", cosa: "Gli apparati tenuti d'occhio che non rispondono", l: 6, a: 4 },
  { id: "disponibilita", gruppo: "rete", titolo: "Disponibilità", cosa: "Quanto sono stati accesi gli apparati tenuti d'occhio negli ultimi 30 giorni", l: 6, a: 5 },
  { id: "sistemi", gruppo: "sicurezza", titolo: "Sistemi operativi", cosa: "Le versioni in uso, con quelle non più aggiornate dal produttore", l: 6, a: 5 },
  { id: "certificati", gruppo: "sicurezza", titolo: "Certificati", cosa: "Quelli scaduti o che scadono entro 30 giorni", l: 6, a: 4 },
];

export interface VoceDisposizione {
  id: string;
  /** Larghezza in colonne, una di `LARGHEZZE`. */
  l: number;
  /** Altezza in righe, fra `ALTEZZA_MIN` e `ALTEZZA_MAX`. */
  a: number;
  visibile: boolean;
}

export const CHIAVE_CASA = "cliente.casa";

/**
 * Dal 02/12/2026 la casa è la Dashboard di tutti (`/`). L'utente «Cliente» resta nel suo recinto e la vede in
 * `/cliente`, senza menu tecnico; tutti gli altri la vedono in `/`. Pura.
 */
export function casaDi(vistaCliente: boolean): "/" | "/cliente" {
  return vistaCliente ? "/cliente" : "/";
}

/**
 * Pura. Chi ha un `modulo` spento non si rende, nemmeno se è nella disposizione salvata (nessun buco nella griglia):
 * resta nella disposizione, così riaccendendo il modulo torna dov'era.
 */
export function inGrigliaConModuli(voci: readonly VoceDisposizione[], accesi: ReadonlySet<string>, libreria: readonly RiquadroCasa[] = RIQUADRI_CASA): VoceDisposizione[] {
  const spenti = new Set(riquadriSpenti(accesi, libreria));
  return voci.filter((v) => !spenti.has(v.id));
}

/** Pura. Gli id dei riquadri il cui modulo è spento. */
export function riquadriSpenti(accesi: ReadonlySet<string>, libreria: readonly RiquadroCasa[] = RIQUADRI_CASA): string[] {
  return libreria.filter((r) => r.modulo != null && !accesi.has(r.modulo)).map((r) => r.id);
}

/** I riquadri che una persona può vedere e farsi offrire: i `soloAmministratori` solo all'amministratore. Pura. */
export function libreriaPer(amministratore: boolean, libreria: readonly RiquadroCasa[] = RIQUADRI_CASA): RiquadroCasa[] {
  return libreria.filter((r) => amministratore || !r.soloAmministratori);
}

/**
 * Dal 13/11/2026 le funzioni della disposizione prendono anche la libreria e la chiave, con quelle della
 * casa come valore predefinito: la pagina DATIA MONITORING è componibile allo stesso modo, coi suoi riquadri
 * e la sua riga in `tenant_settings`. La casa non cambia.
 */
export function disposizionePredefinita(libreria: readonly RiquadroCasa[] = RIQUADRI_CASA): VoceDisposizione[] {
  return libreria.map((r) => ({ id: r.id, l: r.l, a: r.a, visibile: true }));
}

/** Gli identificativi di una disposizione salvata prima che gli accessi fossero divisi in tre riquadri. */
const VECCHI_ID: Record<string, string> = { accessi: "accessi-andamento" };

function larghezzaDa(v: { l?: unknown; misura?: unknown }, predefinita: number): number {
  if (typeof v.l === "number" && LARGHEZZE.includes(v.l)) return v.l;
  // La prima versione salvava «mezza» o «intera».
  if (v.misura === "mezza") return 6;
  if (v.misura === "intera") return 12;
  return predefinita;
}

function altezzaDa(v: { a?: unknown }, predefinita: number): number {
  if (typeof v.a === "number" && Number.isInteger(v.a) && v.a >= ALTEZZA_MIN && v.a <= ALTEZZA_MAX) return v.a;
  return predefinita;
}

/**
 * Pura. Da un valore qualsiasi a una disposizione valida: gli id che la libreria non conosce si
 * scartano, i doppi pure, una misura sbagliata torna quella predefinita, e i riquadri della
 * libreria che mancano si aggiungono in coda, visibili (così uno nuovo compare a tutti); quelli segnati
 * `inTesta` entrano in testa, quelli di un modulo subito sotto le fasce di testa.
 */
export function normalizza(salvata: unknown, libreria: readonly RiquadroCasa[] = RIQUADRI_CASA): VoceDisposizione[] {
  const noti = new Map(libreria.map((r) => [r.id, r]));
  const visti = new Set<string>();
  const voci: VoceDisposizione[] = [];
  if (Array.isArray(salvata)) {
    for (const voce of salvata) {
      if (!voce || typeof voce !== "object") continue;
      const v = voce as { id?: unknown; l?: unknown; a?: unknown; misura?: unknown; visibile?: unknown };
      if (typeof v.id !== "string") continue;
      const id = VECCHI_ID[v.id] ?? v.id;
      const noto = noti.get(id);
      if (!noto || visti.has(id)) continue;
      visti.add(id);
      voci.push({ id, l: larghezzaDa(v, noto.l), a: altezzaDa(v, noto.a), visibile: v.visibile !== false });
    }
  }
  const inTesta: VoceDisposizione[] = [];
  // I riquadri dei moduli che mancano non vanno in coda a una pagina lunga: entrano subito sotto le due
  // fasce di testa (Riccardo, 02/12/2026, visto a schermo: stavano in fondo, sotto «Moduli»).
  const moduli: VoceDisposizione[] = [];
  for (const r of libreria) {
    if (visti.has(r.id)) continue;
    const voce = { id: r.id, l: r.l, a: r.a, visibile: true };
    if (r.inTesta) inTesta.push(voce);
    else if (r.modulo) moduli.push(voce);
    else voci.push(voce);
  }
  const tutte = [...inTesta, ...voci];
  if (moduli.length === 0) return tutte;
  const dopo = Math.max(tutte.findIndex((v) => v.id === "indicatori"), tutte.findIndex((v) => v.id === "sicurezza"));
  tutte.splice(dopo + 1, 0, ...moduli);
  return tutte;
}

/** La disposizione del cliente; senza niente di salvato, o con un valore illeggibile, quella predefinita. */
export function leggiDisposizione(
  db: Database.Database,
  chiave: string = CHIAVE_CASA,
  libreria: readonly RiquadroCasa[] = RIQUADRI_CASA,
): VoceDisposizione[] {
  const riga = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(chiave) as { value: string } | undefined;
  if (!riga?.value) return disposizionePredefinita(libreria);
  try {
    return normalizza(JSON.parse(riga.value), libreria);
  } catch {
    return disposizionePredefinita(libreria);
  }
}

/** Salva la disposizione già normalizzata. Rende ciò che ha scritto. */
export function salvaDisposizione(
  db: Database.Database,
  voci: unknown,
  chiave: string = CHIAVE_CASA,
  libreria: readonly RiquadroCasa[] = RIQUADRI_CASA,
): VoceDisposizione[] {
  const pulite = normalizza(voci, libreria);
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(chiave, JSON.stringify(pulite));
  return pulite;
}

/** Pura. Porta `id` subito prima di `primaDi` (trascinato e lasciato sopra un altro riquadro). */
export function spostaPrima(voci: readonly VoceDisposizione[], id: string, primaDi: string): VoceDisposizione[] {
  if (id === primaDi) return [...voci];
  const mosso = voci.find((v) => v.id === id);
  if (!mosso || !voci.some((v) => v.id === primaDi)) return [...voci];
  const senza = voci.filter((v) => v.id !== id);
  const dove = senza.findIndex((v) => v.id === primaDi);
  return [...senza.slice(0, dove), mosso, ...senza.slice(dove)];
}

/** Pura. Sposta un riquadro di un posto nell'ordine; ai bordi non fa niente. */
export function sposta(voci: readonly VoceDisposizione[], id: string, verso: "prima" | "dopo"): VoceDisposizione[] {
  const i = voci.findIndex((v) => v.id === id);
  const j = verso === "prima" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= voci.length) return [...voci];
  const copia = [...voci];
  const a = copia[i] as VoceDisposizione;
  copia[i] = copia[j] as VoceDisposizione;
  copia[j] = a;
  return copia;
}

/** Pura. Allarga o stringe di uno scatto fra le larghezze ammesse; agli estremi resta com'è. */
export function allarga(voci: readonly VoceDisposizione[], id: string, scatto: 1 | -1): VoceDisposizione[] {
  return voci.map((v) => {
    if (v.id !== id) return v;
    const i = LARGHEZZE.indexOf(v.l);
    const nuova = LARGHEZZE[(i < 0 ? LARGHEZZE.indexOf(6) : i) + scatto];
    return nuova == null ? v : { ...v, l: nuova };
  });
}

/** Pura. Alza o abbassa di una riga, entro i limiti. */
export function alza(voci: readonly VoceDisposizione[], id: string, scatto: 1 | -1): VoceDisposizione[] {
  return voci.map((v) => (v.id === id ? { ...v, a: Math.min(ALTEZZA_MAX, Math.max(ALTEZZA_MIN, v.a + scatto)) } : v));
}
