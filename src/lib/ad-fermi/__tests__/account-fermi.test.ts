import { test } from "node:test";
import assert from "node:assert/strict";
import { scegliFermi, vivoInRete, type AccountAd } from "../account-fermi";

const adesso = Date.parse("2026-12-14T08:00:00Z");
const a = (nome: string, ultimoAccesso: string | null, inRete: string | null = null): AccountAd =>
  ({ tipo: "computer", nome, descrizione: null, ou: null, ultimoAccesso, attivo: true, inRete, hostId: null, ip: null });

test("oltre la soglia e i mai entrati, i più vecchi in cima", () => {
  const r = scegliFermi([a("recente", "2026-12-01 10:00:00"), a("vecchio", "2026-01-01 10:00:00"), a("mai", null), a("medio", "2026-09-01T10:00:00Z")], 60, adesso);
  assert.deepEqual(r.map((x) => x.nome), ["mai", "vecchio", "medio"]);
});

test("un computer fermo in AD che risponde in rete si segnala", () => {
  assert.equal(vivoInRete(a("pc", "2026-01-01 10:00:00", "2026-12-14 07:00:00"), adesso), true);
  assert.equal(vivoInRete(a("pc", "2026-01-01 10:00:00", "2026-12-01 07:00:00"), adesso), false);
});
