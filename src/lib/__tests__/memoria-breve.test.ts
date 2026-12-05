/** Memoria breve (05/12/2026, Dashboard lenta): dentro la durata non si ricalcola; scaduta si risponde col vecchio e si ricalcola dopo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { dimenticaMemoriaBreve, memoriaBreve } from "../memoria-breve";

test("tiene il valore, poi risponde col vecchio e lo ricalcola dopo", async () => {
  dimenticaMemoriaBreve();
  let n = 0;
  const calcola = () => ++n;
  assert.equal(await memoriaBreve("k", 20, calcola), 1);
  assert.equal(await memoriaBreve("k", 20, calcola), 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(await memoriaBreve("k", 20, calcola), 1, "scaduta: risponde ancora col vecchio");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await memoriaBreve("k", 20, calcola), 2, "ricalcolata dopo");
});

test("un ricalcolo che fallisce lascia il valore vecchio", async () => {
  dimenticaMemoriaBreve();
  let rompi = false;
  const calcola = () => {
    if (rompi) throw new Error("guasto");
    return "buono";
  };
  await memoriaBreve("e", 5, calcola);
  rompi = true;
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(await memoriaBreve("e", 5, calcola), "buono");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await memoriaBreve("e", 5, calcola), "buono");
});
