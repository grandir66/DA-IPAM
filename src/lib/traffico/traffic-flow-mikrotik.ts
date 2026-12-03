/**
 * Traffic Flow dei MikroTik (01/12/2026): lo stato letto dalla copia della configurazione (`/export`, che IPAM
 * salva già) e i comandi da proporre perché il router mandi i flussi a un collector. Modulo puro.
 * Piano: `docs/superpowers/plans/2026-12-01-raccolta-flussi-netflow-sflow.md`, Task 4.
 *
 * IPAM **propone**, non applica: i comandi sono testo da copiare.
 *
 * Regola nata da un incidente (01/12, RouterOS 7.24): su una destinazione di Traffic Flow `disable` non ferma
 * l'invio, `enable` ne fa partire un secondo (record doppi, totali gonfiati) e nemmeno `remove` lo ferma. Quindi qui
 * una destinazione si aggiunge una volta, non si disattiva né riattiva mai, e per toglierla davvero si spegne e
 * riaccende Traffic Flow intero.
 */
import { isIP } from "node:net";
import { sezioni } from "@/lib/esposizione/mikrotik";

/** Valori di fabbrica di RouterOS: l'export compatto non li scrive. */
const TIMEOUT_ATTIVO_DI_FABBRICA_S = 1800;
const PORTA_DI_FABBRICA = 2055;
const VERSIONE_DI_FABBRICA = "9";
/** Oltre questo un flusso lungo arriva a blocchi e la finestra da 300 secondi mostra picchi finti. */
export const TIMEOUT_ATTIVO_MASSIMO_S = 60;

export interface DestinazioneFlussi {
  indirizzo: string;
  porta: number;
  /** `1`, `5`, `9` o `ipfix`. */
  versione: string;
  /** Indirizzo di partenza fissato sul router; null = lo sceglie lui dalla rotta. */
  sorgente: string | null;
  disattivata: boolean;
}
export interface StatoTrafficFlow {
  acceso: boolean;
  interfacce: string;
  timeoutAttivoS: number;
  campionato: boolean;
  destinazioni: DestinazioneFlussi[];
}

/** `15s`, `1m`, `1h30m` → secondi; ciò che non si legge → null. */
export function secondi(testo: string): number | null {
  if (!/^(\d+[wdhms])+$/.test(testo)) return null;
  const peso: Record<string, number> = { w: 604_800, d: 86_400, h: 3600, m: 60, s: 1 };
  let tot = 0;
  for (const m of testo.matchAll(/(\d+)([wdhms])/g)) tot += Number(m[1]) * peso[m[2]];
  return tot;
}

export function leggiTrafficFlow(testo: string): StatoTrafficFlow {
  // L'export spezza le righe lunghe con `\` a fine riga: si ricuciono prima di leggerle.
  const s = sezioni(testo.replace(/\\\r?\n\s*/g, ""));
  const generale: Record<string, string> = {};
  for (const c of s.get("/ip traffic-flow") ?? []) if (c.verbo === "set") Object.assign(generale, c.kv);
  const destinazioni: DestinazioneFlussi[] = [];
  for (const c of s.get("/ip traffic-flow target") ?? []) {
    if (c.verbo !== "add" || !c.kv["dst-address"]) continue;
    const sorgente = c.kv["src-address"];
    destinazioni.push({
      indirizzo: c.kv["dst-address"],
      porta: Number(c.kv.port ?? PORTA_DI_FABBRICA) || PORTA_DI_FABBRICA,
      versione: (c.kv.version ?? VERSIONE_DI_FABBRICA).toLowerCase(),
      sorgente: sorgente && sorgente !== "0.0.0.0" ? sorgente : null,
      disattivata: c.kv.disabled === "yes",
    });
  }
  return {
    acceso: generale.enabled === "yes",
    interfacce: generale.interfaces ?? "all",
    timeoutAttivoS: secondi(generale["active-flow-timeout"] ?? "") ?? TIMEOUT_ATTIVO_DI_FABBRICA_S,
    campionato: generale["packet-sampling"] === "yes",
    destinazioni,
  };
}

export type GiudizioFlussi = "spento" | "verso_collector" | "verso_altri" | "timeout_lungo" | "destinazione_disattivata";

