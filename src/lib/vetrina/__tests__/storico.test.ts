/**
 * Storico giornaliero dello schermo in ufficio (05/12/2026): confronto con ieri e problemi per settimana.
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/storico.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { perSettimana, registraGiorno, valoriDiIeri } from "../storico";

const GIORNO = 86_400_000;
const oggi = new Date("2026-12-05T10:00:00Z");

test("si scrive un valore per giorno e numero; ieri si rilegge; i non numeri si scartano", () => {
  const db = new Database(":memory:");
  registraGiorno(db, { gravi: 3, alti: 40, salute: null, accesi: NaN }, new Date(oggi.getTime() - GIORNO));
  registraGiorno(db, { gravi: 4 }, new Date(oggi.getTime() - GIORNO + 3_600_000));
  assert.deepEqual(valoriDiIeri(db, oggi), { gravi: 4, alti: 40 });
});

test("per settimana: l'ultimo valore di ogni settimana, null dove non c'è niente; oltre 70 giorni si toglie", () => {
  const db = new Database(":memory:");
  registraGiorno(db, { gravi: 9 }, new Date(oggi.getTime() - 100 * GIORNO));
  registraGiorno(db, { gravi: 6 }, new Date(oggi.getTime() - 15 * GIORNO));
  registraGiorno(db, { gravi: 5 }, new Date(oggi.getTime() - 9 * GIORNO));
  registraGiorno(db, { gravi: 2 }, oggi);
  assert.deepEqual(perSettimana(db, "gravi", oggi), [null, null, null, null, null, 6, 5, 2]);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM vetrina_storico").get() as { n: number }).n, 3);
});
