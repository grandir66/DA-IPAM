/**
 * GET /api/vulnerabilities/scansioni/registro-piani — chi ha cambiato le scansioni VA pianificate e chi ha sbloccato
 * una rete (Riccardo, 03/12/2026). Sola lettura.
 */
import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getTenantDb, getCurrentTenantCode } from "@/lib/db-tenant";
import { leggiRegistroPiani } from "@/lib/vuln/registro-piani";

export async function GET() {
  const auth = await requireAuth();
  if (isAuthError(auth)) return auth;
  return withTenantFromSession(() => {
    try {
      return NextResponse.json({ righe: leggiRegistroPiani(getTenantDb(getCurrentTenantCode() ?? "DEFAULT")) });
    } catch (e) {
      console.error("[api/vulnerabilities/scansioni/registro-piani] errore:", e);
      return NextResponse.json({ error: "Errore nella lettura del registro" }, { status: 500 });
    }
  });
}
