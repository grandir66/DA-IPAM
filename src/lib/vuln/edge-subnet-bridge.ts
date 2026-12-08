/**
 * Bridge subnet DA-IPAM → scanner-edge (ensure network + trigger Greenbone scan).
 */

import { spegniPianificazione } from "@/lib/vuln/proposta/pianificazione";
import {
  getNetworkById,
  getHostsByNetwork,
  setNetworkTargetingMode,
  setNetworkAssessmentConfig,
} from "@/lib/db";
import {
  collectEdgeCredentialsForNetwork,
  type EdgeCredentialPreview,
  type EdgeCredentialTransfer,
} from "@/lib/vuln/edge-credentials-bridge";
import {
  EdgeClientError,
  edgeApiGet,
  edgeApiPost,
  edgeApiPut,
  edgeApiDelete,
  eSondaSenzaInCorso,
  listaInCorso,
  listEdgeProfiles,
} from "@/lib/vuln/scanner-edge-client";
import { leggiRispostaHostLenti, type AvanzamentoRete, type RispostaHostLenti } from "@/lib/vuln/avanzamento";
import { ammessiDaMandare, impiantiDaMandare, serveRimandare, type EdgeCredenzialiSonda } from "@/lib/vuln/edge-credenziali-esito";
import { eImpianto } from "@/lib/vuln/impianti-in-rete";
import { ipAmmessiDellaRete } from "@/lib/vuln/proposta/ammessi";
import { leggiRispostaGruppo, type EsitoGruppoEdge, type GruppoPerEdge } from "@/lib/vuln/gruppi-edge";
import { getActiveEdgeScanner } from "@/lib/vuln/edge-scanner-db";
import {
  dimenticaEdgeFinestra,
  getEdgeSchedule,
  saveEdgeFinestra,
  saveEdgeSchedule,
} from "@/lib/vuln/edge-schedule-store";
import { nearestIntervalForFrequency, type Frequency, type FinestraInput } from "@/lib/vuln/cron-builder";
import {
  SONDA_DA_AGGIORNARE,
  leggiRispostaFinestra,
  leggiRispostaIp,
  type EsitoElencoIp,
  type StatoFinestra,
  type StatoIp,
} from "@/lib/vuln/finestra";
import {
  effectiveAssessment,
  findEdgeProfile,
  missingProfileMessage,
  type AssessmentRequest,
} from "@/lib/vuln/edge-profiles";

export type EdgeScanProfile = "fast" | "balanced" | "deep";
export type EdgeTargetingMode = "full_subnet" | "found_ips" | "populated_24";

export interface EdgeSubnetLastScan {
  id: number;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  finding_count: number;
  error_message?: string | null;
}

export interface EdgeVulnSchedule {
  id: number;
  network_id: number;
  scan_kind: string;
  cron_expr: string;
  profile: EdgeScanProfile;
  enabled: number;
  interval_minutes: number | null;
  last_run_at: string | null;
  last_run_status: string | null;
  next_run_at: string | null;
}

export interface EdgeSubnetStatus {
  edgeConfigured: boolean;
  edgeEnabled: boolean;
  scannerName: string | null;
  ipamCredentials: EdgeCredentialPreview[];
  targeting_mode: EdgeTargetingMode;
  assessment_enabled: boolean;
  /** Id salvato sulla rete: può non esistere più sull'edge (lo controlla il pannello). */
  assessment_profile_id: string | null;
  /**
   * L'assessment com'è sulla sonda, cioè quello che verrà davvero eseguito.
   * `undefined` quando la sonda non lo dice: fino al 05/11/2026 il `lookup` non
   * aveva quei campi, e un disallineamento inventato sarebbe peggio del silenzio.
   */
  assessment_sonda?: { enabled: boolean; profileId: string | null };
  edgeNetwork: {
    network_id: number;
    cidr: string;
    label: string | null;
    host_count: number;
    last_scan: EdgeSubnetLastScan | null;
    schedule: EdgeVulnSchedule | null;
    credentials?: EdgeCredenzialiSonda;
    protetti?: string[];
  } | null;
}

function assessmentFromNetwork(network: { assessment_enabled?: number | null; assessment_profile_id?: string | null } | null | undefined): {
  assessment_enabled: boolean;
  assessment_profile_id: string | null;
} {
  const enabled = Number(network?.assessment_enabled ?? 0) === 1;
  const pid = (network?.assessment_profile_id || "").trim() || null;
  return {
    assessment_enabled: enabled,
    assessment_profile_id: pid,
  };
}

export type ResolvedAssessment =
  | { ok: true; enabled: boolean; profileId: string | null }
  | { ok: false; status: 400 | 404 | 409 | 422 | 502; error: string };

/**
 * Configurazione assessment che una richiesta lascia sulla rete, controllata
 * sull'edge PRIMA di scrivere qualcosa (EDG-1). L'edge salva l'id del profilo
 * senza controllarlo e lo scopre sconosciuto solo dopo la scansione, nei suoi
 * log: un profilo che non ha (anche quello di una pianificazione salvata) si
 * ferma qui, con un errore che la pagina mostra.
 */
export async function resolveAssessmentForNetwork(
  networkId: number,
  req: AssessmentRequest,
): Promise<ResolvedAssessment> {
  const network = getNetworkById(networkId);
  if (!network) return { ok: false, status: 404, error: "Rete non trovata" };

  const saved = assessmentFromNetwork(network);
  const eff = effectiveAssessment(req, {
    enabled: saved.assessment_enabled,
    profileId: saved.assessment_profile_id,
  });
  if (!eff.ok) return { ok: false, status: 400, error: eff.error };
  if (!eff.enabled) return { ok: true, enabled: false, profileId: null };

  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) {
    return { ok: false, status: 409, error: "Scanner-Edge non configurato o disabilitato" };
  }
  try {
    const { profiles } = await listEdgeProfiles(scanner);
    if (!findEdgeProfile(profiles, eff.profileId)) {
      return { ok: false, status: 422, error: missingProfileMessage(eff.profileId, profiles) };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "errore sconosciuto";
    return {
      ok: false,
      status: 502,
      error: `Impossibile verificare il profilo assessment sull'edge: ${msg}`,
    };
  }
  return { ok: true, enabled: true, profileId: eff.profileId };
}

