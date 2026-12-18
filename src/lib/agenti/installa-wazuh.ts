/**
 * «Installa Wazuh» da «Agenti» (Riccardo, 17/12/2026, tavola approvata, oggetti 1-8). Qui solo i calcoli, senza database né
 * rete: chi può farlo IPAM, a chi serve un comando, chi resta fuori, e cosa si dice di un'installazione partita.
 *
 * Due regole sue: si usa solo una credenziale già verificata su quel computer, e niente parte da solo.
 */
import { ms, nelPeriodo, type Computer, type Famiglia } from "./copertura";
import { GIORNI_LONTANO, MINUTI_ATTESA } from "./installa-wazuh-soglie";
import { nomeCorto } from "@/lib/integrations/eset-abbina";
import { gruppiDi, type Profilo } from "./gruppo-wazuh";

export type Via = "WinRM" | "SSH";
/** `profilo`: il gruppo di Wazuh proposto (18/12/2026); null = non si capisce, lo sceglie chi installa. */
export interface Pronto { hostId: number; nome: string; ip: string; sistema: string | null; famiglia: Famiglia; via: Via; visto: string | null; lontano: boolean; profilo: Profilo | null }
export interface Gruppi {
  pronti: Pronto[];
  /** Un comando per sistema e gruppo: macchine dello stesso profilo, stessa riga. */
  comandi: Array<{ famiglia: Famiglia; profilo: Profilo | null; nomi: string[] }>;
  esclusi: Array<{ hostId: number; nome: string; motivo: string }>;
}
export interface Server { nome: string; ip: string | null }

const GIORNO = 86_400_000;
export const viaDi = (f: Famiglia): Via => (f === "windows" ? "WinRM" : "SSH");

/** Gli stessi computer del riquadro «Senza Wazuh», divisi in tre. La somma torna sempre. */
export function dividi(computer: readonly Computer[], server: Server | null, verificata: (hostId: number, via: Via) => boolean, adesso: number, profiloDi: (x: Computer) => Profilo | null = () => null): Gruppi {
  const out: Gruppi = { pronti: [], comandi: [], esclusi: [] };
  const per = new Map<string, { famiglia: Famiglia; profilo: Profilo | null; nomi: string[] }>();
  for (const x of nelPeriodo(computer, false, adesso)) {
    if (x.agenti.wazuh?.stato !== "manca" || !x.famiglia) continue;
    const eIlServer = server !== null && ([x.ip, ...x.altriIp].includes(server.ip ?? server.nome) || nomeCorto(x.nome) === nomeCorto(server.nome));
    if (eIlServer) { out.esclusi.push({ hostId: x.hostId, nome: x.nome, motivo: "è il server di Wazuh" }); continue; }
    const via = viaDi(x.famiglia);
    const profilo = profiloDi(x);
    // Solo l'indirizzo di adesso: su uno vecchio potrebbe rispondere un'altra macchina.
    if (verificata(x.hostId, via)) {
      const t = ms(x.visto);
      out.pronti.push({ hostId: x.hostId, nome: x.nome, ip: x.ip, sistema: x.sistema, famiglia: x.famiglia, via, visto: x.visto, lontano: t === null || adesso - t > GIORNI_LONTANO * GIORNO, profilo });
    } else {
      const chiave = `${x.famiglia}:${profilo ? gruppiDi(profilo) : ""}`;
      const c = per.get(chiave) ?? { famiglia: x.famiglia, profilo, nomi: [] };
      c.nomi.push(x.nome);
      per.set(chiave, c);
    }
  }
  out.pronti.sort((a, b) => Number(a.lontano) - Number(b.lontano) || a.nome.localeCompare(b.nome, "it"));
  const ordine = ["linux", "windows", "macos"];
  out.comandi = [...per.values()]
    .map((c) => ({ ...c, nomi: c.nomi.sort((a, b) => a.localeCompare(b, "it")) }))
    .sort((a, b) => ordine.indexOf(a.famiglia) - ordine.indexOf(b.famiglia) || (a.profilo ? gruppiDi(a.profilo) : "~").localeCompare(b.profilo ? gruppiDi(b.profilo) : "~"));
  return out;
}

export type StatoEsito = "attesa" | "in_corso" | "da_sentire" | "attivo" | "non_arriva" | "non_riuscito" | "tolto";
export interface Operazione { id: number; hostId: number; stato: string; inizio: string | null; fine: string | null; errore: string | null }
export interface Esito { operationId: number; hostId: number; nome: string; stato: StatoEsito; inizio: string | null; fine: string | null; contatto: string | null; motivo: string | null }

