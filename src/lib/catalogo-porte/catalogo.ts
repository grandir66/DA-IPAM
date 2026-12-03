/**
 * Lettura del catalogo delle porte (`data/catalogo-porte.json.gz`) e ricerca del modello
 * di un apparato. Solo server: l'artefatto è un asset del deploy, sta in `<cwd>/data`
 * come `attribution-kb.sqlite` (vedi `src/lib/attribution/kb.ts`), non nel volume dati.
 *
 * Se l'artefatto manca o non si legge, ogni ricerca dà `null`: il pannello resta quello
 * generico, la scheda non si rompe.
 */
import fs from "fs";
import zlib from "zlib";
import { unisci } from "../percorsi";
import { normalizza, type ArtefattoCatalogo, type FonteCatalogo, type ModelloCatalogo } from "./tipi";

const PERCORSO = unisci(process.cwd(), "data", "catalogo-porte.json.gz");

/** Come è stato trovato il modello: serve a dirlo a schermo. */
export type ViaModello = "sigla" | "part_number" | "modello" | "sysdescr";

export interface ModelloTrovato {
  modello: ModelloCatalogo;
  via: ViaModello;
  /** Il testo dell'apparato che ha dato la corrispondenza (la sigla, il part number, …). */
  chiave: string;
}

export interface DatiApparato {
  vendor?: string | null;
  model?: string | null;
  part_number?: string | null;
  sysdescr?: string | null;
}

/**
 * Marca di IPAM (`network_devices.vendor`) → produttori del catalogo, normalizzati.
 * Una marca che non è qui non filtra: vale la corrispondenza solo se è unica nel catalogo.
 */
const PRODUTTORI: Record<string, string[]> = {
  mikrotik: ["MIKROTIK"],
  ubiquiti: ["UBIQUITI"],
  hp: ["HPE", "HP", "ARUBA", "HEWLETTPACKARDENTERPRISE"],
  cisco: ["CISCO", "CISCOMERAKI"],
  omada: ["TPLINK"],
  fortinet: ["FORTINET"],
  paloalto: ["PALOALTONETWORKS", "PALOALTO"],
  checkpoint: ["CHECKPOINT"],
  watchguard: ["WATCHGUARD"],
  sonicwall: ["SONICWALL"],
  stormshield: ["STORMSHIELD"],
  synology: ["SYNOLOGY"],
  qnap: ["QNAP"],
};

interface Indice {
  fonte: FonteCatalogo;
  modelli: ArtefattoCatalogo["modelli"];
  tipi: string[];
  poe: string[];
  alias: Map<string, number>;
  perPartNumber: Map<string, number[]>;
  perModello: Map<string, number[]>;
}

let indice: Indice | null | undefined;

function carica(): Indice | null {
  if (indice !== undefined) return indice;
  try {
    const a = JSON.parse(zlib.gunzipSync(fs.readFileSync(PERCORSO)).toString("utf8")) as ArtefattoCatalogo;
    const perPartNumber = new Map<string, number[]>();
    const perModello = new Map<string, number[]>();
    const metti = (m: Map<string, number[]>, k: string | null, i: number) => {
      const n = normalizza(k);
      if (!n) return;
      const l = m.get(n);
      if (l) l.push(i);
      else m.set(n, [i]);
    };
    a.modelli.forEach((m, i) => {
      metti(perPartNumber, m[2], i);
      metti(perModello, m[1], i);
    });
    indice = { fonte: a.fonte, modelli: a.modelli, tipi: a.tipi, poe: a.poe, alias: new Map(Object.entries(a.alias ?? {})), perPartNumber, perModello };
  } catch {
    indice = null;
  }
  return indice;
}

/** `true` se l'artefatto c'è e si legge. */
export function catalogoDisponibile(): boolean {
  return carica() !== null;
}

/** Provenienza dei dati (commit e data della libreria), o null se l'artefatto manca. */
export function fonteCatalogo(): (FonteCatalogo & { modelli: number }) | null {
  const x = carica();
  return x ? { ...x.fonte, modelli: x.modelli.length } : null;
}

function espandi(x: Indice, i: number): ModelloCatalogo {
  const m = x.modelli[i];
  return {
    produttore: m[0],
    modello: m[1],
    partNumber: m[2],
    slug: m[3],
    u: m[4],
    porte: m[5].map((p) => ({ nome: p[0], tipo: x.tipi[p[1]], poe: p[2] >= 0 ? x.poe[p[2]] : null, gestione: p[3] === 1 })),
  };
}

/** Fra i candidati, quello della marca giusta; senza marca nota, solo se è l'unico. */
function scegli(x: Indice, candidati: number[] | undefined, produttori: string[] | null): number | null {
  if (!candidati || candidati.length === 0) return null;
  if (produttori) {
    const giusti = candidati.filter((i) => produttori.includes(normalizza(x.modelli[i][0])));
    return giusti.length > 0 ? giusti[0] : null;
  }
  return candidati.length === 1 ? candidati[0] : null;
}

/**
 * Cerca il modello di un apparato nel catalogo. Ordine: sigla interna (UniFi), part number,
 * modello, e per ultimo un nome di modello dentro `sysdescr` (solo con marca nota, per non
 * agganciare una parola qualunque). Il confronto ignora maiuscole, spazi e trattini.
 */
export function trovaModello(d: DatiApparato): ModelloTrovato | null {
  const x = carica();
  if (!x) return null;
  const produttori = d.vendor ? (PRODUTTORI[d.vendor.toLowerCase()] ?? null) : null;
  const trovato = (i: number, via: ViaModello, chiave: string): ModelloTrovato => ({ modello: espandi(x, i), via, chiave });

  // I campi dell'apparato, anche senza il prefisso «UBNT-» che UniFi mette al part number.
  const campi = [d.part_number, d.model]
    .filter((v): v is string => !!v && v.trim() !== "")
    .flatMap((v) => [v, v.replace(/^UBNT[\s-]+/i, "")]);

  if (!produttori || produttori.includes("UBIQUITI")) {
    // «UBNT US48PRO - 48 GE POE + 4 XE»: la sigla è la prima parola dopo il prefisso.
    for (const v of campi) {
      for (const parola of [v, v.split(/[\s,]+/)[0]]) {
        const i = x.alias.get(normalizza(parola));
        if (i !== undefined) return trovato(i, "sigla", parola);
      }
    }
  }
  for (const v of campi) {
    const i = scegli(x, x.perPartNumber.get(normalizza(v)), produttori);
    if (i !== null) return trovato(i, "part_number", v);
  }
  for (const v of campi) {
    const i = scegli(x, x.perModello.get(normalizza(v)), produttori);
    if (i !== null) return trovato(i, "modello", v);
  }
  if (produttori && d.sysdescr) {
    for (const parola of d.sysdescr.split(/[\s,;()]+/)) {
      if (parola.length < 5 || !/[\d-]/.test(parola) || !/[a-z]/i.test(parola)) continue;
      const n = normalizza(parola);
      const i = scegli(x, x.perPartNumber.get(n), produttori) ?? scegli(x, x.perModello.get(n), produttori);
      if (i !== null) return trovato(i, "sysdescr", parola);
    }
  }
  return null;
}
