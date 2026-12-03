/**
 * Dove le credenziali dell'archivio funzionano e dove no, per la testata della pagina Credenziali (Riccardo, 01/12/2026,
 * tavola `docs/superpowers/plans/2026-12-01-credenziali-tavola.html`): prima la pagina elencava le voci e niente diceva
 * quali entrano davvero. Sola lettura di ciò che i giri scrivono già: `host_credentials` (`validated`, `fail_count`,
 * `last_error`) e `device_credential_bindings` (`test_status`). Non prova niente e non scrive niente.
 *
 * Modulo con l'handle del DB esplicito, come `usi.ts`: non importa né `db.ts` né `db-tenant.ts`.
 */
import type Database from "better-sqlite3";

export interface EsitoVoce { funziona: number; fallita: number }
export interface OggettoSenzaAccesso { tipo: "host" | "apparato"; id: number; nome: string; ip: string | null; errore: string | null }
export interface EsitiCredenziali {
  /** Per voce dell'archivio: su quanti oggetti è entrata e su quanti l'ultima prova è fallita. */
  perVoce: Record<number, EsitoVoce>;
  /** Oggetti con almeno una credenziale assegnata, nessuna che entra e almeno una prova fallita. */
  senzaAccesso: OggettoSenzaAccesso[];
  senzaAccessoTotale: number;
}

const TETTO = 200;

export function esitiCredenzialiDb(dbh: Database.Database): EsitiCredenziali {
  const perVoce: Record<number, EsitoVoce> = {};
  const somma = (righe: Array<{ id: number; funziona: number; fallita: number }>) => {
    for (const r of righe) {
      const v = (perVoce[r.id] ??= { funziona: 0, fallita: 0 });
      v.funziona += r.funziona;
      v.fallita += r.fallita;
    }
  };
  somma(dbh.prepare(
    `SELECT credential_id AS id, COUNT(DISTINCT CASE WHEN validated = 1 THEN host_id END) AS funziona,
            COUNT(DISTINCT CASE WHEN validated = 0 AND fail_count > 0 THEN host_id END) AS fallita
     FROM host_credentials GROUP BY credential_id`,
  ).all() as Array<{ id: number; funziona: number; fallita: number }>);
  somma(dbh.prepare(
    `SELECT credential_id AS id, COUNT(DISTINCT CASE WHEN test_status = 'success' THEN device_id END) AS funziona,
            COUNT(DISTINCT CASE WHEN test_status = 'failed' THEN device_id END) AS fallita
     FROM device_credential_bindings WHERE credential_id IS NOT NULL GROUP BY credential_id`,
  ).all() as Array<{ id: number; funziona: number; fallita: number }>);

  const host = dbh.prepare(
    `SELECT 'host' AS tipo, h.id AS id, COALESCE(NULLIF(h.custom_name, ''), NULLIF(h.hostname, ''), h.ip) AS nome, h.ip AS ip,
            (SELECT hc2.last_error FROM host_credentials hc2 WHERE hc2.host_id = h.id AND hc2.last_error IS NOT NULL
             ORDER BY hc2.last_attempt_at DESC LIMIT 1) AS errore
     FROM hosts h
     WHERE EXISTS (SELECT 1 FROM host_credentials hc WHERE hc.host_id = h.id AND hc.fail_count > 0)
       AND NOT EXISTS (SELECT 1 FROM host_credentials hc WHERE hc.host_id = h.id AND hc.validated = 1)
     ORDER BY nome`,
  ).all() as OggettoSenzaAccesso[];
  const apparati = dbh.prepare(
    `SELECT 'apparato' AS tipo, d.id AS id, d.name AS nome, d.host AS ip,
            (SELECT b2.test_message FROM device_credential_bindings b2 WHERE b2.device_id = d.id AND b2.test_status = 'failed'
             ORDER BY b2.tested_at DESC LIMIT 1) AS errore
     FROM network_devices d
     WHERE EXISTS (SELECT 1 FROM device_credential_bindings b WHERE b.device_id = d.id AND b.test_status = 'failed')
       AND NOT EXISTS (SELECT 1 FROM device_credential_bindings b WHERE b.device_id = d.id AND b.test_status = 'success')
     ORDER BY d.name`,
  ).all() as OggettoSenzaAccesso[];
  const tutti = [...apparati, ...host];
  return { perVoce, senzaAccesso: tutti.slice(0, TETTO), senzaAccessoTotale: tutti.length };
}
