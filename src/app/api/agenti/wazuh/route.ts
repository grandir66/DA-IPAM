import { NextResponse } from "next/server";
import { isAuthError, requireAdmin } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getTenantDb } from "@/lib/db-tenant";
import { patchModuleGuard, userIdFromSession } from "@/lib/patch/route-guard";
import { accoda, lavora, leggiEsiti, leggiGruppi, serverWazuh } from "@/lib/agenti/installa-wazuh-coda";
import { leggiCopertura } from "@/lib/agenti/lettura";

export const dynamic = "force-dynamic";

async function quadro(codice: string) {
  const server = await serverWazuh();
  const db = getTenantDb(codice);
  const adesso = Date.now();
  const c = leggiCopertura(db, adesso);
  return { db, server, gruppi: leggiGruppi(db, c, server, adesso), esiti: leggiEsiti(db, c, adesso, server?.nome ?? null) };
}

/** GET /api/agenti/wazuh — chi può farlo IPAM, a chi serve un comando, chi è escluso, e gli esiti delle ultime 24 ore. */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      const q = await quadro(await getServerTenantCode());
      return NextResponse.json({ server: q.server?.nome ?? null, ...q.gruppi, esiti: q.esiti }, { headers: NO_STORE });
    } catch (e) {
      console.error("[agenti] installa Wazuh, lettura:", e);
      return NextResponse.json({ error: "Elenco non letto: vedi il registro del servizio" }, { status: 500 });
    }
  });
}

/** POST /api/agenti/wazuh { hostIds } — mette in coda l'installazione. Solo chi è fra i pronti: l'elenco lo rifà il server. */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const modulo = await patchModuleGuard();
    if (isAuthError(modulo)) return modulo;
    const userId = userIdFromSession(s);
    const corpo = (await req.json().catch(() => null)) as { hostIds?: unknown } | null;
    const hostIds = Array.isArray(corpo?.hostIds) ? corpo.hostIds.filter((x): x is number => Number.isInteger(x) && (x as number) > 0) : [];
    if (userId === null || hostIds.length === 0 || hostIds.length > 200) return NextResponse.json({ error: "Nessun computer scelto" }, { status: 400 });
    try {
      const codice = await getServerTenantCode();
      const q = await quadro(codice);
      if (!q.server) return NextResponse.json({ error: "Wazuh non è configurato" }, { status: 400 });
      const n = accoda(q.db, q.gruppi, hostIds, userId);
      if (n === 0) return NextResponse.json({ error: "Nessuno dei computer scelti si può fare adesso: riapri la finestra" }, { status: 409 });
      void lavora(codice).catch((e) => console.error("[agenti] coda di Wazuh:", e));
      const dopo = await quadro(codice);
      return NextResponse.json({ messi: n, esiti: dopo.esiti }, { headers: NO_STORE });
    } catch (e) {
      console.error("[agenti] installa Wazuh, avvio:", e);
      return NextResponse.json({ error: "Installazione non avviata" }, { status: 500 });
    }
  });
}
