/**
 * Pagina Scansioni VA: GET legge profili e reti dalla sonda; POST lancia o salva su più reti.
 * Come il pannello VA Scan: leggere basta la sessione, lanciare e salvare chiedono l'amministratore.
 */
import { NextResponse } from "next/server";
import { requireAuth, requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode } from "@/lib/db-tenant";
import { dimenticaMemoriaBreve, giaInMemoria, memoriaBreve } from "@/lib/memoria-breve";
import { lanciaSuReti, lancioSchema, leggiQuadroScansioni } from "@/lib/vuln/scansioni-va";

/** Quanto vale il quadro tenuto in memoria: lo chiede solo chi poi lo rilegge fresco (rapporto VA). */
const DURATA_QUADRO_MS = 10 * 60_000;
const chiaveQuadro = () => `quadro-va:${getCurrentTenantCode() ?? "DEFAULT"}`;

export async function GET(request: Request) {
  const authCheck = await requireAuth();
  if (isAuthError(authCheck)) return authCheck;

  // Il quadro chiede lo stato a Edge rete per rete: sull'hub 533 sono 5 secondi (misura del 07/12/2026), e intanto il
  // rapporto VA diceva «Edge stato non letto». Con `?memoria=1` si risponde subito con l'ultimo quadro letto, segnato
  // `_memoria`: chi lo riceve lo mostra e poi chiede quello fresco. Senza il parametro si legge sempre da Edge.
  const daMemoria = new URL(request.url).searchParams.get("memoria") === "1";
  return withTenantFromSession(async () => {
    const chiave = chiaveQuadro();
    const tenuto = daMemoria ? giaInMemoria<Awaited<ReturnType<typeof leggiQuadroScansioni>>>(chiave) : undefined;
    if (tenuto) return NextResponse.json({ ...tenuto, _memoria: true });
    dimenticaMemoriaBreve(chiave);
    return NextResponse.json(await memoriaBreve(chiave, DURATA_QUADRO_MS, leggiQuadroScansioni));
  });
}

export async function POST(req: Request) {
  const adminCheck = await requireAdmin();
  if (isAuthError(adminCheck)) return adminCheck;

  return withTenantFromSession(async () => {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Body JSON non valido" }, { status: 400 });
    }
    const parsed = lancioSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Body JSON non valido", details: parsed.error.issues },
        { status: 400 },
      );
    }
    const esito = await lanciaSuReti(parsed.data, adminCheck.user.name || adminCheck.user.email || `utente ${adminCheck.user.id ?? "?"}`);
    if (!esito.ok) return NextResponse.json({ ok: false, error: esito.error }, { status: esito.status });
    return NextResponse.json(esito);
  });
}
