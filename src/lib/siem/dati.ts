/**
 * Le letture del SIEM dal database del cliente: agenti (`wazuh_agent`), vulnerabilità (`wazuh_vuln`), allarmi aperti
 * (`wazuh_alert_event`) e l'abbinamento con gli host di IPAM. Tutto in sola lettura.
 *
 * Vulnerabilità: 83.511 righe a Domarc il 05/12 (19.943 CVE diverse su 366 programmi). Riccardo, 05/12: «compresi i
 * filtri per evitare l'eccesso di CVE visualizzate». Quindi: di serie la vista **per programma** (aggiornare un
 * programma chiude tutte le sue CVE), solo critiche e alte, solo quelle valide; tutto il resto si chiede col filtro.
 */
import type Database from "better-sqlite3";

const NOME_HOST = "COALESCE(NULLIF(h.custom_name,''), NULLIF(h.hostname,''), h.ip)";

function tabellaEsiste(db: Database.Database, nome: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(nome);
}

/** Confronto di versioni «Wazuh v4.14.8» → [4,14,8]; ciò che non si legge vale 0. */
export function partiVersione(v: string | null | undefined): number[] {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(v ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}

export function confrontaVersioni(a: string | null | undefined, b: string | null | undefined): number {
  const x = partiVersione(a), y = partiVersione(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

/** Versione «vecchia» = minore (major.minor) della più recente vista fra gli agenti del cliente. */
export function versioneVecchia(v: string | null | undefined, recente: string | null): boolean {
  if (!v || !recente) return false;
  const [a, b] = partiVersione(v), [c, d] = partiVersione(recente);
  return a! < c! || (a === c && b! < d!);
}

export interface AgenteSiem {
  id: string;
  nome: string | null;
  ip: string | null;
  stato: string;
  sistema: string | null;
  versione: string | null;
  vecchia: boolean;
  ultimoContatto: string | null;
  hostId: number | null;
  hostNome: string | null;
  hostIp: string | null;
  allarmiAperti: number;
  cveCritiche: number;
  cveAlte: number;
}

export interface RiepilogoAgenti {
  totale: number;
  attivi: number;
  scollegati: number;
  maiCollegati: number;
  senzaHost: number;
  vecchi: number;
  recente: string | null;
}

export function agentiSiem(db: Database.Database): { agenti: AgenteSiem[]; riepilogo: RiepilogoAgenti } {
  if (!tabellaEsiste(db, "wazuh_agent")) return { agenti: [], riepilogo: { totale: 0, attivi: 0, scollegati: 0, maiCollegati: 0, senzaHost: 0, vecchi: 0, recente: null } };
  const allarmi = tabellaEsiste(db, "wazuh_alert_event")
    ? "(SELECT COUNT(*) FROM wazuh_alert_event e WHERE e.agent_id = a.agent_id AND e.acknowledged = 0 AND e.diagnostic = 0)"
    : "0";
  const righe = db.prepare(`
    SELECT a.agent_id AS id, a.name AS nome, a.ip, COALESCE(a.status,'') AS stato,
           TRIM(COALESCE(a.os_name,'') || ' ' || COALESCE(a.os_version,'')) AS sistema, a.agent_version AS versione,
           a.last_keep_alive AS ultimoContatto, a.host_id AS hostId, ${NOME_HOST} AS hostNome, h.ip AS hostIp,
           ${allarmi} AS allarmiAperti,
           (SELECT COUNT(*) FROM wazuh_vuln v WHERE v.agent_id = a.agent_id AND v.severity = 'Critical' AND v.status = 'VALID') AS cveCritiche,
           (SELECT COUNT(*) FROM wazuh_vuln v WHERE v.agent_id = a.agent_id AND v.severity = 'High' AND v.status = 'VALID') AS cveAlte
    FROM wazuh_agent a LEFT JOIN hosts h ON h.id = a.host_id
    WHERE a.agent_id <> '000'
    ORDER BY CASE a.status WHEN 'active' THEN 1 WHEN 'disconnected' THEN 0 ELSE 2 END, a.name COLLATE NOCASE
  `).all() as Array<Omit<AgenteSiem, "vecchia">>;
  const recente = righe.map((r) => r.versione).filter((v): v is string => !!v).sort(confrontaVersioni).at(-1) ?? null;
  const agenti = righe.map((r) => ({ ...r, sistema: r.sistema || null, vecchia: versioneVecchia(r.versione, recente) }));
  return {
    agenti,
    riepilogo: {
      totale: agenti.length,
      attivi: agenti.filter((a) => a.stato === "active").length,
      scollegati: agenti.filter((a) => a.stato === "disconnected").length,
      maiCollegati: agenti.filter((a) => a.stato === "never_connected" || a.stato === "pending").length,
      senzaHost: agenti.filter((a) => a.hostId === null).length,
      vecchi: agenti.filter((a) => a.vecchia).length,
      recente,
    },
  };
}

export function allarmiAperti(db: Database.Database): number {
  if (!tabellaEsiste(db, "wazuh_alert_event")) return 0;
  return (db.prepare("SELECT COUNT(*) AS n FROM wazuh_alert_event WHERE acknowledged = 0 AND diagnostic = 0").get() as { n: number }).n;
}

export const GRAVITA_CVE = ["Critical", "High", "Medium", "Low"] as const;
export type GravitaCve = (typeof GRAVITA_CVE)[number];

export interface RiepilogoCve {
  righe: number;
  cve: number;
  programmi: number;
  agenti: number;
  perGravita: Record<GravitaCve, number>;
}

export function riepilogoCve(db: Database.Database): RiepilogoCve {
  const vuoto: RiepilogoCve = { righe: 0, cve: 0, programmi: 0, agenti: 0, perGravita: { Critical: 0, High: 0, Medium: 0, Low: 0 } };
  if (!tabellaEsiste(db, "wazuh_vuln")) return vuoto;
  const t = db.prepare("SELECT COUNT(*) AS righe, COUNT(DISTINCT cve) AS cve, COUNT(DISTINCT package_name) AS programmi, COUNT(DISTINCT agent_id) AS agenti FROM wazuh_vuln WHERE status = 'VALID'").get() as Omit<RiepilogoCve, "perGravita">;
  const perGravita = { ...vuoto.perGravita };
  for (const r of db.prepare("SELECT severity AS g, COUNT(DISTINCT cve) AS n FROM wazuh_vuln WHERE status = 'VALID' GROUP BY severity").all() as Array<{ g: string; n: number }>) {
    if ((GRAVITA_CVE as readonly string[]).includes(r.g)) perGravita[r.g as GravitaCve] = r.n;
  }
  return { ...t, perGravita };
}

export interface FiltroCve {
  vista: "programmi" | "cve";
  gravita: GravitaCve[];
  cerca?: string;
  agente?: string | null;
  /** Solo le CVE con CVSS 3 da questo punteggio in su (0 = nessun limite). */
  cvssMin?: number;
  pagina?: number;
}

export const CVE_PER_PAGINA = 50;

export interface RigaProgramma { programma: string; versioni: number; cve: number; critiche: number; alte: number; agenti: number; cvssMax: number | null }
export interface RigaCve { cve: string; gravita: string; cvss: number | null; titolo: string | null; programmi: string; agenti: number; pubblicata: string | null }

/** Filtri di serie: per programma, critiche e alte. Il resto si chiede. */
export const FILTRO_CVE_DI_SERIE: FiltroCve = { vista: "programmi", gravita: ["Critical", "High"], cvssMin: 0, pagina: 0 };

export function cveFiltrate(db: Database.Database, f: FiltroCve): { totale: number; righe: Array<RigaProgramma | RigaCve> } {
  if (!tabellaEsiste(db, "wazuh_vuln")) return { totale: 0, righe: [] };
  const gravita = f.gravita.length ? f.gravita : [...GRAVITA_CVE];
  const dove = [`v.status = 'VALID'`, `v.severity IN (${gravita.map(() => "?").join(",")})`];
  const par: Array<string | number> = [...gravita];
  const testo = (f.cerca ?? "").trim();
  if (testo) {
    dove.push("(v.cve LIKE ? OR v.package_name LIKE ? OR v.title LIKE ?)");
    const p = `%${testo}%`;
    par.push(p, p, p);
  }
  if (f.agente) { dove.push("v.agent_id = ?"); par.push(f.agente); }
  if (f.cvssMin && f.cvssMin > 0) { dove.push("COALESCE(v.cvss3_score, v.cvss2_score, 0) >= ?"); par.push(f.cvssMin); }
  const where = dove.join(" AND ");
  const pagina = Math.max(0, f.pagina ?? 0);
  const limite = `LIMIT ${CVE_PER_PAGINA} OFFSET ${pagina * CVE_PER_PAGINA}`;
  if (f.vista === "programmi") {
    const totale = (db.prepare(`SELECT COUNT(DISTINCT package_name) AS n FROM wazuh_vuln v WHERE ${where}`).get(...par) as { n: number }).n;
    const righe = db.prepare(`
      SELECT COALESCE(v.package_name,'(senza nome)') AS programma, COUNT(DISTINCT v.package_version) AS versioni,
             COUNT(DISTINCT v.cve) AS cve, COUNT(DISTINCT CASE WHEN v.severity='Critical' THEN v.cve END) AS critiche,
             COUNT(DISTINCT CASE WHEN v.severity='High' THEN v.cve END) AS alte, COUNT(DISTINCT v.agent_id) AS agenti,
             MAX(COALESCE(v.cvss3_score, v.cvss2_score)) AS cvssMax
      FROM wazuh_vuln v WHERE ${where}
      GROUP BY v.package_name ORDER BY critiche DESC, alte DESC, agenti DESC ${limite}`).all(...par) as RigaProgramma[];
    return { totale, righe };
  }
  const totale = (db.prepare(`SELECT COUNT(DISTINCT cve) AS n FROM wazuh_vuln v WHERE ${where}`).get(...par) as { n: number }).n;
  const righe = db.prepare(`
    SELECT v.cve, CASE MIN(CASE v.severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END) WHEN 1 THEN 'Critical' WHEN 2 THEN 'High' WHEN 3 THEN 'Medium' ELSE 'Low' END AS gravita, MAX(COALESCE(v.cvss3_score, v.cvss2_score)) AS cvss, MAX(v.title) AS titolo,
           GROUP_CONCAT(DISTINCT v.package_name) AS programmi, COUNT(DISTINCT v.agent_id) AS agenti, MAX(v.published) AS pubblicata
    FROM wazuh_vuln v WHERE ${where}
    GROUP BY v.cve ORDER BY cvss DESC, agenti DESC ${limite}`).all(...par) as RigaCve[];
  return { totale, righe };
}

export interface HostAbbinato { hostId: number; nome: string }

/** Agente Wazuh → host di IPAM (l'abbinamento IP → MAC → nome lo fa già `wazuh-sync.ts`). */
export function hostPerAgente(db: Database.Database): Map<string, HostAbbinato> {
  const m = new Map<string, HostAbbinato>();
  if (!tabellaEsiste(db, "wazuh_agent")) return m;
  for (const r of db.prepare(`SELECT a.agent_id AS id, h.id AS hostId, ${NOME_HOST} AS nome FROM wazuh_agent a JOIN hosts h ON h.id = a.host_id`).all() as Array<{ id: string; hostId: number; nome: string }>) {
    m.set(r.id, { hostId: r.hostId, nome: r.nome });
  }
  return m;
}

/** IP → host di IPAM, per gli IP di provenienza e per gli apparati che scrivono via syslog. */
export function hostPerIp(db: Database.Database, ips: readonly string[]): Map<string, HostAbbinato> {
  const m = new Map<string, HostAbbinato>();
  const unici = [...new Set(ips)].slice(0, 500);
  if (!unici.length) return m;
  for (const r of db.prepare(`SELECT h.ip, h.id AS hostId, ${NOME_HOST} AS nome FROM hosts h WHERE h.ip IN (${unici.map(() => "?").join(",")})`).all(...unici) as Array<{ ip: string; hostId: number; nome: string }>) {
    if (!m.has(r.ip)) m.set(r.ip, { hostId: r.hostId, nome: r.nome });
  }
  return m;
}
