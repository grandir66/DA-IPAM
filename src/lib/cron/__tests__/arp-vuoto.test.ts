// Revisione di fine anno 2026, IPAM-46: un router che risponde con un errore, o con niente, svuotava la tabella ARP salvata
// fino al giro buono, e il giro risultava riuscito. Una fonte che non risponde non è un elenco vuoto.
import { removeTestHubDb } from "@/lib/integrations/__tests__/support/hub-isolato";
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { closeHubDb } from "@/lib/db-hub";
import { deleteTenantDatabase, getTenantDb, upsertArpEntries as delTenant, withTenant } from "@/lib/db-tenant";
import { upsertArpEntries } from "@/lib/db";
import { runArpPoll } from "@/lib/cron/jobs";
import type { RouterClient } from "@/lib/devices/router-client";

const T = "TESTARPVUOTO";
const db = () => getTenantDb(T);
const ARP = [
  { ip: "192.0.2.10", mac: "02:00:00:00:30:01", interface_name: "bridge" },
  { ip: "192.0.2.11", mac: "02:00:00:00:30:02", interface_name: "bridge" },
];
const quante = () => (db().prepare("SELECT COUNT(*) AS n FROM arp_entries WHERE device_id = 1").get() as { n: number }).n;
const giro = (voci: typeof ARP) => withTenant(T, () => runArpPoll(null, {
  skipDhcpLeases: true,
  creaClientRouter: async () => ({ async getArpTable() { return voci; }, async testConnection() { return true; } }) as RouterClient,
}));

beforeEach(() => {
  db().exec("DELETE FROM arp_entries; DELETE FROM hosts; DELETE FROM network_devices; DELETE FROM networks;");
  db().exec("INSERT INTO networks (id, cidr, name) VALUES (1, '192.0.2.0/24', 'LAN prova')");
  db().exec("INSERT INTO network_devices (id, name, host, device_type, vendor, protocol, enabled, use_for_arp_poll) "
    + "VALUES (1, 'RTR-1', '192.0.2.1', 'router', 'mikrotik', 'ssh', 1, 1)");
});
after(() => { deleteTenantDatabase(T); closeHubDb(); removeTestHubDb(); });

test("una lettura vuota tiene la tabella ARP di prima e lo scrive nel log", async () => {
  await giro(ARP);
  assert.equal(quante(), 2);
  const log: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => { log.push(a.map(String).join(" ")); };
  let esito: { phase?: string } = {};
  try { esito = await giro([]); } finally { console.warn = orig; }
  assert.equal(quante(), 2, "le voci di prima restano");
  assert.match(esito.phase ?? "", /nessuna voce ARP.*RTR-1/, "il resoconto del giro lo dice");
  assert.equal(log.filter((r) => /#1.*nessuna voce ARP/.test(r)).length, 1, log.join(" | "));
});

test("un router che non ha mai dato voci non fa rumore: non c'è niente da tenere", async () => {
  const esito = await giro([]);
  assert.doesNotMatch(esito.phase ?? "", /nessuna voce ARP/);
  assert.equal(quante(), 0);
});

test("una lettura con meno voci sostituisce come prima", async () => {
  await giro(ARP);
  await giro(ARP.slice(0, 1));
  assert.equal(quante(), 1);
});

test("le due copie della funzione dicono quando hanno tenuto la tabella di prima", () => withTenant(T, async () => {
  for (const scrivi of [upsertArpEntries, delTenant]) {
    db().exec("DELETE FROM arp_entries");
    assert.equal(scrivi(1, []), true);
    assert.equal(scrivi(1, ARP), true);
    assert.equal(scrivi(1, []), false);
    assert.equal(quante(), 2);
  }
}));
