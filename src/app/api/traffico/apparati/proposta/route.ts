import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { propostaPerApparato } from "@/lib/traffico/proposta-apparato";

/**
 * GET /api/traffico/apparati/proposta?device=&collector= — com'è messo Traffic Flow su un MikroTik in inventario
 * (dall'ultima copia della configurazione) e i comandi da dare perché mandi i flussi a quel collector.
 * Sola lettura: IPAM propone il testo, non applica niente sull'apparato.
 */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const device = Number(q.get("device"));
    const collector = Number(q.get("collector"));
    if (!Number.isInteger(device) || device <= 0 || !Number.isInteger(collector) || collector <= 0) {
      return NextResponse.json({ error: "Parametri non validi" }, { status: 400 });
    }
    try {
      const esito = propostaPerApparato(device, collector);
      if (!esito.ok) return NextResponse.json({ error: esito.errore }, { status: esito.stato });
      return NextResponse.json(esito.dati, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] proposta per l'apparato:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel preparare i comandi per l'apparato" }, { status: 500 });
    }
  });
}
