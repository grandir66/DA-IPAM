/**
 * Un valore solo per persona, ubicazione e seriale (08/12/2026, tavola «Apparati, asset e NIS2», punto 5): si scrivono
 * dalla scheda apparato o dalla scheda asset, e l'altra parte segue.
 *
 * - Seriale: `hosts.serial_number` ↔ `inventory_assets.serial_number`.
 * - Ubicazione: `inventory_assets.location_id` ↔ `network_devices.location_id` (l'apparato gestito dell'asset).
 * - Persona: vale l'assegnatario dell'asset; cambiandolo dall'asset, la scelta a mano sull'host si toglie (altrimenti
 *   la vincerebbe lei, `assegnatari/abituale.ts`). Dalla scheda apparato la scrive già `impostaUtenteAbituale`.
 */
import type Database from "better-sqlite3";

const haColonna = (db: Database.Database, t: string, c: string): boolean =>
  (db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).some((x) => x.name === c);

/** Gli asset di un host: suo diretto o dell'apparato gestito che ha l'host come testa. */
function assetDiHost(db: Database.Database, hostId: number): number[] {
  const conNd = haColonna(db, "network_devices", "host_id");
  const sql = conNd
    ? `SELECT a.id FROM inventory_assets a LEFT JOIN network_devices nd ON nd.id = a.network_device_id WHERE a.host_id = ? OR nd.host_id = ?`
    : "SELECT id FROM inventory_assets WHERE host_id = ?";
  const righe = (conNd ? db.prepare(sql).all(hostId, hostId) : db.prepare(sql).all(hostId)) as Array<{ id: number }>;
  return righe.map((r) => r.id);
}

/** Gli host di un asset: il suo e la testa del suo apparato gestito. */
function hostDiAsset(db: Database.Database, asset: { host_id: number | null; network_device_id: number | null }): number[] {
  const out = new Set<number>();
  if (asset.host_id !== null) out.add(asset.host_id);
  if (asset.network_device_id !== null && haColonna(db, "network_devices", "host_id")) {
    const r = db.prepare("SELECT host_id FROM network_devices WHERE id = ?").get(asset.network_device_id) as { host_id: number | null } | undefined;
    if (r?.host_id != null) out.add(r.host_id);
  }
  return [...out];
}

/** Seriale scritto sulla scheda apparato: lo prendono i suoi asset. */
export function serialeDaHost(db: Database.Database, hostId: number, seriale: string | null): void {
  const ids = assetDiHost(db, hostId);
  if (ids.length === 0) return;
  db.prepare("UPDATE inventory_assets SET serial_number = ?, updated_at = datetime('now') WHERE id IN (SELECT value FROM json_each(?))")
    .run(seriale, JSON.stringify(ids));
}

/** Ubicazione scritta sull'apparato gestito: la prende il suo asset. */
export function ubicazioneDaApparato(db: Database.Database, deviceId: number, locationId: number | null): void {
  db.prepare("UPDATE inventory_assets SET location_id = ?, updated_at = datetime('now') WHERE network_device_id = ?").run(locationId, deviceId);
}

type AssetCampi = { host_id: number | null; network_device_id: number | null; serial_number: string | null; location_id: number | null; asset_assignee_id: number | null };

/** Dopo il salvataggio di un asset: quello che è cambiato passa all'host e all'apparato. */
export function daAsset(db: Database.Database, prima: AssetCampi, dopo: AssetCampi, autore: string): void {
  const host = hostDiAsset(db, dopo);
  if (prima.serial_number !== dopo.serial_number) {
    for (const h of host) db.prepare("UPDATE hosts SET serial_number = ?, updated_at = datetime('now') WHERE id = ?").run(dopo.serial_number, h);
  }
  if (prima.location_id !== dopo.location_id && dopo.network_device_id !== null) {
    db.prepare("UPDATE network_devices SET location_id = ?, location_set_by = ?, location_set_at = datetime('now') WHERE id = ?")
      .run(dopo.location_id, autore, dopo.network_device_id);
  }
  if (prima.asset_assignee_id !== dopo.asset_assignee_id && haColonna(db, "hosts", "utente_abituale_modo")) {
    for (const h of host) {
      db.prepare("UPDATE hosts SET utente_abituale_modo = NULL, utente_abituale_integrazione = NULL, utente_abituale_guid = NULL WHERE id = ?").run(h);
    }
  }
}
