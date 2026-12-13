import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { readJson } from "@/lib/controllers/route-helpers";
import { indirizzoDaIntestazioni } from "@/lib/accesso/registro-accessi";
import { inviaEscheSonda, type ScelteSonda } from "@/lib/protezione/esche-sonde";
import { scriviRegistroProtezione } from "@/lib/protezione/registro-protezione";

export const dynamic = "force-dynamic";

/** PUT /api/protezione/esche/sonde/<id> — manda esche e indirizzi alla sonda; li applica lei. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Sonda non valida" }, { status: 400 });
  const corpo = (await readJson(req)) as ScelteSonda;
  return withTenantFromSession(async () => {
    const esito = await inviaEscheSonda(id, corpo);
    // Un cambio alla protezione non passa senza traccia: riuscito o no, una riga nel registro.
    scriviRegistroProtezione({
      azione: "esche", utente: s.user?.email ?? s.user?.name ?? "sconosciuto", da: indirizzoDaIntestazioni(req.headers),
      esito: esito.ok ? "riuscita" : "fallita",
      dettaglio: `sonda ${id}: ${Array.isArray(corpo?.esche) ? corpo.esche.join(",") : "?"} su ${Array.isArray(corpo?.indirizzi) ? corpo.indirizzi.length : 0} indirizzi${esito.ok ? "" : ` — ${esito.errore}`}`,
    });
    if (!esito.ok) return NextResponse.json({ error: esito.errore, motivi: esito.motivi }, { status: esito.motivi ? 422 : 409 });
    return NextResponse.json({ ok: true });
  });
}
