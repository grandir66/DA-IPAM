/**
 * Esportatori dei flussi e filtro «Chi può collegarsi» (2026-12-01): quando il collector «solo flussi» sta
 * sull'appliance, gli apparati che gli mandano i flussi vanno proposti per il gruppo «Ricezione dati».
 * Un collector su un'altra macchina ha il filtro suo e non deve comparire.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/esportatori-locali.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb, createTenant } from "@/lib/db-hub";
import { creaCollector, dbTraffico } from "@/lib/traffico/lettura";
import { collectorLocale, esportatoriSuQuestaAppliance, hostDiUrl } from "@/lib/traffico/esportatori-locali";

const MIEI = new Set(["localhost", "192.0.2.10", "2001:db8::10"]);

const T = "ESPLOC0112";

after(() => {
  closeTenantDb(T);
  deleteTenantDatabase(T);
  closeHubDb();
});

test("un collector è locale solo per indirizzo o nome di questa macchina", () => {
  assert.equal(hostDiUrl("https://[2001:db8::10]:8477"), "2001:db8::10");
  assert.equal(collectorLocale("https://127.0.0.1:8477", MIEI), true);
  assert.equal(collectorLocale("https://localhost:8477", MIEI), true);
  assert.equal(collectorLocale("https://192.0.2.10:8477", MIEI), true);
  assert.equal(collectorLocale("https://[2001:db8::10]:8477", MIEI), true);
  assert.equal(collectorLocale("https://192.0.2.11:8477", MIEI), false);
  assert.equal(collectorLocale("non un indirizzo", MIEI), false);
});

test("si propongono solo gli apparati dei collector su questa appliance", () => {
  createTenant({ codice_cliente: T, ragione_sociale: "Prova", indirizzo: null, citta: null, provincia: null, cap: null, telefono: null, email: null, piva: null, cf: null, referente: null, note: null, active: 1 });
  withTenant(T, () => {
    const qui = creaCollector({ nome: "accanto", sede: "", url: "https://127.0.0.1:8477", gettone: "g", impronta: "AA".repeat(32) });
    const altrove = creaCollector({ nome: "lontano", sede: "", url: "https://192.0.2.99:8477", gettone: "g", impronta: "BB".repeat(32) });
    const ins = dbTraffico().prepare("INSERT INTO traffico_apparati (collector_id, indirizzo, fonte, primo_visto, ultimo_visto) VALUES (?, ?, ?, datetime('now'), datetime('now'))");
    ins.run(qui, "198.51.100.1", "netflow");
    ins.run(qui, "198.51.100.2", "sflow");
    ins.run(altrove, "198.51.100.3", "netflow");
  });
  assert.deepEqual(esportatoriSuQuestaAppliance(MIEI).map((e) => [e.indirizzo, e.porta, e.collector, e.nome]),
    [["198.51.100.1", 2055, "accanto", null], ["198.51.100.2", 6343, "accanto", null]]);
});
