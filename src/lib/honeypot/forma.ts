/**
 * Honeypot distribuiti (Riccardo, 28/12/2026, tavola approvata): forma, nomi e regole. Senza database: lo usa anche il browser.
 * Un honeypot è un indirizzo finto, ospitato da una sonda, che si presenta alla rete con i suoi finti servizi.
 */
import { ESCHE_SONDA, type EscaSonda } from "@/lib/protezione/esche-sonde-forma";

export type ServizioFinto = EscaSonda;
/** La porta che l'honeypot presenta davvero (le stesse di `porta_vera` in `esche-rete.sh`: una prova le tiene allineate). */
export const SERVIZI_FINTI: Readonly<Record<ServizioFinto, { nome: string; porta: number }>> = {
  smb: { nome: "Condivisione Windows", porta: 445 },
  rdp: { nome: "Desktop remoto", porta: 3389 },
  iis: { nome: "Sito IIS", porta: 80 },
  ftp: { nome: "FTP", porta: 21 },
  ssh: { nome: "SSH", porta: 22 },
  telnet: { nome: "Telnet", porta: 23 },
  mysql: { nome: "MySQL", porta: 3306 },
  web: { nome: "Pagina di login", porta: 8081 },
  php: { nome: "Sito PHP", porta: 8888 },
  java: { nome: "Applicazione Java", porta: 8080 },
  fortimanager: { nome: "FortiManager", porta: 541 },
};
export const ORDINE_SERVIZI = Object.keys(SERVIZI_FINTI) as ServizioFinto[];

/** «Sembra»: sceglie i finti servizi e propone un nome. I servizi si possono poi cambiare uno per uno. */
export const PROFILI = {
  server_windows: { nome: "Server Windows", servizi: ["smb", "rdp", "iis"], proposta: "SRV-ARCHIVIO" },
  server_linux: { nome: "Server Linux", servizi: ["ssh", "ftp", "mysql"], proposta: "SRV-DATI" },
  sito_web: { nome: "Sito web", servizi: ["iis", "php", "web"], proposta: "SRV-WEB" },
  applicazione: { nome: "Server applicativo", servizi: ["java", "mysql", "ssh"], proposta: "SRV-GESTIONALE" },
  nas: { nome: "NAS", servizi: ["smb", "ftp", "ssh"], proposta: "NAS-BACKUP" },
  fortimanager: { nome: "FortiManager", servizi: ["fortimanager", "ssh"], proposta: "FMG-CENTRALE" },
  apparato: { nome: "Apparato di rete", servizi: ["telnet", "ssh"], proposta: "SW-PIANO" },
  su_misura: { nome: "Su misura", servizi: [], proposta: "SRV-HONEYPOT" },
} as const satisfies Record<string, { nome: string; servizi: readonly ServizioFinto[]; proposta: string }>;
export type Profilo = keyof typeof PROFILI;
export const eProfilo = (v: unknown): v is Profilo => typeof v === "string" && Object.hasOwn(PROFILI, v);

/** Stessa regola della sonda (`_NOME` in `collector/esche.py`). */
export const NOME_HONEYPOT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export interface Honeypot {
  id: number;
  collector_id: number;
  nome: string;
  vlan: number | null;
  /** Con la maschera della sua rete: «192.0.2.50/24». */
  indirizzo: string;
  profilo: Profilo;
  servizi: ServizioFinto[];
  acceso: boolean;
  creato_il: string;
  creato_da: string;
}
export type StatoHoneypot = "acceso" | "spento" | "non_risponde" | "occupato" | "non_applicato" | "servizio_fermo" | "vlan_muta";
/** Stato a parole con il segno: Riccardo è daltonico. */
export const STATI_HONEYPOT: Readonly<Record<StatoHoneypot, { segno: "●" | "▲" | "○"; testo: string }>> = {
  acceso: { segno: "●", testo: "acceso" },
  spento: { segno: "○", testo: "spento" },
  non_risponde: { segno: "▲", testo: "la sonda non risponde" },
  occupato: { segno: "▲", testo: "indirizzo già usato" },
  non_applicato: { segno: "▲", testo: "non è sulla sonda" },
  servizio_fermo: { segno: "▲", testo: "servizio fermo" },
  vlan_muta: { segno: "▲", testo: "la VLAN non arriva" },
};

export type StatoSonda = "pronta" | "da_aggiornare" | "da_preparare" | "non_risponde" | "senza_scrittura";
export const STATI_SONDA: Readonly<Record<StatoSonda, { segno: "●" | "▲" | "○"; testo: string }>> = {
  pronta: { segno: "●", testo: "sì" },
  da_aggiornare: { segno: "▲", testo: "va aggiornata" },
  da_preparare: { segno: "○", testo: "da preparare" },
  non_risponde: { segno: "▲", testo: "non risponde" },
  senza_scrittura: { segno: "▲", testo: "manca il gettone di scrittura" },
};

