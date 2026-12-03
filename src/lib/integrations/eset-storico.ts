/**
 * Lo storico ESET del cliente (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E3).
 *
 * Riccardo, 01/12/2026: «registrare nel tempo per il singolo cliente». La copia dei dati di DA-Link si
 * sostituisce intera a ogni giro; lo storico invece resta, e si tiene per sempre (pochi numeri al giorno):
 *
 * - `eset_storico_giorno`: una riga per giorno (ora italiana), scritta al primo giro riuscito del giorno e
 *   aggiornata dai giri dopo dello stesso giorno. Un giorno senza giro riuscito non ha riga: il grafico
 *   mostra il buco, mai uno «zero» che non è uno zero;
 * - `eset_storico_vuln`: per ogni vulnerabilità vista dall'agente (fonte `eset`), quando è comparsa e
 *   quando è sparita. Da qui «entrate e chiuse dalla settimana scorsa» e «aperta da N giorni».
 *
 * Si chiama solo dopo una copia riuscita. Una macchina ferma, o sparita da ESET, non chiude le sue
 * vulnerabilità per la sola ragione che non arrivano più: le chiude solo una macchina che si è fatta
 * sentire senza quella vulnerabilità.
 */
import type Database from "better-sqlite3";
import { FUSO_UTENTI } from "../db-date";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS eset_storico_giorno (
  giorno TEXT PRIMARY KEY,
  macchine INTEGER NOT NULL,
  agganciate INTEGER NOT NULL,
  con_problemi INTEGER NOT NULL,
  mute INTEGER NOT NULL,
  vuln INTEGER NOT NULL,
  vuln_alte INTEGER NOT NULL,
  patch_mancanti INTEGER NOT NULL,
  patch_sicurezza INTEGER NOT NULL,
  patch_fallite INTEGER NOT NULL,
  incidenti_aperti INTEGER NOT NULL,
  rilevamenti INTEGER NOT NULL,
  siti_bloccati INTEGER NOT NULL,
  vpm INTEGER,
  aggiornato_il TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS eset_storico_vuln (
  macchina_uuid TEXT NOT NULL,
  cve TEXT NOT NULL,
  oggetto TEXT NOT NULL DEFAULT '',
  versione TEXT NOT NULL DEFAULT '',
  comparsa_il TEXT NOT NULL,
  sparita_il TEXT,
  PRIMARY KEY (macchina_uuid, cve, oggetto, versione, comparsa_il)
);
CREATE INDEX IF NOT EXISTS idx_eset_storico_vuln_aperte ON eset_storico_vuln(sparita_il);
`;

/** Giorni senza farsi sentire oltre i quali una macchina conta come «muta» (tavola, oggetto 4). */
export const GIORNI_MUTA = 7;

export function assicuraSchemaStoricoEset(db: Database.Database): void {
  db.exec(SCHEMA);
}

/** Il giorno in ora italiana, «AAAA-MM-GG». */
export function giornoItaliano(ora: Date): string {
  return ora.toLocaleDateString("sv-SE", { timeZone: FUSO_UTENTI });
}

const n = (db: Database.Database, sql: string, ...args: unknown[]): number =>
  (db.prepare(sql).get(...args) as { n: number | null }).n ?? 0;

export interface ContiStoricoEset { giorno: string; comparse: number; sparite: number }

/** Aggiorna lo storico dopo una copia riuscita. Tutto in una transazione. */
export function aggiornaStoricoEset(db: Database.Database, ora: Date): ContiStoricoEset {
  assicuraSchemaStoricoEset(db);
  const giorno = giornoItaliano(ora);
  const conti: ContiStoricoEset = { giorno, comparse: 0, sparite: 0 };
  db.transaction(() => {
    // ── storia delle vulnerabilità viste dall'agente ──
    const adesso = db.prepare(
      "SELECT v.macchina_uuid, v.cve, v.oggetto, v.versione, v.prima_vista FROM eset_vuln v WHERE v.fonte = 'eset'",
    ).all() as Array<{ macchina_uuid: string; cve: string; oggetto: string; versione: string; prima_vista: string | null }>;
    const chiave = (x: { macchina_uuid: string; cve: string; oggetto: string; versione: string }) =>
      `${x.macchina_uuid}\u0000${x.cve}\u0000${x.oggetto}\u0000${x.versione}`;
    const aperte = db.prepare(
      "SELECT macchina_uuid, cve, oggetto, versione, comparsa_il FROM eset_storico_vuln WHERE sparita_il IS NULL",
    ).all() as Array<{ macchina_uuid: string; cve: string; oggetto: string; versione: string; comparsa_il: string }>;
    const giaAperte = new Set(aperte.map(chiave));
    const ora_ = new Set(adesso.map(chiave));
    const apri = db.prepare(
      "INSERT OR IGNORE INTO eset_storico_vuln (macchina_uuid, cve, oggetto, versione, comparsa_il) VALUES (?,?,?,?,?)",
    );
    const giaChiusaDal = db.prepare(
      "SELECT 1 FROM eset_storico_vuln WHERE macchina_uuid = ? AND cve = ? AND oggetto = ? AND versione = ? AND comparsa_il = ?",
    );
    for (const v of adesso) {
      if (giaAperte.has(chiave(v))) continue;
      // Il giorno in cui ESET l'ha vista la prima volta, se lo dice; altrimenti oggi. Una vulnerabilità che torna dopo
      // essere stata chiusa riparte da oggi: ESET può ridare la stessa «prima vista» di allora.
      let dal = v.prima_vista && /^\d{4}-\d{2}-\d{2}/.test(v.prima_vista) ? giornoItaliano(new Date(v.prima_vista)) : giorno;
      if (dal > giorno || giaChiusaDal.get(v.macchina_uuid, v.cve, v.oggetto, v.versione, dal)) dal = giorno;
      conti.comparse += apri.run(v.macchina_uuid, v.cve, v.oggetto, v.versione, dal).changes;
    }
    // Si chiude solo dove la macchina c'è, non è ferma e non ha più quella vulnerabilità.
    const presenti = new Set(
      (db.prepare("SELECT uuid FROM eset_macchina WHERE COALESCE(ferma, 0) = 0").all() as Array<{ uuid: string }>).map((r) => r.uuid),
    );
    const chiudi = db.prepare(
      "UPDATE eset_storico_vuln SET sparita_il = ? WHERE macchina_uuid = ? AND cve = ? AND oggetto = ? AND versione = ? AND comparsa_il = ? AND sparita_il IS NULL",
    );
    for (const a of aperte) {
      if (ora_.has(chiave(a)) || !presenti.has(a.macchina_uuid)) continue;
      conti.sparite += chiudi.run(giorno, a.macchina_uuid, a.cve, a.oggetto, a.versione, a.comparsa_il).changes;
    }

    // ── i numeri del giorno ──
    const muta = new Date(ora.getTime() - GIORNI_MUTA * 86_400_000).toISOString();
    const vpm = db.prepare("SELECT valore FROM eset_stato WHERE chiave = 'vpm'").get() as { valore: string | null } | undefined;
    const riga = {
      macchine: n(db, "SELECT COUNT(*) AS n FROM eset_macchina"),
      agganciate: n(db, `SELECT COUNT(*) AS n FROM eset_macchina m JOIN eset_abbinamento a ON a.macchina_uuid = m.uuid
        WHERE a.host_id IS NOT NULL AND COALESCE(m.ferma, 0) = 0`),
      con_problemi: n(db, `SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 0
        AND stato_eset IS NOT NULL AND stato_eset != 'DEVICE_FUNCTIONALITY_STATUS_OK'`),
      mute: n(db, "SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 1 OR (ultimo_contatto IS NOT NULL AND ultimo_contatto < ?)", muta),
      vuln: n(db, "SELECT COUNT(*) AS n FROM eset_vuln WHERE fonte = 'eset'"),
      vuln_alte: n(db, "SELECT COUNT(*) AS n FROM eset_vuln WHERE fonte = 'eset' AND gravita IN ('SEVERITY_LEVEL_HIGH', 'SEVERITY_LEVEL_CRITICAL')"),
      patch_mancanti: n(db, "SELECT COUNT(*) AS n FROM eset_patch"),
      patch_sicurezza: n(db, "SELECT COUNT(*) AS n FROM eset_patch WHERE categoria = 'PATCH_CATEGORY_SECURITY_UPDATE'"),
      patch_fallite: n(db, "SELECT COUNT(*) AS n FROM eset_patch_fallita"),
      incidenti_aperti: n(db, "SELECT COUNT(*) AS n FROM eset_incidente WHERE stato IN ('INCIDENT_STATUS_OPEN', 'INCIDENT_STATUS_IN_PROGRESS', 'INCIDENT_STATUS_WAITING_FOR_INPUT')"),
      // I rilevamenti «del giorno»: ESET li data in UTC, il giorno qui è italiano; la differenza di un'ora o due a
      // mezzanotte si accetta (il grafico è giornaliero, non orario).
      rilevamenti: n(db, "SELECT COUNT(*) AS n FROM eset_rilevamento WHERE substr(quando, 1, 10) = ?", giorno),
      siti_bloccati: n(db, "SELECT COUNT(*) AS n FROM eset_rilevamento WHERE categoria = 'DETECTION_CATEGORY_WEB_ACCESS' AND substr(quando, 1, 10) = ?", giorno),
      vpm: vpm?.valore === "1" ? 1 : vpm?.valore === "0" ? 0 : null,
    };
    db.prepare(
      `INSERT INTO eset_storico_giorno (giorno, macchine, agganciate, con_problemi, mute, vuln, vuln_alte, patch_mancanti, patch_sicurezza,
         patch_fallite, incidenti_aperti, rilevamenti, siti_bloccati, vpm, aggiornato_il)
       VALUES (@giorno, @macchine, @agganciate, @con_problemi, @mute, @vuln, @vuln_alte, @patch_mancanti, @patch_sicurezza,
         @patch_fallite, @incidenti_aperti, @rilevamenti, @siti_bloccati, @vpm, @aggiornato_il)
       ON CONFLICT(giorno) DO UPDATE SET macchine = excluded.macchine, agganciate = excluded.agganciate, con_problemi = excluded.con_problemi,
         mute = excluded.mute, vuln = excluded.vuln, vuln_alte = excluded.vuln_alte, patch_mancanti = excluded.patch_mancanti,
         patch_sicurezza = excluded.patch_sicurezza, patch_fallite = excluded.patch_fallite, incidenti_aperti = excluded.incidenti_aperti,
         rilevamenti = excluded.rilevamenti, siti_bloccati = excluded.siti_bloccati, vpm = excluded.vpm, aggiornato_il = excluded.aggiornato_il`,
    ).run({ giorno, ...riga, aggiornato_il: ora.toISOString() });
  })();
  return conti;
}
