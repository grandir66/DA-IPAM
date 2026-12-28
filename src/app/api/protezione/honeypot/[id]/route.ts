import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { cambiaRiga, honeypotDaId, togliRiga } from "@/lib/honeypot/archivio";
import { erroriHoneypot } from "@/lib/honeypot/forma";
import { indirizzoNonLibero, segnaNellElenco, togliDallElenco } from "@/lib/honeypot/quadro";
import { annota, Dati, rifiuto } from "@/lib/honeypot/rotte";
import { cambiaSullaSonda } from "@/lib/honeypot/sonde";
import { elencoCollector } from "@/lib/traffico/lettura";

export const dynamic = "force-dynamic";
const Cambio = Dati.partial().extend({ acceso: z.boolean().optional() });
type Contesto = { params: Promise<{ id: string }> };
const numero = async (c: Contesto): Promise<number> => Number((await c.params).id);

/** PUT /api/protezione/honeypot/<id> — modifica, accende o spegne. Se la sonda non applica, resta com'era. */
export async function PUT(req: Request, c: Contesto) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = await numero(c);
  const corpo = Cambio.safeParse(await readJson(req));
  if (!corpo.success || !Number.isInteger(id)) return rifiuto("Dati non validi.", undefined, 400);
  return withTenantFromSession(async () => {
    const prima = honeypotDaId(id);
    if (!prima) return rifiuto("Questo honeypot non c'è più.", undefined, 404);
    const dopo = { ...prima, ...corpo.data };
    const errori = erroriHoneypot(dopo);
    if (errori.length) return rifiuto(errori[0], errori.slice(1), 400);
    const preso = indirizzoNonLibero(dopo.indirizzo, id);
    if (preso) return rifiuto(preso);
    const utente = s.user?.email ?? s.user?.name ?? "sconosciuto";
    try {
      const esito = await cambiaSullaSonda(prima.collector_id, () => cambiaRiga(id, dopo));
      const cosa = dopo.acceso === prima.acceso ? "modificato" : dopo.acceso ? "acceso" : "spento";
      annota(req, utente, esito, `${dopo.nome} (${dopo.indirizzo}) ${cosa}: ${dopo.servizi.join(",")}`);
      if (!esito.ok) return rifiuto(esito.errore, esito.motivi);
      if (prima.indirizzo !== dopo.indirizzo) togliDallElenco(prima.indirizzo);
      segnaNellElenco(dopo, elencoCollector().find((x) => x.id === prima.collector_id)?.nome ?? "");
      return NextResponse.json({ ok: true, applicato: esito.applicato }, { headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] non modificato:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Honeypot non modificato" }, { status: 500 });
    }
  });
}

/** DELETE /api/protezione/honeypot/<id> — lo toglie dalla sonda e dall'elenco. I contatti già ricevuti restano nel registro. */
export async function DELETE(req: Request, c: Contesto) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = await numero(c);
  return withTenantFromSession(async () => {
    const h = Number.isInteger(id) ? honeypotDaId(id) : null;
    if (!h) return rifiuto("Questo honeypot non c'è più.", undefined, 404);
    const utente = s.user?.email ?? s.user?.name ?? "sconosciuto";
    try {
      const esito = await cambiaSullaSonda(h.collector_id, () => togliRiga(id));
      annota(req, utente, esito, `${h.nome} (${h.indirizzo}) tolto`);
      if (!esito.ok) return rifiuto(esito.errore, esito.motivi);
      togliDallElenco(h.indirizzo);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] non tolto:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Honeypot non tolto" }, { status: 500 });
    }
  });
}
