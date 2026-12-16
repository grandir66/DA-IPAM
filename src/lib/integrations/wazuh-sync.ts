/**
 * Sync Wazuh → tenant DB.
 *
 * Logica:
 *   1. Recupera la lista agent dal manager Wazuh.
 *   2. Per ogni agent (agganciato o meno) persiste: agent meta, HW, OS,
 *      software completo (replace), vulnerability complete (replace).
 *   3. Elimina gli agent non più presenti su Wazuh.
 *   4. Aggancia gli agent ai computer per nome e seriale, mai per IP
 *      (`wazuh-aggancio.ts`), poi arricchisce gli host.
 *
 * Da chiamare dentro `withTenant(code, () => syncWazuhForTenant())`.
 */

import { aggiornaIpFidati } from "./ip-fidati";
import { dimenticaMemoriaBreve } from "../memoria-breve";
import { getCurrentTenantCode, getTenantDb } from "../db-tenant";
import { ricollegaAgentiWazuh } from "./wazuh-aggancio";
import { normalizeMac } from "../utils";
import { getWazuhConfig } from "./wazuh-config";
import { createWazuhClient, WazuhClient, type WazuhAgent, type WazuhSyscollectorNetiface } from "./wazuh-api";
import {
  createWazuhIndexerClient,
  indexerDocToWazuhVuln,
  type WazuhIndexerClient,
} from "./wazuh-indexer-api";
import {
  upsertWazuhAgent,
  upsertWazuhHw,
  upsertWazuhOs,
  replaceSoftwareForAgent,
  replaceVulnsForAgent,
  replacePortsForAgent,
  replaceHotfixesForAgent,
  replaceNetifacesForAgent,
  replaceNetaddrsForAgent,
  replaceProcessesForAgent,
  replaceServicesForAgent,
  replaceNetprotoForAgent,
  deleteWazuhAgentsExcept,
  enrichHostFromWazuh,
  getWazuhAgentByAgentId,
  getWazuhAgentByHostId,
  type WazuhAgentRow,
} from "./wazuh-db";

export interface WazuhSyncResult {
  tenantCode: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  totalAgents: number;
  matchedHosts: number;
  softwareRows: number;
  vulnRows: number;
  portRows: number;
  hotfixRows: number;
  netaddrRows: number;
  processRows: number;
  serviceRows: number;
  netprotoRows: number;
  hostsEnriched: number;
  removedAgents: number;
  errors: string[];
}

/** Le schede di rete dell'agente e il primo MAC vero (informativo: fra PC non aggancia niente). */
async function leggiSchede(client: WazuhClient, agentId: string): Promise<{ primaryMac: string | null; netifaces: WazuhSyscollectorNetiface[] }> {
  try {
    const netifaces = await client.getNetifaces(agentId);
    const mac = netifaces.map((n) => (n.mac ? normalizeMac(n.mac) : null)).find((m) => m && m !== "00:00:00:00:00:00");
    return { primaryMac: mac ?? null, netifaces };
  } catch {
    return { primaryMac: null, netifaces: [] }; // netiface può essere vuoto / non disponibile
  }
}

function dbDelCliente() {
  const codice = getCurrentTenantCode();
  if (!codice) throw new Error("Nessun contesto tenant attivo");
  return getTenantDb(codice);
}

/** Recupera vulnerabilities da indexer se configurato, altrimenti dal manager API (legacy < 4.8). */
async function fetchVulnsForAgent(
  agentId: string,
  manager: WazuhClient,
  indexer: WazuhIndexerClient | null,
): Promise<Parameters<typeof replaceVulnsForAgent>[1]> {
  if (indexer) {
    const docs = await indexer.getVulnerabilitiesForAgent(agentId);
    return docs.map(indexerDocToWazuhVuln);
  }
  return manager.getVulnerabilities(agentId);
}

/**
 * Sincronizza un singolo agent (utile per refresh on-demand dalla scheda host).
 * Da chiamare dentro withTenant. Lancia eccezione su errori di connessione.
 */
