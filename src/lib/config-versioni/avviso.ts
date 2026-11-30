/**
 * Avviso al cambio della configurazione (30/11/2026): quando una copia automatica salva una versione nuova, un messaggio
 * sui canali delle notifiche (email, webhook). Dice quale apparato, quante righe e quali sezioni: **mai i valori**,
 * nemmeno mascherati, perché il messaggio esce dall'installazione. Il dettaglio si guarda nella scheda.
 */
import os from "node:os";
import { dispatchNotification } from "@/lib/notifications/notifier";
import type { NotifiableEvent, NotificationMessage } from "@/lib/notifications/policy";
import type { VersioneConfig } from "./db";

const MAX_SEZIONI = 10;

export interface ApparatoAvviso { id: number; name: string; host: string | null }

/** Oggetto e testo dell'avviso. Puro: lo provano le prove. */
export function testoAvviso(apparato: ApparatoAvviso, v: VersioneConfig, macchina: string): NotificationMessage {
  const nome = apparato.name || apparato.host || `apparato #${apparato.id}`;
  const sezioni = v.sezioni.slice(0, MAX_SEZIONI);
  const altre = v.sezioni.length - sezioni.length;
  const righe = [
    `La configurazione di ${nome}${apparato.host && apparato.host !== nome ? ` (${apparato.host})` : ""} è cambiata.`,
    "",
    `Righe aggiunte: ${v.aggiunte ?? 0} · righe tolte: ${v.tolte ?? 0}`,
    sezioni.length ? `Sezioni toccate: ${sezioni.join(", ")}${altre > 0 ? ` e altre ${altre}` : ""}` : "",
    `Letta il: ${v.letta_il} (UTC), con la scansione automatica`,
    "",
    `Il confronto si guarda in DA-IPAM › scheda dell'apparato › Configurazione › Copie della configurazione.`,
    `Macchina: ${macchina}`,
  ].filter((r, i, a) => r !== "" || a[i - 1] !== "");
  return { subject: `[${macchina}] DA-IPAM: configurazione cambiata su ${nome}`, text: righe.join("\n") };
}

/** Manda l'avviso. Non lancia: ritorna se almeno un canale l'ha preso. */
export async function mandaAvvisoCambio(apparato: ApparatoAvviso, v: VersioneConfig): Promise<boolean> {
  const macchina = os.hostname();
  const message = testoAvviso(apparato, v, macchina);
  const evento: NotifiableEvent = {
    id: v.id, category: "config_cambiata", diagnostic: 0, rule_level: 5, rule_description: message.subject,
    agent_name: apparato.name || apparato.host, event_id: null, target_user: null, source_ip: apparato.host,
    occurrence_count: 1, first_seen_at: v.letta_il, last_seen_at: v.letta_il,
  };
  try {
    const esiti = await dispatchNotification({ kind: "immediate", tenant: macchina, events: [evento], message });
    return esiti.some((e) => e.ok);
  } catch (e) {
    console.error("[config-versioni] avviso non mandato:", e instanceof Error ? e.message : e);
    return false;
  }
}
