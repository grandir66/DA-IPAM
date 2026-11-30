/**
 * Confronto riga per riga fra due versioni di una configurazione (30/11/2026). Modulo puro, usato dal server e dal
 * browser. Algoritmo di Myers (differenza minima), dopo aver tolto inizio e fine in comune; oltre `MAX_DIFFERENZE`
 * le due versioni si mostrano come tutte tolte e tutte aggiunte, invece di bloccare la pagina.
 */
import { intestazione } from "./sezioni";

export type TipoRiga = "uguale" | "tolta" | "aggiunta";

export interface Modifica {
  tipo: TipoRiga;
  /** Numero di riga (da 1) nella versione vecchia; null per una riga aggiunta. */
  a: number | null;
  /** Numero di riga (da 1) nella versione nuova; null per una riga tolta. */
  b: number | null;
  testo: string;
}

export const MAX_DIFFERENZE = 3000;

function righe(t: string): string[] {
  if (t === "" || t === "\n") return [];
  return t.replace(/\n$/, "").split("\n");
}

/** Myers su due elenchi già senza testa e coda comuni; null se le differenze superano il tetto. */
function myers(x: string[], y: string[]): Array<["=" | "-" | "+", number, number]> | null {
  const n = x.length, m = y.length, max = n + m;
  if (max === 0) return [];
  const off = max;
  const v = new Int32Array(2 * max + 2);
  const tracce: Int32Array[] = [];
  let finito = -1;
  for (let d = 0; d <= Math.min(max, MAX_DIFFERENZE); d++) {
    tracce.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) { i++; j++; }
      v[off + k] = i;
      if (i >= n && j >= m) { finito = d; break; }
    }
    if (finito >= 0) break;
  }
  if (finito < 0) return null;
  const passi: Array<["=" | "-" | "+", number, number]> = [];
  let i = n, j = m;
  for (let d = finito; d > 0; d--) {
    const vv = tracce[d];
    const k = i - j;
    const giu = k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1]);
    const kp = giu ? k + 1 : k - 1;
    const ip = vv[off + kp], jp = ip - kp;
    while (i > ip + (giu ? 0 : 1) && j > jp + (giu ? 1 : 0)) { i--; j--; passi.push(["=", i, j]); }
    if (giu) { j--; passi.push(["+", i, j]); } else { i--; passi.push(["-", i, j]); }
  }
  while (i > 0 && j > 0) { i--; j--; passi.push(["=", i, j]); }
  return passi.reverse();
}

/** Le modifiche riga per riga da `vecchio` a `nuovo`. */
export function confronta(vecchio: string, nuovo: string): Modifica[] {
  const x = righe(vecchio), y = righe(nuovo);
  let testa = 0;
  while (testa < x.length && testa < y.length && x[testa] === y[testa]) testa++;
  let coda = 0;
  while (coda < x.length - testa && coda < y.length - testa && x[x.length - 1 - coda] === y[y.length - 1 - coda]) coda++;
  const out: Modifica[] = [];
  for (let i = 0; i < testa; i++) out.push({ tipo: "uguale", a: i + 1, b: i + 1, testo: x[i] });
  const xm = x.slice(testa, x.length - coda), ym = y.slice(testa, y.length - coda);
  const passi = myers(xm, ym);
  if (passi) {
    for (const [t, i, j] of passi) {
      if (t === "=") out.push({ tipo: "uguale", a: testa + i + 1, b: testa + j + 1, testo: xm[i] });
      else if (t === "-") out.push({ tipo: "tolta", a: testa + i + 1, b: null, testo: xm[i] });
      else out.push({ tipo: "aggiunta", a: null, b: testa + j + 1, testo: ym[j] });
    }
  } else {
    xm.forEach((r, i) => out.push({ tipo: "tolta", a: testa + i + 1, b: null, testo: r }));
    ym.forEach((r, j) => out.push({ tipo: "aggiunta", a: null, b: testa + j + 1, testo: r }));
  }
  for (let c = coda; c > 0; c--) out.push({ tipo: "uguale", a: x.length - c + 1, b: y.length - c + 1, testo: x[x.length - c] });
  return out;
}