/** Verde solo quando l'agente si è presentato a Wazuh dopo l'installazione: «installato» da solo non vuol dire che funziona. */
export function esitoDi(o: Operazione, contatto: string | null, adesso: number): Pick<Esito, "stato" | "contatto" | "motivo"> {
  const sentito = ms(contatto);
  const inizio = ms(o.inizio);
  if (o.stato === "queued") return { stato: "attesa", contatto: null, motivo: null };
  if (o.stato === "cancelled") return { stato: "tolto", contatto: null, motivo: null };
  if (o.stato === "running") {
    return inizio !== null && adesso - inizio > 15 * 60_000
      ? { stato: "non_riuscito", contatto: null, motivo: "interrotta: non si sa se è finita" }
      : { stato: "in_corso", contatto: null, motivo: null };
  }
  if (o.stato === "failed") return { stato: "non_riuscito", contatto: null, motivo: motivo(o.errore) };
  if (sentito !== null && inizio !== null && sentito >= inizio) return { stato: "attivo", contatto, motivo: null };
  const fine = ms(o.fine) ?? adesso;
  return adesso - fine > MINUTI_ATTESA * 60_000
    ? { stato: "non_arriva", contatto: null, motivo: "installato, ma non si presenta: controlla che raggiunga il server di Wazuh sulle porte 1514 e 1515" }
    : { stato: "da_sentire", contatto: null, motivo: null };
}

const MOTIVI: ReadonlyArray<[RegExp, string]> = [
  [/\[auth_failed\]|AUTH_REJECTED|credenziali rifiutate/i, "credenziali rifiutate"],
  [/\[auth_method_unsupported\]/, "SSH non accetta la password: assegna al computer una credenziale SSH a chiave"],
  [/sudo: .*password is required|sudo: .*richiesta una password|sudo: è richiesta/i, "con la chiave serve l'utente root, o sudo senza password"],
  [/Service restart|non ripreso al riavvio/, "interrotta dal riavvio di DA-IPAM"],
  [/not in the sudoers|non è nel file sudoers|incorrect password|password is required|sudo: not found|root\/sudo|Esegui come root/i, "l'utente della credenziale non è amministratore"],
  [/Download MSI failed|MSI non scaricato|Could not resolve|Failed to fetch|Unable to connect to the remote/i, "non scarica il pacchetto da packages.wazuh.com"],
  [/cannot create \/dev\/null/, "/dev/null ha i permessi sbagliati su quella macchina: apt non funziona"],
  [/Package manager non supportato/, "distribuzione senza apt, yum o zypper"],
  [/TCP_CLOSED|TCP_TIMEOUT|\[connect_|\[unreachable\]/, "il computer non risponde"],
  [/BRIDGE_TIMEOUT|Timeout|timed out/i, "non ha finito in tempo"],
];
/** Perché un agente installato tace: lo dice ciò che la macchina ha risposto (a chi punta, cosa scrive nel suo registro). */

export function motivoSilenzio(risposta: string, server: Server | null): string | null {
  const punta = /MANAGER_ATTUALE=(\S+)/.exec(risposta)?.[1] ?? null;
  const gia = risposta.includes("WAZUH_ALREADY_INSTALLED_AND_RUNNING") ? "Wazuh c'era già ed è acceso, ma " : "installato, ma ";
  if (punta && /^'.*'$/.test(punta)) return `${gia}l'indirizzo del server è scritto con gli apici: premi Riprova e IPAM lo corregge`;
  if (punta && server && ![server.nome.toLowerCase(), server.ip].includes(punta.toLowerCase())) return `${gia}punta a un altro server: ${punta}`;
  if (/Invalid group name/.test(risposta) && !risposta.includes("GRUPPO_CORRETTO")) return `${gia}il server rifiuta il gruppo scritto nella sua configurazione: premi Riprova, e se resta così guarda il registro`;
  if (/Duplicate agent name/.test(risposta)) return `${gia}sul server c'è già una macchina con lo stesso nome`;
  if (/Unable to connect|Connection refused|timed out/i.test(risposta)) return `${gia}non raggiunge il server sulle porte 1514 e 1515`;
  return gia.startsWith("Wazuh") ? `${gia}non si presenta: guarda il registro` : null;
}

/** Il perché in parole; se non lo si riconosce, l'ultima riga di ciò che ha risposto la macchina. */
export function motivo(errore: string | null): string {
  const e = (errore ?? "").trim();
  if (!e) return "senza spiegazione: apri il registro";
  return MOTIVI.find(([r]) => r.test(e))?.[1] ?? e.split(/\r?\n/).filter((x) => x.trim()).pop()!.slice(0, 160);
}
