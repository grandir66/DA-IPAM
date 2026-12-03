/**
 * Le somme della testata di «Aggiornamenti» (Riccardo, 01/12/2026, tavola
 * `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`): quanti computer Windows sono seguiti, in quanti IPAM
 * non entra, quanti hanno l'elenco dei programmi letto da troppo tempo, quante operazioni sono fallite negli ultimi
 * sette giorni. Solo letture.
 *
 * «Elenco programmi letto» è la data dell'inventario (scansione dei programmi o agente Wazuh), cioè il dato da cui
 * escono programmi e CVE della riga. Non è la verifica di Chocolatey (`patch_operations.action = 'probe'`): quella
 * dice solo se Chocolatey c'è e cosa ha da aggiornare, e la pagina la mostra in una colonna sua.
 */
import type { Database } from "better-sqlite3";

/** Oltre quanti giorni l'elenco dei programmi è vecchio: programmi e CVE accanto valgono per allora. */
export const GIORNI_LETTURA_VECCHIA = 30;

/**
 * Le date arrivano in due forme (`2026-12-01T08:00:00.000Z` e `2026-12-01 08:00:00`): confrontate come testo, la `T`
 * vince sempre sullo spazio (regola 9 dell'ecosistema). Qui si portano tutte alla forma di `datetime('now')`.
 */
export const dataNormale = (colonna: string): string => `substr(replace(replace(${colonna}, 'T', ' '), 'Z', ''), 1, 19)`;

/** I computer Windows con un inventario dei programmi, da una delle tre fonti. Una colonna: `host_id`. */
export const SQL_HOST_CON_INVENTARIO = `
  SELECT DISTINCT ss.host_id AS host_id
    FROM software_scans ss
    INNER JOIN hosts h ON h.id = ss.host_id
   WHERE ss.status = 'ok'
     AND ss.host_id IS NOT NULL
     AND LOWER(h.os_family) = 'windows'
  UNION
  SELECT DISTINCT h.id AS host_id
    FROM software_scans ss
    INNER JOIN network_devices nd ON nd.id = ss.device_id
    INNER JOIN hosts h ON h.ip = nd.host
   WHERE ss.status = 'ok'
     AND ss.device_id IS NOT NULL
     AND LOWER(h.os_family) = 'windows'
  UNION
  SELECT DISTINCT h.id AS host_id
    FROM wazuh_software ws
    INNER JOIN wazuh_agent wa ON wa.agent_id = ws.agent_id
    INNER JOIN hosts h ON h.id = wa.host_id
   WHERE wa.host_id IS NOT NULL
     AND LOWER(h.os_family) = 'windows'
`;

/** Quando è stato letto l'ultima volta l'elenco dei programmi di ogni computer: `host_id`, `letto_il` (forma normale). */
export const SQL_LETTURA_PROGRAMMI = `
  SELECT host_id, MAX(letto_il) AS letto_il
    FROM (
      SELECT ss.host_id AS host_id, MAX(${dataNormale("COALESCE(ss.finished_at, ss.started_at)")}) AS letto_il
        FROM software_scans ss
       WHERE ss.status = 'ok' AND ss.host_id IS NOT NULL
       GROUP BY ss.host_id
      UNION ALL
      SELECT h.id AS host_id, MAX(${dataNormale("COALESCE(ss.finished_at, ss.started_at)")}) AS letto_il
        FROM software_scans ss
        INNER JOIN network_devices nd ON nd.id = ss.device_id
        INNER JOIN hosts h ON h.ip = nd.host
       WHERE ss.status = 'ok' AND ss.device_id IS NOT NULL
       GROUP BY h.id
      UNION ALL
      SELECT wa.host_id AS host_id, MAX(${dataNormale("ws.synced_at")}) AS letto_il
        FROM wazuh_software ws
        INNER JOIN wazuh_agent wa ON wa.agent_id = ws.agent_id
       WHERE wa.host_id IS NOT NULL
       GROUP BY wa.host_id
    )
   GROUP BY host_id
`;

/** La condizione «letto da troppo, o mai»: vale su una riga che ha `letto_il`. */
export const SQL_LETTURA_VECCHIA = `(l.letto_il IS NULL OR l.letto_il < datetime('now', '-${GIORNI_LETTURA_VECCHIA} days'))`;

export interface RiepilogoPatch {
  /** Computer Windows seguiti (con un inventario dei programmi). */
  computer: number;
  /** Fra quelli, in quanti IPAM non entra con l'accesso Windows. */
  senzaAccesso: number;
  /** Fra quelli, quanti hanno l'elenco dei programmi letto da più di `GIORNI_LETTURA_VECCHIA` giorni. */
  lettiDaTroppo: number;
  /** Operazioni partite negli ultimi sette giorni, e quante sono fallite. */
  operazioni7g: number;
  fallite7g: number;
}

/** `conAccesso`: i computer in cui IPAM entra (`hostConCredenzialeWinrmDb`), passati da chi chiama per non rifare la regola. */
export function riepilogoPatchDb(db: Database, conAccesso: ReadonlySet<number>): RiepilogoPatch {
  const righe = db
    .prepare(
      `WITH host_with_inventory AS (${SQL_HOST_CON_INVENTARIO}),
            lettura AS (${SQL_LETTURA_PROGRAMMI})
       SELECT hwi.host_id AS host_id, ${SQL_LETTURA_VECCHIA} AS vecchio
         FROM host_with_inventory hwi
         LEFT JOIN lettura l ON l.host_id = hwi.host_id`,
    )
    .all() as Array<{ host_id: number; vecchio: number }>;
  const op = db
    .prepare(
      `SELECT COUNT(*) AS tutte, COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS fallite
         FROM patch_operations
        WHERE started_at IS NOT NULL
          AND ${dataNormale("started_at")} >= datetime('now', '-7 days')`,
    )
    .get() as { tutte: number; fallite: number };
  return {
    computer: righe.length,
    senzaAccesso: righe.filter((r) => !conAccesso.has(r.host_id)).length,
    lettiDaTroppo: righe.filter((r) => r.vecchio === 1).length,
    operazioni7g: op.tutte,
    fallite7g: op.fallite,
  };
}