export async function loadEdgeSubnetStatus(networkId: number): Promise<EdgeSubnetStatus> {
  const scanner = getActiveEdgeScanner();
  const network = getNetworkById(networkId);
  const { preview: ipamCredentials } = collectEdgeCredentialsForNetwork(networkId);
  const targetingMode: EdgeTargetingMode =
    (network?.targeting_mode as EdgeTargetingMode | null) ?? "full_subnet";
  const assessment = assessmentFromNetwork(network);

  if (!network || !scanner) {
    return {
      edgeConfigured: !!scanner,
      edgeEnabled: scanner?.enabled === 1,
      scannerName: scanner?.name ?? null,
      ipamCredentials,
      targeting_mode: targetingMode,
      ...assessment,
      edgeNetwork: null,
    };
  }

  try {
    const lookup = await edgeApiGet<{
      found: boolean;
      network_id?: number;
      cidr?: string;
      label?: string | null;
      host_count?: number;
      last_scan?: EdgeSubnetLastScan | null;
      schedule?: EdgeVulnSchedule | null;
      credentials?: EdgeCredenzialiSonda;
      protetti?: string[];
      assessment_enabled?: boolean;
      assessment_profile_id?: string | null;
    }>(scanner, `/api/v1/networks/lookup?cidr=${encodeURIComponent(network.cidr)}`);

    if (!lookup.found || lookup.network_id == null) {
      return {
        edgeConfigured: true,
        edgeEnabled: scanner.enabled === 1,
        scannerName: scanner.name,
        ipamCredentials,
        targeting_mode: targetingMode,
        ...assessment,
        edgeNetwork: null,
      };
    }

    return {
      edgeConfigured: true,
      edgeEnabled: scanner.enabled === 1,
      scannerName: scanner.name,
      ipamCredentials,
      targeting_mode: targetingMode,
      ...assessment,
      // Solo se la sonda l'ha detto: `typeof` e non un `??`, perché `false` e
      // `null` sono risposte valide e vanno distinte dal «non lo dice».
      ...(typeof lookup.assessment_enabled === "boolean"
        ? {
            assessment_sonda: {
              enabled: lookup.assessment_enabled,
              profileId: (lookup.assessment_profile_id || "").trim() || null,
            },
          }
        : {}),
      edgeNetwork: {
        network_id: lookup.network_id,
        cidr: lookup.cidr ?? network.cidr,
        label: lookup.label ?? null,
        host_count: lookup.host_count ?? 0,
        last_scan: lookup.last_scan ?? null,
        schedule: lookup.schedule ?? null,
        credentials: lookup.credentials,
        protetti: lookup.protetti,
      },
    };
  } catch {
    return {
      edgeConfigured: true,
      edgeEnabled: scanner.enabled === 1,
      scannerName: scanner.name,
      ipamCredentials,
      targeting_mode: targetingMode,
      ...assessment,
      edgeNetwork: null,
    };
  }
}

function tcpPortsFromHost(openPortsJson: string | null): string | null {
  if (!openPortsJson?.trim()) return null;
  try {
    const parsed = JSON.parse(openPortsJson) as unknown;
    if (!Array.isArray(parsed)) return null;
    const ports = parsed
      .map((p) => {
        if (typeof p === "number") return p;
        if (p && typeof p === "object" && "port" in p) {
          return Number((p as { port: unknown }).port);
        }
        return NaN;
      })
      .filter((n) => Number.isFinite(n) && n > 0);
    return ports.length ? [...new Set(ports)].join(",") : null;
  } catch {
    return null;
  }
}

/**
 * Salva sulla rete la configurazione assessment che l'edge ha appena accettato
 * con /networks/ensure. Va chiamata solo DOPO l'ensure riuscito: il pannello
 * calcola «Profilo assente» sul DB di DA-IPAM, e un DB scritto prima di un ensure
 * fallito (toggle IPAM spento sull'edge, token senza scope admin, timeout)
 * spegnerebbe l'avviso mentre l'edge tiene il profilo vecchio (EDG-1).
 */
function rememberAssessmentAcceptedByEdge(
  networkId: number,
  opts: { assessmentEnabled?: boolean; assessmentProfileId?: string | null },
): void {
  if (opts.assessmentEnabled == null) return;
  setNetworkAssessmentConfig(networkId, {
    enabled: opts.assessmentEnabled,
    profileId: opts.assessmentEnabled ? (opts.assessmentProfileId ?? null) : null,
  });
}

export function buildEdgeEnsureBody(
  networkId: number,
  opts: {
    syncHosts?: boolean;
    syncCredentials?: boolean;
    targetingMode?: EdgeTargetingMode;
    label?: string;
    assessmentEnabled?: boolean;
    assessmentProfileId?: string | null;
  } = {},
): Record<string, unknown> {
  const network = getNetworkById(networkId);
  if (!network) throw new Error("Rete non trovata");

  const syncHosts = opts.syncHosts !== false;
  const syncCredentials = opts.syncCredentials !== false;
  const assessment = assessmentFromNetwork(network);
  const assessmentEnabled =
    opts.assessmentEnabled != null ? opts.assessmentEnabled : assessment.assessment_enabled;
  const assessmentProfileId =
    opts.assessmentProfileId !== undefined
      ? opts.assessmentProfileId
      : assessment.assessment_profile_id;

  const body: Record<string, unknown> = {
    cidr: network.cidr,
    label: opts.label ?? (network.name || network.description || `IPAM #${network.id}`),
    ipam_network_id: network.id,
    assessment_enabled: assessmentEnabled,
    assessment_profile_id: assessmentEnabled ? assessmentProfileId : null,
    // Sempre, anche quando gli host non si mandano: Edge li toglie da ogni motore.
    protetti: ipImpiantiDellaRete(networkId),
    // Gli unici IP che la sonda tocca su una rete non pubblica: quelli confermati da una persona.
    ammessi: ipAmmessiDellaRete(networkId),
  };

  if (syncHosts) {
    body.hosts = hostsForEdgeSync(networkId);
  }

  if (syncCredentials) {
    const { transfer } = collectEdgeCredentialsForNetwork(networkId);
    if (transfer.length > 0) {
      body.credentials = transfer.map((c: EdgeCredentialTransfer) => ({
        slot: c.slot,
        name: c.name,
        cred_type: c.cred_type,
        ...(c.login ? { login: c.login } : {}),
        ...(c.password ? { password: c.password } : {}),
        ...(c.private_key ? { private_key: c.private_key } : {}),
        ...(c.passphrase ? { passphrase: c.passphrase } : {}),
        ...(c.community ? { community: c.community } : {}),
        ...(c.domain ? { domain: c.domain } : {}),
        ...(c.ipam_credential_id != null ? { ipam_credential_id: c.ipam_credential_id } : {}),
        sort_order: c.sort_order,
      }));
    }
  }

  if (opts.targetingMode != null) {
    body.targeting_mode = opts.targetingMode;
  }

  return body;
}