export async function syncSingleAgent(agentId: string): Promise<void> {
  const cfg = getWazuhConfig();
  if (!cfg.enabled) throw new Error("Integrazione Wazuh disabilitata");
  const client = createWazuhClient(cfg);
  if (!client) throw new Error("Configurazione Wazuh incompleta");
  const indexer = createWazuhIndexerClient({
    url: cfg.indexerUrl,
    username: cfg.indexerUsername,
    password: cfg.indexerPassword,
    verifyTls: cfg.indexerVerifyTls,
  });

  const all = await client.listAgents(true);
  const agent = all.find((a) => a.id === agentId);
  if (!agent) throw new Error(`Agent ${agentId} non trovato su Wazuh`);

  const { primaryMac, netifaces } = await leggiSchede(client, agent.id);
  upsertWazuhAgent(agent, primaryMac);
  replaceNetifacesForAgent(agent.id, netifaces);

  const [hw, os, pkgs, ports, hotfixes, netaddrs, vulns, processes, services, netproto] = await Promise.all([
    client.getHardware(agent.id),
    client.getOs(agent.id),
    client.getPackages(agent.id),
    client.getPorts(agent.id),
    client.getHotfixes(agent.id),
    client.getNetaddrs(agent.id),
    fetchVulnsForAgent(agent.id, client, indexer),
    client.getProcesses(agent.id),
    client.getServices(agent.id),
    client.getNetproto(agent.id),
  ]);
  if (hw) upsertWazuhHw(agent.id, hw);
  if (os) upsertWazuhOs(agent.id, os);
  ricollegaAgentiWazuh(dbDelCliente());
  const hostId = getWazuhAgentByAgentId(agent.id)?.host_id ?? null;
  if (hostId && (hw || os)) {
    enrichHostFromWazuh(hostId, hw, os);
    const { recomputeAttributionSafe } = await import("@/lib/attribution/recompute");
    recomputeAttributionSafe(hostId, "scan");
  }
  replaceSoftwareForAgent(agent.id, pkgs);
  replacePortsForAgent(agent.id, ports);
  replaceHotfixesForAgent(agent.id, hotfixes);
  replaceNetaddrsForAgent(agent.id, netaddrs);
  replaceVulnsForAgent(agent.id, vulns);
  replaceProcessesForAgent(agent.id, processes);
  replaceServicesForAgent(agent.id, services);
  replaceNetprotoForAgent(agent.id, netproto);
}

/**
 * Sync full tenant. Da chiamare dentro withTenant(code, ...).
 */
