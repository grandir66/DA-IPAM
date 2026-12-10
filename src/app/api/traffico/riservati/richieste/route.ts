import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { dbTraffico } from "@/lib/traffico/lettura";
import { contaRichieste, elencoRichieste, PER_PAGINA_RICHIESTE } from "@/lib/traffico/riservati";

/** ZONA ROSSA (10/12/2026): il registro delle richieste. Solo amministratori; in sola lettura, nessuna rotta lo modifica. Mai un valore. */
const Query = z.object({ pagina: z.coerce.number().int().min(1).max(100000).optional() });

/** GET /api/traffico/riservati/richieste?pagina= — `{ righe, totale, pagina, per_pagina }`, dal più recente. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) return NextResponse.json({ error: "Parametri non validi" }, { status: 400, headers: NO_STORE });
    try {
      const d = dbTraffico();
      const pagina = q.data.pagina ?? 1;
      return NextResponse.json({ righe: elencoRichieste(d, pagina), totale: contaRichieste(d), pagina, per_pagina: PER_PAGINA_RICHIESTE }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] riservati: errore di lettura del registro", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero del registro" }, { status: 500, headers: NO_STORE });
    }
  });
}
