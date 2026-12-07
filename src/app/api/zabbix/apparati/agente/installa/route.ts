/**
 * Installa l'agente Zabbix su una Windows via WinRM (07/12/2026, Riccardo: «Sì, falla»). Solo admin. Lo script lo dà
 * il centro (lo stesso del comando da incollare); la credenziale è quella WinRM legata alla macchina in DA-IPAM.
 * Una macchina per chiamata: la finestra le fa una dopo l'altra.
 * 07/12/2026 (Riccardo: «fai l'aggiornamento via SSH per i Linux»): con `sistema: "linux"` lo script va via SSH con la
 * credenziale SSH legata alla macchina (`agente-ssh.ts`).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { connectSsh, execConTempo } from "@/lib/devices/ssh-transport";
import { runWinrmCommand } from "@/lib/devices/winrm-run";
import { opzioneAcquistata } from "@/lib/modules/offerta";
import { caricaSshPerHost, loadWinrmCredentialsForHost } from "@/lib/patch/credentials";
import { installaViaSsh, TETTO_SSH_MS } from "@/lib/zabbix-lettura/agente-ssh";
import { installaViaWinrm, TETTO_MS } from "@/lib/zabbix-lettura/agente-winrm";
import { comandoAgenteApparato, salvaServerActive, serverActiveSalvato } from "@/lib/zabbix-lettura/inserimento";
import { dipendenzeReali } from "@/lib/zabbix-lettura/reale";
import { trasportoTlsPost } from "@/lib/zabbix-lettura/trasporto";

export const maxDuration = 660;

const Corpo = z
  .object({
    ipamId: z.number().int().positive(),
    sistema: z.enum(["windows", "linux"]).optional(),
    hostname: z.string().min(1).max(128),
    database: z.boolean().optional(),
    // Come «Prepara»: l'indirizzo scritto ora vince su quello salvato (07/12: per Domarc non ce n'era, 409).
    serverActive: z.string().regex(/^(?:\d{1,3}\.){3}\d{1,3}$/).nullable().optional(),
  })
  .strict();

export async function POST(req: Request) {
  const session = await requireAdmin();
  if (isAuthError(session)) return session;
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Richiesta non leggibile" }, { status: 400 });
  }
  const p = Corpo.safeParse(corpo);
  if (!p.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  return withTenantFromSession(async () => {
    const d = dipendenzeReali();
    const sistema = p.data.sistema ?? "windows";
    const comando = await comandoAgenteApparato(
      { db: d.db, acquistato: () => opzioneAcquistata("zabbix"), trasportoPost: (base, chiave, impronta) => trasportoTlsPost({ base, chiave, impronta }) },
      { sistema, hostname: p.data.hostname, serverActive: p.data.serverActive ?? serverActiveSalvato(d.db), database: p.data.database },
    );
    if (!comando.ok) {
      return NextResponse.json(
        { error: comando.errore, chiediIndirizzo: comando.status === 409 && /indirizzo/.test(comando.errore) },
        { status: comando.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (p.data.serverActive) salvaServerActive(d.db, p.data.serverActive);
    const r =
      sistema === "linux"
        ? await installaViaSsh(
            {
              credenziali: (id) => caricaSshPerHost(d.db, id, "dall'aggiornamento dell'agente Zabbix"),
              esegui: async (c, comando, stdin) => {
                const conn = await connectSsh({ host: c.host, port: c.port, username: c.username, password: c.password, timeout: 20_000 });
                try {
                  return await execConTempo(conn, comando, TETTO_SSH_MS, stdin);
                } finally {
                  try { conn.end(); } catch { /* già chiusa */ }
                }
              },
            },
            p.data.ipamId,
            comando.esito.comando,
          )
        : await installaViaWinrm(
            {
              credenziali: (id) => loadWinrmCredentialsForHost(d.db, id),
              esegui: (c, script) => runWinrmCommand(c.host, c.port, c.username, c.password, script, true, c.realm ?? undefined, TETTO_MS),
            },
            p.data.ipamId,
            comando.esito.comando,
          );
    // Nel journal chi, dove ed esito; mai credenziali né lo script.
    console.info(`[zabbix/agente-${sistema === "linux" ? "ssh" : "winrm"}] tenant=${d.tenant} host=${p.data.ipamId} (${p.data.hostname}) database=${p.data.database === true} da=${session.user.name ?? "?"} esito=${r.esito}`);
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  });
}
