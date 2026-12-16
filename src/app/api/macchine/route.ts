import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getTenantDb } from "@/lib/db-tenant";
import { leggiMacchine } from "@/lib/macchine/lettura";

export const dynamic = "force-dynamic";

/** GET /api/macchine — hypervisor e macchine virtuali, da ciò che IPAM ha già letto. */
export async function GET() {
  return withTenantFromSession(async () => {
    const guardia = await requireAuth();
    if (isAuthError(guardia)) return guardia;
    try {
      return NextResponse.json(leggiMacchine(getTenantDb(await getServerTenantCode())), { headers: NO_STORE });
    } catch (e) {
      console.error("[macchine] elenco:", e instanceof Error ? e.message : "errore sconosciuto");
      return NextResponse.json({ error: "Macchine non lette dal database" }, { status: 500 });
    }
  });
}
