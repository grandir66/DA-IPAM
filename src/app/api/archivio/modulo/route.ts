/**
 * /api/archivio/modulo — l'interruttore del modulo «Password manager» per il cliente (02/12/2026). Decide solo se la
 * voce sta nel menu: l'archivio e le sue serrature (ADR 0043) non cambiano, e spegnere non cancella niente.
 * GET per chi è entrato; POST `{ azione: "accendi" | "spegni" }` solo per gli amministratori.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { impostaPasswordManager, passwordManagerAcceso } from "@/lib/modules/password-manager";

export async function GET() {
  const session = await requireAuth();
  if (isAuthError(session)) return session;
  return withTenantFromSession(() => {
    const tenant = getCurrentTenantCode();
    if (!tenant) return NextResponse.json({ error: "nessun cliente in sessione" }, { status: 400 });
    return NextResponse.json({ acceso: passwordManagerAcceso(getTenantDb(tenant)) });
  });
}

const Corpo = z.object({ azione: z.enum(["accendi", "spegni"]) });

export async function POST(request: Request) {
  const session = await requireAdmin();
  if (isAuthError(session)) return session;
  let corpo: z.infer<typeof Corpo>;
  try {
    corpo = Corpo.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "richiesta non valida" }, { status: 400 });
  }
  return withTenantFromSession(() => {
    const tenant = getCurrentTenantCode();
    if (!tenant) return NextResponse.json({ error: "nessun cliente in sessione" }, { status: 400 });
    impostaPasswordManager(getTenantDb(tenant), corpo.azione === "accendi");
    return NextResponse.json({ acceso: corpo.azione === "accendi" });
  });
}
