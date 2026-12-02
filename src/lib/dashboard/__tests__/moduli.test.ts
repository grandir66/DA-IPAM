/**
 * I numeri dei riquadri dei moduli che si calcolano qui (gli altri vengono dalle panoramiche dei moduli).
 * DatIA Mon: solo la sintesi delle anomalie (Riccardo, 02/12/2026).
 *
 * Run: node --import tsx --test src/lib/dashboard/__tests__/moduli.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { numeriDatiaMon, numeriHoneypot } from "../moduli";

test("DatIA Mon: aperte e gravi; a zero «tutto regolare»", () => {
  assert.deepEqual(numeriDatiaMon([{ grave: true }, { grave: false }, { grave: true }]), {
    numeri: [{ etichetta: "anomalie aperte", valore: 3 }, { etichetta: "gravi", valore: 2 }],
    regolare: false,
  });
  assert.equal(numeriDatiaMon([]).regolare, true);
});

test("Honeypot: contatti sommati, esche toccate, esche accese", () => {
  const n = numeriHoneypot({ 23: { quanti: 4 }, 445: { quanti: 1 } }, 3);
  assert.deepEqual(n.numeri.map((x) => x.valore), [5, 2, 3]);
});
