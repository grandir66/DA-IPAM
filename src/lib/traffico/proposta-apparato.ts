/**
 * Per un MikroTik in inventario e un collector: com'è messo Traffic Flow (dall'ultima copia della configurazione)
 * e quali comandi dare perché mandi i flussi a quel collector (01/12/2026, piano dei flussi, Task 4).
 * Lato server: tocca il database. Solo lettura: IPAM non scrive niente sull'apparato.
 */
import { isIP } from "node:net";
import { getNetworkDevices } from "@/lib/db-tenant";
import { elencoVersioni, testoVersione } from "@/lib/config-versioni/db";
import { marcaConfigurazione } from "@/lib/config-versioni/normalizza";
import { elencoCollector } from "./lettura";
import { urlCollector } from "./collector-client";
import { leggiTrafficFlow, proposta, type PropostaFlussi, type StatoTrafficFlow } from "./traffic-flow-mikrotik";

export interface PropostaApparato {
  apparato: { id: number; nome: string; indirizzo: string };
  collector: { id: number; nome: string; indirizzo: string };
  /** Quando è stata letta la copia della configurazione da cui viene lo stato: se è vecchia, lo stato può non essere più vero. */
  copiaDel: string;
  stato: StatoTrafficFlow;
  proposta: PropostaFlussi;
}

export type EsitoProposta = { ok: true; dati: PropostaApparato } | { ok: false; stato: 400 | 404; errore: string };

export function propostaPerApparato(deviceId: number, collectorId: number): EsitoProposta {
  const d = getNetworkDevices().find((x) => x.id === deviceId);
  if (!d) return { ok: false, stato: 404, errore: "Apparato non trovato" };
  if (marcaConfigurazione(d.vendor) !== "mikrotik") return { ok: false, stato: 400, errore: "I comandi proposti ci sono solo per i MikroTik" };
  const c = elencoCollector().find((x) => x.id === collectorId);
  if (!c) return { ok: false, stato: 404, errore: "Collector non trovato" };
  const indirizzoCollector = urlCollector(c.url)?.hostname.replace(/^\[|\]$/g, "") ?? "";
  if (isIP(indirizzoCollector) === 0) return { ok: false, stato: 400, errore: "Il collector è registrato per nome: per i comandi serve il suo indirizzo" };
  if (isIP(d.host) === 0) return { ok: false, stato: 400, errore: "L'apparato è in inventario per nome: per i comandi serve il suo indirizzo" };
  const ultima = elencoVersioni(d.id)[0];
  const copia = ultima ? testoVersione(d.id, ultima.id) : null;
  if (!copia) return { ok: false, stato: 400, errore: "Di questo apparato non c'è ancora una copia della configurazione: va letta prima" };
  const stato = leggiTrafficFlow(copia.testo);
  return {
    ok: true,
    dati: {
      apparato: { id: d.id, nome: d.name || d.host, indirizzo: d.host },
      collector: { id: c.id, nome: c.nome, indirizzo: indirizzoCollector },
      copiaDel: copia.versione.letta_il,
      stato,
      proposta: proposta(stato, { collector: indirizzoCollector, router: d.host }),
    },
  };
}
