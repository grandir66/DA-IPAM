import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { elencoApparati, mikrotikInInventario, porteApparato } from "@/lib/traffico/apparati";

const PERIODI = [1, 7, 30];

/**
 * GET /api/traffico/apparati — gli apparati che mandano flussi ai collector (NetFlow, IPFIX, sFlow), legati all'inventario.
 * GET /api/traffico/apparati?collector=&indirizzo=&giorni= — i byte per coppia di interfacce di uno di loro.
 */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    try {
      const indirizzo = q.get("indirizzo");
      if (indirizzo === null) return NextResponse.json({ apparati: elencoApparati(), mikrotik: mikrotikInInventario() }, { headers: NO_STORE });
      const collector = Number(q.get("collector"));
      const giorni = Number(q.get("giorni") ?? 7);
      if (!Number.isInteger(collector) || collector <= 0 || isIP(indirizzo) === 0 || !PERIODI.includes(giorni)) {
        return NextResponse.json({ error: "Parametri non validi" }, { status: 400 });
      }
      return NextResponse.json({ porte: porteApparato(collector, indirizzo, giorni) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] apparati:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel recupero degli apparati che mandano flussi" }, { status: 500 });
    }
  });
}
