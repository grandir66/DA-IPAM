/**
 * Confronto riga per riga fra due versioni di una configurazione (30/11/2026). Modulo puro, usato dal server e dal
 * browser. Algoritmo di Myers (differenza minima), a tratti fra le intestazioni comuni; oltre `MAX_DIFFERENZE` in un
 * tratto, quel tratto si mostra tutto tolto e tutto aggiunto, invece di bloccare la pagina.
 */
import { intestazione, sezioneCompleta } from "./sezioni";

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
  // k sta in [-d-1, d+1] con d ≤ lim: il vettore basta di 2·lim+3, non di 2·(n+m) (una copia per passo).
  const lim = Math.min(max, MAX_DIFFERENZE);
  const off = lim + 1;
  const v = new Int32Array(2 * lim + 3);
  const tracce: Int32Array[] = [];
  let finito = -1;
  for (let d = 0; d <= lim; d++) {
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

/** Un tratto: tolti inizio e fine in comune, Myers sul resto; oltre il tetto tutto tolto e tutto aggiunto. */
function confrontaTratto(x: string[], y: string[], baseA: number, baseB: number, out: Modifica[]): void {
  let testa = 0;
  while (testa < x.length && testa < y.length && x[testa] === y[testa]) testa++;
  let coda = 0;
  while (coda < x.length - testa && coda < y.length - testa && x[x.length - 1 - coda] === y[y.length - 1 - coda]) coda++;
  for (let i = 0; i < testa; i++) out.push({ tipo: "uguale", a: baseA + i + 1, b: baseB + i + 1, testo: x[i] });
  const xm = x.slice(testa, x.length - coda), ym = y.slice(testa, y.length - coda);
  const passi = myers(xm, ym);
  const a0 = baseA + testa, b0 = baseB + testa;
  if (passi) {
    for (const [t, i, j] of passi) {
      if (t === "=") out.push({ tipo: "uguale", a: a0 + i + 1, b: b0 + j + 1, testo: xm[i] });
      else if (t === "-") out.push({ tipo: "tolta", a: a0 + i + 1, b: null, testo: xm[i] });
      else out.push({ tipo: "aggiunta", a: null, b: b0 + j + 1, testo: ym[j] });
    }
  } else {
    xm.forEach((r, i) => out.push({ tipo: "tolta", a: a0 + i + 1, b: null, testo: r }));
    ym.forEach((r, j) => out.push({ tipo: "aggiunta", a: null, b: b0 + j + 1, testo: r }));
  }
  for (let c = coda; c > 0; c--) out.push({ tipo: "uguale", a: baseA + x.length - c + 1, b: baseB + y.length - c + 1, testo: x[x.length - c] });
}

/**
 * Le modifiche riga per riga da `vecchio` a `nuovo`. Prima si abbinano le intestazioni (file Stormshield, sezioni
 * MikroTik e ini) con Myers sul loro solo elenco, poi si confronta ogni tratto fra due intestazioni abbinate. Così il
 * tetto vale per tratto e non per il testo intero: il 30/11 sullo Stormshield 9 file tolti (3.251 righe) superavano il
 * tetto e il confronto mostrava +49.045 −52.272, cioè tutto cambiato.
 */
export function confronta(vecchio: string, nuovo: string): Modifica[] {
  const x = righe(vecchio), y = righe(nuovo);
  const hx: number[] = [], hy: number[] = [];
  x.forEach((r, i) => { if (intestazione(r)) hx.push(i); });
  y.forEach((r, j) => { if (intestazione(r)) hy.push(j); });
  const abbinate = myers(hx.map((i) => x[i]), hy.map((j) => y[j]));
  const out: Modifica[] = [];
  let pa = 0, pb = 0;
  for (const [t, i, j] of abbinate ?? []) {
    if (t !== "=") continue;
    const a = hx[i], b = hy[j];
    if (a > pa || b > pb) confrontaTratto(x.slice(pa, a), y.slice(pb, b), pa, pb, out);
    pa = a; pb = b;
  }
  confrontaTratto(x.slice(pa), y.slice(pb), pa, pb, out);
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
  let fa: string | null = null, fb: string | null = null;
  return mod.map((m) => {
    const file = m.testo.startsWith("### ") ? m.testo.slice(4).trim() : null;
    if (m.tipo !== "aggiunta") { if (file) fa = file; const h = sezioneCompleta(m.testo, fa); if (h) sa = h; }
    if (m.tipo !== "tolta") { if (file) fb = file; const h = sezioneCompleta(m.testo, fb); if (h) sb = h; }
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
    if (contesto !== null && s && s !== sezioneMostrata && !(intestazione(mod[i].testo) && s.endsWith(intestazione(mod[i].testo)!))) {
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
