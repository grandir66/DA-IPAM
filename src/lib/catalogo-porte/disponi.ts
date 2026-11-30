/**
 * Disposizione del pannello frontale: abbina le porte LETTE dall'apparato a quelle del
 * modello di CATALOGO e le raggruppa per come si disegnano. Funzione pura, usata dal
 * browser: niente file, niente database.
 *
 * Il catalogo dice quali porte esistono, l'apparato dice in che stato sono. Una porta del
 * catalogo che l'apparato non ha riportato resta sul pannello come «non letta»; una
 * interfaccia letta che non è una porta del catalogo (LAG, VLAN, tunnel) non si disegna
 * e si conta in `fuoriPannello`.
 *
 * Senza modello la disposizione è quella generica (rame su due file, SFP a parte),
 * marcata `approssimativa`.
 */
import { etichettaGabbia, famigliaPorta, nomePoe, normalizza, velocitaNominaleMbps, wattPoe, type ModelloCatalogo, type PortaCatalogo } from "./tipi";

/** Il minimo che serve di una porta letta. */
export interface PortaLetta {
  port_index: number;
  port_name: string;
}

export interface CasellaPannello<T extends PortaLetta> {
  /** Numero stampato sul pannello. */
  numero: number;
  /** Nome della porta: quello del catalogo, o quello letto se il catalogo non c'è. */
  nome: string;
  /** La porta letta dall'apparato; null = prevista dal catalogo ma non riportata. */
  porta: T | null;
  /** Dato di catalogo; null nella disposizione generica. */
  catalogo: PortaCatalogo | null;
}

export interface GruppoPannello<T extends PortaLetta> {
  famiglia: "rame" | "sfp" | "gestione";
  /** «SFP+ 10G», «Gestione»; null per il rame. */
  etichetta: string | null;
  caselle: CasellaPannello<T>[];
}

export interface FasciaPoe {
  /** Indici (da 0) della prima e dell'ultima casella del gruppo rame coperte. */
  da: number;
  a: number;
  nome: string;
  watt: number | null;
}

export interface Pannello<T extends PortaLetta> {
  approssimativa: boolean;
  gruppi: GruppoPannello<T>[];
  /** Classi PoE lungo il gruppo rame; vuoto se il catalogo non dichiara PoE. */
  fascePoe: FasciaPoe[];
  /** «48 rame + 4 SFP+». */
  riepilogo: string;
  /** Porte previste dal catalogo e non riportate dall'apparato. */
  nonLette: number;
  /** Interfacce lette che non sono porte del pannello. */
  fuoriPannello: number;
}

/** Interfacce che non sono prese fisiche: aggregati, VLAN, tunnel, CPU. */
const NON_PRESA = /loopback|tunnel|logical|^vlan|^lo\d|null|user defined|port-?channel|link aggregate|^lag|^bond|^bridge|^br\d|^cpu|^trk\d|^\d+$/i;

/** Nome letto che dichiara una gabbia ottica o una porta 10G+. */
const LETTA_SFP = /sfp|tengig|ten-gig|xgigabit|^te\d|^xg|twentyfivegig|fortygig|hundredgig|\b(?:10|25|40|100)g\b/i;

/** Numero di porta dentro un nome letto: «Slot: 0 Port: 49 10G - Level» → 49, «gi1/0/5» → 5. */
export function numeroLetto(nome: string): number | null {
  const n = nome.trim();
  const porta = /\bport:?\s*(\d+)/i.exec(n);
  if (porta) return Number(porta[1]);
  const coda = /(\d+)\s*$/.exec(n);
  return coda ? Number(coda[1]) : null;
}

function numeroCatalogo(nome: string): number | null {
  const m = /(\d+)\s*$/.exec(nome.trim());
  return m ? Number(m[1]) : null;
}

function riepiloga(conteggi: Array<[string, number]>): string {
  return conteggi.filter(([, n]) => n > 0).map(([e, n]) => `${n} ${e}`).join(" + ");
}

function generica<T extends PortaLetta>(lette: T[]): Pannello<T> {
  const prese = lette.filter((p) => !NON_PRESA.test(p.port_name.trim()));
  const casella = (p: T): CasellaPannello<T> => ({ numero: numeroLetto(p.port_name) ?? p.port_index, nome: p.port_name, porta: p, catalogo: null });
  const sfp = prese.filter((p) => LETTA_SFP.test(p.port_name)).map(casella);
  const rame = prese.filter((p) => !LETTA_SFP.test(p.port_name)).map(casella);
  const gruppi: GruppoPannello<T>[] = [];
  if (rame.length > 0) gruppi.push({ famiglia: "rame", etichetta: null, caselle: rame });
  if (sfp.length > 0) gruppi.push({ famiglia: "sfp", etichetta: "SFP", caselle: sfp });
  return {
    approssimativa: true,
    gruppi,
    fascePoe: [],
    riepilogo: riepiloga([["rame", rame.length], ["SFP", sfp.length]]),
    nonLette: 0,
    fuoriPannello: lette.length - prese.length,
  };
}

/**
 * Abbina le porte lette a quelle del catalogo. Prima per nome uguale; poi per numero:
 * se fra le prese lette i numeri sono tutti diversi la numerazione è unica sul pannello
 * («Port 49» è la prima SFP+), altrimenti riparte per famiglia («TenGigabitEthernet1»).
 */
