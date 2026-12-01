import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { elencoNat } from "@/lib/traffico/nat";

const PERIODI = [1, 7, 30];

/** GET /api/traffico/nat?giorni=&verso= — le traduzioni NAT raccontate dagli apparati: uscite e pubblicazioni usate. */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const giorni = Number(q.get("giorni") ?? 7);
    const verso = q.get("verso");
    if (!PERIODI.includes(giorni) || (verso !== null && verso !== "uscita" && verso !== "entrata")) {
      return NextResponse.json({ error: "Parametri non validi" }, { status: 400 });
    }
    try {
      return NextResponse.json({ nat: elencoNat(giorni, verso ?? undefined) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] nat:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel recupero delle traduzioni NAT" }, { status: 500 });
    }
  });
}
