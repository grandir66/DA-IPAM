/**
 * GET /api/vulnerabilities
 *
 * Vista globale aggregata di TUTTE le vulnerabilità del tenant (edge + Wazuh),
 * deduplicate per CVE-ID (fallback `nvt:${nvt_oid}`), ordinate per criticità.
 * Ogni riga porta gli exploit noti (KEV, Exploit-DB, EPSS; 22/10); `exploit=kev,edb` filtra,
 * `exploit_errore` dice se l'archivio dei feed non si legge.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import {
  getAggregatedVulnerabilities,
  type AggregatedVulnOpts,
  type FiltroExploit,
  type OsFamily,
} from "@/lib/db-tenant";
import { exploitPerRotte } from "@/lib/vuln/exploit-feed/archivio";

const SeverityEnum = z.enum(["Critical", "High", "Medium", "Low"]);
const OsFamilyEnum = z.enum(["Windows", "Linux", "Apple", "Unknown"]);
const ExploitEnum = z.enum(["kev", "edb"]);

const QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  severity: z.string().optional(),
  sources: z.string().optional(),
  os: z.string().optional(),
  search: z.string().max(200).optional(),
  hasCve: z.enum(["true", "false"]).optional(),
  exploit: z.string().optional(),
  sortBy: z
    .enum(["severity", "cvss", "host_count", "latest_scanned_at", "cve_id", "exploit", "package"])
    .default("severity"),
  sortDir: z.enum(["asc", "desc"]).default("desc"),
  // Anche le scansioni superate (pulsante della pagina); di base solo l'ultima di ogni rete (27/10/2026).
  precedenti: z.enum(["1", "true"]).optional(),
  // Solo ciò che ha trovato un motore, con la SUA gravità e i SUOI host (rapporto della voce VA, 30/11/2026).
  motore: z.enum(["edge"]).optional(),
  // Una rete e/o una scansione sola (rapporto VA, 03/12/2026).
  rete: z.coerce.number().int().positive().optional(),
  scansione: z.coerce.number().int().positive().optional(),
});

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (isAuthError(auth)) return auth;

  const { searchParams } = new URL(request.url);
  const parsed = QuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parametri non validi" },
      { status: 400 },
    );
  }

  const q = parsed.data;
  const severity = q.severity
    ? (q.severity
        .split(",")
        .map((s) => s.trim())
        .filter((s) => SeverityEnum.safeParse(s).success) as Array<
        z.infer<typeof SeverityEnum>
      >)
    : undefined;
  const sources = q.sources
    ? q.sources.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  const osFamilies = q.os
    ? (q.os
        .split(",")
        .map((s) => s.trim())
        .filter((s) => OsFamilyEnum.safeParse(s).success) as OsFamily[])
    : undefined;
  const exploit = q.exploit
    ? (q.exploit.split(",").map((s) => s.trim()).filter((s) => ExploitEnum.safeParse(s).success) as FiltroExploit[])
    : undefined;
  const { exploitDi, errore: exploit_errore } = exploitPerRotte();

  const opts: AggregatedVulnOpts = {
    page: q.page,
    pageSize: q.pageSize,
    severity,
    sources,
    osFamilies,
    search: q.search,
    hasCve:
      q.hasCve === "true" ? true : q.hasCve === "false" ? false : undefined,
    exploit,
    exploitDi,
    sortBy: q.sortBy,
    sortDir: q.sortDir,
    precedenti: q.precedenti != null,
    soloMotore: q.motore,
    networkId: q.rete,
    scanRunId: q.scansione,
  };

  return withTenantFromSession(() => {
    try {
      const { data, total, severity_rollup } =
        getAggregatedVulnerabilities(opts);
      return NextResponse.json({
        data,
        total,
        page: opts.page,
        pageSize: opts.pageSize,
        totalPages: Math.max(1, Math.ceil(total / opts.pageSize)),
        severity_rollup,
        exploit_errore,
      });
    } catch (e) {
      console.error("[api/vulnerabilities] errore:", e);
      return NextResponse.json(
        { error: "Errore nel recupero delle vulnerabilità" },
        { status: 500 },
      );
    }
  });
}
