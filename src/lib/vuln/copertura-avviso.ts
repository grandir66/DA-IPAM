/**
 * Avviso quando una rete perde la sua scansione (Riccardo, 03/12/2026: «se si verifica un blocco deve essere
 * chiaramente indicato cosa è successo»; avvisi anche fuori da IPAM). Gira dopo ogni importazione dalla sonda:
 * guarda lo stato di ogni rete (`copertura-va.ts`) e manda un messaggio sui canali delle notifiche (posta, webhook)
 * solo per ciò che è NUOVO: una rete già segnalata non si ripete finché non torna a posto.
 */
import os from "node:os";
import { getSetting, setSetting } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications/notifier";
import type { NotifiableEvent, NotificationMessage } from "@/lib/notifications/policy";
import { daGuardare, parolaCopertura } from "./copertura-va";
import type { ReteScansione } from "./scansioni-va-regole";

const CHIAVE = "va_copertura_avvisata";

export function chiaveRete(r: ReteScansione): string {
  return `${r.id}:${r.copertura?.stato}`;
}

/** Cosa segnalare adesso e cosa ricordare. Pura. */
export function daSegnalare(reti: readonly ReteScansione[], giaDette: readonly string[]): { nuove: ReteScansione[]; ricorda: string[] } {
  const guaste = reti.filter((r) => daGuardare(r.copertura?.stato));
  return { nuove: guaste.filter((r) => !giaDette.includes(chiaveRete(r))), ricorda: guaste.map(chiaveRete) };
}

function riga(r: ReteScansione): string {
  const c = r.copertura!;
  const perche = c.stato === "bloccata" ? (r.blocco ? `${r.blocco.motivo} (dal ${r.blocco.bloccata_at} UTC)` : "fermata dalla sonda")
    : c.stato === "scaduta" ? `il giro previsto il ${c.ultimoPrevisto} non c'è stato`
      : (r.ultimaVaErrore ?? "l'ultima scansione non è finita bene");
  return `- ${r.nome}: ${parolaCopertura(c.stato)}. ${perche}. Ultima scansione buona: ${c.ultimaBuona ? `${c.ultimaBuona} UTC` : "nessuna"}.`;
}

export function testoAvvisoCopertura(nuove: readonly ReteScansione[], macchina: string): NotificationMessage {
  return {
    subject: `[${macchina}] DA-IPAM: ${nuove.length === 1 ? "una rete senza scansione VA" : `${nuove.length} reti senza scansione VA`}`,
    text: [
      "Queste reti non hanno la scansione di vulnerabilità che dovevano avere:",
      "",
      ...nuove.map(riga),
      "",
      "Una rete bloccata non viene più scansionata finché una persona non la sblocca.",
      "Si guarda e si sblocca in DA-IPAM › VA › Rapporto.",
      `Macchina: ${macchina}`,
    ].join("\n"),
  };
}

/** Non lancia mai: un avviso che non parte non deve far fallire l'importazione. */
export async function controllaCoperturaVa(): Promise<void> {
  try {
    const { leggiQuadroScansioni } = await import("./scansioni-va");
    const quadro = await leggiQuadroScansioni();
    let gia: string[] = [];
    try { gia = JSON.parse(getSetting(CHIAVE) ?? "[]") as string[]; } catch { gia = []; }
    const { nuove, ricorda } = daSegnalare(quadro.reti, Array.isArray(gia) ? gia : []);
    if (nuove.length > 0) {
      const macchina = os.hostname();
      const message = testoAvvisoCopertura(nuove, macchina);
      const adesso = new Date().toISOString();
      const events: NotifiableEvent[] = nuove.map((r) => ({
        id: r.id, category: "va_scansione_persa", diagnostic: 0, rule_level: 10, rule_description: `${r.nome}: ${parolaCopertura(r.copertura!.stato)}`,
        agent_name: r.nome, event_id: null, target_user: null, source_ip: null, occurrence_count: 1, first_seen_at: adesso, last_seen_at: adesso,
      }));
      const esiti = await dispatchNotification({ kind: "immediate", tenant: macchina, events, message });
      console.warn(`[va-copertura] ${nuove.length} reti da guardare (${nuove.map((r) => `${r.id}:${r.copertura?.stato}`).join(", ")}); canali che l'hanno preso: ${esiti.filter((e) => e.ok).length}/${esiti.length}`);
      // Nessun canale acceso o tutti falliti: non si segna come detto, si riprova al giro dopo.
      if (esiti.length > 0 && !esiti.some((e) => e.ok)) return;
    }
    setSetting(CHIAVE, JSON.stringify(ricorda));
  } catch (e) {
    console.error("[va-copertura] controllo non riuscito:", e instanceof Error ? e.message : e);
  }
}
