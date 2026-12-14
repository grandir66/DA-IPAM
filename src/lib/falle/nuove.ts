/**
 * «Nuove dell'ultimo periodo» e «Segui» della pagina Falle (Riccardo, 14/12/2026, tavola approvata, oggetti 6-7).
 * Le voci entrate nel KEV di CISA negli ultimi 30 giorni (archivio exploit-feed, scaricato ogni mattina), con EPSS ed
 * Exploit-DB, quante macchine di questa rete le hanno (ESET, CVE dedotte dai servizi, scanner) e cosa dice di fare CISA.
 * Solo dati che ci sono già: nessuna prova verso le macchine.
 */
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { archivioExploit, kevRecenti, type KevRecente } from "@/lib/vuln/exploit-feed/archivio";

export const GIORNI_NUOVE = 30;

export interface Nuova extends KevRecente {
  /** Macchine di questa rete in cui la CVE risulta, da qualunque fonte. */
  macchine: number;
  seguita: boolean;
}

export interface Seguita {
  cve: string;
  nome: string | null;
  aggiuntaDa: string | null;
  aggiuntaIl: string;
  macchine: number;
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

/** Per ogni CVE, quante macchine diverse la hanno (host IPAM, o macchina ESET non abbinata). */
export function macchinePerCve(db: Db, cves: readonly string[]): Map<string, number> {
  const out = new Map<string, Set<string>>();
  if (cves.length === 0) return new Map();
  const segnaposti = cves.map(() => "?").join(",");
  const aggiungi = (righe: { cve: string; chi: string }[]) => {
    for (const r of righe) { const s = out.get(r.cve) ?? new Set<string>(); s.add(r.chi); out.set(r.cve, s); }
  };
  if (tabella(db, "eset_vuln")) {
    aggiungi(db.prepare(`SELECT v.cve AS cve, COALESCE('h' || a.host_id, 'e' || v.macchina_uuid) AS chi FROM eset_vuln v
      LEFT JOIN eset_abbinamento a ON a.macchina_uuid = v.macchina_uuid WHERE v.cve IN (${segnaposti})`).all(...cves) as { cve: string; chi: string }[]);
  }
  if (tabella(db, "cve_inferred")) {
    aggiungi(db.prepare(`SELECT cve_id AS cve, 'h' || host_id AS chi FROM cve_inferred WHERE cve_id IN (${segnaposti})`).all(...cves) as { cve: string; chi: string }[]);
  }
  if (tabella(db, "vuln_findings_attuali")) {
    aggiungi(db.prepare(`SELECT cve_id AS cve, COALESCE('h' || host_id, 'i' || ip) AS chi FROM vuln_findings_attuali WHERE cve_id IN (${segnaposti})`).all(...cves) as { cve: string; chi: string }[]);
  }
  return new Map([...out].map(([k, s]) => [k, s.size]));
}

/** Le nuove dell'ultimo periodo. Dentro `withTenant`. */
export function leggiNuove(giorni = GIORNI_NUOVE): Nuova[] {
  const db = dbCliente();
  const kev = kevRecenti(archivioExploit(), giorni);
  const quante = macchinePerCve(db, kev.map((k) => k.cve));
  const seguite = new Set((db.prepare("SELECT cve FROM falle_seguite").all() as { cve: string }[]).map((r) => r.cve));
  // Quelle che ci riguardano in cima: poi l'ordine del KEV (EPSS, data).
  return kev.map((k) => ({ ...k, macchine: quante.get(k.cve) ?? 0, seguita: seguite.has(k.cve) }))
    .sort((a, b) => Number(b.macchine > 0) - Number(a.macchine > 0));
}

/** Le falle aggiunte a mano, con quante macchine le hanno e la voce del KEV se c'è. Dentro `withTenant`. */
export function leggiSeguite(): Seguita[] {
  const db = dbCliente();
  const righe = db.prepare("SELECT cve, nome, aggiunta_da AS aggiuntaDa, aggiunta_il AS aggiuntaIl FROM falle_seguite ORDER BY aggiunta_il DESC").all() as Omit<Seguita, "macchine" | "kev">[];
  const quante = macchinePerCve(db, righe.map((r) => r.cve));
  const kev = new Map(kevRecenti(archivioExploit(), 3650).map((k) => [k.cve, k]));
  return righe.map((r) => ({ ...r, macchine: quante.get(r.cve) ?? 0, kev: kev.get(r.cve) ?? null }));
}

export const CVE_VALIDA = /^CVE-\d{4}-\d{4,7}$/;

export function segui(cve: string, nome: string | null, chi: string | null): void {
  if (!CVE_VALIDA.test(cve)) throw new Error("CVE non valida");
  dbCliente().prepare("INSERT INTO falle_seguite (cve, nome, aggiunta_da) VALUES (?, ?, ?) ON CONFLICT(cve) DO NOTHING").run(cve, nome?.slice(0, 200) ?? null, chi);
}

export function smettiDiSeguire(cve: string): void {
  dbCliente().prepare("DELETE FROM falle_seguite WHERE cve = ?").run(cve);
}
