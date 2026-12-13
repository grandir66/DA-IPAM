import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { postiEsche } from "@/lib/protezione/esche-sonde";

export const dynamic = "force-dynamic";

/** GET /api/protezione/esche/sonde — le sonde con le loro esche (chiesto a ognuna adesso). */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    try {
      return NextResponse.json({ posti: await postiEsche() }, { headers: NO_STORE });
    } catch (e) {
      console.error("[protezione] esche delle sonde:", e instanceof Error ? e.name : "sconosciuto");
      return NextResponse.json({ error: "Esche delle sonde non lette" }, { status: 500 });
    }
  });
}
