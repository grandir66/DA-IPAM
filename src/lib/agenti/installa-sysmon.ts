/**
 * «Installa Sysmon» da «Agenti» (Riccardo, 17/12/2026, tavola approvata, oggetti 1-7). Solo i calcoli, senza database né
 * rete: chi può farlo IPAM, a chi serve un comando, e a chi manca prima Wazuh (gli eventi escono da lì).
 */
import { nelPeriodo, type Computer } from "./copertura";
import { esitoDi, type Esito, type Operazione } from "./installa-wazuh";
import { origineSysmon } from "./sysmon-script";

export interface ProntoSysmon { hostId: number; nome: string; ip: string; sistema: string | null; origine: "funzione" | "scaricato"; server: boolean }
export interface GruppiSysmon {
  pronti: ProntoSysmon[];
  comandi: string[];
  /** Wazuh fermo o assente: prima quello. */
  senzaWazuh: Array<{ nome: string; motivo: "Wazuh fermo" | "senza Wazuh" }>;
}

export function dividiSysmon(computer: readonly Computer[], verificata: (hostId: number) => boolean, adesso: number): GruppiSysmon {
  const out: GruppiSysmon = { pronti: [], comandi: [], senzaWazuh: [] };
  for (const x of nelPeriodo(computer, false, adesso)) {
    if (x.famiglia !== "windows" || x.agenti.sysmon?.stato !== "manca") continue;
    const w = x.agenti.wazuh?.stato;
    if (w !== "attivo") out.senzaWazuh.push({ nome: x.nome, motivo: w === "fermo" ? "Wazuh fermo" : "senza Wazuh" });
    else if (verificata(x.hostId)) out.pronti.push({ hostId: x.hostId, nome: x.nome, ip: x.ip, sistema: x.sistema, origine: origineSysmon(x.sistema), server: x.tipo === "server" });
    else out.comandi.push(x.nome);
  }
  const perNome = (a: string, b: string) => a.localeCompare(b, "it");
  out.pronti.sort((a, b) => Number(a.server) - Number(b.server) || perNome(a.nome, b.nome));
  out.comandi.sort(perNome);
  out.senzaWazuh.sort((a, b) => perNome(a.motivo, b.motivo) || perNome(a.nome, b.nome));
  return out;
}

/** Verde quando arriva un evento dopo l'installazione: come per Wazuh, «installato» da solo non basta. */
export function esitoSysmon(o: Operazione, ultimoEvento: string | null, adesso: number): Pick<Esito, "stato" | "contatto" | "motivo"> {
  const e = esitoDi(o, ultimoEvento, adesso);
  if (e.stato === "non_arriva") return { ...e, motivo: "installato, ma non arrivano eventi: controlla che Wazuh su quel computer sia acceso" };
  return e.motivo ? { ...e, motivo: e.motivo.replace(/^ERROR:\s*/, "") } : e;
}
