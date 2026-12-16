/**
 * Il nodo Proxmox cercato per nome (16/12/2026): la query usava `?1` con un valore solo e better-sqlite3 la rifiutava
 * («Too many parameter values»), così la scheda di un hypervisor il cui indirizzo non era fra gli host dava errore 500.
 * Gira su un tenant temporaneo: lanciare con DA_INVENT_DATA_DIR puntato a una cartella di prova, come tutto `npm test`.
 */
process.env.ENCRYPTION_KEY ||= "test-encryption-key-nodo-per-nome";

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { deleteTenantDatabase, getHostNotoPerNomeNodo, getTenantDb, withTenant } from "@/lib/db-tenant";

const T = "TESTNODOPERNOME";
after(() => deleteTenantDatabase(T));

test("getHostNotoPerNomeNodo trova «nodo-01» anche col dominio, e non «nodo-011»", () => {
  withTenant(T, () => {
    getTenantDb(T).exec(`INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.10.0/24', 'Server');
      INSERT INTO hosts (id, network_id, ip, hostname) VALUES (1, 1, '10.0.10.11', 'nodo-011.rete.lan'), (2, 1, '10.0.10.1', 'NODO-01.rete.lan');`);
    assert.equal(getHostNotoPerNomeNodo("nodo-01")?.id, 2);
    assert.equal(getHostNotoPerNomeNodo("altro"), undefined);
  });
});
