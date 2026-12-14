import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { CVE_VALIDA, segui, smettiDiSeguire } from "@/lib/falle/nuove";

export const dynamic = "force-dynamic";

/** POST /api/falle/seguite {cve, nome} — aggiunge una vulnerabilità alle seguite. DELETE ?cve= la toglie. */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const corpo = (await req.json().catch(() => null)) as { cve?: unknown; nome?: unknown } | null;
  const cve = typeof corpo?.cve === "string" ? corpo.cve.trim().toUpperCase() : "";
  if (!CVE_VALIDA.test(cve)) return NextResponse.json({ error: "CVE non valida" }, { status: 400 });
  const nome = typeof corpo?.nome === "string" ? corpo.nome : null;
  const chi = (s as { user?: { name?: string | null; email?: string | null } }).user?.name ?? null;
  return withTenantFromSession(async () => {
    segui(cve, nome, chi);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  });
}

export async function DELETE(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const cve = (new URL(req.url).searchParams.get("cve") ?? "").trim().toUpperCase();
  if (!CVE_VALIDA.test(cve)) return NextResponse.json({ error: "CVE non valida" }, { status: 400 });
  return withTenantFromSession(async () => {
    smettiDiSeguire(cve);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  });
}