function abbina<T extends PortaLetta>(lette: T[], catalogo: PortaCatalogo[]): Map<PortaCatalogo, T> {
  const esito = new Map<PortaCatalogo, T>();
  const libere = new Set(lette);
  const perNome = new Map<string, T>();
  for (const p of lette) if (!perNome.has(normalizza(p.port_name))) perNome.set(normalizza(p.port_name), p);
  for (const c of catalogo) {
    const p = perNome.get(normalizza(c.nome));
    if (p && libere.has(p)) {
      esito.set(c, p);
      libere.delete(p);
    }
  }
  const restanti = catalogo.filter((c) => !esito.has(c));
  if (restanti.length === 0) return esito;

  const prese = [...libere].filter((p) => !NON_PRESA.test(p.port_name.trim()) && numeroLetto(p.port_name) !== null);
  const numeri = prese.map((p) => numeroLetto(p.port_name));
  const unica = new Set(numeri).size === numeri.length;

  const dati = catalogo.filter((c) => !c.gestione);
  const stampati = dati.map((c) => numeroCatalogo(c.nome));
  const stampatiValidi = stampati.every((n) => n !== null) && new Set(stampati).size === stampati.length;
  const contatore = { rame: 0, sfp: 0 };
  dati.forEach((c, i) => {
    const fam = famigliaPorta(c.tipo) === "sfp" ? "sfp" : "rame";
    contatore[fam]++;
    if (esito.has(c)) return;
    const p = unica
      ? prese.find((x) => libere.has(x) && numeroLetto(x.port_name) === (stampatiValidi ? stampati[i] : i + 1))
      : prese.find((x) => libere.has(x) && numeroLetto(x.port_name) === contatore[fam] && LETTA_SFP.test(x.port_name) === (fam === "sfp"));
    if (p) {
      esito.set(c, p);
      libere.delete(p);
    }
  });
  return esito;
}

/** Calcola il pannello. `modello` null = disposizione generica. */
export function disponiPannello<T extends PortaLetta>(lette: T[], modello: ModelloCatalogo | null): Pannello<T> {
  if (!modello || modello.porte.length === 0) return generica(lette);
  const abbinate = abbina(lette, modello.porte);
  // Se quasi niente combacia il modello è sbagliato o i nomi sono illeggibili: meglio il disegno generico.
  const dati = modello.porte.filter((c) => !c.gestione);
  const lettePrese = lette.filter((p) => !NON_PRESA.test(p.port_name.trim())).length;
  const abbinateDati = dati.filter((c) => abbinate.has(c)).length;
  if (lettePrese > 0 && abbinateDati * 2 < Math.min(dati.length, lettePrese)) return generica(lette);

  const stampati = dati.map((c) => numeroCatalogo(c.nome));
  const stampatiValidi = stampati.every((n) => n !== null) && new Set(stampati).size === stampati.length;
  const perFamiglia = { rame: 0, sfp: 0 };
  const casella = (c: PortaCatalogo, numero: number): CasellaPannello<T> => ({ numero, nome: c.nome, porta: abbinate.get(c) ?? null, catalogo: c });

  const rame: CasellaPannello<T>[] = [];
  const gabbie = new Map<string, CasellaPannello<T>[]>();
  dati.forEach((c, i) => {
    const fam = famigliaPorta(c.tipo) === "sfp" ? "sfp" : "rame";
    perFamiglia[fam]++;
    const numero = stampatiValidi ? (stampati[i] as number) : numeroCatalogo(c.nome) ?? perFamiglia[fam];
    if (fam === "rame") {
      rame.push(casella(c, numero));
      return;
    }
    const v = velocitaNominaleMbps(c.tipo);
    const etichetta = `${etichettaGabbia(c.tipo)}${v && v >= 1000 ? ` ${v / 1000}G` : ""}`;
    const l = gabbie.get(etichetta);
    if (l) l.push(casella(c, numero));
    else gabbie.set(etichetta, [casella(c, numero)]);
  });
  const gestione = modello.porte.filter((c) => c.gestione).map((c, i) => casella(c, numeroCatalogo(c.nome) ?? i + 1));

  const gruppi: GruppoPannello<T>[] = [];
  if (rame.length > 0) gruppi.push({ famiglia: "rame", etichetta: null, caselle: rame });
  for (const [etichetta, caselle] of gabbie) gruppi.push({ famiglia: "sfp", etichetta, caselle });
  if (gestione.length > 0) gruppi.push({ famiglia: "gestione", etichetta: "Gestione", caselle: gestione });

  const fascePoe: FasciaPoe[] = [];
  rame.forEach((c, i) => {
    const poe = c.catalogo?.poe ?? null;
    if (!poe) return;
    const ultima = fascePoe[fascePoe.length - 1];
    const nome = nomePoe(poe) ?? "PoE";
    if (ultima && ultima.a === i - 1 && ultima.nome === nome && ultima.watt === wattPoe(poe)) ultima.a = i;
    else fascePoe.push({ da: i, a: i, nome, watt: wattPoe(poe) });
  });

  const tutte = gruppi.flatMap((g) => g.caselle);
  return {
    approssimativa: false,
    gruppi,
    fascePoe,
    riepilogo: riepiloga([["rame", rame.length], ...[...gabbie].map(([e, l]): [string, number] => [e.replace(/ \d+G$/, ""), l.length]), ["gestione", gestione.length]]),
    nonLette: tutte.filter((c) => c.porta === null).length,
    fuoriPannello: lette.length - abbinate.size,
  };
}
