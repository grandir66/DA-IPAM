/**
 * Dashboard unica (02/12/2026): la casa a riquadri è la Dashboard di tutti in `/`. L'utente «Cliente» resta in
 * /cliente e i suoi diritti non si allargano: niente `/`, niente API, niente riquadri solo per amministratori.
 *
 * Run: node --import tsx --test src/lib/cliente/__tests__/casa-dashboard.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { RIQUADRI_CASA, casaDi, libreriaPer } from "../casa";
import { recinto } from "../recinto";

test("la casa sta in / per tutti, in /cliente per l'utente Cliente", () => {
  assert.equal(casaDi(false), "/");
  assert.equal(casaDi(true), "/cliente");
});

test("l'utente Cliente non entra in / né nelle API della casa", () => {
  assert.equal(recinto(true, "/"), "vai_a_cliente");
  assert.equal(recinto(true, "/api/vista-cliente/casa", "PUT"), "vietato");
  assert.equal(recinto(true, "/cliente"), "passa");
});

test("chi non è amministratore non vede né si fa offrire i riquadri solo per amministratori", () => {
  const soloAdmin = RIQUADRI_CASA.filter((r) => r.soloAmministratori).map((r) => r.id);
  assert.ok(soloAdmin.length > 0);
  const perAltri = libreriaPer(false).map((r) => r.id);
  for (const id of soloAdmin) assert.ok(!perAltri.includes(id), id);
  assert.equal(libreriaPer(true).length, RIQUADRI_CASA.length);
});
