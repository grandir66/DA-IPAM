/**
 * Da dove arrivano i dati (10/12/2026): una riga per sonda col suo volume, il totale preso al massimo fra le fonti.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/fonti.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { dbTraffico } from "@/lib/traffico/lettura";
import { fontiDati } from "@/lib/traffico/fonti";

const T = "TRAFFFONTI1012";
after(() => { closeTenantDb(T); deleteTenantDatabase(T); closeHubDb(); });

test("sonde per volume, stesso tratto da due sonde contato una volta nel totale, sonda senza contatto «indietro»", () => {
  withTenant(T, () => {
    const d = dbTraffico();
    const col = d.prepare("INSERT INTO traffico_collector (nome, url, gettone_enc, impronta, attivo, ultimo_contatto, suricata, creato) VALUES (?, 'https://192.0.2.1:8477', 'x', 'y', 1, ?, ?, datetime('now'))");
    const a = Number(col.run("Sonda A", new Date().toISOString().slice(0, 19).replace("T", " "), "attivo").lastInsertRowid);
    const b = Number(col.run("Sonda B", null, null).lastInsertRowid);
    const riga = d.prepare(`INSERT INTO traffico_coppie (giorno, collector_id, fonte, client, server, proto, porta, byte, pacchetti, flussi, prima_vista, ultima_vista)
      VALUES (date('now'), ?, 'mirror', ?, '198.51.100.1', 6, 443, ?, 1, 1, datetime('now'), datetime('now'))`);
    riga.run(a, "192.0.2.10", 1000); riga.run(b, "192.0.2.10", 800); riga.run(b, "192.0.2.11", 300);
    const r = fontiDati(1);
    assert.equal(r.totale, 1300, "il tratto comune vale il massimo (1000), più quello visto solo da B (300)");
    assert.deepEqual(r.fonti.map((f) => [f.nome, f.byte, f.chiave]), [["Sonda B", 1100, `c:${b}`], ["Sonda A", 1000, `c:${a}`]]);
    assert.equal(r.fonti.find((f) => f.nome === "Sonda A")?.avvisi, true);
    assert.equal(r.fonti.find((f) => f.nome === "Sonda A")?.indietro, false);
    assert.equal(r.fonti.find((f) => f.nome === "Sonda B")?.indietro, true);
    assert.equal(fontiDati(0).totale, 0, "ultima ora: legge le coppie per ora, qui vuote");
  });
});