/** IP che nessun motore deve toccare (72729, 06/11/2026). Esportata per le prove. */
export function ipImpiantiDellaRete(networkId: number): string[] {
  return getHostsByNetwork(networkId).filter(eImpianto).map((h) => h.ip);
}

/** Host per l'edge. Esportata per le prove. */
export function hostsForEdgeSync(networkId: number) {
  return getHostsByNetwork(networkId)
    .filter((h) => h.status !== "offline")
    .map((h) => {
      const cls = String(h.classification || "").toLowerCase();
      const adJoined =
        cls.includes("domain") || cls.includes("ad_") || cls.includes("windows") ? 1 : null;
      return {
        ip: h.ip,
        hostname: h.hostname || h.custom_name || h.dns_forward || null,
        mac: h.mac,
        status: h.status,
        classification: h.classification || null,
        tcp_ports: tcpPortsFromHost(h.open_ports),
        ad_joined: adJoined,
        // Sistema operativo (27/10/2026): l'edge non ne sapeva niente; lo legge dalla 0.8.189.
        os_info: h.os_info || null,
      };
    });
}

/**
 * Porta alla sonda quello che i giri pianificati non le danno: l'elenco degli impianti e i legami di
 * credenziali mancanti (freno: `serveRimandare`). Solo per una rete che la sonda ha già: `ensure` la
 * creerebbe. true = mandato.
 */
export async function allineaReteEdge(networkId: number, adesso = Date.now()): Promise<boolean> {
  const scanner = getActiveEdgeScanner();
  const network = getNetworkById(networkId);
  if (!scanner || scanner.enabled !== 1 || !network) return false;

  const lookup = await edgeApiGet<{ found: boolean; credentials?: EdgeCredenzialiSonda; protetti?: string[]; ammessi?: string[] }>(
    scanner,
    `/api/v1/networks/lookup?cidr=${encodeURIComponent(network.cidr)}`,
  );
  if (!lookup.found) return false;

  const slot = collectEdgeCredentialsForNetwork(networkId, { registra: false }).transfer.map((c) => c.slot);
  const credenziali = serveRimandare(slot, lookup.credentials, adesso);
  const elenchi = impiantiDaMandare(ipImpiantiDellaRete(networkId), lookup.protetti) || ammessiDaMandare(ipAmmessiDellaRete(networkId), lookup.ammessi);
  if (!credenziali && !elenchi) return false;

  await edgeApiPost<{ ok: boolean }>(
    scanner,
    "/api/v1/networks/ensure",
    buildEdgeEnsureBody(networkId, {
      syncHosts: false,
      syncCredentials: credenziali,
      targetingMode: (network.targeting_mode as EdgeTargetingMode | null) ?? "full_subnet",
    }),
    { timeoutMs: 120000 },
  );
  return true;
}

export interface BloccoRete {
  ip: string;
  motivo: string;
  bloccata_at: string;
}

/** Rete fermata dalla sentinella di Edge. `null` = la sonda non la conosce o non è bloccata. */
export async function leggiBloccoRete(networkId: number): Promise<BloccoRete | null> {
  const scanner = getActiveEdgeScanner();
  const network = getNetworkById(networkId);
  if (!scanner || scanner.enabled !== 1 || !network) return null;
  const lookup = await edgeApiGet<{ found: boolean; blocco?: BloccoRete | null }>(
    scanner,
    `/api/v1/networks/lookup?cidr=${encodeURIComponent(network.cidr)}`,
  );
  return lookup.found ? (lookup.blocco ?? null) : null;
}

/** Riapre una rete fermata dalla sentinella: solo da una persona, dal pulsante della scheda. */
export async function sbloccaReteEdge(networkId: number, chi?: string): Promise<void> {
  const scanner = getActiveEdgeScanner();
  const network = getNetworkById(networkId);
  if (!scanner || scanner.enabled !== 1 || !network) throw new Error("Sonda non configurata o disabilitata");
  const lookup = await edgeApiGet<{ found: boolean; network_id?: number }>(
    scanner,
    `/api/v1/networks/lookup?cidr=${encodeURIComponent(network.cidr)}`,
  );
  if (!lookup.found || lookup.network_id == null) throw new Error("La sonda non conosce questa rete");
  await edgeApiPost<{ ok: boolean }>(scanner, `/api/v1/networks/${lookup.network_id}/sblocca`, chi ? { chi } : {}, { timeoutMs: 30000 });
}

/**
 * Aggiorna l'inventario host sull'edge per una rete (solo /ensure, senza avviare scan).
 * Usato dal job ricorrente vuln_sync per mantenere freschi i targeting_mode
 * `found_ips` e `populated_24`.
 *
 * Lancia un'eccezione in caso di errore (il chiamante deve wrappare in try/catch).
 */
export async function pushHostsToEdge(networkId: number): Promise<void> {
  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) {
    throw new Error("Scanner-Edge non configurato o disabilitato");
  }

  const network = getNetworkById(networkId);
  if (!network) {
    throw new Error(`Rete ${networkId} non trovata`);
  }

  const targetingMode: EdgeTargetingMode =
    (network.targeting_mode as EdgeTargetingMode | null) ?? "full_subnet";

  await edgeApiPost<{ ok: boolean; network_id: number; host_count: number }>(
    scanner,
    "/api/v1/networks/ensure",
    buildEdgeEnsureBody(networkId, { syncHosts: true, syncCredentials: false, targetingMode }),
    { timeoutMs: 60000 },
  );
}

