/** Un asset resta tale quando la macchina cambia indirizzo o MAC. Run: node --import tsx --test src/lib/hosts/__tests__/asset-unico.test.ts */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, getTenantDb, setPuliziaHostSchedule, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { giroAsset, unisciAssetDoppi } from "@/lib/hosts/asset-unico";

const T = "ASSETUNICO1612";
after(() => { try { closeTenantDb(T); deleteTenantDatabase(T); } catch { /* già tolto */ } closeHubDb(); });

test("ciò che è della macchina passa alla riga di adesso e la vecchia va in archivio; server e nomi diversi restano", () => {
  const db = getTenantDb(T);
  for (const n of [1, 2]) db.prepare("INSERT INTO networks (id, cidr, name) VALUES (?, ?, ?)").run(n, `10.0.${n}.0/24`, `rete ${n}`);
  const ins = db.prepare("INSERT INTO hosts (id, network_id, ip, mac, hostname, custom_name, classification, status, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const VIVA = "2026-12-16 10:00:00", PRIMA = "2026-12-01 10:00:00", POCO_FA = "2026-12-16 04:00:00";
  // Portatile con MAC privato diverso per rete, stesso nome: si sposta.
  ins.run(1, 1, "10.0.1.10", "2A:00:00:00:00:01", "Air-di-Anna", "Portatile Anna", "notebook", "offline", PRIMA);
  ins.run(2, 2, "10.0.2.10", "2A:00:00:00:00:02", "Air-di-Anna", null, "notebook", "online", VIVA);
  // Stesso MAC vero, altra rete, visto poche ore fa: cavo e Wi-Fi nello stesso giorno, non si tocca.
  ins.run(3, 1, "10.0.1.20", "3C:00:00:00:00:03", "pc-bruno", null, "workstation", "offline", POCO_FA);
  ins.run(4, 2, "10.0.2.20", "3C:00:00:00:00:03", "pc-bruno", null, "workstation", "online", VIVA);
  // Un server con un'interfaccia spenta: due indirizzi insieme, non uno dopo l'altro.
  ins.run(5, 1, "10.0.1.30", "3C:00:00:00:00:05", "srv-dati", null, "server", "offline", PRIMA);
  ins.run(6, 2, "10.0.2.30", "3C:00:00:00:00:05", "srv-dati", null, "server", "online", VIVA);
  db.prepare("INSERT INTO inventory_assets (id, asset_tag, host_id, ip_address) VALUES (1, 'A-1', 1, '10.0.1.10')").run();
  db.prepare("INSERT INTO inventory_assets (id, host_id, hostname, modello, last_sync_source) VALUES (2, 2, 'Air-di-Anna', 'Mac1,1', 'regola_apparati')").run();
  db.prepare("INSERT INTO host_accessi_utente (host_id, account, fonte, giorno, conteggio, ultimo) VALUES (1, 'anna', 'winrm', '2026-12-01', 3, ?)").run(PRIMA);

  withTenant(T, () => {
    assert.equal(giroAsset(), null, "con la pulizia spenta non si tocca niente");
    setPuliziaHostSchedule(true);
    const g = giroAsset();
    assert.deepEqual(g?.passati.map((p) => [p.da, p.a]), [[1, 2]]);
    assert.deepEqual(giroAsset()?.passati, [], "il giro dopo non trova altro");
    // La stessa riga rifatta da una vecchia osservazione torna in archivio; con il nome generato dal DHCP, anche.
    ins.run(7, 1, "10.0.1.10", "2A:00:00:00:00:01", "MAC-000001", null, "unknown", "unknown", PRIMA);
    const copia = giroAsset();
    assert.deepEqual([copia?.passati.length, copia?.copie], [0, 1]);
  });
  assert.deepEqual(db.prepare("SELECT id FROM hosts ORDER BY id").pluck().all(), [2, 3, 4, 5, 6]);
  assert.deepEqual(db.prepare("SELECT host_id, ip_address FROM inventory_assets WHERE id = 1").get(), { host_id: 2, ip_address: "10.0.2.10" });
  assert.deepEqual(db.prepare("SELECT id FROM inventory_assets").pluck().all(), [1], "la scheda automatica doppia si unisce a quella compilata");
  assert.equal(db.prepare("SELECT json_extract(old_value, '$.modello') FROM inventory_audit_log WHERE asset_id = 1 AND field_name = 'unione'").pluck().get(), "Mac1,1");
  // Due schede compilate dello stesso PC, stesso assegnatario: una. Con un'etichetta diversa restano due.
  db.prepare("UPDATE inventory_assets SET hostname = 'Air-di-Anna' WHERE id = 1").run();
  db.prepare("INSERT INTO inventory_assets (id, host_id, hostname, marca, note_tecniche) VALUES (3, 2, 'air-di-anna', 'Apple', 'riparato')").run();
  db.prepare("INSERT INTO inventory_assets (id, host_id, hostname, asset_tag) VALUES (4, 2, 'Air-di-Anna', 'A-9')").run();
  unisciAssetDoppi(db);
  assert.deepEqual(db.prepare("SELECT id, marca, note_tecniche AS note FROM inventory_assets ORDER BY id").all(), [{ id: 1, marca: "Apple", note: "riparato" }, { id: 4, marca: null, note: null }]);
  assert.equal(db.prepare("SELECT custom_name FROM hosts WHERE id = 2").pluck().get(), "Portatile Anna");
  assert.equal(db.prepare("SELECT host_id FROM host_accessi_utente").pluck().get(), 2);
  const a = db.prepare("SELECT motivo, dettaglio, json_extract(istantanea, '$.host.custom_name') AS nome FROM hosts_archivio ORDER BY id").get();
  assert.deepEqual(a, { motivo: "cambio_ip", dettaglio: "stessa macchina (stesso nome), ora 10.0.2.10", nome: "Portatile Anna" });
});
