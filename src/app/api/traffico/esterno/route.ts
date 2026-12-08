import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { esternoTraffico, PER, SEGNATE, type FiltroDestinazioni, type Per, type Segnate } from "@/lib/traffico/esterno";
import { creaReteDi } from "@/lib/traffico/insieme";

const PERIODI = [1, 7, 30];

/** GET /api/traffico/esterno?giorni=&per=&pagina=&cerca= — con chi fuori parlano gli host: per destinazione,
 * paese, fornitore o host. Paese e fornitore vengono dall'archivio locale, mai da una richiesta fuori. */
export async function GET(req: Request) {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    const q = new URL(req.url).searchParams;
    const giorni = Number(q.get("giorni") ?? 1);
    const per = q.get("per") ?? "destinazione";
    const pagina = Number(q.get("pagina") ?? 1);
    if (!PERIODI.includes(giorni)) return NextResponse.json({ error: "Periodo non valido" }, { status: 400 });
    if (!(PER as readonly string[]).includes(per)) return NextResponse.json({ error: "Vista non valida" }, { status: 400 });
    const segnate = q.get("segnate");
    if (segnate !== null && !(SEGNATE as readonly string[]).includes(segnate)) return NextResponse.json({ error: "Filtro non valido" }, { status: 400 });
    // Le destinazioni di un pezzo solo (05/12): un host interno, una rete, un servizio. Da «Chi parla con chi».
    const solo: FiltroDestinazioni = {};
    const interno = q.get("interno");
    if (interno !== null) {
      if (!/^[0-9a-fA-F.:]{2,45}$/.test(interno)) return NextResponse.json({ error: "Indirizzo non valido" }, { status: 400 });
      solo.interno = interno;
    }
    for (const campo of ["proto", "porta"] as const) {
      const v = q.get(campo);
      if (v === null) continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 65535) return NextResponse.json({ error: "Servizio non valido" }, { status: 400 });
      solo[campo] = n;
    }
    try {
      const rete = q.get("rete");
      if (rete !== null) {
        const { reteDi } = creaReteDi();
        solo.dentro = (ip) => reteDi(ip) === rete;
      }
      return NextResponse.json(
        esternoTraffico({ giorni, per: per as Per, pagina: Number.isFinite(pagina) ? pagina : 1, tutte: q.get("tutte") === "1", cerca: (q.get("cerca") ?? "").slice(0, 80), segnate: (segnate ?? undefined) as Segnate | undefined, solo: Object.keys(solo).length > 0 ? solo : undefined }),
        { headers: NO_STORE },
      );
    } catch (e) {
      console.error("[traffico] verso l'esterno:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel recupero delle destinazioni esterne" }, { status: 500 });
    }
  });
}
