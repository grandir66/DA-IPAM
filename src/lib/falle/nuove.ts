/**
 * «Nuove dell'ultimo periodo» e «Segui» della pagina Falle (Riccardo, 14/12/2026, tavola approvata, oggetti 6-7).
 * Le voci entrate nel KEV di CISA negli ultimi 30 giorni (archivio exploit-feed, scaricato ogni mattina), con EPSS ed
 * Exploit-DB, quante macchine di questa rete le hanno (ESET, CVE dedotte dai servizi, scanner) e cosa dice di fare CISA.
 * Solo dati che ci sono già: nessuna prova verso le macchine.
 */
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { fallaDiCve } from "./falle-del-momento";
import { archivioExploit, kevRecenti, type KevRecente } from "@/lib/vuln/exploit-feed/archivio";

export const GIORNI_NUOVE = 30;

export interface Nuova extends KevRecente {
  /** Macchine di questa rete in cui la CVE risulta, da qualunque fonte. */
  macchine: number;
  /** I loro nomi (i primi), per dire quali e non solo quante. */
  nomi: Macchina[];
  seguita: boolean;
  /** La falla fissa a cui appartiene (NemesIIS…): già seguita, con verifica e rimedio nostri. */
  fallaFissa: string | null;
}

export interface Macchina { hostId: number | null; nome: string }

export interface Seguita {
  cve: string;
  nome: string | null;
  aggiuntaDa: string | null;
  aggiuntaIl: string;
  macchine: number;
  nomi: Macchina[];
  kev: KevRecente | null;
}

type Db = ReturnType<typeof getTenantDb>;

function dbCliente(): Db {
  const codice = getCurrentTenantCode();
  if (!codice) throw new Error("falle: fuori dal contesto del cliente");
  return getTenantDb(codice);
}

function tabella(db: Db, nome: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome);
}

/** Per ogni CVE, le macchine diverse che la hanno (host IPAM, o macchina ESET non abbinata), col nome. */
export function macchinePerCve(db: Db, cves: readonly string[]): Map<string, Macchina[]> {
  const out = new Map<string, Map<string, Macchina>>();
  if (cves.length === 0) return new Map();
  const segnaposti = cves.map(() => "?").join(",");
  const aggiungi = (righe: { cve: string; chi: string; hostId: number | null; nome: string | null }[]) => {
    for (const r of righe) {
      const m = out.get(r.cve) ?? new Map<string, Macchina>();
      if (!m.has(r.chi)) m.set(r.chi, { hostId: r.hostId, nome: r.nome ?? r.chi.slice(1) });
      out.set(r.cve, m);
    }
  };
  const NOME = "COALESCE(NULLIF(h.custom_name,''), NULLIF(h.hostname,''), h.ip)";
  if (tabella(db, "eset_vuln")) {
    aggiungi(db.prepare(`SELECT v.cve AS cve, COALESCE('h' || a.host_id, 'e' || v.macchina_uuid) AS chi, a.host_id AS hostId,
      COALESCE(${NOME}, (SELECT nome FROM eset_macchina m WHERE m.uuid = v.macchina_uuid)) AS nome
      FROM eset_vuln v LEFT JOIN eset_abbinamento a ON a.macchina_uuid = v.macchina_uuid LEFT JOIN hosts h ON h.id = a.host_id
      WHERE v.cve IN (${segnaposti})`).all(...cves) as never[]);
  }
  if (tabella(db, "wazuh_vuln") && tabella(db, "wazuh_agent")) {
    aggiungi(db.prepare(`SELECT w.cve AS cve, COALESCE('h' || g.host_id, 'w' || g.agent_id) AS chi, g.host_id AS hostId,
      COALESCE(${NOME}, g.name, g.ip) AS nome FROM wazuh_vuln w JOIN wazuh_agent g ON g.agent_id = w.agent_id LEFT JOIN hosts h ON h.id = g.host_id
      WHERE w.cve IN (${segnaposti}) AND COALESCE(w.status, 'VALID') NOT IN ('SOLVED', 'OBSOLETE')`).all(...cves) as never[]);
  }
  if (tabella(db, "cve_inferred")) {
    aggiungi(db.prepare(`SELECT c.cve_id AS cve, 'h' || c.host_id AS chi, c.host_id AS hostId, ${NOME} AS nome FROM cve_inferred c
      LEFT JOIN hosts h ON h.id = c.host_id WHERE c.cve_id IN (${segnaposti})`).all(...cves) as never[]);
  }
  if (tabella(db, "vuln_findings_attuali")) {
    aggiungi(db.prepare(`SELECT f.cve_id AS cve, COALESCE('h' || f.host_id, 'i' || f.ip) AS chi, f.host_id AS hostId, COALESCE(${NOME}, f.ip) AS nome
      FROM vuln_findings_attuali f LEFT JOIN hosts h ON h.id = f.host_id WHERE f.cve_id IN (${segnaposti})`).all(...cves) as never[]);
  }
  return new Map([...out].map(([k, m]) => [k, [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome))]));
}

/** Le nuove dell'ultimo periodo. Dentro `withTenant`. */
export function leggiNuove(giorni = GIORNI_NUOVE): Nuova[] {
  const db = dbCliente();
  const kev = kevRecenti(archivioExploit(), giorni);
  const quante = macchinePerCve(db, kev.map((k) => k.cve));
  const seguite = new Set((db.prepare("SELECT cve FROM falle_seguite").all() as { cve: string }[]).map((r) => r.cve));
  // Quelle che ci riguardano in cima: poi l'ordine del KEV (EPSS, data).
  return kev.map((k) => {
    const nomi = quante.get(k.cve) ?? [];
    const fissa = fallaDiCve(k.cve);
    return { ...k, macchine: nomi.length, nomi, seguita: seguite.has(k.cve) || !!fissa, fallaFissa: fissa?.nome ?? null };
  })
    .sort((a, b) => Number(b.macchine > 0) - Number(a.macchine > 0));
}

/** Le falle aggiunte a mano, con quante macchine le hanno e la voce del KEV se c'è. Dentro `withTenant`. */
export function leggiSeguite(): Seguita[] {
  const db = dbCliente();
  const righe = db.prepare("SELECT cve, nome, aggiunta_da AS aggiuntaDa, aggiunta_il AS aggiuntaIl FROM falle_seguite ORDER BY aggiunta_il DESC").all() as Omit<Seguita, "macchine" | "kev">[];
  const quante = macchinePerCve(db, righe.map((r) => r.cve));
  const kev = new Map(kevRecenti(archivioExploit(), 3650).map((k) => [k.cve, k]));
  return righe.filter((r) => !fallaDiCve(r.cve)).map((r) => ({ ...r, macchine: quante.get(r.cve)?.length ?? 0, nomi: quante.get(r.cve) ?? [], kev: kev.get(r.cve) ?? null }));
}

export const CVE_VALIDA = /^CVE-\d{4}-\d{4,7}$/;

export function segui(cve: string, nome: string | null, chi: string | null): void {
  if (!CVE_VALIDA.test(cve)) throw new Error("CVE non valida");
  dbCliente().prepare("INSERT INTO falle_seguite (cve, nome, aggiunta_da) VALUES (?, ?, ?) ON CONFLICT(cve) DO NOTHING").run(cve, nome?.slice(0, 200) ?? null, chi);
}

export function smettiDiSeguire(cve: string): void {
  dbCliente().prepare("DELETE FROM falle_seguite WHERE cve = ?").run(cve);
}
