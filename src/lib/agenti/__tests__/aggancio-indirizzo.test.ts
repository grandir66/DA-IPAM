import { test } from "node:test";
import assert from "node:assert/strict";
import { aggancia, indiceComputer, nomeCompatibile, type RigaComputer } from "../aggancio";

const riga = (x: Partial<RigaComputer>): RigaComputer => ({ id: 1, ip: "10.0.80.10", mac: null, seriale: null, nomi: ["Redmi-Note-12"], visto: "2026-12-18 08:00:00", ...x });

test("telefono: nome del modello all'inizio + stesso IP nello stesso giorno", () => {
  const i = indiceComputer([riga({})]);
  assert.deepEqual(aggancia({ nomi: ["Redmi Note 12 Mario"], ip: "10.0.80.10", sentito: "2026-12-18T09:00:00Z" }, i), { host_id: 1, per: "indirizzo" });
});

test("una prova debole sola non basta", () => {
  const i = indiceComputer([riga({})]);
  assert.equal(aggancia({ nomi: ["Redmi Note 12 Mario"], ip: "10.0.80.10", sentito: "2026-12-10T09:00:00Z" }, i).host_id, null);
  assert.equal(aggancia({ nomi: ["Motorola edge 40 Anna"], ip: "10.0.80.10", sentito: "2026-12-18T09:00:00Z" }, i).host_id, null);
  assert.equal(aggancia({ nomi: ["Redmi Note 12 Mario"], ip: "10.0.80.99", sentito: "2026-12-18T09:00:00Z" }, i).host_id, null);
});

test("nome compatibile: parola per parola, almeno due", () => {
  assert.equal(nomeCompatibile(["motorola-edge-40"], ["Motorola Edge 50 Neo"]), false);
  assert.equal(nomeCompatibile(["Redmi-12"], ["Redmi 12 Favaroni"]), true);
  assert.equal(nomeCompatibile(["PC"], ["PC 1"]), false);
});
