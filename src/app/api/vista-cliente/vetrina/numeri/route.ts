import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { dimenticaMemoriaBreve } from "@/lib/memoria-breve";
import { salvaNumeriVetrina } from "@/lib/vetrina/chiave";
import { indirizzoRichiesta } from "@/lib/vetrina/freno";
import { scriviRegistroVetrina } from "@/lib/vetrina/registro";

/**
 * PUT /api/vista-cliente/vetrina/numeri — i cinque numeri grandi dello schermo in ufficio (tavola del 05/12/2026,
 * oggetto 2). Solo amministratori; tiene solo gli id conosciuti, al massimo cinque. Prima il registro, poi il salvataggio.
 * Corpo: `{ numeri: ["accesi", "salute", …] }`.
 */
export async function PUT(req: Request) {
  return withTenantFromSession(async () => {
    const s = await requireAdmin();
    if (isAuthError(s)) return s;
    const corpo = (await req.json().catch(() => null)) as { numeri?: unknown } | null;
    if (!Array.isArray(corpo?.numeri)) return NextResponse.json({ error: "Manca l'elenco dei numeri" }, { status: 400 });
    const cliente = getCurrentTenantCode();
    if (!cliente) return NextResponse.json({ error: "Nessun cliente scelto" }, { status: 409 });
    try {
      scriviRegistroVetrina({ azione: "numeri", cliente, utente: (s.user as { name?: string | null }).name ?? "sconosciuto", da: indirizzoRichiesta(req.headers) });
      const numeri = salvaNumeriVetrina(getTenantDb(cliente), corpo.numeri);
      // Lo schermo si ricalcola alla prossima apertura con i numeri nuovi.
      dimenticaMemoriaBreve(`vetrina-schermo:${cliente}`);
      return NextResponse.json({ numeri });
    } catch (e) {
      console.error("[vetrina] numeri:", e instanceof Error ? e.name : "errore");
      return NextResponse.json({ error: "Numeri non salvati" }, { status: 500 });
    }
  });
}
