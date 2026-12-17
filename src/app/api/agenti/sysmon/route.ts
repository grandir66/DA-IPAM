import { NextResponse } from "next/server";
import { isAuthError, requireAdmin } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getTenantDb } from "@/lib/db-tenant";
import { patchModuleGuard, userIdFromSession } from "@/lib/patch/route-guard";
import { lavoraSysmon, leggiEsitiSysmon, leggiGruppiSysmon, PACCHETTO_SYSMON } from "@/lib/agenti/installa-sysmon-coda";
import { accoda } from "@/lib/agenti/installa-wazuh-coda";
import { leggiCopertura } from "@/lib/agenti/lettura";
import { comandoSysmon } from "@/lib/agenti/sysmon-script";

export const dynamic = "force-dynamic";

function quadro(codice: string) {
  const db = getTenantDb(codice);
  const adesso = Date.now();
  const c = leggiCopertura(db, adesso);
  return { db, gruppi: leggiGruppiSysmon(db, c, adesso), esiti: leggiEsitiSysmon(db, c, adesso) };
}

/** GET /api/agenti/sysmon — i tre gruppi, il comando da incollare e gli esiti delle ultime 24 ore. */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      const q = quadro(await getServerTenantCode());
      return NextResponse.json({ ...q.gruppi, comando: comandoSysmon(), esiti: q.esiti }, { headers: NO_STORE });
    } catch (e) {
      console.error("[agenti] installa Sysmon, lettura:", e);
      return NextResponse.json({ error: "Elenco non letto: vedi il registro del servizio" }, { status: 500 });
    }
  });
}

/** POST /api/agenti/sysmon { hostIds } — mette in coda l'installazione. Solo chi è fra i pronti: l'elenco lo rifà il server. */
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
      const q = quadro(codice);
      const n = accoda(q.db, q.gruppi, hostIds, userId, PACCHETTO_SYSMON);
      if (n === 0) return NextResponse.json({ error: "Nessuno dei computer scelti si può fare adesso: riapri la finestra" }, { status: 409 });
      void lavoraSysmon(codice).catch((e) => console.error("[agenti] coda di Sysmon:", e));
      return NextResponse.json({ messi: n, esiti: quadro(codice).esiti }, { headers: NO_STORE });
    } catch (e) {
      console.error("[agenti] installa Sysmon, avvio:", e);
      return NextResponse.json({ error: "Installazione non avviata" }, { status: 500 });
    }
  });
}
