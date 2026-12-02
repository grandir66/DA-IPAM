/**
 * Un riquadro per modulo (02/12/2026): col modulo acceso il riquadro c'è, spento non si rende, anche se sta nella
 * disposizione salvata, e non lascia buchi. La libreria è divisa in Rete · Sicurezza · Moduli.
 *
 * Run: node --import tsx --test src/lib/cliente/__tests__/casa-moduli.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GRUPPI_RIQUADRI, RIQUADRI_CASA, inGrigliaConModuli, normalizza, riquadriSpenti } from "../casa";

const MODULI = ["mod-eset", "mod-esva", "mod-aggiornamenti", "mod-va", "mod-dhcp", "mod-datiamon", "mod-honeypot"];

test("i sette riquadri dei moduli esistono, ognuno col suo modulo, nel gruppo Moduli", () => {
  for (const id of MODULI) {
    const r = RIQUADRI_CASA.find((x) => x.id === id);
    assert.ok(r, id);
    assert.ok(r.modulo, `${id}: manca il modulo`);
    assert.equal(r.gruppo, "moduli", id);
  }
});

test("ogni riquadro della casa ha un gruppo della libreria", () => {
  const gruppi = new Set(GRUPPI_RIQUADRI.map((g) => g.id));
  for (const r of RIQUADRI_CASA) assert.ok(r.gruppo && gruppi.has(r.gruppo), r.id);
});

test("modulo spento: il riquadro non si rende anche se è nella disposizione salvata", () => {
  const salvata = normalizza([{ id: "mod-eset", l: 3, a: 2, visibile: true }, { id: "mod-esva", l: 3, a: 2, visibile: true }]);
  const soloEsva = inGrigliaConModuli(salvata, new Set(["esva"])).map((v) => v.id);
  assert.ok(soloEsva.includes("mod-esva"));
  assert.ok(!soloEsva.includes("mod-eset"));
  // I riquadri senza modulo restano sempre.
  assert.ok(soloEsva.includes("indicatori"));
  assert.ok(riquadriSpenti(new Set(["esva"])).includes("mod-eset"));
  assert.ok(!riquadriSpenti(new Set(["eset", "esva"])).includes("mod-eset"));
});

test("modulo acceso: il riquadro c'è", () => {
  const tutti = new Set(RIQUADRI_CASA.map((r) => r.modulo).filter((m): m is string => !!m));
  const ids = inGrigliaConModuli(normalizza(null), tutti).map((v) => v.id);
  for (const id of MODULI) assert.ok(ids.includes(id), id);
  assert.deepEqual(riquadriSpenti(tutti), []);
});
