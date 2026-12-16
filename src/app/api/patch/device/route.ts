/**
 * GET /api/patch/device
 *
 * Lista host Windows con software inventory popolato, arricchita con counter
 * CVE per severity, conteggio software installati, stato WinRM e ultimo probe.
 *
 * Filtro implicito: solo host Windows con almeno uno `software_scans` ok
 * (host_id diretto o device_id mappato via IP→hosts), perché solo per quegli
 * host il modulo Patch può ragionare su un fix concreto.
 *
 * Query params:
 *   - limit  (default 50, max 200)
 *   - offset (default 0)
 *   - search, severity (critical|high|medium), lettura=vecchia, ordina (critiche|alte|medie|basse|lettura)
 *   - riepilogo=1 → solo le somme della testata (`riepilogoPatchDb`)
 *
 * Risposta:
 *   { items: [{ hostId, ip, hostname, customName, osInfo, osFamily,
 *               softwareCount, cveCritical, cveHigh, cveMedium, cveLow, cveTotal,
 *               winrmValidated, lastProbeStatus, lastProbeAt }], limit, offset }
 */
import { NextResponse } from "next/server";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { withTenantFromSession } from "@/lib/api-tenant";
import { isAuthError } from "@/lib/api-auth";
import { patchModuleGuard } from "@/lib/patch/route-guard";
import { maybeRunLazyMatch } from "@/lib/patch/matcher";
import { hostConCredenzialeWinrmDb } from "@/lib/patch/credentials";
import { riepilogoPatchDb, SQL_HOST_CON_INVENTARIO, SQL_LETTURA_PROGRAMMI, SQL_LETTURA_VECCHIA } from "@/lib/patch/riepilogo";

/** Gli ordini che la pagina può chiedere (intestazioni delle colonne): mai testo libero nella query. */
const ORDINI: Record<string, string> = {
  critiche: "cve_critical DESC, cve_high DESC",
  alte: "cve_high DESC, cve_critical DESC",
  medie: "cve_medium DESC, cve_critical DESC",
  basse: "cve_low DESC, cve_critical DESC",
  lettura: "letto_il ASC",
};

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

interface DeviceListRow {
  host_id: number;
  ip: string | null;
  hostname: string | null;
  custom_name: string | null;
  os_info: string | null;
  os_family: string | null;
  software_count: number;
  cve_critical: number;
  cve_high: number;
  cve_medium: number;
  cve_low: number;
  cve_total: number;
  last_probe_status: string | null;
  last_probe_at: string | null;
  letto_il: string | null;
}

