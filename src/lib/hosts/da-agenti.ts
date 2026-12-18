/**
 * Un computer che un agente vede e IPAM no diventa un host (Riccardo, 18/12/2026: «ci sono davvero tanti device con agente
 * wazuh o eset che non sono riconosciuti come apparati nella rete», poi «sì a tutto»).
 *
 * Regole decise quel giorno:
 *  - nasce solo da un agente sentito negli ultimi 30 giorni, mai da uno fermo o mai collegato;
 *  - nasce solo dentro una rete che IPAM conosce: fuori (case, reti di altri, VPN) resta un elenco, IPAM non crea reti;
 *  - l'IP e il MAC sono quelli dell'agente, ma non lo identificano: chi è la macchina lo dicono nome e seriale, e la
 *    fusione con la riga della scansione la fa il giro «un asset, una riga» (`asset-unico.ts`), che gira subito dopo;
 *  - un indirizzo già occupato da un host non si tocca (decide l'aggancio), e uno appena archiviato dalla pulizia non
 *    si rifà (trappola del 16/12: chi crea host da una memoria guarda `hosts_archivio`).
 */
import type Database from "better-sqlite3";
import { nomeUtile, seCe, serialeUtile } from "@/lib/agenti/aggancio";
import { parseDbDate } from "@/lib/db-date";

export const GIORNI_AGENTE = 30;

export interface Candidato { fonte: "wazuh" | "eset"; nome: string; ip: string; mac: string | null; seriale: string | null; sentito: string | null; sistema: string | null }
export interface Rete { id: number; cidr: string }
export type Esito =
  | { crea: true; candidato: Candidato; rete: number }
  | { crea: false; candidato: Candidato; perche: "fuori dalle reti" | "indirizzo occupato" | "appena archiviato" | "fermo" | "doppio" };

function ipNum(ip: string): number | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) {
    if (!/^\d{1,3}$/.test(x) || Number(x) > 255) return null;
    n = n * 256 + Number(x);
  }
  return n;
}

export function reteDiIp(ip: string, reti: Rete[]): number | null {
  const n = ipNum(ip);
  if (n === null) return null;
  // La più stretta che lo contiene.
  let meglio: { id: number; bit: number } | null = null;
  for (const r of reti) {
    const [base, b] = r.cidr.split("/");
    const bit = Number(b), bn = ipNum(base);
    if (bn === null || !(bit >= 8 && bit <= 32)) continue;
    const blocco = 2 ** (32 - bit);
    if (Math.floor(n / blocco) === Math.floor(bn / blocco) && (!meglio || bit > meglio.bit)) meglio = { id: r.id, bit };
  }
  return meglio?.id ?? null;
}

