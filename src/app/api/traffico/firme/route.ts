import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { elencoFirme } from "@/lib/traffico/regole";

const Filtri = z.object({
  cerca: z.string().max(100).optional(),
  gravita: z.coerce.number().int().min(1).max(4).optional(),
  accesa: z.enum(["0", "1"]).optional(),
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
});

/** GET /api/traffico/firme?cerca=&gravita=&accesa=&pagina= — le firme di Suricata, per scegliere quale spegnere. */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const filtri = Filtri.safeParse(Object.fromEntries([...q.entries()].filter(([, v]) => v !== "")));
    if (!filtri.success) return NextResponse.json({ error: "Filtri non validi" }, { status: 400 });
    try {
      const { accesa, ...resto } = filtri.data;
      return NextResponse.json(elencoFirme({ ...resto, accesa: accesa === undefined ? undefined : accesa === "1" }), { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] firme: errore di lettura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero delle firme" }, { status: 500 });
    }
  });
}
