/** La lettura dal database vero (schema del tenant): snapshot compressi, hypervisor senza letture, abbinamento a mano. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import Database from "better-sqlite3";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { abbinaAMano, cercaHost, leggiMacchine } from "../lettura";

function banco(): Database.Database {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.exec("ALTER TABLE network_devices ADD COLUMN host_id INTEGER"); // in esercizio la aggiunge una migrazione di `db-tenant.ts`
  db.exec(`INSERT INTO networks (id, cidr, name, vlan_id) VALUES (1, '10.0.10.0/24', 'Server', 10);
    INSERT INTO hosts (id, network_id, ip, hostname, classification) VALUES (1, 1, '10.0.10.5', 'srv-hv', 'server'), (2, 1, '10.0.10.50', 'terminal', 'server'), (3, 1, '10.0.10.51', 'altro_nome', 'server');
    INSERT INTO network_devices (id, name, host, vendor, device_type, classification, protocol) VALUES
      (1, 'srv-hv', '10.0.10.5', 'windows', 'server', 'server', 'winrm'), (2, 'esxi-magazzino', '10.0.10.9', 'vmware', 'hypervisor', 'hypervisor', 'api');`);
  return db;
}
const snapshot = (db: Database.Database, payload: Buffer, quando: string, guests = "ok") => db.prepare(
  `INSERT INTO acquisition_snapshots (device_id, collector, collector_version, schema_version, started_at, finished_at, duration_ms, status, section_status, payload, payload_bytes, payload_gzip_bytes, sha256)
   VALUES (1, 'windows', '1.0.0', '1.0', ?, ?, 1, 'ok', ?, ?, 1, 1, 'x')`,
).run(quando, quando, JSON.stringify({ guests }), payload);
const comprimi = (guests: object[], quando: string) => gzipSync(JSON.stringify({ collected_at: quando, identity: { data: { firmware: "10.0.20348" } }, guests: { status: "ok", data: guests } }));
const vm = (n: number, name: string) => ({ id: `0000000${n}-0000-0000-0000-000000000000`, name, power_state: "running", platform: "hyper-v" });

test("Hyper-V dallo snapshot, ESXi senza credenziale fra i non letti, «Abbina» vince e si toglie", () => {
  const db = banco();
  snapshot(db, comprimi([vm(1, "TERMINAL"), vm(2, "LICENZE")], "2026-12-16T10:00:00.000Z"), "2026-12-16T10:00:00.000Z");
  // Una lettura dopo, in cui Hyper-V non ha risposto, non cancella le macchine.
  snapshot(db, comprimi([], "2026-12-16T11:00:00.000Z"), "2026-12-16T11:00:00.000Z", "error");
  let p = leggiMacchine(db);
  assert.deepEqual(p.macchine.map((m) => [m.nome, m.hostId, m.motivo]), [["TERMINAL", 2, null], ["LICENZE", null, "da-abbinare"]]);
  assert.equal(p.gruppi[0].nodi[0].hostId, 1);
  assert.deepEqual(p.nonLetti.map((h) => [h.nome, h.senzaCredenziale]), [["esxi-magazzino", true]]);

  const chiave = p.macchine[1].chiave;
  assert.equal(abbinaAMano(db, chiave, 999), false);
  assert.equal(abbinaAMano(db, chiave, 3), true);
  p = leggiMacchine(db);
  assert.deepEqual([p.macchine.find((m) => m.nome === "LICENZE")!.hostId, p.macchine.find((m) => m.nome === "LICENZE")!.come], [3, "a mano"]);
  abbinaAMano(db, chiave, null);
  assert.equal(leggiMacchine(db).macchine.find((m) => m.nome === "LICENZE")!.hostId, null);
});

test("uno snapshot guasto si dice, non diventa «nessuna macchina»", () => {
  const db = banco();
  snapshot(db, Buffer.from("rotto"), "2026-12-16T10:00:00.000Z");
  assert.match(leggiMacchine(db).nonLetti.find((h) => h.nome === "srv-hv")?.guasto ?? "", /non si apre/);
});

test("la ricerca per l'abbinamento prende «_» e «%» alla lettera", () => {
  const db = banco();
  assert.deepEqual(cercaHost(db, "altro_").map((h) => h.id), [3]);
  assert.deepEqual(cercaHost(db, "%%"), []);
});
