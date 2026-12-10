/**
 * Regola apparato → asset (08/12/2026, Riccardo, tavola «Apparati, asset e NIS2»: «si potrebbe aggiungere
 * automaticamente una voce all'altra se presente… ridurre anche le voci da manutenere»).
 *
 * - Ogni apparato hardware fisico ha il suo asset: PC, notebook, server, hypervisor, NAS, apparati di rete,
 *   stampanti, telecamere, VoIP. Restano fuori VM, smartphone, tablet, IoT e il non classificato.
 * - Un asset senza apparato si **collega** per MAC, poi IP, poi seriale, solo se il riscontro è unico. Dall'asset
 *   non nasce mai un host.
 * - Un asset tolto a mano resta tolto: `asset_escluso = 1` sulla riga d'host o d'apparato.
 *
 * `misuraRegola` è la prova a vuoto (conta e nomina, non scrive); `applicaRegola` scrive in una transazione.
 * Modulo puro sul database passato: la prova è `__tests__/regola-asset.test.ts`.
 */
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { canonicalizza } from "@/lib/classification/canonico";
import { gruppiApparato, legameAssetHost } from "@/lib/assegnatari/abbinamenti";
import { mapClassificationToInventoryCategoria, mapHostClassificationToInventoryCategoria } from "@/lib/db-tenant";

/** Classi canoniche che sono hardware fisico. */
export const CLASSI_HARDWARE: ReadonlySet<string> = new Set([
  "workstation", "desktop", "pc", "notebook", "laptop", "server", "linux_server", "windows_server", "hypervisor", "nas",
  "switch", "router", "firewall", "access_point", "network_controller", "load_balancer", "vpn_gateway",
  "stampante", "scanner", "multifunzione", "telecamera", "voip", "phone",
]);

/** Giorni entro cui un host deve essere stato visto per contare. */
export const GIORNI_VISTO = 30;

export function eHardware(classificazione: string | null | undefined): boolean {
  const c = (classificazione ?? "").toLowerCase().trim();
  if (!c) return false;
  return CLASSI_HARDWARE.has(canonicalizza(c).classificazione);
}

export interface HostDaCreare { hostId: number; nome: string; ip: string; classe: string }
export interface ApparatoDaCreare { deviceId: number; nome: string; ip: string }
export interface AssetDaCollegare { assetId: number; nome: string; hostId: number; via: "mac" | "ip" | "seriale" }

export interface MisuraRegola {
  host: HostDaCreare[];
  apparati: ApparatoDaCreare[];
  collegamenti: AssetDaCollegare[];
}

const haColonna = (db: Database.Database, t: string, c: string): boolean =>
  (db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>).some((x) => x.name === c);

const macNorm = (m: string | null | undefined): string => (m ?? "").toLowerCase().replace(/[^0-9a-f]/g, "");

