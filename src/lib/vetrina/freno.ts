/**
 * Freno ai tentativi sulla dashboard senza accesso (tappa 3, 3.5): dopo 10 chiavi sbagliate in 10 minuti dallo stesso
 * indirizzo, l'indirizzo è fermo per 10 minuti. In memoria: basta per un processo solo, e un riavvio lo azzera
 * (32 byte casuali non si indovinano comunque; il freno toglie il rumore). Nessuna chiave qui dentro, solo indirizzi.
 *
 * Il controllo d'ingresso (`auth.config.ts`) risponde 429 a un indirizzo fermo; la pagina registra gli errori e, se
 * l'indirizzo è fermo, non prova nemmeno la chiave. Lo stato condiviso sta su `globalThis` (stesso processo).
 */
export const TENTATIVI_MAX = 10;
export const FINESTRA_MS = 10 * 60_000;
export const BLOCCO_MS = 10 * 60_000;
/** Oltre questi indirizzi tenuti a mente si tolgono i più vecchi: la memoria non cresce senza fine. */
const INDIRIZZI_MAX = 10_000;

/** `ora` in millisecondi; di serie adesso. */
export interface Freno {
  errore(indirizzo: string, ora?: number): void;
  bloccato(indirizzo: string, ora?: number): boolean;
}

interface Voce {
  errori: number[];
  fermoFino: number;
}

export function creaFreno(): Freno {
  const mappa = new Map<string, Voce>();
  return {
    errore(indirizzo, ora = Date.now()) {
      const v = mappa.get(indirizzo) ?? { errori: [], fermoFino: 0 };
      v.errori = [...v.errori.filter((t) => t > ora - FINESTRA_MS), ora];
      if (v.errori.length >= TENTATIVI_MAX) {
        v.fermoFino = ora + BLOCCO_MS;
        v.errori = [];
      }
      mappa.delete(indirizzo);
      mappa.set(indirizzo, v);
      if (mappa.size > INDIRIZZI_MAX) {
        const primo = mappa.keys().next().value;
        if (primo !== undefined) mappa.delete(primo);
      }
    },
    bloccato(indirizzo, ora = Date.now()) {
      const v = mappa.get(indirizzo);
      return !!v && v.fermoFino > ora;
    },
  };
}

const CHIAVE = Symbol.for("da-ipam.vetrina.freno");

/** Il freno del processo, lo stesso per il controllo d'ingresso e per la pagina. */
export function frenoVetrina(): Freno {
  const g = globalThis as unknown as Record<symbol, Freno | undefined>;
  return (g[CHIAVE] ??= creaFreno());
}

/** L'indirizzo di chi chiede, come lo passa nginx; senza, un segnaposto unico (tutti insieme nello stesso freno). */
export function indirizzoRichiesta(h: { get(nome: string): string | null }): string {
  const v = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim().replace(/^::ffff:/, "");
  return /^[0-9a-fA-F:.]{3,45}$/.test(v) ? v : "sconosciuto";
}
