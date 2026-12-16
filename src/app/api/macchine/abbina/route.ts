import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { getTenantDb } from "@/lib/db-tenant";
import { abbinaAMano, cercaHost } from "@/lib/macchine/lettura";

export const dynamic = "force-dynamic";

const corpo = z.object({ chiave: z.string().regex(/^(px|vm|hv)\|.{1,120}$/), host_id: z.number().int().positive().nullable() });

/** GET /api/macchine/abbina?q= — gli apparati fra cui scegliere. */
export async function GET(req: Request) {
  return withTenantFromSession(async () => {
    const guardia = await requireAdmin();
    if (isAuthError(guardia)) return guardia;
    const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 100);
    if (q.trim().length < 2) return NextResponse.json({ hosts: [] }, { headers: NO_STORE });
    return NextResponse.json({ hosts: cercaHost(getTenantDb(await getServerTenantCode()), q) }, { headers: NO_STORE });
  });
}

/** POST /api/macchine/abbina — dice quale apparato è una macchina (host_id null = torna all'abbinamento automatico). */
export async function POST(req: Request) {
  return withTenantFromSession(async () => {
    const guardia = await requireAdmin();
    if (isAuthError(guardia)) return guardia;
    const c = corpo.safeParse(await req.json().catch(() => null));
    if (!c.success) return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
    if (!abbinaAMano(getTenantDb(await getServerTenantCode()), c.data.chiave, c.data.host_id)) {
      return NextResponse.json({ error: "L'apparato scelto non esiste più" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  });
}
