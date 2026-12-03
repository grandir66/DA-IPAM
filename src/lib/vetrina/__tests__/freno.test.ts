/**
 * 3.5 Freno ai tentativi: dopo 10 chiavi sbagliate in 10 minuti dallo stesso indirizzo, fermo per 10 minuti.
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/freno.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCCO_MS, creaFreno } from "../freno";

const MIN = 60_000;

test("3.5 nove sbagliate passano, la decima ferma per 10 minuti", () => {
  const f = creaFreno();
  const t0 = 1_000_000;
  for (let i = 0; i < 9; i++) f.errore("192.0.2.10", t0 + i * 1000);
  assert.equal(f.bloccato("192.0.2.10", t0 + 9000), false);
  f.errore("192.0.2.10", t0 + 9500);
  assert.equal(f.bloccato("192.0.2.10", t0 + 10_000), true);
  assert.equal(f.bloccato("192.0.2.10", t0 + 9500 + BLOCCO_MS - 1), true);
  assert.equal(f.bloccato("192.0.2.10", t0 + 9500 + BLOCCO_MS + 1), false);
});

test("3.5 un altro indirizzo non è fermato", () => {
  const f = creaFreno();
  for (let i = 0; i < 10; i++) f.errore("192.0.2.10", i);
  assert.equal(f.bloccato("192.0.2.11", 20), false);
});

test("3.5 dieci errori sparsi su più di 10 minuti non fermano", () => {
  const f = creaFreno();
  for (let i = 0; i < 10; i++) f.errore("192.0.2.12", i * 2 * MIN);
  assert.equal(f.bloccato("192.0.2.12", 18 * MIN + 1), false);
});
