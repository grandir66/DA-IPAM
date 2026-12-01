/**
 * Le somme della testata di «Aggiornamenti». Le date dell'inventario arrivano in due forme (con la `T` e con lo
 * spazio): confrontate come testo, una lettura di un anno fa scritta con la `T` risulterebbe «recente». La prova tiene
 * ferme tutte e due le forme.
 *
 * Run: node --import tsx --test src/lib/patch/__tests__/riepilogo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { riepilogoPatchDb } from "../riepilogo";

function banco(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE hosts (id INTEGER PRIMARY KEY, ip TEXT, os_family TEXT);
    CREATE TABLE network_devices (id INTEGER PRIMARY KEY, host TEXT);
    CREATE TABLE software_scans (id INTEGER PRIMARY KEY, host_id INTEGER, device_id INTEGER, started_at TEXT, finished_at TEXT, status TEXT);
    CREATE TABLE wazuh_agent (agent_id TEXT PRIMARY KEY, host_id INTEGER);
    CREATE TABLE wazuh_software (id INTEGER PRIMARY KEY, agent_id TEXT, synced_at TEXT);
    CREATE TABLE patch_operations (id INTEGER PRIMARY KEY, host_id INTEGER, action TEXT, status TEXT, started_at TEXT);
  `);
  return db;
}

const giorniFa = (n: number): Date => new Date(Date.now() - n * 86_400_000);
const conT = (d: Date): string => d.toISOString();
const conSpazio = (d: Date): string => d.toISOString().slice(0, 19).replace("T", " ");

test("conta i computer Windows con inventario, quelli senza accesso e quelli letti da troppo", () => {
  const db = banco();
  db.exec(`INSERT INTO hosts (id, ip, os_family) VALUES (1,'192.0.2.1','windows'),(2,'192.0.2.2','Windows'),(3,'192.0.2.3','windows'),(4,'192.0.2.4','linux'),(5,'192.0.2.5','windows')`);
  const scan = db.prepare("INSERT INTO software_scans (host_id, started_at, finished_at, status) VALUES (?, ?, ?, ?)");
  scan.run(1, conT(giorniFa(2)), conSpazio(giorniFa(2)), "ok");      // letto di recente, data con lo spazio
  scan.run(2, conT(giorniFa(400)), conT(giorniFa(400)), "ok");       // letto un anno fa, data con la T
  scan.run(4, conT(giorniFa(1)), conSpazio(giorniFa(1)), "ok");      // linux: non conta
  scan.run(5, conT(giorniFa(1)), conSpazio(giorniFa(1)), "error");   // scansione fallita: non è un inventario
  db.exec("INSERT INTO wazuh_agent (agent_id, host_id) VALUES ('001', 3)");
  db.prepare("INSERT INTO wazuh_software (agent_id, synced_at) VALUES ('001', ?)").run(conSpazio(giorniFa(90)));

  const r = riepilogoPatchDb(db, new Set([1, 2]));
  assert.equal(r.computer, 3);
  assert.equal(r.senzaAccesso, 1);
  assert.equal(r.lettiDaTroppo, 2);
});

test("una lettura vecchia e una nuova dello stesso computer: vale la nuova", () => {
  const db = banco();
  db.exec("INSERT INTO hosts (id, ip, os_family) VALUES (1,'192.0.2.1','windows')");
  db.prepare("INSERT INTO software_scans (host_id, started_at, finished_at, status) VALUES (1, ?, ?, 'ok')").run(conT(giorniFa(200)), conT(giorniFa(200)));
  db.exec("INSERT INTO wazuh_agent (agent_id, host_id) VALUES ('001', 1)");
  db.prepare("INSERT INTO wazuh_software (agent_id, synced_at) VALUES ('001', ?)").run(conSpazio(giorniFa(1)));
  assert.equal(riepilogoPatchDb(db, new Set()).lettiDaTroppo, 0);
});

test("operazioni degli ultimi sette giorni: quante e quante fallite, con le date scritte con la T", () => {
  const db = banco();
  const op = db.prepare("INSERT INTO patch_operations (host_id, action, status, started_at) VALUES (1, 'bootstrap', ?, ?)");
  op.run("failed", conT(giorniFa(1)));
  op.run("success", conT(giorniFa(3)));
  op.run("failed", conT(giorniFa(30)));  // fuori dai sette giorni
  op.run("queued", null);                // mai partita
  const r = riepilogoPatchDb(db, new Set());
  assert.equal(r.operazioni7g, 2);
  assert.equal(r.fallite7g, 1);
});