export interface SondaVista {
  id: number;
  nome: string;
  stato: StatoSonda;
  versione: string | null;
  honeypot: number;
  /** L'ultima preparazione chiesta e non finita: codice aperto, o fermo su un errore. */
  preparazione: { aperta: boolean; errore: string | null; scade: string } | null;
}
export interface HoneypotVisto extends Honeypot {
  rete: string | null;
  sonda: string;
  stato: StatoHoneypot;
  /** Negli ultimi 7 giorni. */
  contatti: number;
  da_indirizzi: number;
  ultimo: string | null;
}
export interface ReteVista {
  id: number;
  nome: string;
  cidr: string;
  vlan: number | null;
  dispositivi: number;
  coperta: boolean;
  /** Le sonde che ci arrivano, la più adatta per prima. Vuoto = serve una sonda. */
  sonde: number[];
}
export interface QuadroHoneypot {
  sonde: SondaVista[];
  honeypot: HoneypotVisto[];
  reti: ReteVista[];
  contatti: { quanti: number; indirizzi: number };
  password: boolean;
}
export interface Contatto { il: string; indirizzo: string | null; chi: string | null; servizio: string; porta: number | null; utente: string | null; cosa: string }

export interface DatiHoneypot { nome: string; profilo: Profilo; servizi: ServizioFinto[]; vlan: number | null; indirizzo: string }

const CIDR = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;
const numero = (a: string[]): number => a.reduce((n, x) => n * 256 + Number(x), 0);
export const testoIp = (n: number): string => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");

/** Una rete o un indirizzo con maschera, da /8 a /30. `null` se non è scritto bene. */
export function leggiCidr(testo: string): { ip: number; bit: number; rete: number; ultimo: number } | null {
  const m = CIDR.exec(testo.trim());
  if (!m || m.slice(1, 5).some((x) => Number(x) > 255 || (x.length > 1 && x.startsWith("0")))) return null;
  const bit = Number(m[5]);
  if (bit < 8 || bit > 30) return null;
  const ip = numero(m.slice(1, 5));
  const grandezza = 2 ** (32 - bit);
  const rete = ip - (ip % grandezza);
  return { ip, bit, rete, ultimo: rete + grandezza - 1 };
}
export const soloIp = (conMaschera: string): string => conMaschera.split("/")[0];

/** Gli errori di un honeypot scritto a mano, in italiano; vuoto = a posto. Non guarda se l'indirizzo è libero. */
export function erroriHoneypot(d: DatiHoneypot): string[] {
  const errori: string[] = [];
  if (!NOME_HONEYPOT.test(d.nome)) errori.push("Il nome ha lettere, cifre, punto e trattino, senza spazi, al più 40 caratteri.");
  if (!eProfilo(d.profilo)) errori.push("Scegli a che cosa deve assomigliare.");
  if (!Array.isArray(d.servizi) || d.servizi.length === 0) errori.push("Accendi almeno un finto servizio.");
  else if (new Set(d.servizi).size !== d.servizi.length || d.servizi.some((s) => !(ESCHE_SONDA as readonly string[]).includes(s))) errori.push("C'è un finto servizio che la sonda non conosce.");
  if (d.vlan !== null && !(Number.isInteger(d.vlan) && d.vlan >= 1 && d.vlan <= 4094)) errori.push("La VLAN va da 1 a 4094, o vuota se la rete arriva senza VLAN.");
  const c = typeof d.indirizzo === "string" ? leggiCidr(d.indirizzo) : null;
  if (!c) errori.push("L'indirizzo si scrive con la maschera, per esempio 192.0.2.50/24.");
  else if (c.ip === c.rete || c.ip === c.ultimo) errori.push("È l'indirizzo della rete o il broadcast, non quello di una macchina.");
  return errori;
}

/**
 * Un indirizzo libero da proporre: dall'alto (.250 in una /24) verso il basso, dove stanno di solito meno macchine e DHCP.
 * `occupati` = tutto ciò che DA-IPAM conosce. Se è libero davvero lo controlla poi la sonda, chiedendolo alla rete.
 */
export function proponiIndirizzo(cidr: string, occupati: ReadonlySet<string>): string | null {
  const c = leggiCidr(cidr);
  if (!c) return null;
  const partenza = c.ultimo - (c.bit <= 28 ? 5 : 1);
  const prova = (n: number): boolean => n % 256 !== 0 && n % 256 !== 255 && !occupati.has(testoIp(n));
  const fondo = Math.max(c.rete + 1, partenza - 4096);
  for (let n = partenza; n >= fondo; n--) if (prova(n)) return `${testoIp(n)}/${c.bit}`;
  return null;
}

/** Il nome proposto da un profilo, col numero se è già preso. */
export function proponiNome(profilo: Profilo, presi: readonly string[]): string {
  const base = PROFILI[profilo].proposta;
  const usati = new Set(presi.map((n) => n.toUpperCase()));
  if (!usati.has(base)) return base;
  for (let n = 2; n < 100; n++) if (!usati.has(`${base}${n}`)) return `${base}${n}`;
  return base;
}
