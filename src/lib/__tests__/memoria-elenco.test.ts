import { test } from "node:test";
import assert from "node:assert/strict";
import { dimenticaElenchi, dimenticaMemoriaBreve, giaInMemoria, memoriaElenco } from "../memoria-breve";

// Riccardo, 08/12/2026: gli elenchi di Subnet, Apparati e Traffico in memoria, «vecchi al più di un minuto».
test("memoriaElenco: dentro la durata non ricalcola, scaduta ricalcola prima di rispondere", () => {
  dimenticaMemoriaBreve();
  let giri = 0;
  assert.equal(memoriaElenco("prova", 60_000, () => ++giri), 1);
  assert.equal(memoriaElenco("prova", 60_000, () => ++giri), 1);
  assert.equal(memoriaElenco("scaduta", -1, () => ++giri), 2);
  assert.equal(memoriaElenco("scaduta", -1, () => ++giri), 3);
});

test("dimenticaElenchi butta gli elenchi e lascia il resto della memoria breve", async () => {
  dimenticaMemoriaBreve();
  const { memoriaBreve } = await import("../memoria-breve");
  await memoriaBreve("altro", 60_000, () => "resta");
  let giri = 0;
  memoriaElenco("prova", 60_000, () => ++giri);
  dimenticaElenchi();
  assert.equal(memoriaElenco("prova", 60_000, () => ++giri), 2);
  assert.equal(giaInMemoria("altro"), "resta");
});
