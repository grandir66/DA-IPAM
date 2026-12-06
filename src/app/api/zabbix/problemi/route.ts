/**
 * Prende in carico, commenta o chiude un problema di Zabbix dalla pagina del monitoraggio (06/12/2026, Riccardo: «ci
 * sono allarmi vecchi che non posso gestire o prendere in carico»). Un problema mostrato può raccogliere più eventi
 * dello stesso tipo sullo stesso apparato: si agisce su tutti. Solo admin; il messaggio resta in Zabbix firmato
 * «da DA-IPAM (utente)». La chiusura vale solo dove il trigger la permette: il centro lo dice.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { opzioneAcquistata } from "@/lib/modules/offerta";
import { agisciSuProblemaZabbix } from "@/lib/zabbix-lettura/inserimento";
import { dipendenzeReali } from "@/lib/zabbix-lettura/reale";
import { AZIONI_PROBLEMA } from "@/lib/zabbix-lettura/scrittura";
import { dimenticaFamiglie } from "@/lib/zabbix-lettura/servizio";
import { trasportoTlsPost } from "@/lib/zabbix-lettura/trasporto";

const Corpo = z
  .object({
    eventids: z.array(z.string().regex(/^\d{1,20}$/)).min(1).max(20),
    azione: z.enum(AZIONI_PROBLEMA),
    messaggio: z.string().max(500).optional(),
  })
  .strict()
  .refine((c) => c.azione !== "commenta" || (c.messaggio ?? "").trim() !== "", { message: "Per commentare serve il messaggio" });

export async function POST(req: Request) {
  const session = await requireAdmin();
  if (isAuthError(session)) return session;
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Richiesta non leggibile" }, { status: 400 });
  }
  const p = Corpo.safeParse(corpo);
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Dati non validi" }, { status: 400 });
  return withTenantFromSession(async () => {
    const d = dipendenzeReali();
    const dip = { db: d.db, acquistato: () => opzioneAcquistata("zabbix"), trasportoPost: (base: URL, chiave: string, impronta: string | null) => trasportoTlsPost({ base, chiave, impronta }) };
    const fatti: string[] = [];
    for (const eventid of p.data.eventids) {
      const r = await agisciSuProblemaZabbix(dip, { eventid, azione: p.data.azione, messaggio: p.data.messaggio?.trim() || undefined, utente: session.user.name ?? undefined });
      if (!r.ok) {
        if (fatti.length) dimenticaFamiglie(d.tenant);
        // Uno andato e uno no si dice: la pagina mostra quanti ne sono passati.
        return NextResponse.json({ error: r.errore, fatti: fatti.length }, { status: r.status, headers: { "Cache-Control": "no-store" } });
      }
      fatti.push(eventid);
    }
    dimenticaFamiglie(d.tenant);
    return NextResponse.json({ fatti: fatti.length }, { headers: { "Cache-Control": "no-store" } });
  });
}
