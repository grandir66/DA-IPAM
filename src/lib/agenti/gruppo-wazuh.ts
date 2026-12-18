/**
 * In quale gruppo di Wazuh nasce un agente (Riccardo, 18/12/2026: «installare gli agenti in modo molto facile, ognuno nel
 * gruppo giusto»; fino a qui finivano tutti in `default`). Un gruppo di base per tipologia più i ruoli dei server. I gruppi
 * li crea DA-Wazuh sul server; qui solo i calcoli, senza database né rete.
 *
 * Wazuh accetta più gruppi separati da virgola in `WAZUH_AGENT_GROUP` (MSI, deb/rpm e pkg macOS: tabella «Deployment
 * variables» della documentazione 4.14). Un gruppo che il server non ha fa rifiutare la registrazione: `soloPresenti`.
 */
import type { Famiglia } from "./copertura";

export const BASI = [
  { id: "pc-windows", nome: "PC Windows", famiglia: "windows" },
  { id: "notebook-windows", nome: "Notebook Windows", famiglia: "windows" },
  { id: "server-windows", nome: "Server Windows", famiglia: "windows" },
  { id: "dc-windows", nome: "Controller di dominio", famiglia: "windows" },
  { id: "server-linux", nome: "Linux", famiglia: "linux" },
  { id: "macos", nome: "macOS", famiglia: "macos" },
] as const satisfies ReadonlyArray<{ id: string; nome: string; famiglia: Famiglia }>;

export const RUOLI = [
  { id: "ruolo-sql", nome: "SQL Server", funzione: "db_server" },
  { id: "ruolo-iis", nome: "IIS", funzione: "web" },
  { id: "ruolo-fileserver", nome: "File server", funzione: "file_server" },
  { id: "ruolo-hyperv", nome: "Hyper-V", funzione: "hypervisor" },
] as const;

export type Base = (typeof BASI)[number]["id"];
export type Ruolo = (typeof RUOLI)[number]["id"];
export interface Profilo { base: Base; ruoli: Ruolo[] }

/** Ciò che IPAM sa già del computer: famiglia e tipo da «Agenti», classe dell'host, funzioni di `host_funzioni`. */
export interface Segnali {
  famiglia: Famiglia | null;
  sistema: string | null;
  tipo: "client" | "server" | "vm";
  classe: string | null;
  funzioni: readonly string[];
  /** Account in «OU=Domain Controllers» di Active Directory. */
  controllerDominio?: boolean;
}

/** I ruoli valgono solo sui server Windows: i gruppi `ruolo-*` sono per SQL Server, IIS, condivisioni e Hyper-V. */
export const conRuoli = (b: Base): boolean => b === "server-windows" || b === "dc-windows";
export const famigliaDi = (b: Base): Famiglia => BASI.find((x) => x.id === b)!.famiglia;
export const nomeBase = (b: string): string => BASI.find((x) => x.id === b)?.nome ?? b;
export const nomeRuolo = (r: string): string => RUOLI.find((x) => x.id === r)?.nome ?? r;

/** Il profilo proposto, o null se non si capisce: allora la pagina chiede. */
export function gruppoWazuhPer(d: Segnali): Profilo | null {
  if (d.famiglia === "macos") return { base: "macos", ruoli: [] };
  if (d.famiglia === "linux") return { base: "server-linux", ruoli: [] };
  if (d.famiglia !== "windows") return null;
  const s = (d.sistema ?? "").toLowerCase();
  const funzioni = new Set(d.funzioni);
  if (d.classe === "hypervisor") funzioni.add("hypervisor");
  const server = /server/.test(s) || d.classe === "server" || d.classe === "hypervisor" || (d.tipo === "server" && !/windows (7|8|10|11)\b/.test(s));
  let base: Base;
  if (server) base = d.controllerDominio || funzioni.has("ad_ldap") ? "dc-windows" : "server-windows";
  else if (d.classe === "notebook") base = "notebook-windows";
  else if (d.classe === "workstation" || /windows (7|8|8\.1|10|11)\b/.test(s)) base = "pc-windows";
  else return null;
  return { base, ruoli: conRuoli(base) ? RUOLI.filter((r) => funzioni.has(r.funzione)).map((r) => r.id) : [] };
}

/** La stringa per `WAZUH_AGENT_GROUP`: base per prima, poi i ruoli. */
export const gruppiDi = (p: Profilo): string => [p.base, ...p.ruoli].join(",");

/** La scelta arrivata dalla pagina: solo basi e ruoli dell'elenco, mai testo libero (finisce in uno script). */
export function profiloDa(x: unknown): Profilo | null {
  const o = x as { base?: unknown; ruoli?: unknown } | null;
  const base = BASI.find((b) => b.id === o?.base)?.id;
  if (!base) return null;
  const chiesti = Array.isArray(o?.ruoli) ? o.ruoli : [];
  return { base, ruoli: conRuoli(base) ? RUOLI.filter((r) => chiesti.includes(r.id)).map((r) => r.id) : [] };
}

/**
 * Solo i gruppi che il server ha: con uno che non c'è l'agente non si registra affatto. `esistenti` null = elenco non letto,
 * si passano tutti (li crea DA-Wazuh). Se non ne resta nessuno, `default`; i tolti si dicono, non si perdono.
 */
export function soloPresenti(p: Profilo, esistenti: ReadonlySet<string> | null): { gruppi: string; mancanti: string[] } {
  const tutti = [p.base, ...p.ruoli];
  if (!esistenti) return { gruppi: tutti.join(","), mancanti: [] };
  const ci = tutti.filter((g) => esistenti.has(g));
  return { gruppi: ci.length > 0 ? ci.join(",") : "default", mancanti: tutti.filter((g) => !esistenti.has(g)) };
}

/**
 * Il profilo con cui parte una macchina: quello scelto nella finestra, altrimenti il proposto. Una scelta di un altro
 * sistema (un `server-linux` su un Windows) si rifiuta: l'MSI finirebbe nel gruppo sbagliato (revisione del 18/12/2026).
 */
export function profiloPerMacchina(chiesto: unknown, famiglia: Famiglia, proposto: Profilo | null): Profilo | null | "altro_sistema" {
  const scelto = chiesto === undefined || chiesto === null ? null : profiloDa(chiesto);
  if (scelto && famigliaDi(scelto.base) !== famiglia) return "altro_sistema";
  return scelto ?? proposto;
}
