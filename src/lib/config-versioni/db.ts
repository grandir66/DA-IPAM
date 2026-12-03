/**
 * Versioni delle configurazioni (30/11/2026): archivio nel database del tenant.
 *
 * Tabelle additive, create alla prima chiamata (come le colonne del sensore trunk): `config_versioni` tiene una riga
 * solo quando la configurazione cambia (testo già normalizzato e mascherato, compresso); `config_letture` l'ultima
 * lettura di ogni apparato, riuscita o no, così la scheda dice «letta oggi, uguale alla versione del…».
 * Si tengono le ultime `VERSIONI_PER_APPARATO` versioni per apparato.
 */
import zlib from "zlib";
import type Database from "better-sqlite3";
import { getCurrentTenantCode, getTenantDb, getTenantSetting, setTenantSetting } from "@/lib/db-tenant";
import { confronta, riepiloga } from "./confronto";
import type { ConfigurazioneNormalizzata } from "./normalizza";

export const VERSIONI_PER_APPARATO = 100;
const IMPOSTAZIONE_AUTOMATICA = "config_versioni_automatiche";
const IMPOSTAZIONE_AVVISO = "config_versioni_avviso";

const pronti = new WeakSet<Database.Database>();

function db(): Database.Database {
  const d = getTenantDb(getCurrentTenantCode() ?? "DEFAULT");
  if (!pronti.has(d)) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS config_versioni (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id INTEGER NOT NULL,
        letta_il TEXT NOT NULL DEFAULT (datetime('now')),
        impronta TEXT NOT NULL,
        testo_gz BLOB NOT NULL,
        righe INTEGER NOT NULL,
        aggiunte INTEGER,
        tolte INTEGER,
        sezioni TEXT,
        mascherati INTEGER NOT NULL DEFAULT 0,
        origine TEXT NOT NULL,
        utente TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_config_versioni_device ON config_versioni(device_id, id);
      CREATE TABLE IF NOT EXISTS config_letture (
        device_id INTEGER PRIMARY KEY,
        letta_il TEXT NOT NULL,
        esito TEXT NOT NULL,
        errore TEXT,
        impronta TEXT
      );
    `);
    pronti.add(d);
  }
  return d;
}

export interface VersioneConfig {
  id: number;
  letta_il: string;
  impronta: string;
  righe: number;
  /** Rispetto alla versione precedente; null per la prima. */
  aggiunte: number | null;
  tolte: number | null;
  sezioni: string[];
  mascherati: number;
  origine: "manuale" | "automatica";
  utente: string | null;
}

export interface UltimaLettura {
  letta_il: string;
  esito: "nuova" | "uguale" | "errore";
  errore: string | null;
  impronta: string | null;
}

interface RigaVersione extends Omit<VersioneConfig, "sezioni"> { sezioni: string | null }

const COLONNE = "id, letta_il, impronta, righe, aggiunte, tolte, sezioni, mascherati, origine, utente";
const daRiga = (r: RigaVersione): VersioneConfig => ({ ...r, sezioni: r.sezioni ? (JSON.parse(r.sezioni) as string[]) : [] });

export function elencoVersioni(deviceId: number): VersioneConfig[] {
  const r = db().prepare(`SELECT ${COLONNE} FROM config_versioni WHERE device_id = ? ORDER BY id DESC`).all(deviceId) as RigaVersione[];
  return r.map(daRiga);
}

export function testoVersione(deviceId: number, id: number): { versione: VersioneConfig; testo: string } | null {
  const r = db().prepare(`SELECT ${COLONNE}, testo_gz FROM config_versioni WHERE device_id = ? AND id = ?`).get(deviceId, id) as (RigaVersione & { testo_gz: Buffer }) | undefined;
  if (!r) return null;
  const { testo_gz, ...resto } = r;
  return { versione: daRiga(resto), testo: zlib.gunzipSync(testo_gz).toString("utf8") };
}

export function ultimaLettura(deviceId: number): UltimaLettura | null {
  return (db().prepare("SELECT letta_il, esito, errore, impronta FROM config_letture WHERE device_id = ?").get(deviceId) as UltimaLettura | undefined) ?? null;
}

function segnaLettura(d: Database.Database, deviceId: number, esito: UltimaLettura["esito"], errore: string | null, impronta: string | null): void {
  d.prepare(`INSERT INTO config_letture (device_id, letta_il, esito, errore, impronta) VALUES (?, datetime('now'), ?, ?, ?)
    ON CONFLICT(device_id) DO UPDATE SET letta_il = excluded.letta_il, esito = excluded.esito, errore = excluded.errore,
    impronta = COALESCE(excluded.impronta, config_letture.impronta)`).run(deviceId, esito, errore, impronta);
}

/** Una lettura non riuscita: non tocca le versioni, la scheda la dice. */
export function segnaErrore(deviceId: number, errore: string): void {
  segnaLettura(db(), deviceId, "errore", errore.slice(0, 500), null);
}

/**
 * Salva la lettura: una versione nuova solo se l'impronta è diversa dall'ultima versione salvata. Poi tiene le ultime
 * `VERSIONI_PER_APPARATO` versioni dell'apparato.
 */
export function salvaLettura(deviceId: number, n: ConfigurazioneNormalizzata, origine: VersioneConfig["origine"], utente: string | null): { esito: "nuova" | "uguale"; versione: VersioneConfig } {
  const d = db();
  return d.transaction(() => {
    const ultima = d.prepare("SELECT id, impronta, testo_gz FROM config_versioni WHERE device_id = ? ORDER BY id DESC LIMIT 1").get(deviceId) as { id: number; impronta: string; testo_gz: Buffer } | undefined;
    if (ultima && ultima.impronta === n.impronta) {
      segnaLettura(d, deviceId, "uguale", null, n.impronta);
      const v = d.prepare(`SELECT ${COLONNE} FROM config_versioni WHERE id = ?`).get(ultima.id) as RigaVersione;
      return { esito: "uguale" as const, versione: daRiga(v) };
    }
    const r = ultima ? riepiloga(confronta(zlib.gunzipSync(ultima.testo_gz).toString("utf8"), n.testo)) : null;
    const info = d.prepare(`INSERT INTO config_versioni (device_id, impronta, testo_gz, righe, aggiunte, tolte, sezioni, mascherati, origine, utente)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      deviceId, n.impronta, zlib.gzipSync(Buffer.from(n.testo, "utf8"), { level: 9 }), n.righe,
      r?.aggiunte ?? null, r?.tolte ?? null, r ? JSON.stringify(r.sezioni) : null, n.mascherati, origine, utente,
    );
    d.prepare(`DELETE FROM config_versioni WHERE device_id = ? AND id NOT IN (
      SELECT id FROM config_versioni WHERE device_id = ? ORDER BY id DESC LIMIT ?)`).run(deviceId, deviceId, VERSIONI_PER_APPARATO);
    segnaLettura(d, deviceId, "nuova", null, n.impronta);
    const v = d.prepare(`SELECT ${COLONNE} FROM config_versioni WHERE id = ?`).get(info.lastInsertRowid) as RigaVersione;
    return { esito: "nuova" as const, versione: daRiga(v) };
  })();
}

/** Copie automatiche col giro della scansione automatica: spente finché un amministratore non le accende. */
export function copieAutomaticheAccese(): boolean {
  return getTenantSetting(IMPOSTAZIONE_AUTOMATICA) === "1";
}

export function impostaCopieAutomatiche(accese: boolean): void {
  setTenantSetting(IMPOSTAZIONE_AUTOMATICA, accese ? "1" : "0");
}

/** Avviso (email/webhook delle notifiche) quando una copia automatica trova la configurazione cambiata. Spento di serie. */
export function avvisoCambioAcceso(): boolean {
  return getTenantSetting(IMPOSTAZIONE_AVVISO) === "1";
}

export function impostaAvvisoCambio(acceso: boolean): void {
  setTenantSetting(IMPOSTAZIONE_AVVISO, acceso ? "1" : "0");
}
