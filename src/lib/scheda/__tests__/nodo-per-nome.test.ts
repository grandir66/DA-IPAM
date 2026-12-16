/**
 * Il nodo Proxmox cercato per nome (16/12/2026): la query usava `?1` con un valore solo e better-sqlite3 la rifiutava
 * («Too many parameter values»), così la scheda di un hypervisor il cui indirizzo non era fra gli host dava errore 500.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("getHostNotoPerNomeNodo trova «nodo-01» anche col dominio, e non «nodo-011»", async () => {
  const prima = process.env.DA_INVENT_DATA_DIR;
  const dir = mkdtempSync(join(tmpdir(), "nodo-per-nome-"));
  process.env.DA_INVENT_DATA_DIR = dir;
  try {
    const t = await import("@/lib/db-tenant");
    t.createTenantDatabase("NODI");
    t.withTenant("NODI", () => {
      t.getTenantDb("NODI").exec(`INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.10.0/24', 'Server');
        INSERT INTO hosts (id, network_id, ip, hostname) VALUES (1, 1, '10.0.10.11', 'nodo-011.rete.lan'), (2, 1, '10.0.10.1', 'NODO-01.rete.lan');`);
      assert.equal(t.getHostNotoPerNomeNodo("nodo-01")?.id, 2);
      assert.equal(t.getHostNotoPerNomeNodo("altro"), undefined);
    });
  } finally {
    if (prima === undefined) delete process.env.DA_INVENT_DATA_DIR; else process.env.DA_INVENT_DATA_DIR = prima;
    rmSync(dir, { recursive: true, force: true });
  }
});
