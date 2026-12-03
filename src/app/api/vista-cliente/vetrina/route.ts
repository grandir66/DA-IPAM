import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { cambiaChiave, impostaAccesa, leggiStatoVetrina } from "@/lib/vetrina/chiave";
import { indirizzoRichiesta } from "@/lib/vetrina/freno";
import { scriviRegistroVetrina } from "@/lib/vetrina/registro";

const Corpo = z.object({ azione: z.enum(["accendi", "spegni", "cambia_chiave"]) });

/**
 * PUT /api/vista-cliente/vetrina — gestione della dashboard senza accesso del cliente in sessione (ADR 0045).
 * Solo amministratori. `accendi` / `spegni` / `cambia_chiave`; ogni azione va prima nel registro (chi, quando,
 * da dove; mai la chiave), poi si applica. `cambia_chiave` rende la chiave intera: è l'unica volta che si vede.
 * Accendere senza una chiave la crea, così una vetrina accesa ha sempre una chiave.
 */
export async function PUT(req: Request) {
  return withTenantFromSession(async () => {
    const s = await requireAdmin();
    if (isAuthError(s)) return s;
    const corpo = Corpo.safeParse(await req.json().catch(() => null));
    if (!corpo.success) return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
    const cliente = getCurrentTenantCode();
    if (!cliente) return NextResponse.json({ error: "Nessun cliente scelto" }, { status: 409 });
    const azione = corpo.data.azione;
    try {
      scriviRegistroVetrina({ azione, cliente, utente: (s.user as { name?: string | null }).name ?? "sconosciuto", da: indirizzoRichiesta(req.headers) });
    } catch (e) {
      console.error("[vetrina] registro non scritto:", e instanceof Error ? e.name : "errore");
      return NextResponse.json({ error: "Registro delle azioni non scrivibile: niente è cambiato" }, { status: 500 });
    }
    try {
      const db = getTenantDb(cliente);
      let chiave: string | null = null;
      if (azione === "cambia_chiave") chiave = cambiaChiave(db);
      if (azione === "accendi") {
        if (!leggiStatoVetrina(db).haChiave) chiave = cambiaChiave(db);
        impostaAccesa(db, true);
      }
      if (azione === "spegni") impostaAccesa(db, false);
      return NextResponse.json({ stato: leggiStatoVetrina(db), ...(chiave ? { chiave } : {}) }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      console.error("[vetrina] azione non applicata:", e instanceof Error ? e.name : "errore");
      return NextResponse.json({ error: "Azione non applicata" }, { status: 500 });
    }
  });
}
