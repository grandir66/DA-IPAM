import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { creaPreparazione, MINUTI_INVITO } from "@/lib/traffico/inviti";
import { comandoInvito, hostRichiesta, improntaChiaveIpam } from "@/lib/traffico/invito-rotte";

export const dynamic = "force-dynamic";

/** POST /api/protezione/honeypot/sonde/<id>/prepara — il comando da incollare sulla sonda. Il codice esce solo qui. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = Number((await params).id);
  return withTenantFromSession(() => {
    const pin = improntaChiaveIpam();
    const host = hostRichiesta(req.headers);
    if (!pin || !host) return NextResponse.json({ error: "DA-IPAM non trova il suo certificato HTTPS: il comando non si può generare." }, { status: 409 });
    try {
      const codice = Number.isInteger(id) ? creaPreparazione(id, s.user?.email ?? s.user?.name ?? "sconosciuto") : null;
      const comando = codice ? comandoInvito(codice, host, pin) : null;
      if (!comando) return NextResponse.json({ error: "Questa sonda non c'è, o è registrata con un nome invece che con il suo indirizzo." }, { status: 404 });
      return NextResponse.json({ comando, minuti: MINUTI_INVITO }, { status: 201, headers: NO_STORE });
    } catch (e) {
      console.error("[honeypot] comando non generato:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Comando non generato" }, { status: 500 });
    }
  });
}
