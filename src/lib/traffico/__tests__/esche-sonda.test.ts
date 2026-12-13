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

import fs from "node:fs";
import path from "node:path";
import { ESCHE_SONDA, indirizziDaTesto, validaScelteSonda } from "../../protezione/esche-sonde-forma";
import { aggrega } from "../../protezione/tentativi";

test("le esche della sonda sono le stesse in IPAM e nel collector", () => {
  const py = fs.readFileSync(path.join(process.cwd(), "collector-traffico/collector/esche.py"), "utf8");
  const m = /NOMI_ESCHE = \(([^)]*)\)/.exec(py);
  assert.ok(m);
  assert.deepEqual([...m[1].matchAll(/"([a-z]+)"/g)].map((x) => x[1]), [...ESCHE_SONDA]);
});

test("scelte: righe del testo, VLAN e indirizzi controllati come sulla sonda", () => {
  const ind = indirizziDaTesto("10 192.168.10.250/24\n\n192.168.1.250/24\n");
  assert.deepEqual(ind, [{ vlan: 10, indirizzo: "192.168.10.250/24" }, { vlan: null, indirizzo: "192.168.1.250/24" }]);
  assert.deepEqual(validaScelteSonda({ esche: ["iis"], indirizzi: ind }), []);
  assert.equal(validaScelteSonda({ esche: ["iis"], indirizzi: indirizziDaTesto("5000 192.168.10.250/24") }).length, 1);
  assert.equal(validaScelteSonda({ esche: ["iis"], indirizzi: indirizziDaTesto("10 192.168.10.250") }).length, 1);
  assert.equal(validaScelteSonda({ esche: ["boh"], indirizzi: [] }).length, 1);
});

test("«Dove» nel riepilogo: appliance o sonda", () => {
  const [a] = aggrega([
    { il: "2026-12-13T10:00:00.000Z", fonte: "esca", indirizzo: "192.0.2.9", cosa: "esca ssh" },
    { il: "2026-12-13T10:01:00.000Z", fonte: "esca", indirizzo: "192.0.2.9", cosa: "esca iis", dove: "sonda PX01 · 198.51.100.50" },
  ]);
  assert.deepEqual(a.dove, ["questa appliance", "PX01 · 198.51.100.50"]);
});
