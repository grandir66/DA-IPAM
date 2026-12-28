import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { honeypotDaId } from "@/lib/honeypot/archivio";
import { contattiDi } from "@/lib/honeypot/quadro";

export const dynamic = "force-dynamic";

/** GET /api/protezione/honeypot/<id>/contatti — gli ultimi 100 contatti ricevuti negli ultimi 7 giorni. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = Number((await params).id);
  return withTenantFromSession(() => {
    const h = Number.isInteger(id) ? honeypotDaId(id) : null;
    if (!h) return NextResponse.json({ error: "Questo honeypot non c'è più" }, { status: 404 });
    try {
      return NextResponse.json({ contatti: contattiDi(h) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] contatti non letti:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Contatti non letti" }, { status: 500 });
    }
  });
}
