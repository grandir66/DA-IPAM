import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { creaRiga, honeypotDaId } from "@/lib/honeypot/archivio";
import { erroriHoneypot } from "@/lib/honeypot/forma";
import { indirizzoNonLibero, quadroHoneypot, segnaNellElenco } from "@/lib/honeypot/quadro";
import { annota, Dati, rifiuto } from "@/lib/honeypot/rotte";
import { cambiaSullaSonda } from "@/lib/honeypot/sonde";
import { elencoCollector } from "@/lib/traffico/lettura";

export const dynamic = "force-dynamic";
const Nuovo = Dati.extend({ sonda: z.number().int().positive() });

/** GET /api/protezione/honeypot — honeypot, reti, sonde e contatti (lo stato si chiede alle sonde adesso). */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      return NextResponse.json(await quadroHoneypot(), { headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] quadro non letto:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Honeypot non letti" }, { status: 500 });
    }
  });
}

/** POST /api/protezione/honeypot — un honeypot nuovo: resta in elenco solo se la sonda lo accende. */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const corpo = Nuovo.safeParse(await readJson(req));
  if (!corpo.success) return rifiuto("Dati non validi.", undefined, 400);
  const { sonda, ...dati } = corpo.data;
  return withTenantFromSession(async () => {
    const collector = elencoCollector().find((c) => c.id === sonda && c.attivo);
    if (!collector) return rifiuto("La sonda scelta non c'è.", undefined, 404);
    const errori = erroriHoneypot(dati);
    if (errori.length) return rifiuto(errori[0], errori.slice(1), 400);
    const preso = indirizzoNonLibero(dati.indirizzo);
    if (preso) return rifiuto(preso);
    const utente = s.user?.email ?? s.user?.name ?? "sconosciuto";
    try {
      const esito = await cambiaSullaSonda(sonda, () => creaRiga(sonda, dati, utente));
      annota(req, utente, esito, `${dati.nome} (${dati.indirizzo}) aggiunto sulla sonda ${collector.nome}: ${dati.servizi.join(",")}`);
      if (!esito.ok) return rifiuto(esito.errore, esito.motivi);
      const h = honeypotDaId(esito.valore);
      if (h) segnaNellElenco(h, collector.nome);
      return NextResponse.json({ id: esito.valore, applicato: esito.applicato }, { status: 201, headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] non aggiunto:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Honeypot non aggiunto" }, { status: 500 });
    }
  });
}