export async function triggerSubnetEdgeScan(
  networkId: number,
  opts: {
    profile?: EdgeScanProfile;
    syncHosts?: boolean;
    syncCredentials?: boolean;
    runArp?: boolean;
    targetingMode?: EdgeTargetingMode;
    assessmentEnabled?: boolean;
    /** Id già controllato sull'edge (`resolveAssessmentForNetwork`). */
    assessmentProfileId?: string | null;
    /** La scansione usa il consenso valido della rete: lo decide il server, mai il client. */
    ancheImpianti?: boolean;
    /** Chi la lancia, per il registro impianti. */
    chi?: string;
  } = {},
): Promise<{
  ok: boolean;
  scan_id?: number;
  edge_network_id?: number;
  host_count?: number;
  error?: string;
}> {
  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) {
    return { ok: false, error: "Scanner-Edge non configurato o disabilitato" };
  }

  const network = getNetworkById(networkId);
  if (!network) {
    return { ok: false, error: "Rete non trovata" };
  }

  const profile = opts.profile ?? "balanced";
  const syncHosts = opts.syncHosts !== false;
  const syncCredentials = opts.syncCredentials !== false;

  // Acceso senza profilo: prima si ripiegava su un id scritto nel codice, che
  // l'edge poteva non avere (EDG-1). Le rotte passano l'id già controllato.
  if (opts.assessmentEnabled === true && !opts.assessmentProfileId) {
    return { ok: false, error: "Scegli il profilo assessment, oppure disattiva l'assessment." };
  }

  try {
    const ensured = await edgeApiPost<{
      ok: boolean;
      network_id: number;
      host_count: number;
      credentials_synced?: number;
    }>(
      scanner,
      "/api/v1/networks/ensure",
      buildEdgeEnsureBody(networkId, {
        syncHosts,
        syncCredentials,
        targetingMode: opts.targetingMode,
        assessmentEnabled: opts.assessmentEnabled,
        assessmentProfileId: opts.assessmentProfileId,
      }),
      { timeoutMs: 120000 },
    );
    rememberAssessmentAcceptedByEdge(networkId, opts);

    const scan = await edgeApiPost<{
      ok: boolean;
      scan_id: number;
    }>(
      scanner,
      `/api/v1/networks/${ensured.network_id}/scan`,
      {
        profile,
        run_arp: opts.runArp === true,
        ...(opts.targetingMode != null ? { targeting_mode: opts.targetingMode } : {}),
        ...(opts.ancheImpianti ? { anche_impianti: true } : {}),
        ...(opts.chi ? { chi: opts.chi } : {}),
      },
      { timeoutMs: 120000 },
    );

    if (opts.targetingMode != null) {
      setNetworkTargetingMode(networkId, opts.targetingMode);
    }

    return {
      ok: true,
      scan_id: scan.scan_id,
      edge_network_id: ensured.network_id,
      host_count: ensured.host_count,
    };
  } catch (e) {
    const msg =
      e instanceof EdgeClientError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Errore sconosciuto";
    return { ok: false, error: msg };
  }
}

/**
 * Una sola pianificazione per rete (Riccardo, 08/11/2026): salvare «Un profilo solo» spegne quella «Per device».
 * La frase torna nell'esito del salvataggio, così chi salva lo vede. Un guasto qui non annulla il salvataggio.
 */
function spegniPerDevice(networkId: number): string | null {
  try {
    return spegniPianificazione(networkId, "Spenta: sulla rete è stata salvata una pianificazione «Un profilo solo»")
      ? "Spenta la pianificazione «Per device» di questa rete: ne vale una sola."
      : null;
  } catch (e) {
    return `Pianificazione «Per device» non spenta: ${e instanceof Error ? e.message : "errore"}.`;
  }
}

export async function saveEdgeSubnetSchedule(
  networkId: number,
  opts: {
    enabled: boolean;
    profile: EdgeScanProfile;
    targetingMode?: EdgeTargetingMode;
    cronExpr: string;
    jobName: string;
    frequency: Frequency;
    atTime: string;
    daysOfWeek?: number[];
    dayOfMonth?: number;
    assessmentEnabled?: boolean;
    /** Id già controllato sull'edge (`resolveAssessmentForNetwork`). */
    assessmentProfileId?: string | null;
  },
): Promise<{ ok: boolean; error?: string; status?: number; degraded?: boolean; warning?: string }> {
  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) {
    return { ok: false, error: "Scanner-Edge non configurato o disabilitato" };
  }

  const network = getNetworkById(networkId);
  if (!network) {
    return { ok: false, error: "Rete non trovata" };
  }

  try {
    const ensured = await edgeApiPost<{ ok: boolean; network_id: number }>(
      scanner,
      "/api/v1/networks/ensure",
      buildEdgeEnsureBody(networkId, {
        syncHosts: false,
        syncCredentials: true,
        targetingMode: opts.targetingMode,
        label: opts.jobName,
        assessmentEnabled: opts.assessmentEnabled,
        assessmentProfileId: opts.assessmentProfileId,
      }),
      { timeoutMs: 120000 },
    );
    rememberAssessmentAcceptedByEdge(networkId, opts);

    // Una rete con la finestra accesa rifiuta la pianificazione a orario (409 della sonda): tornare a
    // «Orario fisso» è `ensure`, poi `DELETE /finestra`, poi la `PUT /schedule`. La `DELETE` sta subito
    // prima della `PUT` perché un `ensure` rifiutato non cancelli niente. Se non riesce (un gruppo che
    // non si ferma) l'orario non si salva e si dice il motivo; se riesce, IPAM lo scrive subito.
    if (await haUnaFinestra(networkId)) {
      const tolta = await cancellaFinestraDellaSonda(scanner, network);
      if (tolta.esito === "errore") return { ok: false, error: tolta.error, status: tolta.status };
    }

    let degraded = false;
    let warning: string | undefined;
    try {
      await edgeApiPut(
        scanner,
        `/api/v1/networks/${ensured.network_id}/schedule`,
        {
          enabled: opts.enabled,
          cron_expr: opts.cronExpr,
          profile: opts.profile,
          ...(opts.targetingMode != null ? { targeting_mode: opts.targetingMode } : {}),
        },
        { timeoutMs: 30000 },
      );
    } catch (e) {
      // Edge senza supporto cron (sub-progetto A non ancora deployato): fallback a intervallo preset.
      if (e instanceof EdgeClientError && e.status === 400) {
        degraded = true;
        warning =
          "Edge non supporta ancora la pianificazione cron: applicato l'intervallo più vicino. Aggiorna l'edge per orari/giorni precisi.";
        await edgeApiPut(
          scanner,
          `/api/v1/networks/${ensured.network_id}/schedule`,
          {
            enabled: opts.enabled,
            interval_minutes: nearestIntervalForFrequency(opts.frequency),
            profile: opts.profile,
            ...(opts.targetingMode != null ? { targeting_mode: opts.targetingMode } : {}),
          },
          { timeoutMs: 30000 },
        );
      } else {
        throw e;
      }
    }

    if (opts.targetingMode != null) {
      setNetworkTargetingMode(networkId, opts.targetingMode);
    }

    saveEdgeSchedule({
      network_id: networkId,
      job_name: opts.jobName,
      frequency: opts.frequency,
      at_time: opts.atTime,
      days_of_week: opts.daysOfWeek?.length ? opts.daysOfWeek.join(",") : null,
      day_of_month: opts.dayOfMonth ?? null,
      cron_expr: opts.cronExpr,
      profile: opts.profile,
      targeting_mode: opts.targetingMode ?? null,
      enabled: opts.enabled,
    });

    const spenta = opts.enabled ? spegniPerDevice(networkId) : null;
    return { ok: true, degraded, warning: [warning, spenta].filter(Boolean).join(" ") || undefined };
  } catch (e) {
    const msg =
      e instanceof EdgeClientError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Errore sconosciuto";
    return { ok: false, error: msg };
  }
}

