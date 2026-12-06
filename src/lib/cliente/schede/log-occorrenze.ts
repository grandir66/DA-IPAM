/**
 * Occorrenze degli avvisi del Log di sicurezza, giorno per giorno, nella finestra dei 7 giorni (Riccardo,
 * 06/12/2026: «sì», alla domanda se contare le occorrenze invece delle righe).
 *
 * Una riga di `wazuh_alert_event` raggruppa N occorrenze dal giorno in cui è nata: contata come «1 avviso»,
 * «Troppi accessi Windows falliti: 4 avvisi» stava accanto a «821 accessi falliti in 24 h». Le fonti sono
 * quelle della colonna Occorrenze degli Allarmi (`wazuh-alerts-periodo.ts`): l'indexer per le righe degli
 * agenti, `dc_evento` per quelle lette dai domain controller. Qui si aggiunge solo la divisione per giorno
 * italiano. Le righe senza conteggio (ESET, indexer spento) restano un avviso nel giorno dell'ultima volta.
 */
import type Database from "better-sqlite3";
import { FUSO_UTENTI } from "@/lib/db-date";
import { corpoOccorrenzePeriodo, type RigaPeriodo } from "@/lib/integrations/wazuh-alerts-periodo";

/** id della riga → giorno italiano YYYY-MM-DD → occorrenze. */
export type OccorrenzeGiorno = Map<number, Map<string, number>>;

const giornoItaliano = (t: number): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO_UTENTI, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

/** Il corpo degli Allarmi, con dentro a ogni riga un istogramma per giorno italiano. Null se nessuna riga va all'indexer. */
export function corpoPerGiorno(righe: RigaPeriodo[], dalle: string): Record<string, unknown> | null {
  const corpo = corpoOccorrenzePeriodo(righe, dalle) as { aggs: { righe: Record<string, unknown> } } | null;
  if (!corpo) return null;
  corpo.aggs.righe.aggs = {
    giorni: { date_histogram: { field: "timestamp", calendar_interval: "1d", time_zone: FUSO_UTENTI, format: "yyyy-MM-dd", min_doc_count: 1 } },
  };
  return corpo;
}

/** Dalla risposta dell'indexer ai conteggi per riga e giorno. */
export function leggiPerGiorno(risposta: unknown): OccorrenzeGiorno {
  const secchi = ((risposta as { aggregations?: { righe?: { buckets?: Record<string, { giorni?: { buckets?: Array<{ key_as_string?: string; doc_count?: number }> } }> } } })
    ?.aggregations?.righe?.buckets) ?? {};
  const out: OccorrenzeGiorno = new Map();
  for (const [id, b] of Object.entries(secchi)) {
    const giorni = new Map<string, number>();
    for (const g of b?.giorni?.buckets ?? []) {
      if (typeof g.key_as_string === "string" && typeof g.doc_count === "number" && g.doc_count > 0) giorni.set(g.key_as_string, g.doc_count);
    }
    out.set(Number(id), giorni);
  }
  return out;
}

const eDc = (r: RigaPeriodo) => (r.agent_id ?? "").startsWith("dc:") && /^dc-\d+$/.test(r.rule_id ?? "");

/** Le righe dei domain controller, contate su `dc_evento` per giorno italiano. Senza la tabella: nessun conteggio. */
export function perGiornoDc(db: Database.Database, righe: RigaPeriodo[], dalle: string): OccorrenzeGiorno {
  const out: OccorrenzeGiorno = new Map();
  const dc = righe.filter(eDc);
  if (dc.length === 0) return out;
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'dc_evento'").get()) return out;
  const q = db.prepare("SELECT quando FROM dc_evento WHERE dc = ? COLLATE NOCASE AND event_id = ? AND quando >= ?");
  for (const r of dc) {
    const da = r.first_seen_at > dalle ? r.first_seen_at : dalle;
    const giorni = new Map<string, number>();
    for (const { quando } of q.all(r.agent_name ?? "", Number((r.rule_id ?? "").slice(3)), da) as Array<{ quando: string }>) {
      const t = Date.parse(quando);
      if (!Number.isFinite(t)) continue;
      const g = giornoItaliano(t);
      giorni.set(g, (giorni.get(g) ?? 0) + 1);
    }
    out.set(r.id, giorni);
  }
  return out;
}
