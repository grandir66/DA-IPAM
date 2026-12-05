/**
 * Storico giornaliero dei numeri della dashboard senza accesso (05/12/2026). Serve a due cose della tavola:
 * il confronto con ieri dei numeri grandi (oggetto 2) e i problemi da sistemare per settimana (oggetto 7).
 * Prima del 05/12 questo storico non esisteva: si comincia a registrarlo adesso e, finché ci sono meno di due
 * settimane, lo schermo scrive «storico in raccolta».
 *
 * Una riga per giorno italiano e numero: si riscrive a ogni conto, così vale l'ultimo valore del giorno.
 * Solo numeri, nessun nome. Le righe oltre i 70 giorni si tolgono a ogni scrittura.
 */
import type Database from "better-sqlite3";

export const DDL_VETRINA_STORICO = `CREATE TABLE IF NOT EXISTS vetrina_storico (
  giorno TEXT NOT NULL,
  chiave TEXT NOT NULL,
  valore REAL NOT NULL,
  PRIMARY KEY (giorno, chiave)
);`;

const GIORNI_TENUTI = 70;
const SETTIMANE = 8;
const GIORNO_MS = 86_400_000;

/** «AAAA-MM-GG» in ora italiana. */
export function giornoItaliano(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function prepara(db: Database.Database): void {
  db.exec(DDL_VETRINA_STORICO);
}

/** Scrive i valori di oggi (solo numeri finiti) e toglie i giorni troppo vecchi. */
export function registraGiorno(db: Database.Database, valori: Readonly<Record<string, number | null>>, ora: Date = new Date()): void {
  prepara(db);
  const giorno = giornoItaliano(ora);
  const scrivi = db.prepare(
    `INSERT INTO vetrina_storico (giorno, chiave, valore) VALUES (?, ?, ?)
     ON CONFLICT(giorno, chiave) DO UPDATE SET valore = excluded.valore`,
  );
  db.transaction(() => {
    for (const [chiave, valore] of Object.entries(valori)) {
      if (typeof valore === "number" && Number.isFinite(valore)) scrivi.run(giorno, chiave, valore);
    }
    db.prepare("DELETE FROM vetrina_storico WHERE giorno < ?").run(giornoItaliano(new Date(ora.getTime() - GIORNI_TENUTI * GIORNO_MS)));
  })();
}

/** I valori registrati ieri, per chiave. */
export function valoriDiIeri(db: Database.Database, ora: Date = new Date()): Record<string, number> {
  prepara(db);
  const righe = db.prepare("SELECT chiave, valore FROM vetrina_storico WHERE giorno = ?").all(giornoItaliano(new Date(ora.getTime() - GIORNO_MS))) as Array<{ chiave: string; valore: number }>;
  return Object.fromEntries(righe.map((r) => [r.chiave, r.valore]));
}

/**
 * Le ultime 8 settimane di una chiave, dalla più vecchia: per ogni settimana (7 giorni che finiscono oggi, poi a
 * ritroso) l'ultimo valore registrato; `null` se in quella settimana non c'è niente.
 */
export function perSettimana(db: Database.Database, chiave: string, ora: Date = new Date()): (number | null)[] {
  prepara(db);
  const dal = giornoItaliano(new Date(ora.getTime() - (SETTIMANE * 7 - 1) * GIORNO_MS));
  const righe = db.prepare("SELECT giorno, valore FROM vetrina_storico WHERE chiave = ? AND giorno >= ? ORDER BY giorno").all(chiave, dal) as Array<{ giorno: string; valore: number }>;
  const out: (number | null)[] = Array<null>(SETTIMANE).fill(null);
  for (let s = 0; s < SETTIMANE; s++) {
    const fine = giornoItaliano(new Date(ora.getTime() - (SETTIMANE - 1 - s) * 7 * GIORNO_MS));
    const inizio = giornoItaliano(new Date(ora.getTime() - ((SETTIMANE - 1 - s) * 7 + 6) * GIORNO_MS));
    for (const r of righe) if (r.giorno >= inizio && r.giorno <= fine) out[s] = r.valore;
  }
  return out;
}

/** Gli ultimi `giorni` valori di una chiave, uno per giorno dal più vecchio a oggi; `null` dove manca. */
export function perGiorno(db: Database.Database, chiave: string, giorni: number, ora: Date = new Date()): (number | null)[] {
  prepara(db);
  const elenco = Array.from({ length: giorni }, (_, i) => giornoItaliano(new Date(ora.getTime() - (giorni - 1 - i) * GIORNO_MS)));
  const righe = db.prepare("SELECT giorno, valore FROM vetrina_storico WHERE chiave = ? AND giorno >= ?").all(chiave, elenco[0]) as Array<{ giorno: string; valore: number }>;
  const per = new Map(righe.map((r) => [r.giorno, r.valore]));
  return elenco.map((g) => per.get(g) ?? null);
}
