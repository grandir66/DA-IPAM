/** Esche della sonda (13/12/2026): dalla riga del collector al tentativo, con la sonda e l'indirizzo toccato. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { tentativiDaSonda } from "../esche-sonda";

const riga = { seq: 1, il: "2026-12-13T10:00:00.000Z", esca: "iis", porta: 8088, indirizzo: "192.0.2.9", locale: "198.51.100.50", utente: "", password: "abc", tentativi: 0, segno: "NemesIIS (CVE-2026-142748): percorso di 280 caratteri", cliente: "", nota: "" };

test("diventa un tentativo d'esca con dove, senza password; le righe storte si scartano", () => {
  const [t, ...resto] = tentativiDaSonda([riga, { ...riga, esca: "NON VALIDA" }], "DA-COLLECTOR-PX01");
  assert.equal(resto.length, 0);
  assert.equal(t.fonte, "esca");
  assert.equal(t.indirizzo, "192.0.2.9");
  assert.equal(t.dove, "sonda DA-COLLECTOR-PX01 · 198.51.100.50");
  assert.match(t.cosa, /^esca iis: NemesIIS/);
  assert.ok(!JSON.stringify(t).includes("abc"));
});
