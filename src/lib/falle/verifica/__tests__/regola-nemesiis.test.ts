import { test } from "node:test";
import assert from "node:assert/strict";
import { verdettoNemesiis, type LetturaWindows } from "../regola-nemesiis";

const base: LetturaWindows = { build: "17763", sistema: "Microsoft Windows Server 2019 Standard", iis: true, systemWeb: [], riavvioInSospeso: false };

test("2019 con .NET 4.8 sotto 4.8.4813: colpito, con il KB giusto", () => {
  const v = verdettoNemesiis({ ...base, systemWeb: [{ percorso: "Framework64\\v4.0.30319", versione: "4.8.4797.0" }] });
  assert.equal(v.esito, "colpito");
  assert.match(v.rimedio ?? "", /KB5137289/);
});

test("2022 con 4.8.1 al build corretto: corretto; con riavvio in sospeso: da riavviare", () => {
  const l = { ...base, build: "20348", systemWeb: [{ percorso: "x", versione: "4.8.9366.0" }, { percorso: "y", versione: "2.0.50727.9192" }] };
  assert.equal(verdettoNemesiis(l).esito, "corretto");
  assert.equal(verdettoNemesiis({ ...l, riavvioInSospeso: true }).esito, "da_riavviare");
});

test("la copia 2.0 vecchia basta a dire colpito", () => {
  const v = verdettoNemesiis({ ...base, build: "20348", systemWeb: [{ percorso: "x", versione: "4.8.9366.0" }, { percorso: "y", versione: "2.0.50727.9180" }] });
  assert.equal(v.esito, "colpito");
});

test("2012 R2 non ha correzione; senza IIS non riguarda", () => {
  assert.equal(verdettoNemesiis({ ...base, build: "9600", sistema: "Microsoft Windows Server 2012 R2 Standard" }).esito, "senza_correzione");
  assert.equal(verdettoNemesiis({ ...base, iis: false }).esito, "non_riguarda");
});

test("build sconosciuto: non si sa, mai un KB inventato", () => {
  const v = verdettoNemesiis({ ...base, build: "99999", systemWeb: [{ percorso: "y", versione: "2.0.50727.9000" }] });
  assert.equal(v.esito, "non_si_sa");
});
