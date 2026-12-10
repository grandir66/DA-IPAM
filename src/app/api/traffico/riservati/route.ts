import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { dbTraffico } from "@/lib/traffico/lettura";
import { accendiRiservati, attoreDaSessione, elencoRiservati, riepilogoPagina, RiservatiErrore, spegniRiservati, statoRiservati } from "@/lib/traffico/riservati";

/**
 * ZONA ROSSA (10/12/2026): valori riservati (password e comunità SNMP in chiaro, cifrati dal collector). Solo amministratori,
 * anche in lettura: chi parla con chi con quale protocollo in chiaro è già riservato. Mai `cifrato`, mai un valore, mai la chiave.
 * Negli errori solo il tipo dell'eccezione.
 */
const Elenco = z.object({ cerca: z.string().max(100).optional(), pagina: z.coerce.number().int().min(1).max(100000).optional() });
const Cambio = z.object({ azione: z.enum(["accendi", "spegni"]), motivo: z.string().max(2000) });

/** GET /api/traffico/riservati?cerca=&pagina= — `{ acceso, stato, etichetta, versione, collector, righe, totale, pagina, per_pagina, mostra_recenti, mostra_massimo, ultima_accensione }`. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = Elenco.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) return NextResponse.json({ error: "Parametri non validi" }, { status: 400, headers: NO_STORE });
    try {
      const d = dbTraffico();
      const stato = statoRiservati(d);
      const elenco = stato.acceso ? elencoRiservati(d, q.data) : { righe: [], totale: 0, pagina: 1, per_pagina: 0 };
      const chi = attoreDaSessione(s.user);
      const riepilogo = riepilogoPagina(d, chi?.id ?? -1);
      return NextResponse.json({ ...stato, ...elenco, ...riepilogo }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] riservati: errore di lettura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero dei valori riservati" }, { status: 500, headers: NO_STORE });
    }
  });
}

/** POST /api/traffico/riservati — `{ azione: "accendi" | "spegni", motivo }`. Il motivo è obbligatorio e finisce nel registro. */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const dati = Cambio.safeParse(await readJson(req));
    if (!dati.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400, headers: NO_STORE });
    const chi = attoreDaSessione(s.user);
    if (!chi) return NextResponse.json({ error: "Utente non identificato" }, { status: 403, headers: NO_STORE });
    try {
      if (dati.data.azione === "accendi") await accendiRiservati(chi, dati.data.motivo);
      else await spegniRiservati(chi, dati.data.motivo);
      return NextResponse.json({ ok: true, ...statoRiservati(dbTraffico()) }, { headers: NO_STORE });
    } catch (e) {
      if (e instanceof RiservatiErrore) return NextResponse.json({ error: e.message }, { status: e.codice, headers: NO_STORE });
      console.error("[traffico] riservati: errore", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Operazione non riuscita" }, { status: 500, headers: NO_STORE });
    }
  });
}