export async function removeEdgeSubnetSchedule(
  networkId: number,
): Promise<{ ok: boolean; error?: string }> {
  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) {
    return { ok: false, error: "Scanner-Edge non configurato o disabilitato" };
  }

  const network = getNetworkById(networkId);
  if (!network) {
    return { ok: false, error: "Rete non trovata" };
  }

  try {
    const lookup = await edgeApiGet<{ found: boolean; network_id?: number }>(
      scanner,
      `/api/v1/networks/lookup?cidr=${encodeURIComponent(network.cidr)}`,
    );
    if (!lookup.found || lookup.network_id == null) {
      return { ok: false, error: "Rete non registrata sull'edge" };
    }

    await edgeApiDelete(
      scanner,
      `/api/v1/networks/${lookup.network_id}/schedule`,
      { timeoutMs: 15000 },
    );
    return { ok: true };
  } catch (e) {
    const msg =
      e instanceof EdgeClientError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Errore sconosciuto";
    return { ok: false, error: msg };
  }
}


// ── Scansione a finestra (05/11/2026) ──────────────────────────────────────────────────────────

export { SONDA_DA_AGGIORNARE };

/**
 * Vero se l'errore è il 404 di una rotta che la sonda non ha («Not Found» di FastAPI), non il 404
 * di una rete o di una finestra che mancano («Rete edge non trovata», «La rete non ha una
 * finestra»): solo il primo vuol dire «sonda da aggiornare».
 */
export function eSondaSenzaFinestra(e: unknown): boolean {
  return e instanceof EdgeClientError && e.status === 404 && (e.detail ?? "").trim().toLowerCase() === "not found";
}

/** Stato HTTP da restituire a chi chiama: i rifiuti della sonda (400, 409) restano tali, il resto è un guasto a monte. */
function statoRifiuto(e: unknown): 400 | 409 | 502 {
  if (e instanceof EdgeClientError && (e.status === 400 || e.status === 409)) return e.status;
  return 502;
}

/** Il motivo di un rifiuto della sonda (corpo del 400 o del 409), altrimenti il testo dell'errore. */
function motivoEdge(e: unknown): string {
  if (e instanceof EdgeClientError) return e.detail?.trim() || e.message;
  return e instanceof Error ? e.message : "Errore sconosciuto";
}

type ScannerAttivo = NonNullable<ReturnType<typeof getActiveEdgeScanner>>;

/** Id della rete sulla sonda, cercato dal CIDR; `null` se la sonda non la conosce ancora. */
async function idReteSullaSonda(scanner: ScannerAttivo, cidr: string): Promise<number | null> {
  const lookup = await edgeApiGet<{ found: boolean; network_id?: number }>(
    scanner,
    `/api/v1/networks/lookup?cidr=${encodeURIComponent(cidr)}&credenziali=0`,
  );
  return lookup.found && lookup.network_id != null ? lookup.network_id : null;
}

function sondaPronta(): { ok: true; scanner: ScannerAttivo } | { ok: false; error: string } {
  const scanner = getActiveEdgeScanner();
  if (!scanner || scanner.enabled !== 1) return { ok: false, error: "Scanner-Edge non configurato o disabilitato" };
  return { ok: true, scanner };
}

/**
 * La rete ha una finestra da togliere prima di un orario fisso? Lo dice la riga di IPAM (`modo`) o,
 * se non c'è, la sonda: la riga può mancare (ripristino, importazione) mentre la finestra c'è. Se la
 * sonda non risponde non si indovina: l'orario si prova a salvare e il 409 della sonda dice il perché.
 */
async function haUnaFinestra(networkId: number): Promise<boolean> {
  if (getEdgeSchedule(networkId)?.modo === "finestra") return true;
  const s = await leggiFinestra(networkId);
  return s.stato === "ok" && s.finestra !== null;
}

/** Lettura della finestra di una rete. Ogni esito ha il suo nome: mai «nessuna finestra» al posto di un guasto. */
export async function leggiFinestra(networkId: number): Promise<StatoFinestra> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { stato: "sonda_assente", messaggio: pronta.error };
  const network = getNetworkById(networkId);
  if (!network) return { stato: "errore", messaggio: "Rete non trovata" };
  try {
    const edgeId = await idReteSullaSonda(pronta.scanner, network.cidr);
    if (edgeId === null) return { stato: "rete_non_registrata" };
    const raw = await edgeApiGet<unknown>(pronta.scanner, `/api/v1/networks/${edgeId}/finestra`, { timeoutMs: 15000 });
    const letta = leggiRispostaFinestra(raw);
    if (!letta.ok) return { stato: "errore", messaggio: letta.error };
    return { stato: "ok", ...letta.dati };
  } catch (e) {
    if (eSondaSenzaFinestra(e)) return { stato: "da_aggiornare" };
    return { stato: "errore", messaggio: motivoEdge(e) };
  }
}

/**
 * Avanzamento per IP della scansione aperta di una rete (06/11/2026), dalla sonda e senza toccare
 * Greenbone. Abbinata alla rete per CIDR, come la finestra: gli id della sonda non sono quelli di
 * DA-IPAM. `null` = la sonda risponde e la rete non ha scansioni aperte; una sonda senza la rotta
 * (404/422) è `da_aggiornare`, non un errore.
 */
