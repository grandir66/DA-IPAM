import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { collectorDaInviare, inviaRegole, type RisultatoInvio } from "@/lib/traffico/regole";

const Corpo = z.object({ collector_id: z.number().int().positive().optional() });

/** POST /api/traffico/regole/invia — `{ collector_id? }`: manda le scelte a un collector, o a tutti quelli con Suricata e gettone di scrittura. */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const dati = Corpo.safeParse(await readJson(req));
    if (!dati.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
    try {
      const ids = dati.data.collector_id ? [dati.data.collector_id] : collectorDaInviare();
      const esiti: RisultatoInvio[] = [];
      for (const id of ids) esiti.push(await inviaRegole(id));
      return NextResponse.json({ esiti }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] regole: errore di invio", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nell'invio delle regole" }, { status: 500 });
    }
  });
}
