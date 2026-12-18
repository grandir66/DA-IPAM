import { NextResponse } from "next/server";
import { isAuthError, requireAdmin } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getTenantDb } from "@/lib/db-tenant";
import { patchModuleGuard, userIdFromSession } from "@/lib/patch/route-guard";
import { accoda, infoServer, lavora, leggiEsiti, leggiGruppi, serverWazuh } from "@/lib/agenti/installa-wazuh-coda";
import { profiloPerMacchina, type Profilo } from "@/lib/agenti/gruppo-wazuh";
import { leggiCopertura } from "@/lib/agenti/lettura";

export const dynamic = "force-dynamic";

async function quadro(codice: string) {
  const server = await serverWazuh();
  const db = getTenantDb(codice);
  const adesso = Date.now();
  const c = leggiCopertura(db, adesso);
  return { db, server, gruppi: leggiGruppi(db, c, server, adesso), esiti: leggiEsiti(db, c, adesso, server) };
}

/** GET /api/agenti/wazuh — chi può farlo IPAM, a chi serve un comando, chi è escluso, e gli esiti delle ultime 24 ore. */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      const q = await quadro(await getServerTenantCode());
      const info = q.server ? await infoServer() : { esistenti: null, versione: null };
      return NextResponse.json({ server: q.server?.nome ?? null, ...q.gruppi, esiti: q.esiti, gruppiServer: info.esistenti ? [...info.esistenti].sort() : null, versione: info.versione }, { headers: NO_STORE });
    } catch (e) {
      console.error("[agenti] installa Wazuh, lettura:", e);
      return NextResponse.json({ error: "Elenco non letto: vedi il registro del servizio" }, { status: 500 });
    }
  });
}

/**
 * POST /api/agenti/wazuh { hostIds, profili? } — mette in coda l'installazione. Solo chi è fra i pronti: l'elenco lo rifà il
 * server. `profili` { hostId: { base, ruoli } }: il gruppo cambiato nella finestra; senza, quello proposto. Chi non ha né
 * l'uno né l'altro non parte (18/12/2026: «se non si capisce, l'interfaccia chiede»).
 */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const modulo = await patchModuleGuard();
    if (isAuthError(modulo)) return modulo;
    const userId = userIdFromSession(s);
    const corpo = (await req.json().catch(() => null)) as { hostIds?: unknown; profili?: unknown } | null;
    const hostIds = Array.isArray(corpo?.hostIds) ? corpo.hostIds.filter((x): x is number => Number.isInteger(x) && (x as number) > 0) : [];
    if (userId === null || hostIds.length === 0 || hostIds.length > 200) return NextResponse.json({ error: "Nessun computer scelto" }, { status: 400 });
    try {
      const codice = await getServerTenantCode();
      const q = await quadro(codice);
      if (!q.server) return NextResponse.json({ error: "Wazuh non è configurato" }, { status: 400 });
      const chiesti = corpo?.profili && typeof corpo.profili === "object" ? (corpo.profili as Record<string, unknown>) : {};
      const profili = new Map<number, Profilo>();
      const senza: string[] = [];
      const sbagliati: string[] = [];
      for (const p of q.gruppi.pronti.filter((x) => hostIds.includes(x.hostId))) {
        const scelto = profiloPerMacchina(chiesti[String(p.hostId)], p.famiglia, p.profilo);
        if (scelto === "altro_sistema") sbagliati.push(p.nome);
        else if (scelto) profili.set(p.hostId, scelto);
        else senza.push(p.nome);
      }
      if (sbagliati.length > 0) return NextResponse.json({ error: `Gruppo di un altro sistema per: ${sbagliati.join(", ")}` }, { status: 400 });
      if (senza.length > 0) return NextResponse.json({ error: `Scegli il gruppo di Wazuh per: ${senza.join(", ")}` }, { status: 400 });
      const n = accoda(q.db, q.gruppi, hostIds, userId, undefined, profili);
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
