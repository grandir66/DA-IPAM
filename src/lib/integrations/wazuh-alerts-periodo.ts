/**
 * Occorrenze di ogni riga della coda degli allarmi nel PERIODO scelto.
 *
 * Perché: una riga aperta accumula `occurrence_count` dal giorno in cui è nata e la pagina filtra per
 * `last_seen_at`. Con «Ultime 24 ore» la colonna mostrava 22.703 per un «Logon Failure» aperto dal 26/07
 * (Riccardo, 06/12/2026: «ma siamo sicuri che i dati siano veramente delle ultime 24 ore»). Il totale resta,
 * accanto, con la sua data.
 *
 * Due fonti, come le righe: quelle degli agenti si contano sull'indexer (una filters, size 0, nessun
 * documento scaricato), quelle lette dai domain controller (`agent_id` «dc:…», regola «dc-<event id>»)
 * su `dc_evento`. Per ogni riga si conta da max(inizio periodo, prima volta della riga), e mai oltre il
 * suo totale: un evento già preso in carico e poi riaperto non presta i suoi conteggi alla riga nuova.
 * ESET (una riga per macchina colpita, tutte dallo stesso agente) resta senza numero del periodo.
 */
import type { Database } from "better-sqlite3";

export interface RigaPeriodo {
  id: number;
  category: string;
  agent_id: string | null;
  agent_name: string | null;
  rule_id: string | null;
  first_seen_at: string;
  occurrence_count: number;
}

const daQuando = (r: RigaPeriodo, dalle: string) => (r.first_seen_at > dalle ? r.first_seen_at : dalle);
const eDc = (r: RigaPeriodo) => (r.agent_id ?? "").startsWith("dc:") && /^dc-\d+$/.test(r.rule_id ?? "");
const dallIndexer = (r: RigaPeriodo) => !eDc(r) && r.category !== "eset" && !!r.agent_id && !!r.rule_id;

/** Corpo per `aggregaAlert`: un filtro per riga (agente + regola + da quando). Null se nessuna riga si conta lì. */
export function corpoOccorrenzePeriodo(righe: RigaPeriodo[], dalle: string): Record<string, unknown> | null {
  const filtri: Record<string, unknown> = {};
  for (const r of righe.filter(dallIndexer)) {
    filtri[String(r.id)] = { bool: { filter: [
      { term: { "agent.id": r.agent_id } },
      { term: { "rule.id": r.rule_id } },
      { range: { timestamp: { gte: daQuando(r, dalle) } } },
    ] } };
  }
  if (Object.keys(filtri).length === 0) return null;
  return { size: 0, query: { range: { timestamp: { gte: dalle } } }, aggs: { righe: { filters: { filters: filtri } } } };
}

/** Lettura della risposta: id riga → conteggio, mai oltre il totale della riga. */
export function leggiOccorrenzePeriodo(risposta: unknown, righe: RigaPeriodo[]): Record<number, number> {
  const secchi = ((risposta as { aggregations?: { righe?: { buckets?: Record<string, { doc_count?: number }> } } })
    ?.aggregations?.righe?.buckets) ?? {};
  const tetto = new Map(righe.map((r) => [String(r.id), r.occurrence_count]));
  const out: Record<number, number> = {};
  for (const [id, b] of Object.entries(secchi)) {
    if (typeof b?.doc_count !== "number" || !tetto.has(id)) continue;
    out[Number(id)] = Math.min(b.doc_count, tetto.get(id)!);
  }
  return out;
}

/** Le righe dei domain controller, contate su `dc_evento`. Senza la tabella: nessun numero (non zero). */
export function occorrenzeDcPeriodo(db: Database, righe: RigaPeriodo[], dalle: string): Record<number, number> {
  const dc = righe.filter(eDc);
  if (dc.length === 0) return {};
  const c = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='dc_evento'").get();
  if (!c) return {};
  const q = db.prepare("SELECT COUNT(*) AS n FROM dc_evento WHERE dc = ? COLLATE NOCASE AND event_id = ? AND quando >= ?");
  const out: Record<number, number> = {};
  for (const r of dc) {
    const n = (q.get(r.agent_name ?? "", Number((r.rule_id ?? "").slice(3)), daQuando(r, dalle)) as { n: number }).n;
    out[r.id] = Math.min(n, r.occurrence_count);
  }
  return out;
}