export async function syncWazuhForTenant(): Promise<WazuhSyncResult> {
  const tenantCode = getCurrentTenantCode();
  if (!tenantCode) throw new Error("Nessun contesto tenant attivo");

  const startedAt = new Date();
  const result: WazuhSyncResult = {
    tenantCode,
    startedAt: startedAt.toISOString(),
    finishedAt: "",
    durationMs: 0,
    totalAgents: 0,
    matchedHosts: 0,
    softwareRows: 0,
    vulnRows: 0,
    portRows: 0,
    hotfixRows: 0,
    netaddrRows: 0,
    processRows: 0,
    serviceRows: 0,
    netprotoRows: 0,
    hostsEnriched: 0,
    removedAgents: 0,
    errors: [],
  };

  const cfg = getWazuhConfig();
  if (!cfg.enabled) {
    result.errors.push("Integrazione Wazuh disabilitata");
    return finalize(result, startedAt);
  }
  const client = createWazuhClient(cfg);
  if (!client) {
    result.errors.push("Configurazione Wazuh incompleta (url/username/password)");
    return finalize(result, startedAt);
  }
  const indexer = createWazuhIndexerClient({
    url: cfg.indexerUrl,
    username: cfg.indexerUsername,
    password: cfg.indexerPassword,
    verifyTls: cfg.indexerVerifyTls,
  });

  let agents: WazuhAgent[];
  try {
    agents = await client.listAgents();
  } catch (e) {
    result.errors.push(`Lista agent fallita: ${(e as Error).message}`);
    return finalize(result, startedAt);
  }
  result.totalAgents = agents.length;

  // IP fidati del modulo ip-fidati di DA-Wazuh (07/12/2026): un errore si dice, non ferma il giro
  const erroreFidati = await aggiornaIpFidati((nome) => client.getRuleFileRaw(nome));
  if (erroreFidati) result.errors.push(erroreFidati);

  const letti = new Map<string, { hw: Parameters<typeof enrichHostFromWazuh>[1]; os: Parameters<typeof enrichHostFromWazuh>[2] }>();
  const activeAgentIds: string[] = [];
  for (const agent of agents) activeAgentIds.push(agent.id);

  // v0.2.643 audit perf SC10: agent loop parallelizzato con p-limit(8). Prima
  // sequenziale: 100 agent × ~500ms/agent = 50s. Ora ~6-8s. Le 7 chiamate API
  // per agent restano serializzate via Promise.all (già parallele tra loro),
  // ma 8 agent vengono processati contemporaneamente. SQLite better-sqlite3
  // è sync e single-writer: i replaceXxxForAgent serializzano naturalmente.
  // TS narrowing su `client` non si propaga nella closure: ribindo a const non-null.
  const wzClient = client;
  const CONCURRENCY = Math.max(1, Math.min(16, parseInt(process.env.DA_INVENT_WAZUH_AGENT_CONCURRENCY || "8", 10) || 8));
  let cursor = 0;
  async function processAgent(agent: WazuhAgent): Promise<void> {
    try {
      const { primaryMac, netifaces } = await leggiSchede(wzClient, agent.id);
      upsertWazuhAgent(agent, primaryMac);

      // Sincronizza dati per gli agent attivi e disconnected recenti.
      // Skip per never_connected (non hanno mai inviato dati).
      if (agent.status === "never_connected") return;

      replaceNetifacesForAgent(agent.id, netifaces);

      const [hw, os, pkgs, ports, hotfixes, netaddrs, vulns, processes, services, netproto] = await Promise.all([
        wzClient.getHardware(agent.id),
        wzClient.getOs(agent.id),
        wzClient.getPackages(agent.id),
        wzClient.getPorts(agent.id),
        wzClient.getHotfixes(agent.id),
        wzClient.getNetaddrs(agent.id),
        fetchVulnsForAgent(agent.id, wzClient, indexer),
        wzClient.getProcesses(agent.id),
        wzClient.getServices(agent.id),
        wzClient.getNetproto(agent.id),
      ]);

      if (hw) upsertWazuhHw(agent.id, hw);
      if (os) upsertWazuhOs(agent.id, os);
      if (hw || os) letti.set(agent.id, { hw, os });
      result.softwareRows += replaceSoftwareForAgent(agent.id, pkgs);
      result.portRows += replacePortsForAgent(agent.id, ports);
      result.hotfixRows += replaceHotfixesForAgent(agent.id, hotfixes);
      result.netaddrRows += replaceNetaddrsForAgent(agent.id, netaddrs);
      // Guard B3 2026-06-23: un risultato vulns VUOTO (HTTP 200, 0 hit) NON deve
      // cancellare le CVE dell'agent se l'indice è inaffidabile (ISM rollover /
      // reindex di wazuh-states-vulnerabilities-*) → falso "0 vulnerabilità".
      // Wipe solo se è un vero-0: indice presente con documenti.
      if (vulns.length === 0 && indexer) {
        let indexHasDocs = false;
        try { indexHasDocs = (await indexer.totalVulnDocs()) > 0; } catch { indexHasDocs = false; }
        if (!indexHasDocs) {
          console.warn(`[wazuh-sync] vulns vuote per agent ${agent.id} ma indice CVE non affidabile (0 doc/err) → skip wipe`);
        } else {
          result.vulnRows += replaceVulnsForAgent(agent.id, vulns);
        }
      } else {
        result.vulnRows += replaceVulnsForAgent(agent.id, vulns);
      }
      result.processRows += replaceProcessesForAgent(agent.id, processes);
      result.serviceRows += replaceServicesForAgent(agent.id, services);
      result.netprotoRows += replaceNetprotoForAgent(agent.id, netproto);
    } catch (e) {
      result.errors.push(`agent ${agent.id} (${agent.name ?? "?"}): ${(e as Error).message}`);
    }
  }
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < agents.length) {
      const idx = cursor++;
      if (idx >= agents.length) break;
      await processAgent(agents[idx]);
    }
  });
  await Promise.all(workers);

  try {
    result.removedAgents = deleteWazuhAgentsExcept(activeAgentIds);
  } catch (e) {
    result.errors.push(`Cleanup agent rimossi: ${(e as Error).message}`);
  }

  try {
    result.matchedHosts = ricollegaAgentiWazuh(dbDelCliente()).agganciati;
    const { recomputeAttributionSafe } = await import("@/lib/attribution/recompute");
    for (const [agentId, { hw, os }] of letti) {
      const hostId = getWazuhAgentByAgentId(agentId)?.host_id;
      if (!hostId) continue;
      if (enrichHostFromWazuh(hostId, hw, os) > 0) result.hostsEnriched++;
      recomputeAttributionSafe(hostId, "scan");
    }
  } catch (e) {
    result.errors.push(`Aggancio agli host: ${(e as Error).message}`);
  }

  return finalize(result, startedAt);
}

function finalize(result: WazuhSyncResult, startedAt: Date): WazuhSyncResult {
  const end = new Date();
  result.finishedAt = end.toISOString();
  result.durationMs = end.getTime() - startedAt.getTime();
  // Il SIEM tiene agenti e CVE due minuti e alla prima apertura scaduta dà ancora il valore vecchio (10/12/2026, cliente
  // appena collegato: «Agenti attivi 0 su 0» dopo una sincronizzazione da 26 agenti). Dopo il giro si ricalcolano.
  dimenticaMemoriaBreve(`siem-agenti:${result.tenantCode}`);
  dimenticaMemoriaBreve(`siem-cve:${result.tenantCode}`);
  // Gli errori si scrivono nel giornale: la pagina ne mostrava solo il numero.
  if (result.errors.length) console.warn(`[wazuh-sync] ${result.tenantCode}: ${result.errors.length} errori — ${result.errors.join(" | ")}`);
  return result;
}

/**
 * Helper di lettura: ritorna l'agent associato a un host (se mai matchato).
 * Da chiamare dentro withTenant.
 */
export function getWazuhAgentForHost(hostId: number): WazuhAgentRow | null {
  return getWazuhAgentByHostId(hostId);
}
