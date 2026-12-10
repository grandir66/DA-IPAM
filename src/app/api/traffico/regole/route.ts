import { NextResponse } from "next/server";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { aggiornaStatoRegole, salvaScelte, statoRegole } from "@/lib/traffico/regole";

/** GET /api/traffico/regole — scelte correnti, versione e stato di ogni collector. Mai il gettone di scrittura. */
export async function GET() {
  const s = await requireAuth();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      // Mentre una sonda applica le regole lo stato si chiede a lei, subito: il giro da 5 minuti lasciava
      // «In applicazione» a schermo per minuti dopo che aveva finito (visto il 09/12 sull'hub di prova).
      const inCorso = statoRegole().collector.filter((c) => c.stato === "in_applicazione");
      if (inCorso.length > 0) {
        await Promise.all(inCorso.map((c) => aggiornaStatoRegole(c.id).catch(() => undefined)));
      }
      return NextResponse.json(statoRegole(), { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] regole: errore di lettura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel recupero delle regole" }, { status: 500 });
    }
  });
}

/** PUT /api/traffico/regole — salva le scelte (senza `versione`: la dà IPAM). 422 coi motivi se non valide. Non manda niente ai collector. */
export async function PUT(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const corpo = await readJson(req);
    try {
      const utente = s.user?.email ?? s.user?.name ?? "sconosciuto";
      const esito = salvaScelte(corpo, utente);
      if (!esito.ok) return NextResponse.json({ error: "Scelte non valide", motivi: esito.motivi }, { status: 422 });
      return NextResponse.json({ ok: true, versione: esito.versione }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] regole: errore di scrittura", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Errore nel salvataggio" }, { status: 500 });
    }
  });
}
