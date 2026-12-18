/**
 * Client REST per Wazuh Manager API (4.x).
 *
 * Endpoint base: https://<host>:55000
 * Auth: Basic Auth → JWT (POST /security/user/authenticate?raw=true).
 *       JWT in cache (TTL ~15min). Rinnovo trasparente su 401.
 *
 * Implementazione: node:https raw — niente undici/axios — per coerenza con
 * proxmox-client.ts e per gestire cert self-signed senza fetch dispatcher.
 *
 * Refs:
 *   - https://documentation.wazuh.com/current/user-manual/api/reference.html
 *   - GET /agents
 *   - GET /syscollector/{agent_id}/{hardware|os|packages|netiface}
 *   - GET /vulnerability/{agent_id}
 */

import * as https from "node:https";
import { URL } from "node:url";
import { getSharedAgent } from "./http-pool";

export interface WazuhClientConfig {
  url: string;            // es. https://da-wazuh.domarc.it:55000
  username: string;
  password: string;
  verifyTls: boolean;     // false per cert self-signed
}

export interface WazuhPagedResponse<T> {
  data: {
    affected_items: T[];
    total_affected_items: number;
    failed_items: unknown[];
    total_failed_items: number;
  };
  message?: string;
  error?: number;
}

export interface WazuhAgent {
  id: string;
  name: string;
  ip?: string;
  registerIP?: string;
  status?: string;
  os?: {
    arch?: string;
    name?: string;
    platform?: string;
    uname?: string;
    version?: string;
  };
  version?: string;
  node_name?: string;
  manager?: string;
  lastKeepAlive?: string;
  dateAdd?: string;
}

export interface WazuhSyscollectorHw {
  scan?: { time?: string };
  board_serial?: string;
  board_vendor?: string;
  board_product?: string;
  cpu?: { name?: string; cores?: number; mhz?: number };
  ram?: { total?: number; free?: number };
}

export interface WazuhSyscollectorOs {
  scan?: { time?: string };
  hostname?: string;
  architecture?: string;
  os?: {
    name?: string;
    codename?: string;
    major?: string;
    minor?: string;
    build?: string;
    platform?: string;
    version?: string;
  };
  sysname?: string;
  release?: string;
  version?: string;
}

export interface WazuhSyscollectorPackage {
  scan?: { time?: string };
  name?: string;
  version?: string;
  vendor?: string;
  architecture?: string;
  format?: string;
  source?: string;
  install_time?: string;
  description?: string;
}

export interface WazuhSyscollectorNetiface {
  scan?: { time?: string };
  name?: string;
  mac?: string;
  type?: string;
  state?: string;
  mtu?: number;
}

export interface WazuhSyscollectorNetaddr {
  scan?: { time?: string };
  iface?: string;
  proto?: string;                        // ipv4|ipv6
  address?: string;
  netmask?: string;
  broadcast?: string;
}

export interface WazuhSyscollectorPort {
  scan?: { time?: string };
  protocol?: string;                    // tcp|udp|tcp6|udp6
  local?: { ip?: string; port?: number };
  remote?: { ip?: string; port?: number };
  state?: string;                       // listening|established|...
  process?: string;
  pid?: number;
}

export interface WazuhSyscollectorHotfix {
  scan?: { time?: string };
  hotfix?: string;                      // es. "KB5012170"
}

export interface WazuhSyscollectorProcess {
  scan?: { time?: string };
  pid?: string;                         // Wazuh restituisce pid come stringa
  ppid?: number;
  name?: string;
  cmd?: string;
  argvs?: string;
  vm_size?: number;                     // KB virtual memory
  size?: number;                        // resident size
  priority?: number;
  nlwp?: number;                        // num threads
  start_time?: number;                  // unix epoch
  session?: number;
  utime?: number;
  stime?: number;
}

export interface WazuhSyscollectorService {
  scan?: { time?: string };
  service?: {
    id?: string;                        // service name (es. "Dnscache")
    enabled?: string;                   // "true"/"false"/" "
    start_type?: string;                // auto|manual|disabled|boot|system
    type?: string;                      // own|share|kernel_driver|...
    exit_code?: number;
    following?: string;
    frequency?: number;
    inetd_compatibility?: number;
  };
  process?: {
    pid?: number;
    executable?: string;
    args?: string;
    group_name?: string;
  };
}

export interface WazuhSyscollectorNetproto {
  scan?: { time?: string };
  iface?: string;
  type?: string;                        // ipv4|ipv6
  gateway?: string;
  dhcp?: string;                        // enabled|disabled|unknown
  metric?: string;
}