/** La prova a vuoto: cosa creerebbe e cosa collegherebbe, senza scrivere. */
export function misuraRegola(db: Database.Database): MisuraRegola {
  const conNdHost = haColonna(db, "network_devices", "host_id");
  const conEscluso = haColonna(db, "hosts", "asset_escluso");
  const legame = legameAssetHost(db);
  const { capo, membri } = gruppiApparato(db);

  // Host che hanno già un asset (diretto o tramite l'apparato gestito collegato).
  const conAsset = new Set((db.prepare(
    `SELECT h.id FROM hosts h WHERE EXISTS (SELECT 1 FROM inventory_assets a LEFT JOIN network_devices nd ON nd.id = a.network_device_id WHERE ${legame})`,
  ).all() as Array<{ id: number }>).map((r) => r.id));
  // Host che sono la testa di un apparato gestito: l'asset lo porta l'apparato.
  const testeApparato = conNdHost
    ? new Set((db.prepare("SELECT host_id FROM network_devices WHERE host_id IS NOT NULL").all() as Array<{ host_id: number }>).map((r) => r.host_id))
    : new Set<number>();
  const esclusi = conEscluso
    ? new Set((db.prepare("SELECT id FROM hosts WHERE asset_escluso = 1").all() as Array<{ id: number }>).map((r) => r.id))
    : new Set<number>();

  const righe = db.prepare(
    `SELECT id, ip, COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, ''), ip) AS nome, classification
     FROM hosts WHERE last_seen >= datetime('now', ?) ORDER BY id`,
  ).all(`-${GIORNI_VISTO} days`) as Array<{ id: number; ip: string; nome: string; classification: string | null }>;

  const host: HostDaCreare[] = [];
  const visti = new Set<number>();
  const perId = new Map(righe.map((x) => [x.id, x]));
  for (const r of righe) {
    const c = capo(r.id);
    if (visti.has(c)) continue;
    // Decide la riga principale del gruppo (porta nome e classe); se non è fra le viste, la prima vista.
    const principale = perId.get(c) ?? r;
    if (!eHardware(principale.classification)) continue;
    visti.add(c);
    if (membri(c).some((m) => conAsset.has(m) || testeApparato.has(m) || esclusi.has(m))) continue;
    host.push({ hostId: principale.id, nome: principale.nome, ip: principale.ip, classe: canonicalizza((principale.classification ?? "").toLowerCase()).classificazione });
  }

  const apparati = (db.prepare(
    `SELECT nd.id AS deviceId, nd.name AS nome, nd.host AS ip FROM network_devices nd
     WHERE NOT EXISTS (SELECT 1 FROM inventory_assets a WHERE a.network_device_id = nd.id)
       ${haColonna(db, "network_devices", "asset_escluso") ? "AND nd.asset_escluso = 0" : ""}
     ORDER BY nd.id`,
  ).all() as ApparatoDaCreare[]);

  // Asset senza apparato: si collegano per MAC, poi IP, poi seriale, solo a riscontro unico.
  const orfani = db.prepare(
    `SELECT id, COALESCE(NULLIF(hostname, ''), NULLIF(nome_prodotto, ''), asset_tag, '#' || id) AS nome, mac_address, ip_address, serial_number
     FROM inventory_assets WHERE host_id IS NULL AND network_device_id IS NULL AND (categoria IS NULL OR categoria != 'Licenza')`,
  ).all() as Array<{ id: number; nome: string; mac_address: string | null; ip_address: string | null; serial_number: string | null }>;
  const collegamenti: AssetDaCollegare[] = [];
  if (orfani.length > 0) {
    const tutti = db.prepare("SELECT id, ip, mac, serial_number FROM hosts").all() as Array<{ id: number; ip: string; mac: string | null; serial_number: string | null }>;
    const presi = new Set<number>();
    const unico = (ids: number[]): number | null => {
      const capi = [...new Set(ids.map(capo))];
      return capi.length === 1 ? capi[0] : null;
    };
    for (const o of orfani) {
      const mac = macNorm(o.mac_address);
      const ip = (o.ip_address ?? "").trim();
      const sn = (o.serial_number ?? "").trim().toUpperCase();
      let trovato: { id: number; via: AssetDaCollegare["via"] } | null = null;
      if (mac.length === 12) {
        const id = unico(tutti.filter((h) => macNorm(h.mac) === mac).map((h) => h.id));
        if (id !== null) trovato = { id, via: "mac" };
      }
      if (!trovato && ip) {
        const id = unico(tutti.filter((h) => h.ip === ip).map((h) => h.id));
        if (id !== null) trovato = { id, via: "ip" };
      }
      if (!trovato && sn.length >= 4) {
        const id = unico(tutti.filter((h) => (h.serial_number ?? "").trim().toUpperCase() === sn).map((h) => h.id));
        if (id !== null) trovato = { id, via: "seriale" };
      }
      if (!trovato) continue;
      // L'host che ha già un asset non ne prende un secondo; due orfani sullo stesso host: solo il primo.
      if (membri(trovato.id).some((m) => conAsset.has(m)) || presi.has(trovato.id)) continue;
      presi.add(trovato.id);
      collegamenti.push({ assetId: o.id, nome: o.nome, hostId: trovato.id, via: trovato.via });
    }
  }
  // Un host che riceve un asset orfano non ne riceve anche uno nuovo.
  const ricevono = new Set(collegamenti.map((c) => c.hostId));
  return { host: host.filter((h) => !ricevono.has(h.hostId)), apparati, collegamenti };
}

export interface EsitoRegola { creatiHost: number; creatiApparati: number; collegati: number }

/** Applica la regola: crea gli asset mancanti e collega gli orfani, in una transazione. */
export function applicaRegola(db: Database.Database, utenteId: number | null): EsitoRegola {
  const m = misuraRegola(db);
  const datiHost = db.prepare(
    "SELECT id, ip, mac, hostname, custom_name, classification, vendor, model, serial_number, os_info FROM hosts WHERE id = ?",
  );
  const datiNd = db.prepare("SELECT id, name, host, classification, device_type, vendor, model, serial_number, firmware FROM network_devices WHERE id = ?");
  const nuovo = db.prepare(
    `INSERT INTO inventory_assets (asset_id, host_id, network_device_id, hostname, nome_prodotto, categoria, marca, modello,
       serial_number, ip_address, mac_address, sistema_operativo, firmware_version, stato, last_sync_source, last_sync_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Attivo', 'regola_apparati', datetime('now'))`,
  );
  const collega = db.prepare("UPDATE inventory_assets SET host_id = ?, updated_at = datetime('now') WHERE id = ? AND host_id IS NULL AND network_device_id IS NULL");
  const audit = db.prepare("INSERT INTO inventory_audit_log (asset_id, user_id, action, field_name, new_value) VALUES (?, ?, ?, 'origine', ?)");
  const esito: EsitoRegola = { creatiHost: 0, creatiApparati: 0, collegati: 0 };

  db.transaction(() => {
    for (const h of m.host) {
      const r = datiHost.get(h.hostId) as {
        id: number; ip: string; mac: string | null; hostname: string | null; custom_name: string | null; classification: string | null;
        vendor: string | null; model: string | null; serial_number: string | null; os_info: string | null;
      } | undefined;
      if (!r) continue;
      const nome = r.custom_name || r.hostname || r.ip;
      const info = nuovo.run(randomUUID(), r.id, null, nome, r.model || r.hostname || r.ip,
        mapHostClassificationToInventoryCategoria(r.classification) ?? "Other", r.vendor, r.model, r.serial_number,
        r.ip, r.mac, r.os_info, null);
      audit.run(info.lastInsertRowid, utenteId, "create", "regola apparati: host");
      esito.creatiHost++;
    }
    for (const a of m.apparati) {
      const d = datiNd.get(a.deviceId) as {
        id: number; name: string; host: string; classification: string | null; device_type: string; vendor: string | null;
        model: string | null; serial_number: string | null; firmware: string | null;
      } | undefined;
      if (!d) continue;
      const info = nuovo.run(randomUUID(), null, d.id, d.name, d.name,
        mapClassificationToInventoryCategoria(d.classification, d.device_type, d.vendor), d.vendor, d.model, d.serial_number,
        d.host, null, null, d.firmware);
      audit.run(info.lastInsertRowid, utenteId, "create", "regola apparati: apparato gestito");
      esito.creatiApparati++;
    }
    for (const c of m.collegamenti) {
      if (collega.run(c.hostId, c.assetId).changes === 0) continue;
      audit.run(c.assetId, utenteId, "update", `collegato all'apparato per ${c.via}`);
      esito.collegati++;
    }
  })();
  return esito;
}

