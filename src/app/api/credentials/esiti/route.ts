import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { esitiCredenzialiDb } from "@/lib/credentials/esiti";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";

/** Dove le credenziali funzionano e dove no: i numeri della testata della pagina Credenziali. Sola lettura. */
export async function GET() {
  return withTenantFromSession(async () => {
    const chi = await requireAuth();
    if (isAuthError(chi)) return chi;
    try {
      return NextResponse.json(esitiCredenzialiDb(getDb()));
    } catch (error) {
      console.error("Error reading credential outcomes:", error);
      return NextResponse.json({ error: "Errore nella lettura degli esiti delle credenziali" }, { status: 500 });
    }
  });
}
