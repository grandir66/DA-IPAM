/**
 * `hosts` si ricostruisce dalla definizione dello schema (IPAM-04, revisione di fine anno 2026).
 *
 * Incidente: la ricostruzione scritta a giugno per aggiungere Android a `os_family` ricreava la tabella coi soli nomi e tipi.
 * Via i valori predefiniti, il CHECK e la cancellazione a cascata. E da quando `vuln_findings_attuali` legge `hosts` (ottobre)
 * si fermava fra il DROP e il RENAME: il database non si apriva, e alla seconda apertura l'elenco degli host era vuoto.
 */
import { TEST_DATA_DIR } from "./support/data-dir-isolata";

import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { closeAllTenantDbs, getTenantDb } from "@/lib/db-tenant";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";

after(() => {
  closeAllTenantDbs();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

const SENZA_ANDROID = TENANT_SCHEMA_SQL.replace(/\n\s+WHEN LOWER\(os_info\) LIKE '%android%' THEN 'Android'/, "");
const file = (t: string): string => path.join(TEST_DATA_DIR, "tenants", `${t}.db`);

function prepara(t: string, sql: string): Database.Database {
  fs.mkdirSync(path.dirname(file(t)), { recursive: true });
  const db = new Database(file(t));
  db.exec(sql);
  db.exec(`INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'A'), (2, '10.0.1.0/24', 'B');
    INSERT INTO hosts (id, network_id, ip, hostname, os_info, known_host) VALUES (7, 1, '10.0.0.5', 'PC-1', 'Windows 11', 1), (9, 2, '10.0.1.5', 'TEL', 'Android 15', 0);
    INSERT INTO scan_history (host_id, network_id, scan_type, status) VALUES (7, 1, 'ping', 'online');`);
  return db;
}

/** La tabella come la lasciava la ricostruzione di prima. */
function rovina(db: Database.Database, nome: string): void {
  const colonne = (db.prepare("PRAGMA table_info(hosts)").all() as Array<{ name: string; type: string; notnull: number; pk: number }>);
  const def = colonne.map((c) => (c.pk ? "id INTEGER PRIMARY KEY AUTOINCREMENT" : `"${c.name}" ${c.type}${c.notnull ? " NOT NULL" : ""}`)).join(", ");
  const elenco = colonne.map((c) => `"${c.name}"`).join(", ");
  db.pragma("foreign_keys = OFF");
  db.pragma("legacy_alter_table = ON");
  db.exec(`CREATE TABLE hosts__os_fix (${def}, UNIQUE(network_id, ip)); INSERT INTO hosts__os_fix (${elenco}) SELECT ${elenco} FROM hosts; DROP TABLE hosts`);
  if (nome !== "hosts__os_fix") db.exec(`ALTER TABLE hosts__os_fix RENAME TO ${nome}`);
}

function sana(db: Database.Database): void {
  assert.deepEqual(db.prepare("SELECT id, hostname, os_family, known_host FROM hosts ORDER BY id").all(), [
    { id: 7, hostname: "PC-1", os_family: "Windows", known_host: 1 },
    { id: 9, hostname: "TEL", os_family: "Android", known_host: 0 },
  ]);
  assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  assert.throws(() => db.prepare("UPDATE hosts SET status = 'forse' WHERE id = 7").run(), /CHECK/);
  const id = db.prepare("INSERT INTO hosts (network_id, ip) VALUES (2, '10.0.1.6')").run().lastInsertRowid;
  assert.ok(Number(id) > 9, "la numerazione continua: un id riusato erediterebbe la storia di un altro host");
  const nuovo = db.prepare("SELECT known_host, host_source, ip_assignment, status, created_at, updated_at FROM hosts WHERE id = ?").get(id) as Record<string, unknown>;
  assert.deepEqual([nuovo.known_host, nuovo.host_source, nuovo.ip_assignment, nuovo.status], [0, "scan", "unknown", "unknown"]);
  assert.ok(nuovo.created_at && nuovo.updated_at);
  assert.equal(db.prepare("SELECT COUNT(*) FROM scan_history WHERE host_id = 7").pluck().get(), 1);
  db.prepare("DELETE FROM networks WHERE id = 1").run();
  assert.equal(db.prepare("SELECT COUNT(*) FROM hosts WHERE network_id = 1").pluck().get(), 0, "eliminata la rete, via i suoi host");
  assert.equal(db.prepare("SELECT COUNT(*) FROM vuln_findings_attuali").pluck().get(), 0, "la vista c'è ancora");
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_hosts_network_ip'").get());
  assert.deepEqual(db.pragma("integrity_check"), [{ integrity_check: "ok" }]);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
}

test("un database di prima di Android si apre, con host, storia e definizione intera", () => {
  prepara("TESTHOSTSVECCHIO", SENZA_ANDROID).close();
  sana(getTenantDb("TESTHOSTSVECCHIO"));
});

test("un database già passato dalla ricostruzione di prima si ripara", () => {
  const db = prepara("TESTHOSTSROVINATO", TENANT_SCHEMA_SQL);
  rovina(db, "hosts");
  db.exec("UPDATE hosts SET created_at = NULL, updated_at = NULL, first_seen = '2026-04-27 14:13:05', host_source = NULL, ip_assignment = NULL WHERE id = 9");
  db.exec("INSERT INTO hosts (id, network_id, ip, created_at) VALUES (8, 3, '10.0.2.5', NULL)");
  db.close();
  const d = getTenantDb("TESTHOSTSROVINATO");
  assert.deepEqual(d.prepare("SELECT host_source, ip_assignment, created_at FROM hosts WHERE id = 9").get(), { host_source: "scan", ip_assignment: "unknown", created_at: "2026-04-27 14:13:05" });
  assert.deepEqual(d.prepare("SELECT created_at FROM hosts WHERE id = 8").all(), [{ created_at: null }], "l'host di una rete eliminata resta, e una data che non si sa non diventa oggi");
  d.prepare("DELETE FROM hosts WHERE id = 8").run();
  sana(d);
});

test("le righe lasciate in hosts__os_fix da un aggiornamento interrotto tornano in hosts", () => {
  const db = prepara("TESTHOSTSINTERROTTO", TENANT_SCHEMA_SQL);
  rovina(db, "hosts__os_fix");
  db.close();
  const d = getTenantDb("TESTHOSTSINTERROTTO");
  assert.equal(d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'hosts__os_fix'").get(), undefined);
  sana(d);
});

test("se hosts si è già riempita di nuovo non si mescola niente", () => {
  const db = prepara("TESTHOSTSRIEMPITO", TENANT_SCHEMA_SQL);
  rovina(db, "hosts__os_fix");
  db.exec(TENANT_SCHEMA_SQL);
  db.exec("INSERT INTO hosts (network_id, ip, hostname) VALUES (1, '10.0.0.99', 'NUOVO')");
  db.close();
  const d = getTenantDb("TESTHOSTSRIEMPITO");
  assert.deepEqual(d.prepare("SELECT hostname FROM hosts").pluck().all(), ["NUOVO"]);
  assert.equal(d.prepare("SELECT COUNT(*) FROM hosts__os_fix").pluck().get(), 2);
});

test("un database sano non si tocca", () => {
  getTenantDb("TESTHOSTSSANO");
  closeAllTenantDbs();
  const leggi = (): unknown => {
    const db = new Database(file("TESTHOSTSSANO"), { readonly: true });
    try { return db.prepare("SELECT rootpage, sql FROM sqlite_master WHERE name = 'hosts'").get(); } finally { db.close(); }
  };
  const prima = leggi();
  getTenantDb("TESTHOSTSSANO");
  closeAllTenantDbs();
  assert.deepEqual(leggi(), prima);
});