/** «Non è un asset»: cancellando un asset collegato, la sua riga resta fuori dalla regola. */
export function segnaEscluso(db: Database.Database, asset: { host_id: number | null; network_device_id: number | null }): void {
  if (asset.host_id !== null && haColonna(db, "hosts", "asset_escluso")) db.prepare("UPDATE hosts SET asset_escluso = 1 WHERE id = ?").run(asset.host_id);
  if (asset.network_device_id !== null && haColonna(db, "network_devices", "asset_escluso")) {
    db.prepare("UPDATE network_devices SET asset_escluso = 1 WHERE id = ?").run(asset.network_device_id);
  }
}

/** «Crea asset» fatto a mano: la riga torna dentro la regola. */
export function togliEscluso(db: Database.Database, riga: { hostId?: number | null; deviceId?: number | null }): void {
  if (riga.hostId != null && haColonna(db, "hosts", "asset_escluso")) db.prepare("UPDATE hosts SET asset_escluso = 0 WHERE id = ?").run(riga.hostId);
  if (riga.deviceId != null && haColonna(db, "network_devices", "asset_escluso")) db.prepare("UPDATE network_devices SET asset_escluso = 0 WHERE id = ?").run(riga.deviceId);
}

// ── Levetta e giro orario (Opzioni → «Asset dagli apparati», di serie spenta) ──────────────────────────────

export const CHIAVE_REGOLA_ASSET = "inventario.asset_da_apparati";
export const CHIAVE_ULTIMO_GIRO_REGOLA = "inventario.asset_da_apparati.ultimo";

const leggi = (db: Database.Database, k: string): string | null =>
  (db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null;
const scrivi = (db: Database.Database, k: string, v: string): void => {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(k, v);
};

export function regolaAssetAccesa(db: Database.Database): boolean {
  return leggi(db, CHIAVE_REGOLA_ASSET) === "1";
}

export function impostaRegolaAsset(db: Database.Database, acceso: boolean): void {
  scrivi(db, CHIAVE_REGOLA_ASSET, acceso ? "1" : "0");
}

export interface UltimoGiroRegola { il: string; ok: boolean; testo: string }

export function ultimoGiroRegola(db: Database.Database): UltimoGiroRegola | null {
  const v = leggi(db, CHIAVE_ULTIMO_GIRO_REGOLA);
  if (!v) return null;
  try {
    return JSON.parse(v) as UltimoGiroRegola;
  } catch {
    return null;
  }
}

export const testoEsito = (e: EsitoRegola): string =>
  e.creatiHost + e.creatiApparati + e.collegati === 0
    ? "niente da fare"
    : `${e.creatiHost + e.creatiApparati} asset creati, ${e.collegati} collegati`;

/** Un giro per un cliente, se la levetta è accesa: applica e scrive l'esito. Mai un'eccezione verso il chiamante. */
export function giroRegolaAsset(db: Database.Database, tenantCode: string): void {
  if (!regolaAssetAccesa(db)) return;
  let esito: UltimoGiroRegola;
  try {
    esito = { il: new Date().toISOString().replace("T", " ").slice(0, 19), ok: true, testo: testoEsito(applicaRegola(db, null)) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[inventario] ${tenantCode}: regola apparati → asset fallita:`, msg);
    esito = { il: new Date().toISOString().replace("T", " ").slice(0, 19), ok: false, testo: msg.slice(0, 200) };
  }
  try {
    scrivi(db, CHIAVE_ULTIMO_GIRO_REGOLA, JSON.stringify(esito));
  } catch (e) {
    console.error(`[inventario] ${tenantCode}: esito della regola non scritto:`, e);
  }
}
