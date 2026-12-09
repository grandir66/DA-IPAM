import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { elencoAvvisi, GIORNI_AVVISI, segnaAvviso } from "@/lib/traffico/avvisi";
import { dbTraffico } from "@/lib/traffico/lettura";

const PERIODI = [1, 7, 30, GIORNI_AVVISI];
const Filtri = z.object({
  giorni: z.coerce.number().int().refine((n) => PERIODI.includes(n)).default(7),
  gruppo: z.enum(["avviso", "informativa"]).optional(),
  gravita: z.coerce.number().int().min(1).max(4).optional(),
  cerca: z.string().max(100).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
const Cambio = z.object({ id: z.number().int().positive(), stato: z.enum(["visto", "falso_positivo", "chiuso"]) });

/** GET /api/traffico/avvisi?giorni=&gruppo=&gravita=&cerca=&pagina= — gli avvisi di rete di Suricata. */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const filtri = Filtri.safeParse(Object.fromEntries([...q.entries()].filter(([, v]) => v !== "")));
    if (!filtri.success) return NextResponse.json({ error: "Filtri non validi" }, { status: 400 });
    try {
      return NextResponse.json(elencoAvvisi(dbTraffico(), filtri.data), { headers: NO_STORE });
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