export async function leggiAvanzamento(networkId: number): Promise<AvanzamentoRete | null> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { stato: "sonda_assente", messaggio: pronta.error };
  const network = getNetworkById(networkId);
  if (!network) return { stato: "errore", messaggio: "Rete non trovata" };
  try {
    const scans = await listaInCorso(pronta.scanner);
    const cidr = network.cidr.trim();
    const sua = scans.find((s) => s.cidr !== null && s.cidr.trim() === cidr);
    return sua ? { stato: "ok", ...sua } : null;
  } catch (e) {
    if (eSondaSenzaInCorso(e)) return { stato: "da_aggiornare" };
    return { stato: "errore", messaggio: motivoEdge(e) };
  }
}

/** Una pagina dell'elenco degli IP dell'ultimo passaggio (`stato` vuoto = tutti). */
export async function leggiFinestraIp(
  networkId: number,
  q: { stato?: StatoIp; limit?: number; offset?: number } = {},
): Promise<EsitoElencoIp> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { stato: "errore", messaggio: pronta.error };
  const network = getNetworkById(networkId);
  if (!network) return { stato: "errore", messaggio: "Rete non trovata" };
  const query = new URLSearchParams();
  if (q.stato) query.set("stato", q.stato);
  query.set("limit", String(q.limit ?? 200));
  query.set("offset", String(q.offset ?? 0));
  try {
    const edgeId = await idReteSullaSonda(pronta.scanner, network.cidr);
    if (edgeId === null) return { stato: "errore", messaggio: "Rete non registrata sull'edge" };
    const raw = await edgeApiGet<unknown>(pronta.scanner, `/api/v1/networks/${edgeId}/finestra/ip?${query}`, {
      timeoutMs: 15000,
    });
    const letta = leggiRispostaIp(raw);
    if (!letta.ok) return { stato: "errore", messaggio: letta.error };
    return { stato: "ok", totale: letta.totale, ip: letta.ip };
  } catch (e) {
    if (eSondaSenzaFinestra(e)) return { stato: "da_aggiornare" };
    return { stato: "errore", messaggio: motivoEdge(e) };
  }
}

/**
 * Salva la finestra della rete: `ensure` come per la pianificazione (credenziali comprese; gli host
 * solo se il modo li usa, perché la sonda ne ricava l'elenco degli IP e lo controlla subito), poi la
 * `PUT`. La sonda spegne da sé la pianificazione `vuln` della rete.
 */
export async function saveEdgeSubnetFinestra(
  networkId: number,
  f: FinestraInput,
): Promise<{ ok: boolean; error?: string; status?: number; daAggiornare?: boolean; avviso?: string | null }> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { ok: false, error: pronta.error, status: 409 };
  const { scanner } = pronta;
  const network = getNetworkById(networkId);
  if (!network) return { ok: false, error: "Rete non trovata", status: 404 };

  try {
    const ensured = await edgeApiPost<{ ok: boolean; network_id: number }>(
      scanner,
      "/api/v1/networks/ensure",
      buildEdgeEnsureBody(networkId, {
        syncHosts: f.targetingMode !== "full_subnet",
        syncCredentials: true,
        targetingMode: f.targetingMode,
        assessmentEnabled: f.assessmentEnabled,
        assessmentProfileId: f.assessmentProfileId,
      }),
      { timeoutMs: 120000 },
    );
    rememberAssessmentAcceptedByEdge(networkId, f);

    let risposta: { avviso?: string | null };
    try {
      risposta = await edgeApiPut<{ avviso?: string | null }>(
        scanner,
        `/api/v1/networks/${ensured.network_id}/finestra`,
        {
          enabled: f.enabled,
          giorni: f.giorni,
          dalle: f.dalle,
          alle: f.alle,
          ip_per_gruppo: f.ipPerGruppo,
          tentativi: f.tentativi,
          ripeti: f.ripeti,
          // Senza scelta la sonda tiene quella che ha.
          ...(f.invio ? { invio: f.invio } : {}),
          profile: f.profile,
          targeting_mode: f.targetingMode,
        },
        { timeoutMs: 60000 },
      );
    } catch (e) {
      if (eSondaSenzaFinestra(e)) return { ok: false, error: SONDA_DA_AGGIORNARE, status: 409, daAggiornare: true };
      return { ok: false, error: motivoEdge(e), status: statoRifiuto(e) };
    }

    const dellaSonda = typeof risposta?.avviso === "string" && risposta.avviso.trim() ? risposta.avviso : null;
    // La sonda ha accettato: da qui un guasto di IPAM non è più «salvataggio fallito». Solo le due
    // scritture locali sono protette, e se saltano lo si dice (la verità sta sulla sonda).
    try {
      setNetworkTargetingMode(networkId, f.targetingMode);
      saveEdgeFinestra({
        network_id: networkId,
        fascia_giorni: [...f.giorni].sort((a, b) => a - b).join(","),
        fascia_dalle: f.dalle,
        fascia_alle: f.alle,
        ip_per_gruppo: f.ipPerGruppo,
        tentativi: f.tentativi,
        ripeti: f.ripeti,
        targeting_mode: f.targetingMode,
        enabled: f.enabled,
      });
    } catch (e) {
      const locale = `Finestra salvata sulla sonda, memoria locale non aggiornata: ${e instanceof Error ? e.message : "errore sconosciuto"}.`;
      return { ok: true, avviso: dellaSonda ? `${dellaSonda} ${locale}` : locale };
    }
    const spenta = f.enabled ? spegniPerDevice(networkId) : null;
    return { ok: true, avviso: [dellaSonda, spenta].filter(Boolean).join(" ") || null };
  } catch (e) {
    return { ok: false, error: motivoEdge(e), status: statoRifiuto(e) };
  }
}

/**
 * Tappa 3 dei profili per device (08/11/2026, tavola oggetto 43): la finestra «Per device». La sonda riceve i gruppi
 * per tipo di device, ognuno col suo profilo, e lavora nella fascia; a fine fascia si ferma e alla fascia dopo
 * riprende. Niente host né credenziali da sincronizzare qui oltre a `ensure`: gli IP sono quelli dei gruppi.
 * La memoria locale «Un profilo solo» (`edge_scan_schedules`) non si tocca: questa finestra è di «Per device».
 */