export interface WazuhVulnerability {
  cve?: string;
  severity?: string;
  cvss2_score?: number;
  cvss3_score?: number;
  name?: string;            // package name
  version?: string;         // package version
  architecture?: string;
  status?: string;          // VALID|PENDING|SOLVED|OBSOLETE
  detection_time?: string;
  published?: string;
  updated?: string;
  condition?: string;
  title?: string;
  external_references?: string[] | string;
}

export class WazuhClient {
  private baseUrl: URL;
  private agent: https.Agent;
  private username: string;
  private password: string;
  private jwt: string | null = null;
  private jwtExpiresAt = 0;

  constructor(cfg: WazuhClientConfig) {
    if (!cfg.url) throw new Error("WazuhClient: url mancante");
    const normalized = cfg.url.replace(/\/+$/, "");
    this.baseUrl = new URL(normalized);
    this.username = cfg.username;
    this.password = cfg.password;
    // v0.2.642 audit perf MC8: agent condiviso per profilo verifyTls anziché
    // istanza-locale. Cross-istanze di WazuhClient (es. cron sync periodico
    // che ne crea uno nuovo ogni tick) → riuso delle connessioni TLS persistenti
    // e taglio del handshake (~200ms) su ogni call successiva alla prima.
    this.agent = getSharedAgent("https", cfg.verifyTls) as https.Agent;
  }

  // ──────────────────────────────── HTTP core ────────────────────────────────

  private rawRequest(
    method: "GET" | "POST",
    path: string,
    opts: { useBasicAuth?: boolean; rawText?: boolean; timeoutMs?: number } = {},
  ): Promise<{ status: number; body: string }> {
    const url = new URL(path, this.baseUrl);
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (opts.useBasicAuth) {
      const basic = Buffer.from(`${this.username}:${this.password}`).toString("base64");
      headers["Authorization"] = `Basic ${basic}`;
    } else if (this.jwt) {
      headers["Authorization"] = `Bearer ${this.jwt}`;
    }

    const reqOpts: https.RequestOptions = {
      method,
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      headers,
      agent: this.agent,
      timeout: opts.timeoutMs ?? 20_000,
    };

    return new Promise((resolve, reject) => {
      const req = https.request(reqOpts, (res) => {
        let data = "";
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
      });
      req.on("timeout", () => {
        req.destroy(new Error(`Wazuh API timeout dopo ${opts.timeoutMs ?? 20_000}ms`));
      });
      req.on("error", reject);
      req.end();
    });
  }

  // ──────────────────────────────── Auth ────────────────────────────────

  /** Ottiene un JWT (raw text) e lo cacha 13 minuti (TTL Wazuh = 15min). */
  private async login(): Promise<void> {
    const { status, body } = await this.rawRequest(
      "POST",
      "/security/user/authenticate?raw=true",
      { useBasicAuth: true, rawText: true },
    );
    if (status !== 200) {
      throw new Error(`Wazuh login fallito (HTTP ${status}): ${body.slice(0, 200)}`);
    }
    const token = body.trim();
    if (!token || token.split(".").length !== 3) {
      throw new Error("Wazuh login: token JWT non valido nella risposta");
    }
    this.jwt = token;
    this.jwtExpiresAt = Date.now() + 13 * 60 * 1000;
  }

  private async ensureAuth(): Promise<void> {
    if (!this.jwt || Date.now() >= this.jwtExpiresAt) {
      await this.login();
    }
  }

  /** Effettua una GET con auth Bearer e retry singolo su 401 (token scaduto). */
  private async getJson<T>(path: string): Promise<T> {
    await this.ensureAuth();
    let res = await this.rawRequest("GET", path);
    if (res.status === 401) {
      this.jwt = null;
      await this.login();
      res = await this.rawRequest("GET", path);
    }
    if (res.status < 200 || res.status >= 300) {
      const preview = res.body.slice(0, 300);
      throw new Error(`Wazuh API ${path} → HTTP ${res.status}: ${preview}`);
    }
    try {
      return JSON.parse(res.body) as T;
    } catch {
      throw new Error(`Wazuh API ${path}: risposta non JSON (${res.body.slice(0, 200)})`);
    }
  }

  // ──────────────────────────────── Paging helper ────────────────────────────────

