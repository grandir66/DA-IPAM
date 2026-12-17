/**
 * Impronta del certificato (17/12/2026): dalla scheda la lettura di un vCenter autofirmato falliva al collegamento,
 * perché la richiesta portava solo utente, password e porta. L'impronta confermata sull'apparato va all'API, e solo lì.
 *
 * Run: DA_INVENT_DATA_DIR=$(mktemp -d) node --import tsx --test src/lib/acquisizione-modulare/__tests__/richiesta-impronta.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { costruisciRichiesta, type LettoreSegreto } from "@/lib/acquisizione-modulare/richiesta";
import { acquisitionInputSchema as inputSchema } from "@/lib/acquisition/schema";

const leggi: LettoreSegreto = () => ({ ok: true, segreto: { forma: "utente", username: "lettore", password: "segreto-di-prova" } });
const api = { api: { credential_id: 1, nome: "VC", port: 443 } } as never;
const IMPRONTA = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, "0").toUpperCase()).join(":");

test("vCenter: l'impronta dell'apparato arriva all'API e passa lo schema", () => {
  const r = costruisciRichiesta("vmware-vcenter", { host: "192.0.2.90", protocol: "api", tls_sha256: IMPRONTA }, api, leggi);
  assert.ok(r.ok);
  assert.equal(inputSchema.parse(r.richiesta).api?.tls_sha256, IMPRONTA);
});

test("senza impronta la richiesta non ne inventa una: resta la catena del certificato", () => {
  const r = costruisciRichiesta("vmware-vcenter", { host: "192.0.2.90", protocol: "api" }, api, leggi);
  assert.ok(r.ok);
  assert.equal(inputSchema.parse(r.richiesta).api?.tls_sha256, undefined);
});

test("l'impronta non va all'SSH", () => {
  const ssh = { ssh: { credential_id: 1, nome: "S", port: 22 } } as never;
  const r = costruisciRichiesta("hp-procurve", { host: "192.0.2.91", protocol: "ssh", tls_sha256: IMPRONTA }, ssh, leggi);
  assert.ok(r.ok);
  assert.equal(JSON.stringify(r.richiesta).includes(IMPRONTA), false);
});
