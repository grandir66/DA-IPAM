import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { parseRecipients } from "@/lib/notifications/config";
import { CHIAVE_DESTINATARI, scriviImp } from "@/lib/rapporto/rapporto";
import { rapportoAdesso } from "@/lib/rapporto/job";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/rapporto {azione:"invia"} — compone e spedisce adesso il rapporto settimanale.
 * POST /api/rapporto {azione:"destinatari", destinatari:"a@b, c@d"} — salva gli indirizzi (vuoto = quelli delle notifiche).
 */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const corpo = (await req.json().catch(() => null)) as { azione?: unknown; destinatari?: unknown } | null;
  return withTenantFromSession(async () => {
    const codice = getCurrentTenantCode();
    if (!codice) return NextResponse.json({ error: "cliente non scelto" }, { status: 400 });
    if (corpo?.azione === "destinatari") {
      const testo = typeof corpo.destinatari === "string" ? corpo.destinatari : "";
      const a = parseRecipients(testo);
      if (a.some((x) => !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(x))) return NextResponse.json({ error: "indirizzo non valido" }, { status: 400 });
      scriviImp(getTenantDb(codice), CHIAVE_DESTINATARI, a.join(", "));
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    if (corpo?.azione === "invia") {
      const r = await rapportoAdesso(codice);
      return NextResponse.json(r, { status: r.ok ? 200 : 502, headers: NO_STORE });
    }
    return NextResponse.json({ error: "azione non valida" }, { status: 400 });
  });
}
