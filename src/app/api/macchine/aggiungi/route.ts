/**
 * POST /api/macchine/aggiungi — la pagina «Aggiungi hypervisor» (17/12/2026).
 * `azione: "collegati"` prova rete, certificato e login senza scrivere niente; `azione: "crea"` rifà la prova e, solo se
 * è verde, crea apparato, voce di accesso e impronta. La password non torna mai indietro.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { creaApparato } from "@/lib/devices/crea-apparato";
import { updateNetworkDevice } from "@/lib/db";
import { collegati, corpoApparato } from "@/lib/macchine/aggiungi";

const Corpo = z.object({
  azione: z.enum(["collegati", "crea"]),
  tipo: z.enum(["proxmox", "esxi", "vcenter"]),
  nome: z.string().max(100).default(""),
  host: z.string().min(1, "Indirizzo richiesto").max(255),
  porta: z.coerce.number().int().min(1).max(65535),
  username: z.string().min(1, "Utente richiesto").max(100),
  password: z.string().min(1, "Password richiesta").max(200),
  impronta_confermata: z.string().max(200).nullable().optional(),
});

export async function POST(request: Request) {
  return withTenantFromSession(async () => {
    const admin = await requireAdmin();
    if (isAuthError(admin)) return admin;
    const p = Corpo.safeParse(await request.json().catch(() => null));
    if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
    const d = p.data;
    const esito = await collegati(d);
    if (d.azione === "collegati" || !esito.pronto) return NextResponse.json({ esito }, { headers: { "Cache-Control": "no-store" } });
    const creato = creaApparato(corpoApparato(d.tipo, d.nome, d.host, d.porta, d.username, d.password));
    if (!creato.ok) return NextResponse.json({ esito, error: creato.error, apparato: creato.status === 409 ? creato.apparato : undefined }, { status: creato.status });
    const letta = esito.certificato?.letta;
    if (d.tipo !== "proxmox" && letta?.autofirmato) updateNetworkDevice(creato.device.id, { tls_sha256: letta.impronta });
    return NextResponse.json({ esito, device_id: creato.device.id }, { status: 201 });
  });
}
