/**
 * Regola apparato → asset (08/12/2026). GET: la prova a vuoto (conteggi e nomi, non scrive). POST: applica adesso.
 * La levetta del giro orario sta in Opzioni (`automatismo.asset_da_apparati`).
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { dbCliente } from "@/lib/assegnatari/db";
import { schemaAssegnatariAdPresente } from "@/lib/db-tenant";
import { applicaRegola, misuraRegola, regolaAssetAccesa, ultimoGiroRegola } from "@/lib/inventory/regola-asset";

const SCHEMA_VECCHIO = { error: "Lo schema di questo cliente non è aggiornato: vedi il journal del servizio" };

export async function GET() {
  return withTenantFromSession(async () => {
    const a = await requireAuth();
    if (isAuthError(a)) return a;
    try {
      const db = dbCliente();
      if (!schemaAssegnatariAdPresente(db)) return NextResponse.json(SCHEMA_VECCHIO, { status: 409 });
      const m = misuraRegola(db);
      return NextResponse.json({ ...m, acceso: regolaAssetAccesa(db), ultimo: ultimoGiroRegola(db) });
    } catch (e) {
      console.error("[inventario] prova a vuoto della regola fallita:", e);
      return NextResponse.json({ error: "Prova a vuoto non riuscita" }, { status: 500 });
    }
  });
}

export async function POST() {
  return withTenantFromSession(async () => {
    const a = await requireAdmin();
    if (isAuthError(a)) return a;
    try {
      const db = dbCliente();
      if (!schemaAssegnatariAdPresente(db)) return NextResponse.json(SCHEMA_VECCHIO, { status: 409 });
      const session = await auth();
      const utente = session?.user?.id ? Number(session.user.id) : null;
      return NextResponse.json(applicaRegola(db, utente));
    } catch (e) {
      console.error("[inventario] regola apparati → asset fallita:", e);
      return NextResponse.json({ error: "Creazione degli asset non riuscita" }, { status: 500 });
    }
  });
}
