/**
 * L'elenco chiuso delle esche, per l'applicazione e per la pagina (Protezione, tappa 5). Lo stesso elenco sta nel
 * servizio (`scripts/esche/da-ipam-esche.mjs`) e nell'esecutore: una prova li tiene uguali.
 * Va anche nel browser: niente moduli di Node qui.
 */
export const NOMI_ESCHE = ["ftp", "telnet", "smb", "ssh", "mysql", "rdp", "web"] as const;
export type NomeEsca = (typeof NOMI_ESCHE)[number];

export const ESCHE: Readonly<Record<NomeEsca, { porta: number; ascolta: number; nome: string; cosa: string }>> = {
  ftp: { porta: 21, ascolta: 20021, nome: "FTP", cosa: "chiede nome e password, rifiuta" },
  telnet: { porta: 23, ascolta: 20023, nome: "Telnet", cosa: "chiede nome e password, rifiuta" },
  smb: { porta: 445, ascolta: 20445, nome: "Condivisione Windows (SMB)", cosa: "accetta la connessione e non risponde" },
  ssh: { porta: 2222, ascolta: 22222, nome: "SSH finto", cosa: "mostra la versione e chiude" },
  mysql: { porta: 3306, ascolta: 23306, nome: "Database MySQL", cosa: "saluta come un server, poi nega l'accesso" },
  rdp: { porta: 3389, ascolta: 23389, nome: "Desktop remoto (RDP)", cosa: "accetta la connessione e non risponde" },
  web: { porta: 8081, ascolta: 28081, nome: "Pagina di login finta", cosa: "mostra un login, rifiuta ogni credenziale" },
};

export function eNomeEsca(v: string): v is NomeEsca {
  return (NOMI_ESCHE as readonly string[]).includes(v);
}

/**
 * Chi fa le esche (Riccardo, 08/12/2026: OpenCanary «per evitare di sviluppare una soluzione separata»).
 * `nostro` = il servizio in `scripts/esche/da-ipam-esche.mjs`; `opencanary` = OpenCanary con il gestore del
 * registro in `scripts/esche/opencanary/daipam_opencanary.py`, che toglie la password prima di scrivere.
 * OpenCanary non ha un SMB che stia in piedi da solo: con `opencanary` l'esca SMB resta al servizio nostro.
 */
export const MOTORI_ESCHE = ["nostro", "opencanary"] as const;
export type MotoreEsche = (typeof MOTORI_ESCHE)[number];
export const SERVE_OPENCANARY: readonly NomeEsca[] = ["ftp", "telnet", "ssh", "mysql", "rdp", "web"];

export interface ConfEsche {
  accese: NomeEsca[];
  /** Risposte lente: chi scansiona resta appeso su ogni porta finta. Solo il servizio nostro le sa fare. */
  lente: boolean;
  motore: MotoreEsche;
}

/** Le esche accese che toccano a ciascun servizio. */
export function divisioneEsche(c: ConfEsche): { nostro: NomeEsca[]; opencanary: NomeEsca[] } {
  if (c.motore !== "opencanary") return { nostro: [...c.accese], opencanary: [] };
  return { nostro: c.accese.filter((n) => !SERVE_OPENCANARY.includes(n)), opencanary: c.accese.filter((n) => SERVE_OPENCANARY.includes(n)) };
}

export function leggiConfEsche(testo: string): ConfEsche {
  const valori = new Map<string, string>();
  for (const grezza of testo.split("\n")) {
    const riga = grezza.trim();
    if (!riga || riga.startsWith("#")) continue;
    const i = riga.indexOf("=");
    if (i > 0) valori.set(riga.slice(0, i), riga.slice(i + 1).trim());
  }
  return { accese: [...new Set((valori.get("ESCHE") ?? "").split(/[,\s]+/).filter(eNomeEsca))], lente: valori.get("ESCHE_LENTE") === "si", motore: valori.get("ESCHE_MOTORE") === "opencanary" ? "opencanary" : "nostro" };
}

export function scriviConfEsche(c: ConfEsche): string {
  const accese = NOMI_ESCHE.filter((n) => c.accese.includes(n));
  return `# Scritto da DA-IPAM (Protezione › Esche). Non si esegue: lo leggono da-ipam-accessi.sh e il servizio delle esche.\nESCHE=${accese.join(",")}\nESCHE_LENTE=${c.lente ? "si" : "no"}\nESCHE_MOTORE=${c.motore === "opencanary" ? "opencanary" : "nostro"}\n`;
}
