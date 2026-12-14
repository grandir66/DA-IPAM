/**
 * Il rapporto settimanale parte il lunedì alle 7:00 (ora italiana), solo per i clienti che l'hanno acceso in
 * Opzioni (`automatismo.rapporto_settimanale`, chiave `rapporto.settimanale` = «1»): nasce spento.
 * Stato su globalThis come `assegnatari/job.ts`: le rotte di Next e `server.ts` hanno istanze diverse del modulo.
 */
import cron from "node-cron";
import { getActiveTenants, getTenantByCode } from "@/lib/db-hub";
import { getTenantDb } from "@/lib/db-tenant";
import { inviaRapporto, rapportoAcceso, type Invio } from "./rapporto";

export const CRON_RAPPORTO = "0 7 * * 1";
export const FUSO_RAPPORTO = "Europe/Rome";

const g = globalThis as typeof globalThis & { __rapportoSettimanale?: { avviato: boolean } };

/** L'indirizzo con cui si apre IPAM, per i collegamenti nella posta (lo stesso del login). */
export function indirizzoIpam(): string {
  return process.env.AUTH_URL || process.env.NEXTAUTH_URL || "";
}

export function nomeCliente(codice: string): string {
  try {
    return getTenantByCode(codice)?.ragione_sociale || codice;
  } catch {
    return codice;
  }
}

export async function rapportoAdesso(codice: string, a?: string[]): Promise<Invio> {
  return inviaRapporto(getTenantDb(codice), { cliente: nomeCliente(codice), url: indirizzoIpam(), a });
}

export async function giroRapporti(): Promise<void> {
  for (const t of getActiveTenants()) {
    try {
      if (!rapportoAcceso(getTenantDb(t.codice_cliente))) continue;
      const r = await rapportoAdesso(t.codice_cliente);
      if (!r.ok) console.error(`[rapporto] ${t.codice_cliente}: invio non riuscito: ${r.esito}`);
    } catch (e) {
      console.error(`[rapporto] ${t.codice_cliente}: rapporto non composto:`, e);
    }
  }
}

export function avviaRapportoSettimanale(): void {
  const s = (g.__rapportoSettimanale ??= { avviato: false });
  if (s.avviato) return;
  s.avviato = true;
  cron.schedule(CRON_RAPPORTO, () => void giroRapporti(), { timezone: FUSO_RAPPORTO });
}
