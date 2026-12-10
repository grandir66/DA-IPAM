import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { fontiDati, PERIODI_FONTI } from "@/lib/traffico/fonti";

/** GET /api/traffico/fonti?giorni=0|1|7|30 — da dove arrivano i dati: sonde e apparati, col volume del periodo (0 = ultima ora). */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const giorni = Number(new URL(req.url).searchParams.get("giorni") ?? 1);
    if (!PERIODI_FONTI.includes(giorni)) return NextResponse.json({ error: "Periodo non valido" }, { status: 400 });
    try {
      return NextResponse.json(fontiDati(giorni), { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] fonti: errore di lettura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero delle fonti dei dati" }, { status: 500 });
    }
  });
}
