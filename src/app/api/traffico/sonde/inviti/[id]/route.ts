import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { annullaInvito } from "@/lib/traffico/inviti";

/** DELETE /api/traffico/sonde/inviti/<id> — annulla un invito aperto: da lì il codice non vale più. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invito non trovato" }, { status: 404 });
  return withTenantFromSession(() => {
    if (!annullaInvito(id)) return NextResponse.json({ error: "Invito non trovato o non più aperto" }, { status: 404 });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  });
}
