import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { autoreCorrente } from "@/lib/autore-richiesta";
import { NO_STORE, readJson } from "@/lib/controllers/route-helpers";
import { creaInvito, elencoInviti, InvitoNonValido, MINUTI_INVITO, PASSI_INVITO, situazioneInvito } from "@/lib/traffico/inviti";
import { comandoInvito, hostRichiesta, improntaChiaveIpam } from "@/lib/traffico/invito-rotte";

const Nuovo = z.object({
  tipo: z.enum(["proxmox", "debian"]),
  nome: z.string().max(80),
  indirizzo: z.string().max(20),
  gateway: z.string().max(15),
  vlan_fuori: z.array(z.number().int()).max(32).default([]),
  esportatori: z.array(z.string().max(15)).max(16).default([]),
  esche: z.boolean().default(false),
});

/** GET /api/traffico/sonde/inviti — gli inviti (mai il codice), con la situazione scritta e i nomi dei passi. */
export async function GET() {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(() => {
    try {
      const inviti = elencoInviti().map((i) => ({ ...i, situazione: situazioneInvito(i) }));
      return NextResponse.json({ inviti, passi: PASSI_INVITO, minuti: MINUTI_INVITO, tls: improntaChiaveIpam() !== null }, { headers: NO_STORE });
    } catch (e) {
      console.error("[traffico] elenco inviti:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nel recupero degli inviti" }, { status: 500 });
    }
  });
}

/**
 * POST /api/traffico/sonde/inviti — crea l'invito e risponde `{ invito, comando }`. Il comando (col codice) esce
 * solo qui: non si può rileggere. Senza un certificato di IPAM da cui leggere l'impronta il comando non si genera.
 */
export async function POST(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  return withTenantFromSession(async () => {
    const dati = Nuovo.safeParse(await readJson(req));
    if (!dati.success) {
      return NextResponse.json({ error: "Dati non validi", campi: dati.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
    }
    const pin = improntaChiaveIpam();
    const host = hostRichiesta(req.headers);
    if (!pin || !host) {
      return NextResponse.json({
        error: "IPAM non trova il suo certificato HTTPS: il comando non si può generare. La sonda si registra a mano, più sotto.",
      }, { status: 409 });
    }
    try {
      const { invito, codice } = creaInvito(dati.data, autoreCorrente());
      const comando = comandoInvito(codice, host, pin);
      return NextResponse.json({ invito: { ...invito, situazione: situazioneInvito(invito) }, comando }, { status: 201, headers: NO_STORE });
    } catch (e) {
      if (e instanceof InvitoNonValido) return NextResponse.json({ error: e.message, campi: [e.campo] }, { status: 400 });
      console.error("[traffico] invito non creato:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Errore nella creazione del codice" }, { status: 500 });
    }
  });
}
