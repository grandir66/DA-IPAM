/**
 * L'agente Zabbix aggiornato (o installato) da DA-IPAM via SSH sulle Linux (07/12/2026, Riccardo: «fai
 * l'aggiornamento via SSH per i Linux»), gemello di `agente-winrm.ts`.
 *
 * Lo script è quello del centro DA-Zabbix (`comando_linux`), da eseguire come root; la credenziale è quella SSH
 * legata alla macchina (`caricaSshPerHost`, la stessa del terminale e del modulo patch). La password non va mai
 * sulla riga di comando: viaggia nello stdin, come fa il centro quando installa dal proxy. Se l'utenza è root la
 * riga si scarta; altrimenti la consuma `sudo -S -k` (sempre una riga sola, anche con NOPASSWD, grazie a `-k`),
 * e il resto dello stdin è lo script per `bash -s`.
 *
 * L'esito si legge dai segni dello script (`AGENTE-ATTIVO`, `AGENTE-NON-PARTITO`) e dal codice d'uscita; senza
 * segno né codice è «non so», mai «fatto».
 */
import type { EsitoInstallazione } from "./agente-winrm";

export const COMANDO_REMOTO =
  'if [ "$(id -u)" -eq 0 ]; then read -r _; exec bash -s; else exec sudo -S -k -H -p "" bash -s; fi';

/** apt/dnf più il download dei pacchetti: come il tetto WinRM. */
export const TETTO_SSH_MS = 600_000;

export interface CredenzialeSsh {
  host: string;
  port: number;
  username: string;
  /** Vuota se si entra con la chiave: allora serve root o sudo senza password. */
  password: string;
  privateKey?: string;
  passphrase?: string;
}

export type UscitaSsh = { stdout: string; stderr: string; code: number | undefined };

export interface DipendenzeSsh {
  credenziali: (ipamId: number) => { ok: true; creds: CredenzialeSsh } | { ok: false; motivo: string };
  esegui: (c: CredenzialeSsh, comando: string, stdin: string) => Promise<UscitaSsh>;
}

export function stdinPer(password: string, script: string): string {
  return `${password}\n${script.endsWith("\n") ? script : `${script}\n`}`;
}

/** Ultime righe significative, per il messaggio d'errore (mai la password: non torna in uscita). */
function coda(testo: string, righe = 3): string {
  return testo.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).slice(-righe).join(" · ").slice(0, 300);
}

export function leggiEsitoSsh(u: UscitaSsh): EsitoInstallazione {
  const tutto = `${u.stdout}\n${u.stderr}`;
  const uscita = tutto.slice(-2000);
  const attivo = u.stdout.split(/\r?\n/).find((r) => r.startsWith("AGENTE-ATTIVO"));
  if (attivo && u.code === 0) {
    const versione = attivo.slice("AGENTE-ATTIVO".length).trim();
    return { esito: "fatto", messaggio: `Agente installato e servizio riavviato${versione ? ` (${versione.slice(0, 80)})` : ""}`, uscita };
  }
  if (tutto.includes("AGENTE-NON-PARTITO")) {
    return { esito: "errore", messaggio: "Agente installato ma non parte: guarda /var/log/zabbix/zabbix_agent2.log sulla macchina", uscita };
  }
  if (/sudo: .*(password|incorrect|richiesta|required)|Sorry, try again|is not in the sudoers/i.test(u.stderr)) {
    return { esito: "errore", messaggio: `sudo ha rifiutato l'utenza della credenziale SSH: ${coda(u.stderr, 2)}`, uscita };
  }
  if (u.code === undefined) {
    return { esito: "non_so", messaggio: "La connessione si è chiusa senza esito: controlla il servizio zabbix-agent2 sulla macchina", uscita };
  }
  return { esito: "errore", messaggio: `Script uscito con codice ${u.code}: ${coda(u.stderr || u.stdout) || "nessun messaggio"}`, uscita };
}

export async function installaViaSsh(d: DipendenzeSsh, ipamId: number, script: string): Promise<EsitoInstallazione> {
  const c = d.credenziali(ipamId);
  if (!c.ok) return { esito: "errore", messaggio: c.motivo, uscita: "" };
  try {
    return leggiEsitoSsh(await d.esegui(c.creds, COMANDO_REMOTO, stdinPer(c.creds.password, script)));
  } catch (e) {
    return { esito: "errore", messaggio: e instanceof Error ? e.message : String(e), uscita: "" };
  }
}
