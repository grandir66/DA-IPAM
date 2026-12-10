import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { dbTraffico } from "@/lib/traffico/lettura";
import { attoreDaSessione, mostraRiservato, RiservatiErrore } from "@/lib/traffico/riservati";

/**
 * ZONA ROSSA (10/12/2026): l'UNICA rotta che restituisce un valore riservato in chiaro. Solo amministratori, con un motivo;
 * la riga del registro è già scritta quando il valore esce. Risposta `no-store`. Il valore non si scrive in nessun log:
 * negli errori solo il tipo dell'eccezione.
 */
const Corpo = z.object({ motivo: z.string().max(2000) });

/** POST /api/traffico/riservati/[id]/mostra — `{ motivo }` → `{ utente, valore }`. 429 oltre 10 richieste in 10 minuti. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const id = Number((await params).id);
    const dati = Corpo.safeParse(await readJson(req));
    if (!dati.success || !Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Dati non validi" }, { status: 400, headers: NO_STORE });
    const chi = attoreDaSessione(s.user);
    if (!chi) return NextResponse.json({ error: "Utente non identificato" }, { status: 403, headers: NO_STORE });
    try {
      const v = mostraRiservato(dbTraffico(), id, chi, dati.data.motivo);
      return NextResponse.json({ utente: v.utente, valore: v.valore }, { headers: NO_STORE });
    } catch (e) {
      if (e instanceof RiservatiErrore) return NextResponse.json({ error: e.message }, { status: e.codice, headers: NO_STORE });
      console.error("[traffico] riservati: errore in «Mostra»", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Operazione non riuscita" }, { status: 500, headers: NO_STORE });
    }
  });
}
