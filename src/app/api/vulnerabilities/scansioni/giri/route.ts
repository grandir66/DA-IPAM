/**
 * GET /api/vulnerabilities/scansioni/giri — le scansioni di Edge che hanno lasciato rilievi, per il filtro
 * «Scansione» del rapporto VA (Riccardo, 03/12/2026).
 */
import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { elencoScansioniVaConRilievi } from "@/lib/db-tenant";

export async function GET() {
  const auth = await requireAuth();
  if (isAuthError(auth)) return auth;
  return withTenantFromSession(() => {
    try {
      return NextResponse.json({ giri: elencoScansioniVaConRilievi() });
    } catch (e) {
      console.error("[api/vulnerabilities/scansioni/giri] errore:", e);
      return NextResponse.json({ error: "Errore nella lettura delle scansioni" }, { status: 500 });
    }
  });
}
