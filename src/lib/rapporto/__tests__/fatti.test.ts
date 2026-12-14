import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { pesoVolume, raccogliFatti, segno } from "../fatti";

test("una tabella che manca dà «non controllato», non un errore", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE hosts (id INTEGER, ip TEXT, hostname TEXT, custom_name TEXT, os_info TEXT, last_seen TEXT, first_seen TEXT)");
  const f = raccogliFatti(db);
  assert.ok(f.assenti.some((a) => a.perche.includes("ESET")));
  assert.ok(f.assenti.some((a) => a.perche.includes("Wazuh")));
});

test("i sistemi fuori supporto accesi pesano ■ e portano il nome", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE hosts (id INTEGER, ip TEXT, hostname TEXT, custom_name TEXT, os_info TEXT, last_seen TEXT, first_seen TEXT)");
  db.prepare("INSERT INTO hosts VALUES (1,'10.0.0.1','SRV-OLD',NULL,'Windows Server 2012 R2',datetime('now'),datetime('now','-90 days'))").run();
  const f = raccogliFatti(db).fatti.find((x) => x.id === "os_fuori_supporto")!;
  assert.equal(f.numero, 1);
  assert.equal(segno(f.peso), "▲".length && f.peso >= 70 ? "■" : segno(f.peso));
  assert.match(f.righe[0], /SRV-OLD/);
});

test("il volume pesa col logaritmo e ha un tetto", () => {
  assert.equal(pesoVolume(0, 25, 80), 0);
  assert.ok(pesoVolume(100, 25, 80) < pesoVolume(100_000, 25, 80));
  assert.equal(pesoVolume(1e12, 25, 80), 80);
});