export async function saveEdgeFinestraDevice(
  networkId: number,
  fascia: { giorni: number[]; dalle: string; alle: string },
  gruppi: ReadonlyArray<{ nome: string; profile: string; ips: string[]; impianti: boolean }>,
): Promise<{ ok: true; avviso?: string | null } | { ok: false; error: string; status: number; daAggiornare?: boolean }> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { ok: false, error: pronta.error, status: 409 };
  const network = getNetworkById(networkId);
  if (!network) return { ok: false, error: "Rete non trovata", status: 404 };
  try {
    const ensured = await edgeApiPost<{ ok: boolean; network_id: number }>(
      pronta.scanner,
      "/api/v1/networks/ensure",
      buildEdgeEnsureBody(networkId, { syncHosts: false, syncCredentials: true }),
      { timeoutMs: 120000 },
    );
    try {
      const r = await edgeApiPut<{ avviso?: string | null; finestra?: { gruppi?: unknown } | null }>(
        pronta.scanner,
        `/api/v1/networks/${ensured.network_id}/finestra`,
        { enabled: true, giorni: fascia.giorni, dalle: fascia.dalle, alle: fascia.alle, ripeti: "settimana", gruppi },
        { timeoutMs: 60000 },
      );
      // Una sonda di prima ignora `gruppi` e salva una finestra con un profilo solo su tutta la rete: non si accetta.
      if (!Array.isArray(r?.finestra?.gruppi)) {
        await cancellaFinestraDellaSonda(pronta.scanner, network).catch(() => undefined);
        return { ok: false, error: SONDA_DA_AGGIORNARE, status: 409, daAggiornare: true };
      }
      return { ok: true, avviso: typeof r?.avviso === "string" ? r.avviso : null };
    } catch (e) {
      if (eSondaSenzaFinestra(e)) return { ok: false, error: SONDA_DA_AGGIORNARE, status: 409, daAggiornare: true };
      return { ok: false, error: motivoEdge(e), status: statoRifiuto(e) };
    }
  } catch (e) {
    return { ok: false, error: motivoEdge(e), status: statoRifiuto(e) };
  }
}

type EsitoCancellazione =
  | { esito: "cancellata" }
  /** La sonda non ha la finestra (o non la conosce neppure): lo stato voluto c'è già. */
  | { esito: "non_c_era" }
  | { esito: "errore"; error: string; status: 400 | 409 | 502 };

/**
 * `DELETE /finestra` sulla sonda. Il 409 (un gruppo che non si ferma) è un errore col suo motivo:
 * la finestra resta spenta e si può ripetere. Un 404 «Not Found» (sonda senza la rotta) o «La rete
 * non ha una finestra» vuol dire che non c'è niente da togliere.
 */
async function cancellaFinestraDellaSonda(
  scanner: ScannerAttivo,
  network: { id: number; cidr: string },
): Promise<EsitoCancellazione> {
  try {
    const edgeId = await idReteSullaSonda(scanner, network.cidr);
    if (edgeId === null) {
      dimenticaEdgeFinestra(network.id);
      return { esito: "non_c_era" };
    }
    try {
      await edgeApiDelete(scanner, `/api/v1/networks/${edgeId}/finestra`, { timeoutMs: 120000 });
    } catch (e) {
      const nonCeraGia =
        eSondaSenzaFinestra(e) ||
        (e instanceof EdgeClientError && e.status === 404 && /non ha una finestra/i.test(e.detail ?? ""));
      if (!nonCeraGia) return { esito: "errore", error: motivoEdge(e), status: statoRifiuto(e) };
      dimenticaEdgeFinestra(network.id);
      return { esito: "non_c_era" };
    }
    // Sulla sonda la finestra non c'è più: IPAM lo scrive subito, qualunque cosa succeda dopo
    // (un orario che non si salva non deve lasciare «finestra» nella riga).
    dimenticaEdgeFinestra(network.id);
    return { esito: "cancellata" };
  } catch (e) {
    return { esito: "errore", error: motivoEdge(e), status: statoRifiuto(e) };
  }
}

/** Cancella la finestra: la sonda ferma i gruppi e annulla il passaggio. Non riaccende nessuna pianificazione. */
export async function removeEdgeSubnetFinestra(networkId: number): Promise<{ ok: boolean; error?: string; status?: number }> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { ok: false, error: pronta.error, status: 409 };
  const network = getNetworkById(networkId);
  if (!network) return { ok: false, error: "Rete non trovata", status: 404 };
  const tolta = await cancellaFinestraDellaSonda(pronta.scanner, network);
  if (tolta.esito === "errore") return { ok: false, error: tolta.error, status: tolta.status };
  return { ok: true };
}


// ── Host lenti (06/11/2026, piano host lenti) ──────────────────────────────────────────────────

export type StatoHostLenti =
  | ({ stato: "ok" } & RispostaHostLenti)
  | { stato: "da_aggiornare" }
  | { stato: "sonda_assente"; messaggio: string }
  | { stato: "rete_non_registrata" }
  | { stato: "errore"; messaggio: string };

export type EsitoSalvaHostLenti =
  | ({ ok: true } & RispostaHostLenti)
  | { ok: false; error: string; status: 400 | 404 | 409 | 502; daAggiornare?: boolean };

/** Host fuori standard di una rete, dalla sonda. Ogni esito ha il suo nome; sonda vecchia = «da aggiornare». */
export async function leggiHostLenti(networkId: number): Promise<StatoHostLenti> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { stato: "sonda_assente", messaggio: pronta.error };
  const network = getNetworkById(networkId);
  if (!network) return { stato: "errore", messaggio: "Rete non trovata" };
  try {
    const edgeId = await idReteSullaSonda(pronta.scanner, network.cidr);
    if (edgeId === null) return { stato: "rete_non_registrata" };
    const raw = await edgeApiGet<unknown>(pronta.scanner, `/api/v1/networks/${edgeId}/host-lenti`, { timeoutMs: 15000 });
    const letta = leggiRispostaHostLenti(raw);
    if (!letta.ok) return { stato: "errore", messaggio: letta.error };
    return { stato: "ok", ...letta.dati };
  } catch (e) {
    if (eSondaSenzaFinestra(e)) return { stato: "da_aggiornare" };
    return { stato: "errore", messaggio: motivoEdge(e) };
  }
}