export interface Riepilogo {
  aggiunte: number;
  tolte: number;
  /** Le sezioni che contengono almeno una riga cambiata, in ordine di comparsa. */
  sezioni: string[];
}

/** Sezione di ogni modifica: l'ultima intestazione vista (nella versione nuova per le aggiunte e le uguali, nella vecchia per le tolte). */
function sezioniDi(mod: Modifica[]): Array<string | null> {
  let sa: string | null = null, sb: string | null = null;
  return mod.map((m) => {
    const h = intestazione(m.testo);
    if (m.tipo !== "aggiunta" && h) sa = h;
    if (m.tipo !== "tolta" && h) sb = h;
    return m.tipo === "tolta" ? sa : sb;
  });
}

export function riepiloga(mod: Modifica[]): Riepilogo {
  const sez = sezioniDi(mod);
  const sezioni: string[] = [];
  let aggiunte = 0, tolte = 0;
  mod.forEach((m, i) => {
    if (m.tipo === "uguale") return;
    if (m.tipo === "aggiunta") aggiunte++; else tolte++;
    const s = sez[i];
    if (s && !sezioni.includes(s)) sezioni.push(s);
  });
  return { aggiunte, tolte, sezioni };
}

/** Una riga del confronto affiancato. */
export type RigaAffiancata =
  | { tipo: "sezione"; testo: string }
  | { tipo: "salto"; righe: number }
  | { tipo: "riga"; sinistra: { n: number; testo: string; tolta: boolean } | null; destra: { n: number; testo: string; aggiunta: boolean } | null };

/**
 * Il confronto affiancato: tolte a sinistra e aggiunte a destra sulla stessa riga quando si susseguono, le uguali da
 * entrambi i lati. Con `contesto` (righe da tenere attorno a ogni cambio) le uguali lontane diventano un «salto» e,
 * prima di ogni gruppo, si ripete la sezione in cui cade.
 */
export function affianca(mod: Modifica[], contesto: number | null = 3): RigaAffiancata[] {
  const sez = sezioniDi(mod);
  const tieni = new Array<boolean>(mod.length).fill(contesto === null);
  if (contesto !== null) {
    mod.forEach((m, i) => {
      if (m.tipo === "uguale") return;
      for (let k = Math.max(0, i - contesto); k <= Math.min(mod.length - 1, i + contesto); k++) tieni[k] = true;
    });
  }
  const out: RigaAffiancata[] = [];
  let i = 0;
  let sezioneMostrata: string | null = null;
  while (i < mod.length) {
    if (!tieni[i]) {
      let n = 0;
      while (i < mod.length && !tieni[i]) { n++; i++; }
      out.push({ tipo: "salto", righe: n });
      sezioneMostrata = null;
      continue;
    }
    const s = sez[i];
    if (contesto !== null && s && s !== sezioneMostrata && intestazione(mod[i].testo) !== s) {
      out.push({ tipo: "sezione", testo: s });
    }
    if (s) sezioneMostrata = s;
    const m = mod[i];
    if (m.tipo === "uguale") {
      out.push({ tipo: "riga", sinistra: { n: m.a!, testo: m.testo, tolta: false }, destra: { n: m.b!, testo: m.testo, aggiunta: false } });
      i++;
      continue;
    }
    const tolte: Modifica[] = [], aggiunte: Modifica[] = [];
    while (i < mod.length && tieni[i] && mod[i].tipo === "tolta") tolte.push(mod[i++]);
    while (i < mod.length && tieni[i] && mod[i].tipo === "aggiunta") aggiunte.push(mod[i++]);
    for (let k = 0; k < Math.max(tolte.length, aggiunte.length); k++) {
      const t = tolte[k], a = aggiunte[k];
      out.push({
        tipo: "riga",
        sinistra: t ? { n: t.a!, testo: t.testo, tolta: true } : null,
        destra: a ? { n: a.b!, testo: a.testo, aggiunta: true } : null,
      });
    }
  }
  return out;
}
