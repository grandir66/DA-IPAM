/** I filtri di «Agenti» nell'indirizzo: gli stessi per la pagina e per il CSV. Un valore che non si conosce non filtra. */
import { AGENTI, COLONNE_ORDINE, type Filtri } from "./copertura";

const fra = (v: string | undefined, ammessi: readonly string[]): string => (v && ammessi.includes(v) ? v : "");

export function leggiFiltri(q: Record<string, string | string[] | undefined>): Filtri {
  const uno = (k: string): string | undefined => { const v = q[k]; return Array.isArray(v) ? v[0] : v; };
  return {
    tipo: fra(uno("tipo"), ["client", "server", "vm"]),
    os: fra(uno("os"), ["windows", "linux", "macos", "ignoto"]),
    manca: fra(uno("manca"), ["uno", ...AGENTI.map((a) => a.id)]),
    q: (uno("q") ?? "").slice(0, 80),
    tutti: uno("tutti") === "1",
    ord: fra(uno("ord"), COLONNE_ORDINE),
    giu: uno("giu") === "1",
  };
}

export function indirizzo(base: string, f: Filtri, cambia: Partial<Filtri> = {}): string {
  const n = { ...f, ...cambia };
  const p = new URLSearchParams();
  for (const k of ["tipo", "os", "manca", "q"] as const) if (n[k]) p.set(k, n[k]);
  if (n.tutti) p.set("tutti", "1");
  if (n.ord) { p.set("ord", n.ord); if (n.giu) p.set("giu", "1"); }
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Il clic su un'intestazione: verso utile (per «Visto» prima i più recenti), poi l'altro, poi l'ordine di partenza. */
export function prossimoOrdine(f: Filtri, colonna: string): Partial<Filtri> {
  const primo = colonna === "visto";
  if (f.ord !== colonna) return { ord: colonna, giu: primo };
  return (f.giu ?? false) === primo ? { ord: colonna, giu: !primo } : { ord: "", giu: false };
}
