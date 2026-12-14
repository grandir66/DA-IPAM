import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { verificaServer } from "@/lib/falle/verifica/verifica";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/falle/verifica {hostId} — verifica in sola lettura di un server (pagina Falle, 14/12/2026). */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const corpo = (await req.json().catch(() => null)) as { hostId?: unknown } | null;
  const hostId = Number(corpo?.hostId);
  if (!Number.isInteger(hostId) || hostId <= 0) return NextResponse.json({ error: "hostId non valido" }, { status: 400 });
  const chi = (s as { user?: { name?: string | null } }).user?.name ?? null;
  return withTenantFromSession(async () => NextResponse.json(await verificaServer(hostId, chi), { headers: NO_STORE }));
}
