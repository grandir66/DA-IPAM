/** Sezioni del testo di una configurazione. Modulo puro senza dipendenze: lo usa anche il browser (confronto). */

/**
 * La sezione di una riga: MikroTik `/ip firewall nat`, Stormshield `### ./Filter/01` e dentro il file `[sezione]` ini.
 * Ritorna l'intestazione se la riga lo è, altrimenti null.
 */
export function intestazione(riga: string): string | null {
  if (/^\/[a-z]/.test(riga)) return riga.trim();
  if (riga.startsWith("### ")) return riga.slice(4).trim();
  if (/^\[[^\]]+\]\s*$/.test(riga)) return riga.trim();
  return null;
}