export async function GET(request: Request) {
  return withTenantFromSession(async () => {
    const guard = await patchModuleGuard();
    if (isAuthError(guard)) return guard;

    const { searchParams } = new URL(request.url);
    const rawLimit = Number(searchParams.get("limit") ?? 50);
    const limit = Math.min(
      Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50,
      200
    );
    const rawOffset = Number(searchParams.get("offset") ?? 0);
    const offset =
      Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    // Ricerca e soglia di gravità: prima le applicava il browser alla sola pagina
    // caricata, e un host a pagina 2 "non esisteva" (UI-4, analisi 2026-10-12).
    const search = (searchParams.get("search") ?? "").trim().toLowerCase();
    const rawSeverity = searchParams.get("severity") ?? "all";
    const severity = ["critical", "high", "medium"].includes(rawSeverity) ? rawSeverity : "all";

    // «Quali» del riquadro in testata: solo i computer con l'elenco dei programmi letto da troppo.
    const soloVecchi = searchParams.get("lettura") === "vecchia";
    const ordine = ORDINI[searchParams.get("ordina") ?? ""] ?? ORDINI.critiche;

    const tenantCode = getCurrentTenantCode();
    if (!tenantCode) {
      return NextResponse.json(
        { error: "Tenant context non disponibile" },
        { status: 500 }
      );
    }
    const db = getTenantDb(tenantCode);
    // Lazy match: se ci sono software_inventory nuovi senza meta, esegue
    // runFullSyncMatch ora (throttle 60s). Sync, ~50ms.
    maybeRunLazyMatch(db, tenantCode);

    // Le somme della testata: una richiesta a parte, senza l'elenco.
    if (searchParams.get("riepilogo") === "1") {
      try {
        return NextResponse.json(riepilogoPatchDb(db, hostConCredenzialeWinrmDb(db, { soloVerificate: true })), { headers: NO_CACHE_HEADERS });
      } catch (error) {
        console.error("[patch/device GET] errore riepilogo:", error);
        return NextResponse.json({ error: "Errore nel calcolo del riepilogo" }, { status: 500 });
      }
    }

    try {
      // host_with_inventory: host (Windows) con almeno una fonte di inventory:
      //   (a) scan locale diretto su host_id
      //   (b) scan locale su network_device mappato a host via IP
      //   (c) inventory raccolto da Wazuh agent linkato al host
      // host_cve_counts: aggregato per severity da UNION wazuh_vuln+vuln_findings.
      // software_count: SUM dei count per host (3 fonti).
      // WinRM disponibile: hostConCredenzialeWinrmDb, la regola del loader delle patch.
      // last_probe: status/started_at dell'ultima patch_operations action='probe'.
      const sql = `
        WITH host_with_inventory AS (${SQL_HOST_CON_INVENTARIO}),
        lettura AS (${SQL_LETTURA_PROGRAMMI}),
        host_cve_counts AS (
          SELECT cu.host_id,
            SUM(CASE WHEN LOWER(cu.severity)='critical' THEN 1 ELSE 0 END) AS cve_critical,
            SUM(CASE WHEN LOWER(cu.severity)='high'     THEN 1 ELSE 0 END) AS cve_high,
            SUM(CASE WHEN LOWER(cu.severity)='medium'   THEN 1 ELSE 0 END) AS cve_medium,
            SUM(CASE WHEN LOWER(cu.severity)='low'      THEN 1 ELSE 0 END) AS cve_low,
            COUNT(DISTINCT cu.cve_id) AS cve_total
          FROM (
            SELECT wv.cve AS cve_id, wv.severity AS severity, wa.host_id AS host_id
              FROM wazuh_vuln wv
              INNER JOIN wazuh_agent wa ON wa.agent_id = wv.agent_id
              INNER JOIN hosts h ON h.id = wa.host_id
             WHERE wa.host_id IS NOT NULL
               AND LOWER(h.os_family) = 'windows'
            UNION ALL
            SELECT vf.cve_id AS cve_id, vf.severity AS severity, vf.host_id AS host_id
              FROM vuln_findings_attuali vf
              INNER JOIN hosts h ON h.id = vf.host_id
             WHERE vf.cve_id IS NOT NULL
               AND vf.host_id IS NOT NULL
               AND LOWER(h.os_family) = 'windows'
          ) cu
          GROUP BY cu.host_id
        ),
        software_count AS (
          SELECT host_id, SUM(cnt) AS software_count
            FROM (
              SELECT ss.host_id AS host_id, COUNT(si.id) AS cnt
                FROM software_scans ss
                INNER JOIN software_inventory si ON si.scan_id = ss.id
               WHERE ss.status = 'ok' AND ss.host_id IS NOT NULL
               GROUP BY ss.host_id
              UNION ALL
              SELECT h.id AS host_id, COUNT(si.id) AS cnt
                FROM software_scans ss
                INNER JOIN software_inventory si ON si.scan_id = ss.id
                INNER JOIN network_devices nd ON nd.id = ss.device_id
                INNER JOIN hosts h ON h.ip = nd.host
               WHERE ss.status = 'ok' AND ss.device_id IS NOT NULL
               GROUP BY h.id
              UNION ALL
              SELECT wa.host_id AS host_id, COUNT(ws.id) AS cnt
                FROM wazuh_software ws
                INNER JOIN wazuh_agent wa ON wa.agent_id = ws.agent_id
               WHERE wa.host_id IS NOT NULL
               GROUP BY wa.host_id
            )
           GROUP BY host_id
        ),
        last_probe AS (
          SELECT po.host_id, po.status AS last_probe_status, po.started_at AS last_probe_at
            FROM patch_operations po
           INNER JOIN (
             SELECT host_id, MAX(id) AS max_id
               FROM patch_operations
              WHERE action = 'probe'
              GROUP BY host_id
           ) latest ON latest.host_id = po.host_id AND latest.max_id = po.id
        )
        SELECT
          h.id                                  AS host_id,
          h.ip                                  AS ip,
          h.hostname                            AS hostname,
          h.custom_name                         AS custom_name,
          h.os_info                             AS os_info,
          h.os_family                           AS os_family,
          COALESCE(sc.software_count, 0)        AS software_count,
          COALESCE(hcc.cve_critical, 0)         AS cve_critical,
          COALESCE(hcc.cve_high, 0)             AS cve_high,
          COALESCE(hcc.cve_medium, 0)           AS cve_medium,
          COALESCE(hcc.cve_low, 0)              AS cve_low,
          COALESCE(hcc.cve_total, 0)            AS cve_total,
          lp.last_probe_status                  AS last_probe_status,
          lp.last_probe_at                      AS last_probe_at,
          l.letto_il                            AS letto_il
        FROM host_with_inventory hwi
        INNER JOIN hosts h ON h.id = hwi.host_id
        LEFT JOIN host_cve_counts hcc ON hcc.host_id = h.id
        LEFT JOIN software_count sc ON sc.host_id = h.id
        LEFT JOIN last_probe lp ON lp.host_id = h.id
        LEFT JOIN lettura l ON l.host_id = h.id
        WHERE LOWER(h.os_family) = 'windows'
          AND (? = '' OR LOWER(COALESCE(h.hostname, '') || ' ' || COALESCE(h.custom_name, '') || ' '
                 || COALESCE(h.ip, '') || ' ' || COALESCE(h.os_info, '')) LIKE ?)
          AND (? = 'all'
               OR (? = 'critical' AND COALESCE(hcc.cve_critical, 0) > 0)
               OR (? = 'high' AND COALESCE(hcc.cve_critical, 0) + COALESCE(hcc.cve_high, 0) > 0)
               OR (? = 'medium' AND COALESCE(hcc.cve_critical, 0) + COALESCE(hcc.cve_high, 0)
                                    + COALESCE(hcc.cve_medium, 0) > 0))
          ${soloVecchi ? `AND ${SQL_LETTURA_VECCHIA}` : ""}
        ORDER BY ${ordine}, h.hostname ASC, h.id ASC
        LIMIT ? OFFSET ?
      `;

      const like = `%${search}%`;
      const rows = db
        .prepare(sql)
        .all(search, like, severity, severity, severity, severity, limit, offset) as DeviceListRow[];

      const conWinrm = hostConCredenzialeWinrmDb(db, { soloVerificate: true });
      const items = rows.map((r) => ({
        hostId: r.host_id,
        ip: r.ip,
        hostname: r.hostname,
        customName: r.custom_name,
        osInfo: r.os_info,
        osFamily: r.os_family,
        softwareCount: r.software_count,
        cveCritical: r.cve_critical,
        cveHigh: r.cve_high,
        cveMedium: r.cve_medium,
        cveLow: r.cve_low,
        cveTotal: r.cve_total,
        winrmValidated: conWinrm.has(r.host_id),
        lastProbeStatus: r.last_probe_status,
        lastProbeAt: r.last_probe_at,
        programmiLettiIl: r.letto_il,
      }));

      return NextResponse.json(
        { items, limit, offset },
        { headers: NO_CACHE_HEADERS }
      );
    } catch (error) {
      console.error("[patch/device GET] errore query:", error);
      return NextResponse.json(
        { error: "Errore nel recupero della lista device" },
        { status: 500 }
      );
    }
  });
}