  private async getPaged<T>(basePath: string, pageSize = 500): Promise<T[]> {
    const out: T[] = [];
    const sep = basePath.includes("?") ? "&" : "?";
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const path = `${basePath}${sep}limit=${pageSize}&offset=${offset}`;
      const res = await this.getJson<WazuhPagedResponse<T>>(path);
      const items = res.data?.affected_items ?? [];
      total = res.data?.total_affected_items ?? items.length;
      out.push(...items);
      if (items.length === 0) break;
      offset += items.length;
      if (offset >= total) break;
      if (offset > 50_000) break; // safety
    }
    return out;
  }

  // ──────────────────────────────── Public API ────────────────────────────────

  /** Test di raggiungibilità + auth. Lancia eccezione se KO. */
  async ping(): Promise<{ apiVersion?: string; nodeName?: string }> {
    await this.ensureAuth();
    const info = await this.getJson<{ data?: { api_version?: string; node_name?: string; revision?: string } }>("/?pretty=false");
    return {
      apiVersion: info.data?.api_version,
      nodeName: info.data?.node_name,
    };
  }

  /**
   * Il testo di un file di regole (GET /rules/files/{nome}?raw=true); null se non esiste (404).
   * Serve la policy `rules:read` su quel file (`daipam_rules_read`, modulo ip-fidati di DA-Wazuh).
   */
  async getRuleFileRaw(nome: string): Promise<string | null> {
    const path = `/rules/files/${encodeURIComponent(nome)}?raw=true`;
    await this.ensureAuth();
    let res = await this.rawRequest("GET", path, { rawText: true });
    if (res.status === 401) {
      this.jwt = null;
      await this.login();
      res = await this.rawRequest("GET", path, { rawText: true });
    }
    if (res.status === 404) return null;
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Wazuh API ${path} → HTTP ${res.status}: ${res.body.slice(0, 200)}`);
    }
    return res.body;
  }

  /** Lista TUTTI gli agent (paginazione automatica). Esclude agent "000" (manager). */
  async listAgents(includeManager = false): Promise<WazuhAgent[]> {
    const all = await this.getPaged<WazuhAgent>("/agents");
    if (includeManager) return all;
    return all.filter((a) => a.id !== "000");
  }

  /** I nomi dei gruppi del server (GET /groups): serve la policy `group:read`. */
  async listGroups(): Promise<string[]> {
    const all = await this.getPaged<{ name?: string }>("/groups");
    return all.map((g) => g.name ?? "").filter((n) => n.length > 0);
  }

  async getHardware(agentId: string): Promise<WazuhSyscollectorHw | null> {
    try {
      const res = await this.getJson<WazuhPagedResponse<WazuhSyscollectorHw>>(`/syscollector/${agentId}/hardware`);
      return res.data?.affected_items?.[0] ?? null;
    } catch (e) {
      // v0.2.638 audit B5: solo 404 (Not Found) è "lista vuota legittima".
      // 401/403 (auth fail), 405/429/5xx devono propagare invece di mascherare
      // un fault come "agent senza dati" → altrimenti il sync sovrascrive
      // tutto con [] e cancella le row storiche.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return null;
      throw e;
    }
  }

  async getOs(agentId: string): Promise<WazuhSyscollectorOs | null> {
    try {
      const res = await this.getJson<WazuhPagedResponse<WazuhSyscollectorOs>>(`/syscollector/${agentId}/os`);
      return res.data?.affected_items?.[0] ?? null;
    } catch (e) {
      // v0.2.638 audit B5: solo 404 (Not Found) è "lista vuota legittima".
      // 401/403 (auth fail), 405/429/5xx devono propagare invece di mascherare
      // un fault come "agent senza dati" → altrimenti il sync sovrascrive
      // tutto con [] e cancella le row storiche.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return null;
      throw e;
    }
  }

  async getPackages(agentId: string): Promise<WazuhSyscollectorPackage[]> {
    try {
      return await this.getPaged<WazuhSyscollectorPackage>(`/syscollector/${agentId}/packages`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  async getNetifaces(agentId: string): Promise<WazuhSyscollectorNetiface[]> {
    try {
      return await this.getPaged<WazuhSyscollectorNetiface>(`/syscollector/${agentId}/netiface`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /** Porte (tutte). Il filtro state=listening avviene lato sync. */
  async getPorts(agentId: string): Promise<WazuhSyscollectorPort[]> {
    try {
      return await this.getPaged<WazuhSyscollectorPort>(`/syscollector/${agentId}/ports`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /** Hotfix Windows. Linux agent → [] (Wazuh restituisce 404). */
  async getHotfixes(agentId: string): Promise<WazuhSyscollectorHotfix[]> {
    try {
      return await this.getPaged<WazuhSyscollectorHotfix>(`/syscollector/${agentId}/hotfixes`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /**
   * Processi in esecuzione (syscollector). Vol significativo su Windows (~200 entry).
   * 404 → []. Disponibile su tutti i Wazuh ≥ 4.x.
   */
  async getProcesses(agentId: string): Promise<WazuhSyscollectorProcess[]> {
    try {
      return await this.getPaged<WazuhSyscollectorProcess>(`/syscollector/${agentId}/processes`);
    } catch (e) {
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /**
   * Servizi installati (syscollector). Endpoint disponibile da Wazuh 4.13+.
   * Su agent <4.13 il manager risponde 404 → [] silenzioso.
   */
  async getServices(agentId: string): Promise<WazuhSyscollectorService[]> {
    try {
      return await this.getPaged<WazuhSyscollectorService>(`/syscollector/${agentId}/services`);
    } catch (e) {
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /**
   * Configurazione protocolli di rete per interfaccia: gateway, dhcp, type ipv4/ipv6.
   * Tipicamente 2-3 righe per agent (una per protocollo per iface attiva).
   */
  async getNetproto(agentId: string): Promise<WazuhSyscollectorNetproto[]> {
    try {
      return await this.getPaged<WazuhSyscollectorNetproto>(`/syscollector/${agentId}/netproto`);
    } catch (e) {
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /** Indirizzi IP per interfaccia (IPv4 + IPv6). */
  async getNetaddrs(agentId: string): Promise<WazuhSyscollectorNetaddr[]> {
    try {
      return await this.getPaged<WazuhSyscollectorNetaddr>(`/syscollector/${agentId}/netaddr`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /**
   * Stato dei demoni del manager. Un demone fermo è la causa più comune di
   * "Wazuh non registra più". Verificato contro l'API reale (192.168.4.19):
   * la risposta è un unico oggetto { "wazuh-analysisd": "running", ... }
   * dentro affected_items[0], come documentato per tutta l'API Wazuh.
   */
  async getManagerStatus(): Promise<Array<{ name: string; status: string }>> {
    try {
      const data = await this.getJson<{ data?: { affected_items?: Array<Record<string, string>> } }>(
        "/manager/status",
      );
      const items = data?.data?.affected_items ?? [];
      const primo = items[0] ?? {};
      return Object.entries(primo).map(([name, status]) => ({ name, status: String(status) }));
    } catch (e) {
      // 404 → versione senza questo endpoint: nessun demone da segnalare.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }

  /**
   * Statistiche di ingestione dell'analysisd: eventi scartati e riempimento
   * massimo delle code. Verificato contro l'API reale (192.168.4.19):
   * affected_items[0] è un oggetto piatto con `events_dropped` (numero) e N
   * campi `*_queue_usage` (percentuale 0-100 per singola coda, non un unico
   * aggregato) — si prende il massimo fra questi come "riempimento code".
   * `null` su 404 (versioni che non espongono l'endpoint).
   */
  async getAnalysisdStats(): Promise<{ eventsDropped: number; queueUsage: number } | null> {
    try {
      const data = await this.getJson<{ data?: { affected_items?: Array<Record<string, unknown>> } }>(
        "/manager/stats/analysisd",
      );
      const stats = data?.data?.affected_items?.[0];
      if (!stats) return null;
      const eventsDropped = typeof stats.events_dropped === "number" ? stats.events_dropped : 0;
      let queueUsage = 0;
      for (const [key, value] of Object.entries(stats)) {
        if (key.endsWith("_queue_usage") && typeof value === "number" && value > queueUsage) {
          queueUsage = value;
        }
      }
      return { eventsDropped, queueUsage };
    } catch (e) {
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return null;
      throw e;
    }
  }

  /**
   * NOTA: in Wazuh ≥ 4.8 l'endpoint /vulnerability è stato rimosso dal manager
   * API. I dati CVE vivono ora nell'indexer (OpenSearch) sull'indice
   * `wazuh-states-vulnerabilities-*` e richiedono un utente OpenSearch separato.
   * Manteniamo questa chiamata per back-compat con Wazuh < 4.8; su 404 ritorna [].
   * Per CVE su 4.14.x usare WazuhIndexerClient (TODO).
   */
  async getVulnerabilities(agentId: string): Promise<WazuhVulnerability[]> {
    try {
      return await this.getPaged<WazuhVulnerability>(`/vulnerability/${agentId}`);
    } catch (e) {
      // v0.2.638 audit B5: solo 404 → lista vuota legittima; altri 4xx/5xx
      // propagano per non perdere dati storici a causa di token scaduto o errore transient.
      if (e instanceof Error && /HTTP 404\b/.test(e.message)) return [];
      throw e;
    }
  }
}

/** Factory: costruisce un client se la config è valida, altrimenti null. */
export function createWazuhClient(cfg: WazuhClientConfig): WazuhClient | null {
  if (!cfg.url || !cfg.username || !cfg.password) return null;
  return new WazuhClient(cfg);
}