/**
 * `PUT /networks/{id}/host-lenti`: `escludi_lenti` accende o spegne l'esclusione, `job_lenti` la
 * riscansione nel job separato, `togli_ip` toglie
 * un IP dall'elenco. 404 della sonda per rete o IP assenti resta 404 col suo motivo; un 404 «Not Found»
 * (rotta assente) è «sonda da aggiornare» (409, `daAggiornare`).
 */
export async function salvaHostLenti(
  networkId: number,
  corpo: { escludi_lenti?: boolean; job_lenti?: boolean; togli_ip?: string },
): Promise<EsitoSalvaHostLenti> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { ok: false, error: pronta.error, status: 409 };
  const network = getNetworkById(networkId);
  if (!network) return { ok: false, error: "Rete non trovata", status: 404 };
  try {
    const edgeId = await idReteSullaSonda(pronta.scanner, network.cidr);
    if (edgeId === null) return { ok: false, error: "Rete non registrata sull'edge", status: 404 };
    const raw = await edgeApiPut<unknown>(pronta.scanner, `/api/v1/networks/${edgeId}/host-lenti`, corpo, { timeoutMs: 15000 });
    const letta = leggiRispostaHostLenti(raw);
    if (!letta.ok) return { ok: false, error: letta.error, status: 502 };
    return { ok: true, ...letta.dati };
  } catch (e) {
    if (eSondaSenzaFinestra(e)) return { ok: false, error: SONDA_DA_AGGIORNARE_LENTI, status: 409, daAggiornare: true };
    if (e instanceof EdgeClientError && e.status === 404) return { ok: false, error: motivoEdge(e), status: 404 };
    return { ok: false, error: motivoEdge(e), status: statoRifiuto(e) };
  }
}

const SONDA_DA_AGGIORNARE_LENTI = "Questa sonda è da aggiornare: la gestione degli host lenti si accende dopo l'aggiornamento.";


// ── Gruppi per tipo di device (06/11/2026, piano profili-per-device, Passo 4) ──────────────────

/** Esito di un errore di Edge sul lancio del gruppo: ogni caso col suo nome, mai un successo per errore. */
function esitoDaErroreGruppo(e: unknown): EsitoGruppoEdge {
  // Il 404 «Not Found» nudo è una rotta che la sonda non ha. Quello con un motivo («Rete edge non
  // trovata») è un altro. Qualunque altro 404 (es. «ipam integration disabled») non si indovina.
  if (eSondaSenzaFinestra(e)) return { stato: "da_aggiornare" };
  if (e instanceof EdgeClientError) {
    const motivo = motivoEdge(e);
    if (e.status === 404 && /rete edge non trovata/i.test(motivo)) return { stato: "rete_non_registrata", messaggio: motivo };
    if (e.status === 409 && /già in corso/i.test(motivo)) {
      // Edge scrive «… la scansione 41 …» nel detail (e `scan_id` nel JSON, che il client non conserva).
      const id = /scansione (\d+)/i.exec(motivo)?.[1];
      return { stato: "gia_in_corso", scan_id: id ? Number(id) : null, messaggio: motivo };
    }
    if (e.status === 400 || e.status === 409 || e.status === 422) return { stato: "rifiutato", status: e.status, messaggio: motivo };
    if (e.status === 503) return { stato: "motore_non_disponibile", messaggio: motivo };
    return { stato: "non_so", messaggio: motivo };
  }
  return { stato: "non_so", messaggio: e instanceof Error ? e.message : "Errore sconosciuto" };
}

/**
 * Lancia su Edge un gruppo di IP della rete con i suoi profili (`POST /api/v1/networks/{id}/gruppi`).
 *
 * Perché non ripiega mai: al 72729 nove PLC sono spariti dentro una scansione della loro rete (05-06/11/2026;
 * la causa NON è accertata). Una sonda che non ha la rotta dei gruppi darebbe, con un ripiego su
 * `triggerSubnetEdgeScan`, proprio la scansione della rete intera: qui risponde `da_aggiornare` e non
 * parte niente. Non si crea nemmeno la rete sulla sonda (`ensure` la creerebbe): se manca, `rete_non_registrata`.
 *
 * Prima si allinea la rete come fa `triggerSubnetEdgeScan` (`allineaReteEdge`: porta alla sonda l'elenco
 * `protetti`); se l'allineamento non riesce il gruppo non parte. Timeout e connessione caduta sono
 * `non_so`: il gruppo può essere già in coda, e non si ripete da qui.
 */
export async function avviaGruppoEdge(networkId: number, gruppo: GruppoPerEdge): Promise<EsitoGruppoEdge> {
  const pronta = sondaPronta();
  if (!pronta.ok) return { stato: "sonda_assente", messaggio: pronta.error };
  const network = getNetworkById(networkId);
  if (!network) return { stato: "rete_non_registrata", messaggio: "Rete non trovata in DA-IPAM" };

  let edgeId: number | null;
  try {
    edgeId = await idReteSullaSonda(pronta.scanner, network.cidr);
  } catch (e) {
    return esitoDaErroreGruppo(e);
  }
  if (edgeId === null) return { stato: "rete_non_registrata" };

  try {
    await allineaReteEdge(networkId);
  } catch (e) {
    return { stato: "allineamento_fallito", messaggio: motivoEdge(e) };
  }

  let raw: unknown;
  try {
    raw = await edgeApiPost<unknown>(
      pronta.scanner,
      `/api/v1/networks/${edgeId}/gruppi`,
      {
        ips: gruppo.ips,
        profile: gruppo.profile,
        nuclei_profilo: gruppo.nuclei_profilo,
        assessment_profile_id: gruppo.assessment_profile_id,
        // Solo se chiesto: una sonda vecchia non conosce i campi, e un gruppo senza impianti non deve cambiare.
        ...(gruppo.anche_impianti ? { anche_impianti: true, chi: gruppo.chi ?? "IPAM" } : {}),
      },
      { timeoutMs: 120000 },
    );
  } catch (e) {
    return esitoDaErroreGruppo(e);
  }
  const letta = leggiRispostaGruppo(raw);
  if (!letta.ok) return { stato: "non_so", messaggio: letta.error };
  const r = letta.dati;
  if (r.status === "error") {
    return {
      stato: "non_partito",
      scan_id: r.scan_id,
      ip_tolti: r.ip_tolti,
      messaggio: r.error_message?.trim() || "Edge ha registrato il gruppo in errore, senza motivo",
    };
  }
  return { stato: "lanciato", scan_id: r.scan_id, status: r.status, ip_tolti: r.ip_tolti };
}
