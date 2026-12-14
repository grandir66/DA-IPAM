import { test } from "node:test";
import assert from "node:assert/strict";
import { verdettoRouterOsSsh, verdettoFortiManager, verdettoIis2Bleed, verdettoIisPercorso, verdettoJava, verdettoPhp, peggiore } from "../regole";

test("IIS 10/12: 2022 senza KB5143584 colpito, con il KB o con UBR 6019 corretto", () => {
  const l = { build: "20348", ubr: 5000, iis: true, kb: ["KB5133464"] };
  assert.equal(verdettoIisPercorso(l).esito, "colpito");
  assert.equal(verdettoIisPercorso({ ...l, kb: ["KB5143584"] }).esito, "corretto");
  assert.equal(verdettoIisPercorso({ ...l, ubr: 6019 }).esito, "corretto");
  assert.equal(verdettoIis2Bleed(l).esito, "corretto");
});

test("IIS2Bleed: 2016 non colpito; 2019 senza KB colpito", () => {
  assert.equal(verdettoIis2Bleed({ build: "14393", ubr: 0, iis: true, kb: [] }).esito, "non_riguarda");
  assert.equal(verdettoIis2Bleed({ build: "17763", ubr: 0, iis: true, kb: [] }).esito, "colpito");
});

test("PHP: 8.2.20 colpito, 8.3.36 corretto, 7.4 da controllare sulla distribuzione, 7.2 senza correzione", () => {
  assert.equal(verdettoPhp("PHP 8.2.20 (cli) (built: …)").esito, "colpito");
  assert.equal(verdettoPhp("PHP 8.3.36 (cli)").esito, "corretto");
  assert.equal(verdettoPhp("PHP 7.4.33 (cli)").esito, "non_si_sa");
  assert.equal(verdettoPhp("PHP 7.2.24-0ubuntu0.18.04.17 (cli)").esito, "senza_correzione");
});

test("Java: 17.0.21.0.3 colpito, 17.0.21.1 corretto, 11 e 1.8 non colpiti", () => {
  assert.equal(verdettoJava('openjdk version "17.0.21.0.3" 2026-10-20').esito, "colpito");
  assert.equal(verdettoJava('openjdk version "17.0.21.1" 2026-11-17').esito, "corretto");
  assert.equal(verdettoJava('openjdk version "11.0.29" 2026-10-20').esito, "non_riguarda");
  assert.equal(verdettoJava('java version "1.8.0_471"').esito, "non_riguarda");
});

test("FortiManager e peggiore", () => {
  assert.equal(verdettoFortiManager("v7.6.8-build3456").esito, "colpito");
  assert.equal(verdettoFortiManager("v7.4.12").esito, "non_riguarda");
  assert.equal(peggiore([verdettoFortiManager("8.0.3"), verdettoPhp("PHP 8.2.1")]).esito, "colpito");
});

test("RouterOS SSH di settembre: 7.24.1 e 7.23.3 colpiti, 7.24.8 long-term e 6.49.21 corretti, senza versione non si sa", () => {
  assert.equal(verdettoRouterOsSsh("7.24.1").esito, "colpito");
  assert.equal(verdettoRouterOsSsh("7.23.3 (long-term)").esito, "colpito");
  assert.equal(verdettoRouterOsSsh("7.24.8 (long-term)").esito, "corretto");
  assert.equal(verdettoRouterOsSsh("6.49.21").esito, "corretto");
  assert.equal(verdettoRouterOsSsh("6.48.6").esito, "colpito");
  assert.equal(verdettoRouterOsSsh(null).esito, "non_si_sa");
});
