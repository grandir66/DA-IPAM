/**
 * L'elenco chiuso delle esche, per l'applicazione e per la pagina (Protezione, tappa 5). Lo stesso elenco sta nel
 * servizio (`scripts/esche/da-ipam-esche.mjs`) e nell'esecutore: una prova li tiene uguali.
 * Va anche nel browser: niente moduli di Node qui.
 */
export const NOMI_ESCHE = ["ftp", "telnet", "smb", "ssh", "mysql", "rdp", "web", "git", "proxy", "mssql", "redis", "vnc", "mongodb", "ntp", "sip", "tftp", "iis", "php", "java", "fortimanager"] as const;
export type NomeEsca = (typeof NOMI_ESCHE)[number];

/**
 * `udp`: l'esca risponde su UDP (le altre su TCP). `registra`: cosa resta di chi la tocca, detto nella pagina.
 * Le esche da `git` in giù (Riccardo, 09/12/2026: «verificare in OpenCanary che altri protocolli possono essere
 * presentati») le sa fare solo OpenCanary: col servizio di DA-IPAM non si accendono (`SOLO_OPENCANARY`).
 */
export const ESCHE: Readonly<Record<NomeEsca, { porta: number; ascolta: number; nome: string; cosa: string; registra: string; udp?: true }>> = {
  ftp: { porta: 21, ascolta: 20021, nome: "FTP", cosa: "chiede nome e password, rifiuta", registra: "nome e password" },
  telnet: { porta: 23, ascolta: 20023, nome: "Telnet", cosa: "chiede nome e password, rifiuta", registra: "nome e password" },
  smb: { porta: 445, ascolta: 20445, nome: "Condivisione Windows (SMB)", cosa: "accetta la connessione e non risponde", registra: "solo il contatto" },
  ssh: { porta: 2222, ascolta: 22222, nome: "SSH finto", cosa: "mostra la versione e chiude", registra: "nome, password, programma" },
  mysql: { porta: 3306, ascolta: 23306, nome: "Database MySQL", cosa: "saluta come un server, poi nega l'accesso", registra: "nome (la password arriva già cifrata)" },
  rdp: { porta: 3389, ascolta: 23389, nome: "Desktop remoto (RDP)", cosa: "accetta la connessione e non risponde", registra: "nome" },
  web: { porta: 8081, ascolta: 28081, nome: "Pagina di login finta", cosa: "mostra un login, rifiuta ogni credenziale", registra: "nome, password, programma" },
  git: { porta: 9418, ascolta: 29418, nome: "Git", cosa: "risponde a chi chiede di clonare", registra: "il repository chiesto" },
  proxy: { porta: 3128, ascolta: 23128, nome: "Proxy web", cosa: "chiede nome e password, rifiuta", registra: "nome e password" },
  mssql: { porta: 1433, ascolta: 21433, nome: "Database SQL Server", cosa: "saluta come un server, poi nega l'accesso", registra: "nome e password" },
  redis: { porta: 6379, ascolta: 26379, nome: "Redis", cosa: "risponde ai comandi, chiede l'accesso", registra: "i comandi; la password di AUTH" },
  vnc: { porta: 5900, ascolta: 25900, nome: "VNC", cosa: "chiede la password, rifiuta", registra: "la password, se è fra le più comuni" },
  mongodb: { porta: 27017, ascolta: 27018, nome: "Database MongoDB", cosa: "saluta come un server, poi nega l'accesso", registra: "nome" },
  ntp: { porta: 123, ascolta: 20123, nome: "NTP", cosa: "riceve il comando «monlist»", registra: "solo il contatto", udp: true },
  sip: { porta: 5060, ascolta: 25060, nome: "Telefonia (SIP)", cosa: "riceve le richieste e non risponde", registra: "solo il contatto", udp: true },
  tftp: { porta: 69, ascolta: 20069, nome: "TFTP", cosa: "riceve la richiesta di un file", registra: "il nome del file chiesto", udp: true },
  // Dal 13/12/2026: esche mirate sulle vulnerabilità recenti. Le fa sempre il servizio di DA-IPAM, anche col motore
  // OpenCanary. Riconoscono la forma della richiesta d'attacco e la scrivono come «segno».
  iis: { porta: 8088, ascolta: 28088, nome: "Sito IIS con ASP.NET", cosa: "risponde come IIS 10, riconosce NemesIIS, IIS2Bleed, OWA", registra: "la richiesta e la vulnerabilità che cerca" },
  php: { porta: 8888, ascolta: 28888, nome: "Sito PHP", cosa: "risponde come Apache con PHP, riconosce PHP2Shell", registra: "la richiesta e la vulnerabilità che cerca" },
  java: { porta: 8180, ascolta: 28180, nome: "Sito Java (Tomcat)", cosa: "risponde come Tomcat, riconosce Java4Shell", registra: "la richiesta e la vulnerabilità che cerca" },
  fortimanager: { porta: 541, ascolta: 20541, nome: "FortiManager", cosa: "accetta la connessione e non risponde", registra: "solo il contatto" },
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
export const SERVE_OPENCANARY: readonly NomeEsca[] = ["ftp", "telnet", "ssh", "mysql", "rdp", "web", "git", "proxy", "mssql", "redis", "vnc", "mongodb", "ntp", "sip", "tftp"];
/** Le esche che esistono solo con OpenCanary: col servizio di DA-IPAM restano spente. */
export const SOLO_OPENCANARY: readonly NomeEsca[] = ["git", "proxy", "mssql", "redis", "vnc", "mongodb", "ntp", "sip", "tftp"];

export interface ConfEsche {
  accese: NomeEsca[];
  /** Risposte lente: chi scansiona resta appeso su ogni porta finta. Solo il servizio nostro le sa fare. */
  lente: boolean;
  motore: MotoreEsche;
  /**
   * OpenCanary passa le password provate a DA-IPAM, che le cifra (Riccardo, 09/12/2026). Spento di serie: allora
   * della password restano solo lunghezza e impronta, come dal 08/12.
   */
  password?: boolean;
}

/** Le esche accese che toccano a ciascun servizio. */
export function divisioneEsche(c: ConfEsche): { nostro: NomeEsca[]; opencanary: NomeEsca[] } {
  if (c.motore !== "opencanary") return { nostro: c.accese.filter((n) => !SOLO_OPENCANARY.includes(n)), opencanary: [] };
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
  return { accese: [...new Set((valori.get("ESCHE") ?? "").split(/[,\s]+/).filter(eNomeEsca))], lente: valori.get("ESCHE_LENTE") === "si", motore: valori.get("ESCHE_MOTORE") === "opencanary" ? "opencanary" : "nostro", password: valori.get("ESCHE_PASSWORD") === "si" };
}

export function scriviConfEsche(c: ConfEsche): string {
  const accese = NOMI_ESCHE.filter((n) => c.accese.includes(n) && (c.motore === "opencanary" || !SOLO_OPENCANARY.includes(n)));
  return `# Scritto da DA-IPAM (Protezione › Esche). Non si esegue: lo leggono da-ipam-accessi.sh e il servizio delle esche.\nESCHE=${accese.join(",")}\nESCHE_LENTE=${c.lente ? "si" : "no"}\nESCHE_MOTORE=${c.motore === "opencanary" ? "opencanary" : "nostro"}\nESCHE_PASSWORD=${c.password ? "si" : "no"}\n`;
}
