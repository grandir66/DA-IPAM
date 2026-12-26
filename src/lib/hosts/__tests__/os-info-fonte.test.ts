/**
 * Chi scrive `os_info` scrive anche `os_info_fonte` (26/12/2026). Dal 18/12 l'attribuzione usa quel testo come prova
 * di nmap solo se la fonte è «scansione»: un agente che riscriveva il testo e lasciava la fonte di prima faceva passare
 * il proprio per letto dalla rete, e restava vivo anche dopo la sparizione dell'agente.
 *
 * Run: node --import tsx --test src/lib/hosts/__tests__/os-info-fonte.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { enrichHostFromInventoryAgent } from "@/lib/inventory-agent/enrich-host";
import type { ParsedGlpiInventory } from "@/lib/inventory-agent/parse-glpi-inventory";
import { enrichHostFromWazuh } from "@/lib/integrations/wazuh-db";

const T = "OSFONTE26";
let net = 0;

after(() => {
  try { closeTenantDb(T); deleteTenantDatabase(T); } catch { /* già tolto */ }
  closeHubDb();
});

beforeEach(() => {
  const d = getTenantDb(T);
  d.exec("DELETE FROM attribution_evidence; DELETE FROM hosts; DELETE FROM networks");
  net = Number(d.prepare("INSERT INTO networks (cidr, name) VALUES ('10.9.0.0/24', 'n')").run().lastInsertRowid);
});

function host(osInfo: string | null, fonte: string | null): number {
  return Number(getTenantDb(T).prepare(
    "INSERT INTO hosts (network_id, ip, os_info, os_info_fonte, status) VALUES (?, '10.9.0.5', ?, ?, 'online')",
  ).run(net, osInfo, fonte).lastInsertRowid);
}
const leggi = (id: number) => getTenantDb(T).prepare("SELECT os_info, os_info_fonte FROM hosts WHERE id = ?").get(id) as { os_info: string | null; os_info_fonte: string | null };
const proveNmap = (id: number) => (getTenantDb(T).prepare(
  "SELECT COUNT(*) AS n FROM attribution_evidence WHERE host_id = ? AND source = 'nmap_os' AND superseded_by IS NULL",
).get(id) as { n: number }).n;

test("l'agente di inventario riscrive il sistema operativo: la fonte diventa la sua, non resta «scansione»", async () => {
  await withTenant(T, async () => {
    const id = host("Linux 5.4", "scansione");
    enrichHostFromInventoryAgent(id, {
      os_name: "Microsoft Windows 11 Pro", os_version: "10.0.26100", os_family: "windows", hostname: null, primary_mac: null,
      profile: { hardware: {}, bios: null, firmwares: [] },
    } as unknown as ParsedGlpiInventory);
    const r = leggi(id);
    assert.match(r.os_info ?? "", /Windows 11/);
    assert.equal(r.os_info_fonte, "agente");
    assert.equal(proveNmap(id), 0, "il testo dell'agente non è una prova di nmap");
  });
});

test("Wazuh riempie il sistema operativo vuoto e si segna come fonte", async () => {
  await withTenant(T, async () => {
    const id = host("unknown", "scansione");
    assert.ok(enrichHostFromWazuh(id, null, { os: { name: "Ubuntu", version: "24.04" } }) > 0);
    const r = leggi(id);
    assert.match(r.os_info ?? "", /Ubuntu/);
    assert.equal(r.os_info_fonte, "wazuh");
  });
});