const macHex = (m: string | null): string => (m ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();

/** Funzione pura: chi nasce e chi no, con il motivo. `archiviati` = chiavi `rete|ip|MAC` archiviate dopo l'ultima volta che l'agente è stato sentito. */
export function pianoDaAgenti(candidati: Candidato[], reti: Rete[], occupati: Set<string>, archiviati: Set<string>, adesso: number): Esito[] {
  const fuori: Esito[] = [];
  const visti = new Set<string>();
  // Prima i più recenti: lo stesso computer visto da Wazuh e da ESET nasce una volta, all'indirizzo di adesso.
  const ordinati = [...candidati].sort((a, b) => (b.sentito ?? "").localeCompare(a.sentito ?? ""));
  for (const c of ordinati) {
    const quando = c.sentito ? parseDbDate(c.sentito.replace("T", " ").replace(/\..*|Z|\+00:00$/g, "")).getTime() : NaN;
    if (!(adesso - quando <= GIORNI_AGENTE * 86_400_000)) { fuori.push({ crea: false, candidato: c, perche: "fermo" }); continue; }
    const chiave = nomeUtile(c.nome) ?? serialeUtile(c.seriale) ?? c.ip;
    if (visti.has(chiave)) { fuori.push({ crea: false, candidato: c, perche: "doppio" }); continue; }
    visti.add(chiave);
    const rete = reteDiIp(c.ip, reti);
    if (rete === null) { fuori.push({ crea: false, candidato: c, perche: "fuori dalle reti" }); continue; }
    if (occupati.has(`${rete}|${c.ip}`)) { fuori.push({ crea: false, candidato: c, perche: "indirizzo occupato" }); continue; }
    if (archiviati.has(`${rete}|${c.ip}|${macHex(c.mac)}`)) { fuori.push({ crea: false, candidato: c, perche: "appena archiviato" }); continue; }
    fuori.push({ crea: true, candidato: c, rete });
  }
  return fuori;
}

/** Gli agenti che oggi non hanno un host. */
export function leggiCandidati(db: Database.Database): Candidato[] {
  const w = seCe<Candidato>(db, `SELECT 'wazuh' AS fonte, a.name AS nome, a.ip, a.mac, hw.board_serial AS seriale, a.last_keep_alive AS sentito, COALESCE(a.os_name, a.os_platform) AS sistema
    FROM wazuh_agent a LEFT JOIN wazuh_hw hw ON hw.agent_id = a.agent_id
    WHERE a.host_id IS NULL AND a.agent_id <> '000' AND a.status <> 'never_connected' AND a.name IS NOT NULL`);
  const e = seCe<Candidato>(db, `SELECT 'eset' AS fonte, COALESCE(NULLIF(m.hostname, ''), m.nome) AS nome, m.ip_locale AS ip, m.mac, m.seriale, m.ultimo_contatto AS sentito, m.sistema
    FROM eset_macchina m LEFT JOIN eset_abbinamento a ON a.macchina_uuid = m.uuid
    WHERE a.host_id IS NULL AND COALESCE(m.ferma, 0) = 0 AND COALESCE(a.a_mano, 0) = 0`);
  // ESET dà le schede come elenco JSON: basta la prima, l'identità la fanno nome e seriale.
  const primo = (m: string | null): string | null => {
    if (!m?.startsWith("[")) return m;
    try { const l = JSON.parse(m) as unknown; return Array.isArray(l) && typeof l[0] === "string" ? l[0] : null; } catch { return null; }
  };
  return [...w, ...e].map((c) => ({ ...c, mac: primo(c.mac) })).filter((c) => c.ip && ipNum(c.ip) !== null);
}

/** Crea gli host e restituisce il piano intero (anche chi non nasce, per la pagina e il registro). */
export function creaHostDaAgenti(db: Database.Database, adesso = Date.now()): Esito[] {
  const reti = db.prepare("SELECT id, cidr FROM networks").all() as Rete[];
  const occupati = new Set((db.prepare("SELECT network_id || '|' || ip AS k FROM hosts").all() as Array<{ k: string }>).map((r) => r.k));
  const candidati = leggiCandidati(db);
  const archiviati = new Set(
    (seCe<{ k: string; quando: string }>(db, "SELECT network_id || '|' || ip || '|' || COALESCE(mac_hex, '') AS k, archiviato_il AS quando FROM hosts_archivio WHERE recuperato_il IS NULL"))
      .filter((r) => candidati.some((c) => r.k.endsWith(`|${c.ip}|${macHex(c.mac)}`) && (c.sentito ?? "") <= r.quando.replace(" ", "T")))
      .map((r) => r.k),
  );
  const piano = pianoDaAgenti(candidati, reti, occupati, archiviati, adesso);
  const metti = db.prepare(`INSERT INTO hosts (network_id, ip, mac, hostname, hostname_source, serial_number, os_info, status, host_source, last_seen, first_seen, created_at, updated_at, notes)
    VALUES (@rete, @ip, @mac, @nome, 'agente', @seriale, @sistema, 'unknown', 'agente', @visto, datetime('now'), datetime('now'), datetime('now'), @nota)`);
  db.transaction(() => {
    for (const p of piano) {
      if (!p.crea) continue;
      const c = p.candidato;
      const mac = macHex(c.mac).length === 12 ? macHex(c.mac).match(/../g)!.join(":") : null;
      metti.run({
        rete: p.rete, ip: c.ip, mac, nome: c.nome, seriale: serialeUtile(c.seriale) ? c.seriale : null, sistema: c.sistema,
        visto: c.sentito ? c.sentito.replace("T", " ").replace(/\..*|Z|\+00:00$/g, "") : null,
        nota: `Visto solo da ${c.fonte === "wazuh" ? "Wazuh" : "ESET"}: la scansione non l'ha ancora trovato.`,
      });
    }
  })();
  return piano;
}