/** Dove siamo rispetto a quel collector. Un problema sulla destinazione giusta vince su «verso il collector». */
export function giudizio(s: StatoTrafficFlow, collector: string): GiudizioFlussi {
  if (!s.acceso) return "spento";
  const sua = s.destinazioni.filter((d) => d.indirizzo === collector);
  if (sua.length === 0) return "verso_altri";
  if (sua.every((d) => d.disattivata)) return "destinazione_disattivata";
  if (s.timeoutAttivoS > TIMEOUT_ATTIVO_MASSIMO_S) return "timeout_lungo";
  return "verso_collector";
}

export interface PropostaFlussi {
  giudizio: GiudizioFlussi;
  /** Comandi RouterOS per far arrivare i flussi al collector, nell'ordine in cui vanno dati. Vuoto = non c'è da fare. */
  accendi: string[];
  /** Comandi per smettere davvero di mandare a quel collector. */
  togli: string[];
  /** La riga da mettere in `/etc/collector-traffico/collector.env` sul collector (poi si rilancia `installa.sh`). */
  esportatori: string;
  avvertenze: string[];
}

export function proposta(s: StatoTrafficFlow, dove: { collector: string; router: string }): PropostaFlussi {
  // Finiscono dentro comandi da incollare su un router: solo indirizzi veri.
  if (isIP(dove.collector) === 0 || isIP(dove.router) === 0) throw new Error("Indirizzo non valido");
  const g = giudizio(s, dove.collector);
  const accendi: string[] = [];
  const avvertenze: string[] = [];
  const altre = s.destinazioni.filter((d) => d.indirizzo !== dove.collector).map((d) => d.indirizzo);

  if (g === "spento" || g === "verso_altri") {
    // La destinazione prima, così all'accensione c'è già.
    accendi.push(`/ip traffic-flow target add dst-address=${dove.collector} port=2055 version=ipfix src-address=${dove.router} v9-template-timeout=1m`);
  }
  if (g === "spento") {
    accendi.push("/ip traffic-flow set interfaces=all cache-entries=16k active-flow-timeout=1m inactive-flow-timeout=15s enabled=yes");
  } else if (s.timeoutAttivoS > TIMEOUT_ATTIVO_MASSIMO_S) {
    // Traffic Flow è già acceso: i suoi valori generali servono anche agli altri collector e non si cambiano da soli.
    avvertenze.push(`Traffic Flow è già acceso con active-flow-timeout a ${s.timeoutAttivoS} secondi: i flussi lunghi arrivano a blocchi e le finestre mostrano picchi finti. Portarlo a 1m (/ip traffic-flow set active-flow-timeout=1m) cambia anche ciò che ricevono gli altri collector${altre.length ? ` (${altre.join(", ")})` : ""}.`);
  }
  if (g === "destinazione_disattivata") {
    avvertenze.push("Sul router c'è una destinazione disattivata verso questo collector. Su RouterOS disattivarla non ferma l'invio e riattivarla lo raddoppia: non va riattivata. Si toglie coi comandi qui sotto e poi si aggiunge da capo.");
  }
  if (s.campionato) avvertenze.push("Il router campiona i pacchetti: i totali sono una stima.");
  if (s.acceso && s.interfacce !== "all") avvertenze.push(`Traffic Flow conta solo su: ${s.interfacce}.`);
  for (const d of s.destinazioni) {
    if (d.indirizzo === dove.collector && !d.disattivata && d.versione !== "ipfix") avvertenze.push(`La destinazione verso questo collector usa la versione ${d.versione}: IPFIX porta anche IPv6, interfacce e indirizzi dopo il NAT.`);
    if (d.indirizzo === dove.collector && d.sorgente !== null && d.sorgente !== dove.router) avvertenze.push(`Il router manda da ${d.sorgente}, ma in inventario è ${dove.router}: il collector accetta solo l'indirizzo scritto in ESPORTATORI.`);
  }

  const togli = [
    `/ip traffic-flow target remove [find dst-address=${dove.collector}]`,
    "/ip traffic-flow set enabled=no",
    "/ip traffic-flow set enabled=yes",
  ];
  avvertenze.push(`Per togliere: su RouterOS togliere la destinazione non basta, l'invio continua finché Traffic Flow non si spegne e riaccende. Sono pochi secondi senza flussi${altre.length ? `, anche verso ${altre.join(", ")}` : ""}.`);

  return { giudizio: g, accendi, togli, esportatori: `ESPORTATORI=${s.destinazioni.find((d) => d.indirizzo === dove.collector && d.sorgente)?.sorgente ?? dove.router}`, avvertenze };
}
