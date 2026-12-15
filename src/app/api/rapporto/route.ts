import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { parseRecipients } from "@/lib/notifications/config";
import { CHIAVE_DESTINATARI, componiAdesso, scriviImp } from "@/lib/rapporto/rapporto";
import { indirizzoIpam, nomeCliente, rapportoAdesso } from "@/lib/rapporto/job";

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

/** GET /api/rapporto?pdf=tecnico|cliente — il PDF che partirebbe adesso. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const quale = new URL(req.url).searchParams.get("pdf");
  if (quale !== "tecnico" && quale !== "cliente") return NextResponse.json({ error: "pdf: tecnico oppure cliente" }, { status: 400 });
  return withTenantFromSession(async () => {
    const codice = getCurrentTenantCode();
    if (!codice) return NextResponse.json({ error: "cliente non scelto" }, { status: 400 });
    const r = await componiAdesso(getTenantDb(codice), { cliente: nomeCliente(codice), url: indirizzoIpam() });
    const pdf = quale === "tecnico" ? await r.pdfTecnico() : await r.pdfCliente();
    return new NextResponse(new Uint8Array(pdf), {
      headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="rapporto-${quale}-${new Date().toISOString().slice(0, 10)}.pdf"` },
    });
  });
}
