/**
 * Accessi falliti e modifiche agli account, contati PER DATA nell'indice di Wazuh.
 *
 * Non si usa `wazuh_alert_event.occurrence_count`: è il contatore accumulato da quando la riga esiste (mesi), non
 * quello della settimana. Le prime versioni del rapporto lo sommavano e dicevano un numero venti volte più grande
 * del vero (15/12/2026). Se l'indice non risponde il rapporto dice «non controllato», non ripiega su quel contatore.
 *
 * 4776 non si conta: è lo stesso tentativo già scritto come 4625 o 4771.
 */
import type Database from "better-sqlite3";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";

const E = "data.win.eventdata.";
export const EVENTI_ACCOUNT: Record<string, string> = {
  "4720": "account creato", "4722": "account riattivato", "4724": "password reimpostata", "4726": "account cancellato",
  "4728": "aggiunta a un gruppo", "4732": "aggiunta a un gruppo", "4756": "aggiunta a un gruppo", "4738": "account modificato",
};

/** Un modo in cui un account fallisce: su quale macchina, con che tipo di accesso, da dove, perché. */
export interface Modo { macchina: string; tipo: string; motivo: string; ip: string[]; n: number }
export interface AccountFallito { account: string; n: number; modi: Modo[] }
export interface LetturaWazuh {
  falliti: number;
  fallitiPrima: number;
  giorni: { giorno: string; n: number }[];
  account: AccountFallito[];
  /** Tutti gli indirizzi da cui si è provato, non solo quelli degli account in cima. */
  indirizzi: string[];
  modifiche: { evento: string; chi: string; su: string; n: number }[];
}

type B = { key: unknown; key_as_string?: string; doc_count: number } & Record<string, unknown>;
const bs = (x: unknown): B[] => ((x as { buckets?: B[] } | undefined)?.buckets ?? []);
const s = (x: unknown) => String(x ?? "-");

/** Pura: la risposta dell'indice in forma leggibile. */
export function interpreta(a: Record<string, unknown>, m: Record<string, unknown>): LetturaWazuh {
  const g = (a.aggregations ?? {}) as Record<string, Record<string, unknown>>;
  const gm = (m.aggregations ?? {}) as Record<string, unknown>;
  return {
    falliti: Number(g.sett?.doc_count ?? 0),
    fallitiPrima: Number(g.prima?.doc_count ?? 0),
    giorni: bs(g.giorni).map((b) => ({ giorno: s(b.key_as_string).slice(0, 10), n: b.doc_count })),
    account: bs(g.sett?.chi).map((c) => ({
      account: s(c.key),
      n: c.doc_count,
      modi: bs(c.dove).flatMap((d) => bs(d.tipo).map((t) => ({
        macchina: s(d.key),
        tipo: s(t.key),
        motivo: s(bs(t.sub)[0]?.key).toLowerCase(),
        ip: bs(t.ip).map((i) => s(i.key).replace(/^::ffff:/, "")).filter((i) => i !== "-" && i !== "::1" && i !== "127.0.0.1"),
        n: t.doc_count,
      }))).sort((x, y) => y.n - x.n),
    })),
    indirizzi: [...new Set(bs(g.sett?.ip).map((i) => s(i.key).replace(/^::ffff:/, "")))].filter((i) => i !== "-"),
    modifiche: bs(gm.id).flatMap((i) => bs(i.chi).flatMap((c) => bs(c.su).map((u) => ({ evento: s(i.key), chi: s(c.key), su: s(u.key), n: u.doc_count })))),
  };
}

/** null = Wazuh non collegato; errore = collegato ma non ha risposto. */
export async function leggiWazuh(db: Database.Database, adesso = new Date()): Promise<LetturaWazuh | { errore: string } | null> {
  const c = getWazuhConfig();
  if (!c.enabled || !c.indexerUrl) return null;
  let agenti: string[];
  try {
    agenti = (db.prepare("SELECT agent_id FROM wazuh_agent WHERE agent_id <> '000'").all() as { agent_id: string }[]).map((r) => r.agent_id);
  } catch {
    return null;
  }
  if (agenti.length === 0) return null;
  const fa = (g: number) => new Date(adesso.getTime() - g * 86_400_000).toISOString();
  const t = (field: string, size: number, aggs?: object) => ({ terms: { field, size, missing: "-" }, ...(aggs ? { aggs } : {}) });
  const corpo = (eventi: string[], da: string, aggs: object) => ({
    size: 0,
    track_total_hits: false,
    query: { bool: { filter: [
      { range: { "@timestamp": { gte: da, lt: adesso.toISOString() } } },
      { terms: { "data.win.system.eventID": eventi } },
      { terms: { "agent.id": agenti } }, // solo le macchine di questo cliente
    ] } },
    aggs,
  });
  const tra = (da: string, a: string) => ({ range: { "@timestamp": { gte: da, lt: a } } });
  try {
    const x = createWazuhIndexerClient({ url: c.indexerUrl, username: c.indexerUsername, password: c.indexerPassword, verifyTls: c.indexerVerifyTls });
    if (!x) return null;
    const a = await x.aggregaAlert(corpo(["4625", "4771"], fa(14), {
      giorni: { date_histogram: { field: "@timestamp", calendar_interval: "day", time_zone: "Europe/Rome", min_doc_count: 0 } },
      prima: { filter: tra(fa(14), fa(7)) },
      sett: { filter: tra(fa(7), adesso.toISOString()), aggs: { ip: t(`${E}ipAddress`, 1000), chi: t(`${E}targetUserName`, 12, { dove: t("agent.name", 8, { tipo: t(`${E}logonType`, 5, { ip: t(`${E}ipAddress`, 5), sub: t(`${E}subStatus`, 1) }) }) }) } },
    }) as Record<string, unknown>);
    const m = await x.aggregaAlert(corpo(Object.keys(EVENTI_ACCOUNT), fa(7), {
      id: t("data.win.system.eventID", 12, { chi: t(`${E}subjectUserName`, 20, { su: t(`${E}targetUserName`, 20) }) }),
    }) as Record<string, unknown>);
    return interpreta(a, m);
  } catch (e) {
    return { errore: e instanceof Error ? e.message : String(e) };
  }
}
