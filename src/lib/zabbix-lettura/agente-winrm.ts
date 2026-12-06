/**
 * L'agente Zabbix installato da DA-IPAM via WinRM (07/12/2026, Riccardo: «avendo già accesso tramite WinRM alla
 * macchina non si potrebbe gestire senza dover accedere alla macchina Windows»; cambia la decisione del 13/11
 * «installazione sempre manuale», confermato «Sì, falla»).
 *
 * Lo script è lo stesso del comando da incollare, generato dal centro DA-Zabbix; la credenziale è quella WinRM
 * legata alla macchina (la stessa del modulo patch). Il bridge WinRM non riporta il codice di uscita e scarta
 * stderr quando c'è stdout: lo script si avvolge in un try/catch che stampa un segno leggibile, e senza segno
 * l'esito è «non so», mai «fatto».
 */
import type { WinrmCredentialsResolved } from "@/lib/patch/types";

export const SEGNO_OK = "ESITO-AGENTE=OK";
export const SEGNO_ERRORE = "ESITO-AGENTE=ERRORE";

/** Download e msiexec (due MSI con i componenti per i database) stanno di solito sotto i due minuti. */
export const TETTO_MS = 600_000;

export function avvolgi(script: string): string {
  return `try { ${script}; '${SEGNO_OK}' } catch { '${SEGNO_ERRORE} ' + $_.Exception.Message }`;
}

export type EsitoInstallazione = { esito: "fatto" | "errore" | "non_so"; messaggio: string; uscita: string };

/** Legge l'uscita dello script avvolto. `uscita` è la coda, per chi vuole guardare. */
export function leggiEsito(stdout: string): EsitoInstallazione {
  const uscita = stdout.slice(-2000);
  const righe = stdout.split(/\r?\n/).map((r) => r.trim());
  const errore = righe.find((r) => r.startsWith(SEGNO_ERRORE));
  if (errore) return { esito: "errore", messaggio: errore.slice(SEGNO_ERRORE.length).trim() || "errore senza testo", uscita };
  if (righe.includes(SEGNO_OK)) return { esito: "fatto", messaggio: "Agente installato e servizio riavviato", uscita };
  return { esito: "non_so", messaggio: "La macchina non ha dato l'esito dello script: controlla il servizio «Zabbix Agent 2»", uscita };
}

export interface DipendenzeWinrm {
  credenziali: (ipamId: number) => WinrmCredentialsResolved | null;
  esegui: (c: WinrmCredentialsResolved, script: string) => Promise<string>;
}

export async function installaViaWinrm(d: DipendenzeWinrm, ipamId: number, script: string): Promise<EsitoInstallazione> {
  const c = d.credenziali(ipamId);
  if (!c) return { esito: "errore", messaggio: "Nessuna credenziale WinRM valida legata a questa macchina", uscita: "" };
  try {
    return leggiEsito(await d.esegui(c, avvolgi(script)));
  } catch (e) {
    return { esito: "errore", messaggio: e instanceof Error ? e.message : String(e), uscita: "" };
  }
}
