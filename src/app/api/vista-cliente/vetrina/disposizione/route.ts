import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { salvaDisposizioneVetrina } from "@/lib/vetrina/chiave";
import { indirizzoRichiesta } from "@/lib/vetrina/freno";
import { scriviRegistroVetrina } from "@/lib/vetrina/registro";

/**
 * PUT /api/vista-cliente/vetrina/disposizione — salva quali riquadri ha la dashboard senza accesso e dove.
 * Solo amministratori. Tiene solo i riquadri fatti di soli numeri (`senzaAccesso`): gli altri si scartano.
 * Corpo: `{ voci: [{ id, l, a, visibile }] }`, lo stesso di «Componi».
 */
export async function PUT(req: Request) {
  return withTenantFromSession(async () => {
    const s = await requireAdmin();
    if (isAuthError(s)) return s;
    const corpo = (await req.json().catch(() => null)) as { voci?: unknown } | null;
    if (!Array.isArray(corpo?.voci)) return NextResponse.json({ error: "Manca l'elenco dei riquadri" }, { status: 400 });
    const cliente = getCurrentTenantCode();
    if (!cliente) return NextResponse.json({ error: "Nessun cliente scelto" }, { status: 409 });
    try {
      scriviRegistroVetrina({ azione: "disposizione", cliente, utente: (s.user as { name?: string | null }).name ?? "sconosciuto", da: indirizzoRichiesta(req.headers) });
      return NextResponse.json({ voci: salvaDisposizioneVetrina(getTenantDb(cliente), corpo.voci) });
    } catch (e) {
      console.error("[vetrina] disposizione:", e instanceof Error ? e.name : "errore");
      return NextResponse.json({ error: "Disposizione non salvata" }, { status: 500 });
    }
  });
}
