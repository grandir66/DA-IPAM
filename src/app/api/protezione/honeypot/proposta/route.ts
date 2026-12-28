import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { indirizzoLibero } from "@/lib/honeypot/quadro";

export const dynamic = "force-dynamic";

/** GET /api/protezione/honeypot/proposta?rete=<id> — un indirizzo che DA-IPAM non conosce come usato; `null` se non ce n'è. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const rete = Number(new URL(req.url).searchParams.get("rete"));
  if (!Number.isInteger(rete) || rete <= 0) return NextResponse.json({ error: "Rete non valida" }, { status: 400 });
  return withTenantFromSession(() => {
    try {
      return NextResponse.json({ indirizzo: indirizzoLibero(rete) }, { headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] indirizzo non proposto:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Indirizzo non proposto" }, { status: 500 });
    }
  });
}
