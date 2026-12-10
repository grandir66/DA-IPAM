import { NextResponse } from "next/server";
import { isIP } from "node:net";
import { z } from "zod";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { elencoAvvisi, GIORNI_AVVISI, ORE_AVVISI, riepilogoAvvisi, segnaAvviso, TIPOLOGIE, type Tipologia } from "@/lib/traffico/avvisi";
import { dbTraffico } from "@/lib/traffico/lettura";
import { nomiDegliIp } from "@/lib/traffico/quadro";

const PERIODI = [1, 7, 30, GIORNI_AVVISI];
const Filtri = z.object({
  giorni: z.coerce.number().int().refine((n) => PERIODI.includes(n)).default(7),
  ore: z.coerce.number().int().refine((n) => ORE_AVVISI.includes(n)).optional(),
  tipologia: z.enum(Object.keys(TIPOLOGIE) as [Tipologia, ...Tipologia[]]).optional(),
  origine: z.string().max(45).refine((v) => isIP(v) !== 0).optional(),
  sonda: z.coerce.number().int().positive().optional(),
  gruppo: z.enum(["avviso", "informativa"]).optional(),
  vista: z.enum(["da_guardare", "informative", "chiusi"]).optional(),
  gravita: z.coerce.number().int().min(1).max(4).optional(),
  cerca: z.string().max(100).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
const Cambio = z.object({ id: z.number().int().positive(), stato: z.enum(["visto", "falso_positivo", "chiuso"]) });

/** GET /api/traffico/avvisi?giorni=&ore=&tipologia=&origine=&sonda=&gruppo=&vista=&gravita=&cerca=&pagina= — gli avvisi di rete di Suricata. */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const filtri = Filtri.safeParse(Object.fromEntries([...q.entries()].filter(([, v]) => v !== "")));
    if (!filtri.success) return NextResponse.json({ error: "Filtri non validi" }, { status: 400 });
    try {
      const d = dbTraffico();
      const elenco = elencoAvvisi(d, filtri.data);
      // `nomi`: per ogni indirizzo noto a IPAM, l'host; `riepilogo`: i numeri in cima alla pagina (non dipendono da ricerca e pagina).
      const nomi = nomiDegliIp([...elenco.righe.flatMap((r) => [r.client, r.server]), ...elenco.riquadri.origini.map((x) => x.chiave)]);
      return NextResponse.json({ ...elenco, nomi, riepilogo: riepilogoAvvisi(d, filtri.data) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] avvisi: errore di lettura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero degli avvisi" }, { status: 500 });
    }
  });
}

/** PUT /api/traffico/avvisi — `{ id, stato }`: segna un avviso come visto, falso positivo o chiuso. */
export async function PUT(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const dati = Cambio.safeParse(await readJson(req));
    if (!dati.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
    try {
      if (!segnaAvviso(dbTraffico(), dati.data.id, dati.data.stato)) return NextResponse.json({ error: "Avviso non trovato" }, { status: 404 });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] avvisi: errore di scrittura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel salvataggio" }, { status: 500 });
    }
  });
}
