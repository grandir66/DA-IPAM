/** Regola apparato → asset (08/12/2026): chi entra, chi resta fuori, il collegamento degli orfani e «non è un asset». */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { migrateAssegnatariAd } from "@/lib/db-tenant";
import { applicaRegola, misuraRegola, segnaEscluso } from "../regola-asset";

function dbProva(): Database.Database {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  db.exec(TENANT_SCHEMA_SQL);
  db.exec("ALTER TABLE network_devices ADD COLUMN host_id INTEGER REFERENCES hosts(id) ON DELETE SET NULL");
  migrateAssegnatariAd(db);
  db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'LAN')").run();
  const h = db.prepare("INSERT INTO hosts (id, network_id, ip, mac, hostname, classification, serial_number, last_seen) VALUES (?, 1, ?, ?, ?, ?, ?, ?)");
  const adesso = (db.prepare("SELECT datetime('now') AS t").get() as { t: string }).t;
  h.run(1, "10.0.0.1", "aa:bb:cc:00:00:01", "pc-uno", "workstation", null, adesso);
  h.run(2, "10.0.0.2", "aa:bb:cc:00:00:02", "vm-due", "vm", null, adesso);
  h.run(3, "10.0.0.3", "aa:bb:cc:00:00:03", "tel-tre", "smartphone", null, adesso);
  h.run(4, "10.0.0.4", "aa:bb:cc:00:00:04", "srv-vecchio", "server", null, "2020-01-01 00:00:00");
  h.run(5, "10.0.0.5", "aa:bb:cc:00:00:05", "stampa", "stampante", "SN12345", adesso);
  h.run(6, "10.0.0.6", "aa:bb:cc:00:00:06", "nas", "nas", null, adesso);
  return db;
}

test("misura: solo hardware visto di recente, niente VM né telefoni", () => {
  const db = dbProva();
  const m = misuraRegola(db);
  assert.deepEqual(m.host.map((x) => x.hostId).sort(), [1, 5, 6]);
  assert.equal(m.collegamenti.length, 0);
  // La prova a vuoto non scrive.
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM inventory_assets").get() as { n: number }).n, 0);
});

test("asset orfano: si collega per MAC e l'host non ne riceve un secondo", () => {
  const db = dbProva();
  db.prepare("INSERT INTO inventory_assets (asset_id, hostname, categoria, mac_address) VALUES ('x', 'Stampante ufficio', 'Stampante', 'AA-BB-CC-00-00-05')").run();
  const m = misuraRegola(db);
  assert.deepEqual(m.collegamenti.map((c) => [c.hostId, c.via]), [[5, "mac"]]);
  assert.deepEqual(m.host.map((x) => x.hostId).sort(), [1, 6]);
  const e = applicaRegola(db, null);
  assert.deepEqual(e, { creatiHost: 2, creatiApparati: 0, collegati: 1 });
  // Al secondo giro non c'è più niente da fare.
  const m2 = misuraRegola(db);
  assert.equal(m2.host.length + m2.collegamenti.length, 0);
});

test("asset tolto a mano: resta tolto", () => {
  const db = dbProva();
  applicaRegola(db, 1);
  const a = db.prepare("SELECT id, host_id, network_device_id FROM inventory_assets WHERE host_id = 6").get() as { id: number; host_id: number; network_device_id: number | null };
  segnaEscluso(db, a);
  db.prepare("DELETE FROM inventory_assets WHERE id = ?").run(a.id);
  assert.equal(misuraRegola(db).host.length, 0);
});

test("un valore solo: il seriale va dall'host all'asset e ritorno, la persona dall'asset toglie la scelta a mano", async () => {
  const { daAsset, serialeDaHost } = await import("../un-valore");
  const db = dbProva();
  applicaRegola(db, null);
  serialeDaHost(db, 1, "ABC123");
  const a = db.prepare("SELECT id, host_id, network_device_id, serial_number, location_id, asset_assignee_id FROM inventory_assets WHERE host_id = 1").get() as {
    id: number; host_id: number; network_device_id: null; serial_number: string; location_id: null; asset_assignee_id: number | null;
  };
  assert.equal(a.serial_number, "ABC123");
  db.prepare("UPDATE hosts SET utente_abituale_modo = 'condiviso' WHERE id = 1").run();
  daAsset(db, a, { ...a, serial_number: "XYZ9", asset_assignee_id: 7 }, "prova");
  const h = db.prepare("SELECT serial_number, utente_abituale_modo FROM hosts WHERE id = 1").get() as { serial_number: string; utente_abituale_modo: string | null };
  assert.deepEqual(h, { serial_number: "XYZ9", utente_abituale_modo: null });
});
