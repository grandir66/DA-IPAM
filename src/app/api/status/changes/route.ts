import { NextRequest, NextResponse } from "next/server";
import { getRecentStatusChanges } from "@/lib/db";
import { getCurrentTenantCode } from "@/lib/db-tenant";
import { memoriaBreve } from "@/lib/memoria-breve";
import { withTenantFromSession } from "@/lib/api-tenant";
import { requireAuth, isAuthError } from "@/lib/api-auth";

/**
 * Recenti transizioni di stato (online↔offline) sui host monitorati.
 * Query: ?limit=10&hours=24 (default 10, max 100; hours default 24, max 168).
 */
export async function GET(request: NextRequest) {
  return withTenantFromSession(async () => {
    const auth = await requireAuth();
    if (isAuthError(auth)) return auth;
    const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") || "10"), 1), 100);
    const hours = Math.min(Math.max(Number(request.nextUrl.searchParams.get("hours") || "24"), 1), 168);
    // La lettura scorre un giorno intero di controlli (2,4 s sull'hub 533, a processo fermo: misura dell'08/12/2026
    // dal Chrome di Riccardo) e la chiede la Dashboard a ogni apertura: si tiene un minuto, e la scalda la precarica.
    const data = await memoriaBreve(`cambi-stato:${getCurrentTenantCode() ?? "_default"}:${limit}:${hours}`, 60_000, () =>
      getRecentStatusChanges(limit, hours),
    );
    return NextResponse.json(data);
  });
}
