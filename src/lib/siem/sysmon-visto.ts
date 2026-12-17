/**
 * Chi manda eventi di Sysmon, tenuto nel database del cliente: la colonna «Sysmon» di Agenti non deve aspettare l'indexer.
 * Si aggiorna con la lettura degli allarmi di Wazuh, dopo un'installazione e aprendo «Attività dei computer».
 */
import type Database from "better-sqlite3";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { corpoUltimi, INDICE_SYSMON, leggiUltimi, type Ultimo } from "./sysmon";

const GIORNO = 86_400_000;

export function creaTabella(db: Database.Database): void {
  db.exec("CREATE TABLE IF NOT EXISTS sysmon_visto (agent_id TEXT PRIMARY KEY, ultimo TEXT NOT NULL, in_24h INTEGER NOT NULL DEFAULT 0)");
}

export function scriviUltimi(db: Database.Database, ultimi: readonly Ultimo[]): void {
  creaTabella(db);
  const metti = db.prepare("INSERT INTO sysmon_visto (agent_id, ultimo, in_24h) VALUES (?, ?, ?) ON CONFLICT(agent_id) DO UPDATE SET ultimo = excluded.ultimo, in_24h = excluded.in_24h");
  db.transaction(() => {
    db.prepare("UPDATE sysmon_visto SET in_24h = 0").run();
    for (const u of ultimi) metti.run(u.agente, u.ultimo, u.in24h);
    // Chi non manda più niente e non è più un agente di Wazuh non resta nell'elenco.
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wazuh_agent'").get())
      db.prepare("DELETE FROM sysmon_visto WHERE in_24h = 0 AND agent_id NOT IN (SELECT agent_id FROM wazuh_agent)").run();
  })();
}

/** Legge l'indexer e scrive. Lancia se non risponde: chi chiama decide se dirlo. Senza indexer configurato non fa niente. */
export async function aggiornaSysmon(db: Database.Database, adesso = Date.now()): Promise<void> {
  const c = getWazuhConfig();
  if (!c.enabled || !c.indexerUrl) return;
  const client = createWazuhIndexerClient({ url: c.indexerUrl, username: c.indexerUsername, password: c.indexerPassword, verifyTls: c.indexerVerifyTls });
  if (!client) return;
  const r = await client.cercaIndice(INDICE_SYSMON, corpoUltimi(new Date(adesso - 30 * GIORNO).toISOString(), new Date(adesso - GIORNO).toISOString()));
  scriviUltimi(db, leggiUltimi(r));
}

export interface ComputerSysmon { hostId: number | null; nome: string; agenti: string[]; in24h: number }

/** I computer che mandano eventi. Un computer con due agenti (rinominato, reinstallato) è uno solo. */
export function computerSysmon(db: Database.Database): ComputerSysmon[] {
  creaTabella(db);
  const righe = db.prepare(
    `SELECT v.agent_id AS agente, v.in_24h AS n, w.host_id AS hostId, COALESCE(NULLIF(h.custom_name, ''), NULLIF(h.hostname, ''), w.name, 'agente ' || v.agent_id) AS nome
     FROM sysmon_visto v LEFT JOIN wazuh_agent w ON w.agent_id = v.agent_id LEFT JOIN hosts h ON h.id = w.host_id`,
  ).all() as Array<{ agente: string; n: number; hostId: number | null; nome: string }>;
  const per = new Map<string, ComputerSysmon>();
  for (const r of righe) {
    const k = r.hostId !== null ? `h${r.hostId}` : `a${r.agente}`;
    const c = per.get(k) ?? { hostId: r.hostId, nome: r.nome, agenti: [], in24h: 0 };
    c.agenti.push(r.agente);
    c.in24h += r.n;
    per.set(k, c);
  }
  return [...per.values()].sort((a, b) => a.nome.localeCompare(b.nome, "it"));
}
