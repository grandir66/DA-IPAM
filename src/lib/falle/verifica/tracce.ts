/**
 * Tracce di compromissione lette sul server (pagina Falle, 14/12/2026). Modulo puro: dal JSON della lettura ai fatti
 * da mostrare. Tutto in sola lettura: file recenti sotto le cartelle dei siti, processi figli di w3wp, rilevamenti di
 * Defender, richieste con caratteri codificati nel percorso nei log di IIS (la forma degli attacchi NemesIIS descritta
 * da Microsoft: virgolette o separatori di riga codificati nel percorso).
 */

export interface Tracce {
  /** File di pagina (.aspx .ashx .asmx .asp .cshtml .config) cambiati negli ultimi 14 giorni sotto le cartelle dei siti. */
  fileNuovi: { percorso: string; quando: string }[];
  /** Processi che hanno w3wp come padre e sono interpreti o comandi (cmd, powershell, whoami…). */
  processiDaW3wp: string[];
  /** Rilevamenti di Microsoft Defender negli ultimi 14 giorni. */
  rilevamenti: string[];
  /** Righe dei log di IIS degli ultimi 3 giorni con caratteri codificati sospetti nel percorso. */
  richiesteSospette: number;
}

export type Gravita = "nessuna" | "da_guardare" | "grave";

const COMANDI = /^(cmd|powershell|pwsh|whoami|net1?|nltest|certutil|rundll32|regsvr32|mshta|wscript|cscript|bitsadmin|csc|curl|wget)\.exe$/i;

/** Dei figli di w3wp contano solo interpreti e comandi: un sito non ha motivo di lanciarli. */
export function processiSospetti(nomi: string[]): string[] {
  return [...new Set(nomi.filter((n) => COMANDI.test(n.trim())))];
}

export function gravitaTracce(t: Tracce): Gravita {
  if (t.processiDaW3wp.length > 0 || t.rilevamenti.length > 0) return "grave";
  if (t.fileNuovi.length > 0 || t.richiesteSospette > 0) return "da_guardare";
  return "nessuna";
}

export function frasiTracce(t: Tracce): string[] {
  const out: string[] = [];
  if (t.processiDaW3wp.length) out.push(`■ IIS ha avviato ${t.processiDaW3wp.join(", ")}`);
  if (t.rilevamenti.length) out.push(`■ Defender: ${t.rilevamenti.slice(0, 2).join("; ")}`);
  if (t.fileNuovi.length) out.push(`▲ ${t.fileNuovi.length === 1 ? "1 pagina nuova o cambiata" : `${t.fileNuovi.length} pagine nuove o cambiate`} nei siti (${t.fileNuovi[0].percorso})`);
  if (t.richiesteSospette > 0) out.push(`▲ ${t.richiesteSospette} richieste con caratteri codificati nei log di IIS (3 giorni)`);
  return out;
}

/** Comando da dare per guardare a mano, quando c'è una traccia. */
export const RIMEDIO_TRACCE = "Isolare il server, conservare i log di IIS, togliere i file trovati dopo averli copiati, cambiare le machineKey e le password usate dal sito";
