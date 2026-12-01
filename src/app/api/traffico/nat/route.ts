import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { elencoNat, quadroNat } from "@/lib/traffico/nat";

const PERIODI = [1, 7, 30];

/** GET /api/traffico/nat?giorni= — il quadro delle traduzioni NAT raccontate dagli apparati (uscite e pubblicazioni usate);
 * con `verso=uscita|entrata` l'elenco piatto di quel verso. */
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
      // Senza `verso`: il quadro per la pagina (uscite raggruppate, pubblicazioni con l'incrocio verso Esposizione).
      if (verso === null) return NextResponse.json(quadroNat(giorni), { headers: NO_STORE });
      return NextResponse.json({ nat: elencoNat(giorni, verso ?? undefined) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] nat:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel recupero delle traduzioni NAT" }, { status: 500 });
    }
  });
}
