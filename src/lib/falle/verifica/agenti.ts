/**
 * Il verdetto dagli agenti che il cliente ha già (Riccardo 14/12/2026: «se presente ESET o Wazuh si può usare il suo
 * db per verificare la falla»). Nessun accesso alla macchina: si leggono `eset_vuln` (via `eset_abbinamento`) e
 * `wazuh_vuln` (via `wazuh_agent.host_id`). Una CVE elencata = colpito per quell'agente; in Wazuh lo stato SOLVED =
 * corretto. Il silenzio di un agente non vale «corretto»: l'agente può non conoscere il prodotto.
 */
import type { Verdetto } from "./regola-nemesiis";

type Db = { prepare(sql: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown } };

function tabella(db: Db, nome: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome);
}

export interface RigaAgente { fonte: "ESET" | "Wazuh"; cve: string; oggetto: string | null; risolta: boolean }

export function leggiAgenti(db: Db, hostId: number, cves: readonly string[]): RigaAgente[] {
  if (cves.length === 0) return [];
  const s = cves.map(() => "?").join(",");
  const out: RigaAgente[] = [];
  if (tabella(db, "eset_vuln") && tabella(db, "eset_abbinamento")) {
    for (const r of db.prepare(`SELECT v.cve, COALESCE(v.oggetto, '') || CASE WHEN v.versione IS NOT NULL THEN ' ' || v.versione ELSE '' END AS oggetto
      FROM eset_vuln v JOIN eset_abbinamento a ON a.macchina_uuid = v.macchina_uuid WHERE a.host_id = ? AND v.cve IN (${s})`).all(hostId, ...cves) as { cve: string; oggetto: string }[]) {
      out.push({ fonte: "ESET", cve: r.cve, oggetto: r.oggetto.trim() || null, risolta: false });
    }
  }
  if (tabella(db, "wazuh_vuln") && tabella(db, "wazuh_agent")) {
    for (const r of db.prepare(`SELECT v.cve, COALESCE(v.package_name, '') || ' ' || COALESCE(v.package_version, '') AS oggetto, v.status
      FROM wazuh_vuln v JOIN wazuh_agent a ON a.agent_id = v.agent_id WHERE a.host_id = ? AND v.cve IN (${s})`).all(hostId, ...cves) as { cve: string; oggetto: string; status: string | null }[]) {
      out.push({ fonte: "Wazuh", cve: r.cve, oggetto: r.oggetto.trim() || null, risolta: /SOLVED|OBSOLETE/i.test(r.status ?? "") });
    }
  }
  return out;
}

/** Il verdetto per una falla dalle righe degli agenti; null = gli agenti non ne dicono niente. */
export function verdettoAgenti(righe: RigaAgente[], rimedio: string): Verdetto | null {
  if (righe.length === 0) return null;
  const aperte = righe.filter((r) => !r.risolta);
  if (aperte.length) {
    const r = aperte[0];
    return { esito: "colpito", motivo: `secondo ${[...new Set(aperte.map((x) => x.fonte))].join(" e ")}${r.oggetto ? ` (${r.oggetto})` : ""}`, rimedio };
  }
  return { esito: "corretto", motivo: `risolta secondo ${[...new Set(righe.map((x) => x.fonte))].join(" e ")}`, rimedio: null };
}

/** Le CVE di una falla seguita, anche nella forma «CVE-2026-109618/109619». */
export function cveDiFalla(cve: string): string[] {
  const [base, ...altre] = cve.split("/");
  const anno = base.split("-").slice(0, 2).join("-");
  return [base, ...altre.map((n) => `${anno}-${n}`)];
}
