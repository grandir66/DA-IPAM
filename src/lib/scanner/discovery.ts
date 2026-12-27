import { communityPerLog } from "@/lib/networks/senza-segreti";
import { createHash } from "node:crypto";
import { getAllHostIps } from "@/lib/utils";
import { avviaSondeDopoDiscovery } from "@/lib/servizi-rete/giro";
import {
  getCurrentTenantCode,
  getTenantDb,
  getTenantSetting,
  oraDelDatabase,
  withTenant,
} from "@/lib/db-tenant";
import { CHIAVE_SOGLIA_ALLARME, prendiRete, sogliaAllarmeDa } from "./network-scan-lock";
import { passaggioOfflineConSoglia } from "./offline-guard";
import { registraGiroRete } from "./confronto-giri-db";
import type { HostOsservatoNelGiro } from "./confronto-giri";
import { pingSweep as _localPingSweep } from "./ping";
import { nmapDiscoverHosts as _localNmapDiscoverHosts, nmapPortScan as _localNmapPortScan, isNmapAvailable as _localIsNmapAvailable, portaDaSalvare, type PortaScansione } from "./nmap";
import { tcpConnect as _localTcpConnect, FALLBACK_TCP_PORTS } from "./tcp-check";
import type { Executor } from "@/lib/executor";
import { esecutorePerGiro, getScanIoOverride } from "@/lib/executor";
import {
  buildTcpScanArgs,
  buildNetworkDiscoveryQuickTcpArgs,
  buildTargetedServiceTcpArgs,
  ALWAYS_USEFUL_TCP_PORTS,
  unionTcpPorts,
  getQuickScanTcpPorts,
  getFullScanTcpPortList,
  parseTcpPortSpec,
  tcpPortListToSpec,
  getNmapHostTimeoutSeconds,
  getNetworkDiscoveryQuickConcurrency,
  getNetworkDiscoveryQuickExecMs,
  PORTE_STAMPA_RAW,
  setGetSettingFn,
} from "./ports";
import { isNaabuAvailable, runNaabuTcpPorts } from "./naabu";
import { eImpianto } from "@/lib/vuln/impianti-in-rete";
import { leggiEsclusi } from "@/lib/vuln/proposta/store";
import { readArpCache as _localReadArpCache } from "./arp-cache";
import { lookupVendor } from "./mac-vendor";
import { querySnmpInfoMultiCommunity as localSnmpInfo, querySnmpSysGroupMultiCommunity as localSnmpSysGroup, snmpGet as localSnmpGet, normalizeOidString } from "./snmp-query";
import { etichettaVersioneSnmp, type VersioneSnmp } from "@/lib/protocols/snmp-sessione";
import { classifyDeviceDetailed } from "@/lib/device-classifier";
import {
  applicaProfiloVendor,
  getClassificationFromFingerprintSnapshot,
  modelloDaImpronta,
} from "@/lib/device-fingerprint-classification";
import { mapSysObjCategory } from "@/lib/attribution/sysobj-category";
import {
  getNetworkById,
  getHostsByNetwork,
  getDb,
  upsertHost,
  noteHostsNonResponding,
  addScanHistory,
  addStatusHistory,
  getCredentialLoginPair,
  accessoSshCredenziale,
  getOrderedDetectCredentialIds,
  getOrderedSshLinuxCredentialIds,
  buildSnmpCommunitiesForHost,
  getFingerprintClassificationRulesForResolve,
  getEnabledDeviceFingerprintRules,
  getNetworkDeviceByHost,
  getNetworkDeviceByHostId,
  registraVersioneSnmpRilevata,
  findExistingBinding,
  addDeviceCredentialBinding,
  updateBindingTestStatus,
  syncNetworkDeviceFromHostScan,
  mergeOpenPortsJson,
  syncIpAssignmentsForNetwork,
  getAdRealm,
  getCredentialCommunityString,
  addHostCredential,
  getSetting,
  getMultihomedStatus,
  recordCredentialFailure,
  recordCredentialMotivo,
  recordCredentialPasswordErrata,
  recordCredentialProblema,
  recordCredentialSuccess,
  recordEsitiAccessoWindows,
  getCredentialById,
} from "@/lib/db";
import { segnaSnmpLetto } from "@/lib/credentials/snmp-letto";
import type { EsitoAccessoDaScrivere } from "@/lib/db-tenant";
import { resolveCredentialsForDb } from "@/lib/credentials/resolve";
import type { CredProtocol, ResolveTarget, ResolvedCredential } from "@/lib/credentials/resolve";
import { normalizzaTipo, tipiPerProtocollo } from "@/lib/credentials/tipi";
import { CredentialRunBudget } from "./credential-run-budget";
import { ricordoDelTenant } from "./account-windows";
import {
  ORDINE_MOTIVI,
  PORTE_DI_GESTIONE,
  portaDellaStrada,
  provaAccessoWindows,
  stradeDaProvare,
  type EsitoAccesso,
  type EsitoDiStrada,
  type MotivoAccesso,
  type ProvaWinrm,
  type ProvaWmi,
  type StradaWindows,
} from "./accesso-windows";
import { VerificaPasswordRun, provaLdapDellaVoce, provaSmbDellaVoce, type EsitoPassword } from "./verifica-password-run";
import { runWinrmCommand, WinrmError, type DipendenzeWinrm } from "@/lib/devices/winrm-run";
import { runWmiIdentita } from "@/lib/devices/wmi-run";
import { probeTcpPorts } from "@/lib/devices/tcp-precheck";
import { evidenceFromAuthOutcome } from "@/lib/attribution/credential-evidence";
import type { AuthOutcome } from "@/lib/attribution/credential-evidence";
import { recordEvidence } from "@/lib/attribution/evidence";
import { recomputeAttributionSafe } from "@/lib/attribution/recompute";
import { redfishDetect, redfishValidate, redfishFetchInfo, redfishEvidence } from "@/lib/protocols/redfish";
import { snmpValidateV3 } from "@/lib/protocols/snmpv3";
import { onvifGetDeviceInformation, onvifEvidence } from "@/lib/protocols/onvif";
import { conSegnaleGiro, controllaFermo, GiroFermatoError, isGiroFermato, registraGiroFermabile, TESTO_GIRO_FERMATO } from "./ferma-giro";
import type { ScanProgress, DiscoveryResult, DeviceFingerprintSnapshot } from "@/types";
import type { DnsResolution } from "./dns";

const GLOBAL_KEY = "__daipam_scan_progress__" as const;

function getProgressMap(): Map<string, ScanProgress> {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = new Map<string, ScanProgress>();
  }
  return g[GLOBAL_KEY] as Map<string, ScanProgress>;
}

export function getScanProgress(id: string): ScanProgress | undefined {
  return getProgressMap().get(id);
}

/** Tutti i giri ancora in mappa, di ogni cliente: chi li mostra filtra con `giriDelCliente`. */
export function elencaGiri(): ScanProgress[] {
  return [...getProgressMap().values()];
}

/**
 * Registra un giro nel registro dei progressi, per chi non passa da
 * `discoverNetwork`: i profili di scansione (`scanner/profili/`), che girano in
 * sottofondo su host scelti a mano. Esportata qui e non reimplementata altrove
 * perche' la mappa e' su `globalThis` con una chiave sola: due mappe diverse e
 * `/api/scans/progress/[jobId]` vedrebbe la meta' dei giri.
 */
export function registraProgresso(p: ScanProgress): void {
  getProgressMap().set(p.id, p);
}

/** Un giro chiuso resta in bacheca 5 minuti, poi esce dalla mappa. */
export function dimenticaGiro(id: string): void {
  setTimeout(() => getProgressMap().delete(id), 300_000).unref?.();
}

/**
 * Chiesto lo stop: si scrive sull'oggetto in mappa e non con `aggiornaProgresso`, che lo sostituisce
 * con una copia. `discoverNetwork` tiene il riferimento all'originale e la copia resterebbe ferma.
 */
export function segnaGiroInArresto(id: string): void {
  const giro = getProgressMap().get(id);
  if (giro) giro.fermando = true;
}

/** Aggiorna un giro gia' registrato. Silenzioso se l'id non c'e' piu'. */
export function aggiornaProgresso(id: string, patch: Partial<ScanProgress>): void {
  const mappa = getProgressMap();
  const attuale = mappa.get(id);
  if (!attuale) return;
  mappa.set(id, { ...attuale, ...patch });
}

let scanIdCounter = Date.now();

export type DiscoveryScanType =
  | "ping"
  | "fast"
  | "snmp"
  | "nmap"
  | "windows"
  | "ssh"
  | "network_discovery"
  | "ipam_full"
  | "credential_validate"
  | "scan_icmp"
  | "scan_nmap_base"
  | "scan_snmp_verify"
  | "scan_full"
  /** ICMP → Naabu TCP (obbligatorio) → Nmap -sV mirato. Nuovo modo di scan rete. */
  | "scan_naabu";

export type DiscoverNetworkOptions = {
  /** Se impostato, la scansione riguarda solo questi IP (devono appartenere alla subnet). */
  targetIps?: string[];
  /** Elenco porte TCP esplicito (sovrascrive default se presente). */
  tcpPorts?: string | null;
  /** Elenco porte UDP esplicito (sovrascrive default se presente). */
  udpPorts?: string | null;
  /** Il giro è una fase di questa sequenza: in bacheca si vede la sequenza, non la fase. */
  sequenzaId?: string;
  /** Login di fabbrica dopo nmap: solo dal lanciatore `/scans`, mai dai giri automatici. */
  proveFabbrica?: boolean;
  /** Controlli con le credenziali già validate per l'host: solo dal lanciatore `/scans`. */
  conCredenziali?: boolean;
  /** Timeout per bersaglio di questo giro (ms). Assente = default nmap/Opzioni. */
  timeoutMs?: number;
  /** Worker in parallelo di questo giro (ping e batch nmap). Assente = default. */
  concorrenza?: number;
  scanMode?: "auto" | "syn" | "connect";
  ratePps?: number;
  retries?: number;
  /** UDP solo se il lanciatore l'ha chiesto esplicitamente (`udp_ports` nel corpo). */
  udpDalLancio?: boolean;
};

/**
 * Start a network discovery scan.
 * - ping: solo ICMP ping sweep (veloce, scoperta host)
 * - network_discovery: ICMP → Nmap TCP “quick” (porte comuni) in sequenza sugli host online → DNS → persistenza → ARP dal router
 * - snmp: solo SNMP discovery + enrichment (raccolta dati sysName, sysDescr, sysObjectID)
 * - nmap: host discovery + port scan TCP/UDP + nella stessa sessione SNMP (porte 161, sysDescr, modello/seriale/firmware, firme OID)
 * - ipam_full: Pipeline completa ICMP → Nmap quick → SNMP → SSH (arricchimento automatico host)
 *
 * @param nmapArgs - Custom nmap args string from DB profile (TCP-only). Usato solo per scanType "nmap".
 * @param snmpCommunity - SNMP community per questa rete/profilo. Usato solo per scanType "snmp".
 */

/**
 * Auto-aggiunge una credenziale funzionante ai bindings del device, se l'host
 * corrisponde a un network_device. Fase 1b (§7.2): risolve il device via
 * `getNetworkDeviceByHostId` (FK, più affidabile) quando `hostId` è noto, con
 * fallback sul match stringa IP. Se nessun device viene trovato la funzione
 * è un no-op sul binding — ma questo NON deve mai essere l'unico posto dove si
 * registra il tentativo: i chiamanti scrivono già su `host_credentials`
 * (via `addHostCredential`/`recordCredentialSuccess`) PRIMA di invocarla.
 */
function autoBindCredentialToDevice(
  hostIp: string,
  credentialId: number,
  protocolType: "ssh" | "snmp" | "winrm" | "api" | "redfish" | "onvif" | "wmi",
  port: number,
  hostId?: number | null
): void {
  try {
    const device = (hostId != null ? getNetworkDeviceByHostId(hostId) : undefined) ?? getNetworkDeviceByHost(hostIp);
    if (!device) return;
    const existing = findExistingBinding(device.id, credentialId, protocolType, port);
    if (existing) {
      // Aggiorna stato test del binding esistente
      updateBindingTestStatus(existing.id, "success", "Auto-detect riuscito");
      return;
    }
    const binding = addDeviceCredentialBinding({
      device_id: device.id,
      credential_id: credentialId,
      protocol_type: protocolType,
      port,
      auto_detected: true,
    });
    updateBindingTestStatus(binding.id, "success", "Auto-detect riuscito");
  } catch { /* ignore: device non trovato o duplicato */ }
}

/**
 * Catena di un host per i rilevamenti `windows`, `ssh` e la fase 4 di
 * `ipam_full` (tappa 2 credenziali, T17, D2 = (a)): i candidati del motore per
 * l'host (righe validate, binding dell'apparato collegato, righe non validate,
 * lista della rete; dalla 2g niente catene vecchie né chiave dell'hub), con
 * quelli in fermo compresi, perché il fermo e il tetto per
 * credenziale li applica `CredentialRunBudget` prima di ogni prova. Una voce
 * una volta sola, nella prima posizione.
 *
 * Prima un pin (`host_detect_credential`) faceva da corto circuito: si provava
 * solo quella voce, e se la password era cambiata l'host restava non rilevato
 * per sempre. Ora la voce che funzionava si prova per prima; se fallisce va in
 * fermo (`recordCredentialFailure`) e si passa al resto della catena.
 *
 * Il motore puro sull'handle del giro, non `resolveCredentialsFor`: quello su
 * un errore del DB restituisce una lista vuota, e qui diventerebbe «nessuna
 * credenziale» per ogni host invece di un errore che dice perché. Un errore
 * vale per l'host: chi chiama lo scrive e passa al prossimo.
 */
function catenaHost(
  target: ResolveTarget,
  protocol: CredProtocol,
  leggi: LetturaCandidati = (t, p) => resolveCredentialsForDb(getDb(), t, p, { includeBackoff: true }),
): { candidati: ResolvedCredential[]; ids: number[] } {
  const candidati = leggi(target, protocol);
  const ids: number[] = [];
  for (const c of candidati) if (c.credential_id != null && !ids.includes(c.credential_id)) ids.push(c.credential_id);
  return { candidati, ids };
}

type LetturaCandidati = (target: ResolveTarget, protocol: CredProtocol) => ResolvedCredential[];

/**
 * I candidati di un host non si leggono: niente fermo vuol dire niente login, e l'errore è di quell'host. Una riga per host,
 * poi il giro va avanti: SSH, SNMP e gli altri host hanno i loro esiti. Il messaggio è di SQLite: né utenti né voci.
 */
function scriviCandidatiIlleggibili(ip: string, e: unknown, log: (msg: string) => void): void {
  const messaggio = e instanceof Error ? e.message : String(e);
  log(`⛔ ${ip}: credenziali dell'host non leggibili, nessun tentativo con quel protocollo: ${messaggio}`);
  console.error(`[Discovery] ${ip}: credenziali dell'host non leggibili:`, messaggio);
}

/** Tetto della prova di identità su WinRM: una macchina non può fermare la scansione. WMI ha il suo, uguale, in `runWmiIdentita`. */
const TETTO_PROVA_WINRM_MS = 20_000;

/** `runWinrmCommand` col tetto, nella forma che chiede il motore. */
export function provaWinrmConTetto(deps?: DipendenzeWinrm): ProvaWinrm {
  return (host, port, username, password, command, usePowershell, realm, opzioni) =>
    runWinrmCommand(host, port, username, password, command, usePowershell, realm, { ...opzioni, timeoutMs: TETTO_PROVA_WINRM_MS }, deps);
}

/** Tutte le uscite della prova di accesso Windows verso le macchine e verso il DC. */
export interface ProveAccessoWindows {
  winrm: ProvaWinrm;
  wmi: ProvaWmi;
  ldap: (credId: number) => Promise<EsitoPassword>;
  smb: (credId: number, ip: string) => Promise<EsitoPassword>;
  /** La lettura dei candidati, solo per le prove: di serie il motore delle credenziali. */
  candidati?: typeof resolveCredentialsForDb;
  /** Il controllo TCP di un host senza porte note, solo per le prove: di serie `porteWindowsAperte`. */
  porteAperte?: (ip: string) => Promise<number[]>;
}

/** Quali porte di gestione rispondono: un connect TCP, nessun logon. Una porta che non risponde in tempo non è aperta. */
async function porteWindowsAperte(ip: string): Promise<number[]> {
  const esiti = await probeTcpPorts(ip, [...PORTE_DI_GESTIONE]);
  return esiti.filter((r) => r.state === "open").map((r) => r.port);
}

/** Porta per le prove, come quella di `getScanIoOverride`: in produzione è vuota, nessun codice dell'applicazione la scrive. */
export const CHIAVE_PROVE_ACCESSO_WINDOWS = Symbol.for("da-ipam.scanner.prove-accesso-windows");

function proveAccessoDelGiro(): ProveAccessoWindows {
  const finte = (globalThis as Record<symbol, unknown>)[CHIAVE_PROVE_ACCESSO_WINDOWS];
  if (finte) return finte as ProveAccessoWindows;
  return {
    winrm: provaWinrmConTetto(),
    wmi: (host, username, password) => runWmiIdentita(host, username, password),
    ldap: (credId) => provaLdapDellaVoce(credId),
    smb: (credId, ip) => provaSmbDellaVoce(credId, ip),
  };
}

const NOME_STRADA: Record<StradaWindows, string> = { winrm: "WinRM", wmi: "WMI" };
const STRADE_WINDOWS: readonly StradaWindows[] = ["winrm", "wmi"];

/** Parole del log, della fase e del riepilogo: mai utenti né nomi di voci. */
const TESTO_MOTIVO: Record<MotivoAccesso, string> = {
  ok: "accesso riuscito",
  password_errata: "password errata",
  diritti_mancanti: "diritti mancanti",
  firewall: "firewall",
  errore: "errore",
  porte_chiuse: "porte chiuse",
  budget_esaurito: "budget esaurito",
  nessuna_voce: "nessuna voce",
};

/** Un host con più voci conta una volta sola, col motivo più utile. */
const ORDINE_RIEPILOGO: readonly MotivoAccesso[] = [...ORDINE_MOTIVI, "budget_esaurito", "nessuna_voce"];

/**
 * Codici WinRM che indicano un servizio RAGGIUNTO (auth/negoziazione fallita), a differenza di
 * TCP_CLOSED/TCP_TIMEOUT/PYWINRM_MISSING/BRIDGE_TIMEOUT/UNKNOWN che indicano "nessun servizio lì": distinzione usata dalla
 * regola "auth rifiutata ma servizio presente" delle evidenze.
 */
const WINRM_SERVICE_PRESENT_CODES: ReadonlySet<string> = new Set([
  "AUTH_REJECTED", "KERBEROS_FAILED", "KERBEROS_ONLY", "BASIC_DISABLED", "WSMAN_FAULT",
]);

/** Il filtro del tipo `windows`: un accesso vero dà un nome, non lo stderr finito nello stdout (PowerShell ConstrainedLanguage). */
function nomeHostValido(nome: string): boolean {
  return nome.length > 0 && nome.length < 255 && /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(nome);
}

function porteDiHost(openPorts: string | null | undefined): number[] {
  try {
    return (JSON.parse(openPorts || "[]") as Array<{ port: number }>).map((p) => p.port);
  } catch {
    return [];
  }
}

/** Il fermo di una voce per strada e porta, dai candidati del motore, che per ogni strada stanno sotto il suo protocollo. */
function backoffDaCandidati(
  candidati: (protocollo: StradaWindows) => readonly ResolvedCredential[],
  credId: number,
): (strada: StradaWindows, porta: number) => string | null {
  return (strada, porta) =>
    candidati(strada).find((r) => r.credential_id === credId && r.protocol === strada && r.port === porta)?.backoff_until ?? null;
}

/** La strada su cui questa voce è già entrata su questo host: WinRM se lo è su tutte e due, come l'ordine di serie. */
function stradaValidataDaCandidati(candidati: (protocollo: StradaWindows) => readonly ResolvedCredential[], credId: number): StradaWindows | null {
  const validata = (strada: StradaWindows): boolean => candidati(strada).some((r) => r.credential_id === credId && r.protocol === strada && r.validated);
  if (validata("winrm")) return "winrm";
  return validata("wmi") ? "wmi" : null;
}

interface ProvaVoceWindows {
  host: { id: number; ip: string };
  credId: number;
  porteAperte: readonly number[];
  nowIso: string;
  backoffDi: (strada: StradaWindows, porta: number) => string | null;
  stradaValidata: StradaWindows | null;
  /** Tipo `windows`: la riga dell'host nasce come rilevata da sola. */
  rilevata?: boolean;
  /** Tipo `windows`: un accesso senza un nome valido non vale come accesso. */
  soloNomeValido?: boolean;
  /** `credential_validate`: esiti dell'accesso → evidenze di attribuzione. */
  evidenza?: (esito: AuthOutcome) => void;
}

type EsitoVoceWindows = EsitoAccesso & { porta: number; fase: string };

/**
 * Il motore di accesso Windows per un giro di scansione: i due punti che lo usano (`windows`, `credential_validate`)
 * passano da qui, e qui si scrive l'esito (riuscita, fallimento, evidenze, log), una volta sola. Il gate sta nel motore:
 * un `gateCredential` prima di questa chiamata conterebbe due volte i tentativi risparmiati.
 *
 * La verifica della password è una per account in tutto il giro: si crea qui, nel contesto del tenant, e legge il ricordo
 * delle password errate del tenant.
 *
 * `strada: null` vuol dire nessun login, e `porte_chiuse` nemmeno: niente fallimento, niente `fail_count`, niente fermo,
 * si aggiorna solo il motivo per la pagina della copertura. Incidente 72729, 04/11/2026.
 *
 * Il fallimento pieno, che toglie la validazione alla riga e al legame, vale solo per un rifiuto vero: un timeout non dice
 * che la voce non vale più. Si scrivono tutte le strade provate: un rifiuto su WinRM con WMI riuscito passa il login
 * dell'apparato al legame `wmi`, e il giro dopo non riprova WinRM. La password errata certa si scrive una volta sola, su
 * tutta la voce.
 *
 * Ogni esito con una strada nota, e le porte chiuse, va anche in `accesso_windows_esiti`, con o senza riga fra le credenziali
 * dell'host. La password errata si raccoglie e si scrive a fine giro, in una transazione sola: una riga per host provato.
 */
function accessoWindowsDelGiro(budget: CredentialRunBudget, log: (msg: string) => void) {
  const prove = proveAccessoDelGiro();
  const leggiCandidati = prove.candidati ?? resolveCredentialsForDb;
  const tenant = getCurrentTenantCode();
  const verifica = new VerificaPasswordRun({ ldap: prove.ldap, smb: prove.smb }, tenant ? ricordoDelTenant(tenant) : undefined);
  const dominioAd = getAdRealm()?.realm || "";
  const motivoDiHost = new Map<number, MotivoAccesso>();
  const vociErrateScritte = new Set<number>();
  const esitiPasswordErrata: EsitoAccessoDaScrivere[] = [];
  const porteControllate = new Map<string, Promise<number[]>>();
  const guastiDelTenant = new Set<string>();
  // L'evidenza vuole il codice dell'errore WinRM, che l'esito del motore non porta: dettaglio è un testo per chi legge.
  let codiceWinrm: string | null = null;

  const winrm: ProvaWinrm = async (...argomenti) => {
    try {
      return await prove.winrm(...argomenti);
    } catch (e) {
      if (e instanceof WinrmError) codiceWinrm = e.code;
      throw e;
    }
  };

  const conta = (hostId: number, motivo: MotivoAccesso): void => {
    const prima = motivoDiHost.get(hostId);
    if (!prima || ORDINE_RIEPILOGO.indexOf(motivo) < ORDINE_RIEPILOGO.indexOf(prima)) motivoDiHost.set(hostId, motivo);
  };

  const avvisaGuasto = (avviso: string): void => {
    if (guastiDelTenant.has(avviso)) return;
    guastiDelTenant.add(avviso);
    log(`⛔ ${avviso}`);
    console.error(`[Discovery] ${avviso}`);
  };

  /**
   * Un tenant non migrato rifiuta `wmi` col CHECK, o non ha la colonna `motivo`: è un guasto del tenant, non di questa voce.
   * Lo si dice una volta sola e il giro prosegue: gli altri protocolli hanno il loro esito, e nessuna riga vuol dire nessun
   * fermo sull'host. `strada` è null per le scritture che non riguardano una strada sola.
   */
  const salva = (strada: StradaWindows | null, scrittura: () => void): void => {
    try {
      scrittura();
    } catch (e) {
      const { code, message } = e as { code?: unknown; message?: unknown };
      if (strada === "wmi" && code === "SQLITE_CONSTRAINT_CHECK") {
        avvisaGuasto("Database del cliente non aggiornato: host_credentials non accetta il protocollo wmi. Gli esiti WMI di questo giro non vengono salvati.");
      } else if (code === "SQLITE_ERROR" && typeof message === "string" && /\bmotivo\b/.test(message)) {
        avvisaGuasto("Database del cliente non aggiornato: host_credentials non ha la colonna motivo. Gli esiti Windows di questo giro non vengono salvati.");
      } else if (code === "SQLITE_ERROR" && typeof message === "string" && message.includes("accesso_windows_esiti")) {
        avvisaGuasto("Database del cliente non aggiornato: manca la tabella accesso_windows_esiti. La pagina degli accessi di questo giro resta com'era.");
      } else {
        throw e;
      }
    }
  };

  /** Una strada provata, secondo quello che si sa del suo logon. */
  const scriviStrada = (p: ProvaVoceWindows, s: EsitoDiStrada): void => {
    const { id: hostId, ip } = p.host;
    const { strada, porta, motivo, logon } = s;
    const errore = s.dettaglio.slice(0, 500);
    if (motivo === "ok") {
      salva(strada, () => {
        if (p.rilevata) addHostCredential(hostId, p.credId, strada, porta, { validated: true, auto_detected: true });
        recordCredentialSuccess(hostId, p.credId, strada, porta, motivo);
      });
      autoBindCredentialToDevice(ip, p.credId, strada, porta, hostId);
    } else if (logon === "rifiutato" && s.unSoloLogon && p.stradaValidata === strada) {
      // Il solo NTLM non smentisce una riga già validata: su una macchina solo Kerberos si perderebbe ciò che funziona.
      salva(strada, () => recordCredentialProblema(hostId, p.credId, strada, porta, errore, motivo, true));
    } else if (logon === "rifiutato") {
      salva(strada, () => recordCredentialFailure(hostId, p.credId, strada, porta, errore, motivo));
    } else if (motivo === "porte_chiuse") {
      salva(strada, () => recordCredentialMotivo(hostId, p.credId, strada, porta, motivo));
    } else {
      // Firewall: la voce non c'entra. Logon passato con una risposta inutile: nemmeno. Il fermo è per gli altri errori.
      const fermo = motivo !== "firewall" && logon !== "riuscito";
      salva(strada, () => recordCredentialProblema(hostId, p.credId, strada, porta, errore, motivo, fermo));
    }
  };

  const scriviEsito = (p: ProvaVoceWindows, esito: EsitoAccesso): void => {
    const { strada, motivo } = esito;
    if (motivo === "password_errata") {
      esitiPasswordErrata.push({ hostId: p.host.id, credentialId: p.credId, strada: stradeDaProvare(p.porteAperte)[0] ?? "winrm", motivo });
      if (vociErrateScritte.has(p.credId)) return;
      vociErrateScritte.add(p.credId);
      salva(null, () => recordCredentialPasswordErrata(p.credId));
      return;
    }
    if (strada === null) {
      // Un `errore` senza strada è la voce in fermo: non è stata provata, e l'ultimo motivo vero resta il più utile.
      if (motivo === "errore") return;
      const riga = stradeDaProvare(p.porteAperte)[0] ?? "winrm";
      salva(riga, () => recordCredentialMotivo(p.host.id, p.credId, riga, portaDellaStrada(riga, p.porteAperte), motivo));
      if (motivo === "porte_chiuse") {
        const chiuse = STRADE_WINDOWS.map((s): EsitoAccessoDaScrivere => ({ hostId: p.host.id, credentialId: p.credId, strada: s, motivo }));
        salva(null, () => recordEsitiAccessoWindows(chiuse));
      }
      return;
    }
    for (const s of esito.strade) scriviStrada(p, s);
    const provate = esito.strade.map((s): EsitoAccessoDaScrivere => ({ hostId: p.host.id, credentialId: p.credId, strada: s.strada, motivo: s.motivo }));
    salva(null, () => recordEsitiAccessoWindows(provate));
    // Le evidenze hanno una sola fonte per l'accesso a Windows: `winrm`. Un accesso via WMI dice lo stesso.
    if (motivo === "ok") p.evidenza?.({ protocol: "winrm", ok: true, banner: esito.nomeHost });
    else if (strada === "winrm" && motivo !== "porte_chiuse") {
      p.evidenza?.({ protocol: "winrm", ok: false, banner: codiceWinrm && WINRM_SERVICE_PRESENT_CODES.has(codiceWinrm) ? codiceWinrm : null });
    }
  };

  return {
    /** I candidati di un host col fermo, dal motore. Lancia su un errore del DB: chi chiama lo tratta come un errore di quell'host. */
    candidati: ((target, protocol) => leggiCandidati(getDb(), target, protocol, { includeBackoff: true })) satisfies LetturaCandidati,

    /** Le porte vere di un host senza porte note: un controllo solo per host, le voci dopo leggono questo. */
    porteVere(ip: string): Promise<number[]> {
      let porte = porteControllate.get(ip);
      if (!porte) {
        porte = (prove.porteAperte ?? porteWindowsAperte)(ip);
        porteControllate.set(ip, porte);
      }
      return porte;
    },

    /** Prova una voce su un host e ne scrive l'esito. `null`: la voce non ha i dati per provare. */
    async prova(p: ProvaVoceWindows): Promise<EsitoVoceWindows | null> {
      const { id: hostId, ip } = p.host;
      const creds = getCredentialLoginPair(p.credId, "windows");
      if (!creds) {
        log(`✗ ${ip} cred#${p.credId} — dati mancanti`);
        conta(hostId, "nessuna_voce");
        return null;
      }
      codiceWinrm = null;
      let esito = await provaAccessoWindows({
        ip,
        hostId,
        credId: p.credId,
        porteAperte: p.porteAperte,
        username: creds.username,
        password: creds.password,
        dominioAd,
        verifica,
        budget,
        backoffDi: p.backoffDi,
        nowIso: p.nowIso,
        stradaValidata: p.stradaValidata,
        prova: { winrm, wmi: prove.wmi },
      });
      if (p.soloNomeValido && esito.motivo === "ok" && !nomeHostValido(esito.nomeHost ?? "")) {
        // Il motore ha visto una risposta, non un nome: niente accesso. Il logon però è passato, e il budget resta azzerato.
        const dettaglio = "Risposta che non è un nome host.";
        const strade = esito.strade.map((s): EsitoDiStrada => (s.motivo === "ok" ? { ...s, motivo: "errore", dettaglio } : s));
        esito = { ...esito, motivo: "errore", dettaglio, nomeHost: null, strade };
      }
      const riga = esito.strada ?? stradeDaProvare(p.porteAperte)[0] ?? "winrm";
      const porta = portaDellaStrada(riga, p.porteAperte);
      scriviEsito(p, esito);
      // Una voce in fermo non è stata provata: non è un errore, e il riepilogo non la conta.
      if (esito.strada !== null || esito.motivo !== "errore") conta(hostId, esito.motivo);
      const nome = esito.strada ? `${NOME_STRADA[esito.strada]}: ` : "";
      log(
        esito.motivo === "ok"
          ? `✓ ${ip}:${porta} ${NOME_STRADA[riga]} cred#${p.credId} → ${esito.nomeHost}`
          : `✗ ${ip} cred#${p.credId} — ${TESTO_MOTIVO[esito.motivo]}: ${esito.dettaglio}`,
      );
      return { ...esito, porta, fase: `${nome}${TESTO_MOTIVO[esito.motivo]}` };
    },

    nessunaVoce(hostId: number): void {
      conta(hostId, "nessuna_voce");
    },

    /** Fine giro: gli esiti raccolti, e quanti host per ogni motivo. Solo conti: né utenti né voci. Mai fa fallire un giro già finito. */
    riepilogo(): void {
      try {
        salva(null, () => recordEsitiAccessoWindows(esitiPasswordErrata));
      } catch (e) {
        const { code } = e as { code?: unknown };
        log(`⛔ Accesso Windows: riepilogo non scritto (${typeof code === "string" ? code : "errore"}).`);
        console.error(`[Discovery] riepilogo accesso Windows non scritto: ${e instanceof Error ? e.message : "errore"}`);
      }
      if (motivoDiHost.size === 0) return;
      const conti = new Map<MotivoAccesso, number>();
      for (const motivo of motivoDiHost.values()) conti.set(motivo, (conti.get(motivo) ?? 0) + 1);
      const parti = ORDINE_RIEPILOGO.filter((m) => conti.has(m)).map((m) => `${conti.get(m)} ${TESTO_MOTIVO[m]}`);
      log(`Accesso Windows: ${motivoDiHost.size} host — ${parti.join(" · ")}`);
    },
  };
}

/**
 * Salva sull'apparato collegato all'host la versione SNMP che ha risposto alla
 * discovery (v2c, poi v1) e lo scrive nel registro del giro. Non tocca una
 * versione fissata a mano: se differisce lo dice. Un errore si scrive nel
 * registro, non si inghiotte. Incidente: DTS 2026-10-15, AP solo v1.
 */
function registraVersioneSnmpApparato(
  hostIp: string,
  versione: VersioneSnmp | null | undefined,
  log: (msg: string) => void,
  hostId?: number | null
): void {
  if (!versione) return;
  const v = etichettaVersioneSnmp(versione);
  try {
    const device = (hostId != null ? getNetworkDeviceByHostId(hostId) : undefined) ?? getNetworkDeviceByHost(hostIp);
    if (!device) {
      if (versione === "1") log(`SNMP ${hostIp}: risponde solo in v1 (nessun apparato collegato su cui salvarlo)`);
      return;
    }
    if (device.snmp_version_fissata === 1) {
      if (device.snmp_version && device.snmp_version !== versione) {
        log(`SNMP ${hostIp}: risponde in ${v}, ma su «${device.name}» è fissata a mano la ${etichettaVersioneSnmp(device.snmp_version)}: non la cambio`);
      }
      return;
    }
    const scritto = registraVersioneSnmpRilevata(device.id, versione);
    if (scritto) {
      const prima = scritto.prima ? etichettaVersioneSnmp(scritto.prima) : "non rilevata";
      log(`SNMP ${hostIp}: risponde in ${v}${versione === "1" ? " (v2c muta)" : ""} → salvata su «${device.name}» (prima: ${prima})`);
    }
  } catch (e) {
    log(`SNMP ${hostIp}: versione ${v} non salvata sull'apparato: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Esito di un giro a fine corsa (T3-17). `done` lo restituisce SEMPRE, non
 * rifiuta mai: lo stato si legge da `progress.status` a giro finito, così anche
 * i rami che segnano `failed` e ritornano senza lanciare risultano falliti.
 */
export type EsitoGiro = { status: "completed" | "failed"; error?: string; fermato?: boolean };

export type AvvioDiscovery = {
  id: string;
  progress: ScanProgress;
  /** Si risolve quando il giro è finito davvero (INV-1): chi deve aspettarlo, aspetta questo. */
  done: Promise<EsitoGiro>;
};

export async function discoverNetwork(
  networkId: number,
  scanType: DiscoveryScanType,
  nmapArgs?: string,
  snmpCommunity?: string | null,
  options?: DiscoverNetworkOptions
): Promise<AvvioDiscovery> {
  // Contesto tenant catturato per il giro in background. Senza contesto il giro
  // girerebbe fuori da withTenant e il facade del DB ripiegherebbe sul tenant
  // DEFAULT (NUC-1): meglio non partire. Rotte e scheduler aprono sempre un tenant.
  const tenantCode = getCurrentTenantCode();
  if (!tenantCode) {
    throw new Error("Scansione senza contesto tenant: non avviata (aprire il tenant con withTenant)");
  }

  // Inietta getSetting per leggere porte custom dal DB (ports.ts è usato anche client-side)
  try { setGetSettingFn(getSetting); } catch { /* ignore */ }

  const network = getNetworkById(networkId);
  if (!network) throw new Error("Rete non trovata");

  const id = `scan-${++scanIdCounter}-${Date.now()}`;
  let ips = getAllHostIps(network.cidr);
  if (options?.targetIps?.length) {
    const allow = new Set(options.targetIps);
    ips = ips.filter((ip) => allow.has(ip));
    if (ips.length === 0) {
      throw new Error("Nessun host selezionato valido per questa subnet");
    }
  }

  // Un giro alla volta per rete (T3-18, INV-1): se la rete è occupata lancia
  // ScanInCorsoError e il giro non parte. Si rilascia solo a giro chiuso (`done`).
  let sogliaAllarmeMinuti: number | undefined;
  try {
    sogliaAllarmeMinuti = sogliaAllarmeDa(getTenantSetting(CHIAVE_SOGLIA_ALLARME));
  } catch {
    sogliaAllarmeMinuti = undefined; // impostazione illeggibile: soglia predefinita
  }
  const rilasciaRete = prendiRete(tenantCode, networkId, { scanId: id, scanType }, { sogliaAllarmeMinuti });
  let rilasciaFermo: (() => void) | undefined;

  try {
    // Inizio del giro dall'orologio del DB, nella forma di `last_seen` (T3-20):
    // a fine giro non va offline un host visto vivo dopo questo momento.
    const inizioGiro = oraDelDatabase();
    const progress: ScanProgress = {
      id,
      network_id: networkId,
      scan_type: scanType,
      status: "running",
      total: ips.length,
      scanned: 0,
      found: 0,
      phase: "Inizializzazione",
      started_at: new Date().toISOString(),
      logs: [],
      tenant_code: tenantCode,
      etichetta: network.name,
      link: `/networks/${networkId}`,
      fermabile: true,
      sequenza_id: options?.sequenzaId,
    };

    getProgressMap().set(id, progress);
    const { segnale, libera: liberaFermo } = registraGiroFermabile(id);
    rilasciaFermo = liberaFermo;

    const runInBackground = () =>
      conSegnaleGiro(segnale, async () => {
        try {
          return await runDiscovery(id, network.id, network.cidr, ips, scanType, inizioGiro, nmapArgs, snmpCommunity, network.dns_server ?? null, options);
        } catch (error) {
          // Un processo ucciso dallo stop arriva qui come errore qualsiasi: il motivo vero è lo stop.
          // Niente riga in `scan_history`: lo stato delle fasi prende l'ultima per tipo, senza guardare
          // l'esito, e una scansione fermata risulterebbe eseguita adesso.
          if (!isGiroFermato(error) && !segnale.aborted) throw error;
          if (!isGiroFermato(error)) {
            console.error(`[Discovery] Errore durante l'arresto (tenant: ${tenantCode}, network: ${networkId}):`, error);
          }
          throw new GiroFermatoError();
        }
      });

    const done: Promise<EsitoGiro> = withTenant(tenantCode, runInBackground).then(
      (): EsitoGiro => {
        // Ogni ramo di runDiscovery chiude il giro; se uno ritornasse senza farlo,
        // il giro non si dichiara riuscito.
        if (progress.status === "running") {
          progress.status = "failed";
          progress.error = "Giro terminato senza esito";
          progress.logs = [...(progress.logs ?? []), "[ERRORE] Giro terminato senza esito"];
          setTimeout(() => getProgressMap().delete(id), 300_000).unref?.();
        }
        return progress.status === "failed"
          ? { status: "failed", error: progress.error ?? "Giro fallito" }
          : { status: "completed" };
      },
      (error): EsitoGiro => {
        if (isGiroFermato(error)) {
          progress.status = "failed";
          progress.error = TESTO_GIRO_FERMATO;
          progress.fermato = true;
          progress.phase = TESTO_GIRO_FERMATO;
          progress.logs = [...(progress.logs ?? []), `[STOP] ${TESTO_GIRO_FERMATO}`];
          dimenticaGiro(id);
          return { status: "failed", error: TESTO_GIRO_FERMATO, fermato: true };
        }
        const msg = error instanceof Error ? error.message : "Errore sconosciuto";
        const stack = error instanceof Error ? error.stack : "";
        console.error(`[Discovery] Fatal error (tenant: ${tenantCode}, network: ${networkId}):`, msg, stack);
        progress.status = "failed";
        progress.error = msg;
        progress.logs = [...(progress.logs ?? []), `[ERRORE] ${msg}`];
        // v0.2.634 audit B9: anche le scan in stato `failed` devono uscire dalla
        // progressMap dopo 5 min, come quelle `completed`. Senza questo cleanup
        // la mappa cresce indefinitamente con ogni scan fallita (memory slow leak).
        setTimeout(() => getProgressMap().delete(id), 300_000).unref?.();
        return { status: "failed", error: msg };
      },
    ).finally(() => {
      liberaFermo();
      rilasciaRete();
    });

    // Una Discovery riuscita fa sondare la propria rete, in coda se il tenant è già occupato.
    void done.then((esito) => {
      if (esito.status !== "completed") return;
      try {
        avviaSondeDopoDiscovery(tenantCode, networkId, {
          proveFabbrica: options?.proveFabbrica === true,
          conCredenziali: options?.conCredenziali === true,
          timeoutMs: options?.timeoutMs,
          concorrenza: options?.concorrenza,
        });
      } catch (e) {
        console.error(`[servizi-rete] avvio dopo la scansione (tenant: ${tenantCode}, network: ${networkId}):`, e);
      }
    });
    return { id, progress, done };
  } catch (error) {
    // Partenza fallita prima del giro in background: la rete non resta occupata.
    rilasciaFermo?.();
    rilasciaRete();
    throw error;
  }
}

type HostScanData = {
  ports: PortaScansione[];
  os: string | null;
  mac: string | null;
  snmpHostname?: string | null;
  snmpSysDescr?: string | null;
  snmpSysObjectID?: string | null;
  snmpSerial?: string | null;
  snmpModel?: string | null;
  /** Hint da walk SNMP (detect / categorizzazione) */
  snmpMikrotikIdentity?: string | null;
  snmpUnifiSummary?: string | null;
  snmpIfDescrSummary?: string | null;
  snmpHostResourcesSummary?: string | null;
  /** OID fingerprint enterprise rilevati come attivi */
  snmpFingerprintOidMatches?: Array<{ oid_prefix: string; device_label: string; classification: string }> | null;
  /** Firmware dedotto da SNMP (sysDescr / ENTITY) */
  snmpFirmware?: string | null;
  /** Produttore dedotto da SNMP */
  snmpManufacturer?: string | null;
  /** Community SNMP con cui ha risposto (null = non risposto) */
  snmpCommunity?: string | null;
  /** Numero parte (ENTITY-MIB partNumber) */
  snmpPartNumber?: string | null;
  /** Uptime SNMP */
  snmpSysUpTime?: string | null;
  /** Voci ARP lette via SNMP */
  snmpArpEntryCount?: number | null;
  /** Profilo vendor SNMP (da snmp-vendor-profiles.ts) */
  vendorProfileId?: string | null;
  vendorProfileName?: string | null;
  vendorProfileConfidence?: number | null;
  vendorProfileCategory?: string | null;
  vendorProfileFirmware?: string | null;
  vendorProfileExtra?: Record<string, string | null>;
  /** Match da tabella sysObjectID (vendor, prodotto, categoria) */
  sysObjMatch?: import("./snmp-sysobj-lookup").SysObjMatch;
};

/** Estrae modello e firmware dal sysDescr quando ENTITY-MIB non è disponibile. */
export function parseModelFromSysDescr(sysDescr: string | null): { model: string | null; firmware: string | null } {
  if (!sysDescr) return { model: null, firmware: null };
  const s = sysDescr.trim();

  // UniFi OS (Cloud Gateway, UDM): "Ubiquiti UniFi UCG-Fiber 5.1.33 Linux 5.4.213 ipq9574" (pilota 16/10)
  const unifiOsMatch = s.match(/^Ubiquiti\s+UniFi\s+([\w][\w+-]*)\s+v?(\d+\.\d+[.\d]*)/i);
  if (unifiOsMatch) return { model: unifiOsMatch[1], firmware: unifiOsMatch[2] };

  // Ubiquiti: "USW-Flex 7.2.123.16565" / "USW-Pro-48-PoE, 7.2.123.16565, Linux 3.6" / "U7-Pro 8.4.6.18068"
  const ubiMatch = s.match(/^(U\w[\w-]*?)[\s,]+(\d+\.\d+\.\d+[\.\d]*)/);
  if (ubiMatch) return { model: ubiMatch[1], firmware: ubiMatch[2] };

  // MikroTik: "RouterOS CCR2004-1G-12S+2XS"
  const mtMatch = s.match(/RouterOS\s+(\S+)/i);
  if (mtMatch) return { model: mtMatch[1], firmware: null };

  // Cisco: "Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE"
  const ciscoMatch = s.match(/,\s*(\S+)\s+Software.*Version\s+([\d.()A-Za-z]+)/i);
  if (ciscoMatch) return { model: ciscoMatch[1], firmware: ciscoMatch[2] };

  // HP ProCurve: "ProCurve J9729A 2920-48G-POE+ Switch..."
  const hpMatch = s.match(/ProCurve\s+(\S+\s+\S+)/i);
  if (hpMatch) return { model: hpMatch[1].trim(), firmware: null };

  // Generico: "MODELLO, versione X.Y.Z" o "MODELLO versione X.Y.Z"
  const genericMatch = s.match(/^([\w][\w\s-]{2,30}?)[\s,]+v?(\d+\.\d+[\.\d]*)/);
  if (genericMatch) return { model: genericMatch[1].trim(), firmware: genericMatch[2] };

  return { model: null, firmware: null };
}

/** Produttore da sysDescr / OID enterprise / prima firma fingerprint */
function inferManufacturerFromSnmp(
  sysDescr: string | null,
  sysObjectID: string | null,
  fpOid?: Array<{ device_label: string }> | null
): string | null {
  const label = fpOid?.[0]?.device_label;
  if (label) {
    const m = label.match(/^([A-Za-z][A-Za-z0-9]+(?:\s+[A-Za-z][A-Za-z0-9]+)?)/);
    if (m && !/unknown|generic|linux|server/i.test(m[1])) return m[1].trim();
  }
  const oid = sysObjectID || "";
  if (oid.includes("6574")) return "Synology";
  if (oid.includes("55062")) return "QNAP";
  if (/^1\.3\.6\.1\.4\.1\.9\./.test(oid)) return "Cisco";
  if (/^1\.3\.6\.1\.4\.1\.2636/.test(oid)) return "Juniper";
  if (/^1\.3\.6\.1\.4\.1\.2011/.test(oid)) return "Huawei";
  const s = (sysDescr || "").toLowerCase();
  if (/synology|diskstation|\bdsm\b/.test(s)) return "Synology";
  if (/qnap|qts|turbo nas/.test(s)) return "QNAP";
  if (/routeros|mikrotik/.test(s)) return "MikroTik";
  if (/ubiquiti|unifi|edgeswitch|u6-|u7-/.test(s)) return "Ubiquiti";
  if (/hewlett|hp |procurve|aruba/.test(s)) return "HPE";
  if (/\bcisco\b|ios xe|cat\d+k/.test(s)) return "Cisco";
  return null;
}

function buildSnmpContextForClassifier(d: HostScanData | undefined): string | null {
  if (!d) return null;
  const parts: string[] = [];
  if (d.snmpMikrotikIdentity) parts.push(`RouterOS identity ${d.snmpMikrotikIdentity}`);
  if (d.snmpUnifiSummary) parts.push(d.snmpUnifiSummary);
  if (d.snmpIfDescrSummary) parts.push(`interfaces ${d.snmpIfDescrSummary}`);
  if (d.snmpHostResourcesSummary) parts.push(d.snmpHostResourcesSummary);
  return parts.length ? parts.join("\n") : null;
}

/** Sostituisce `--host-timeout` nmap con il valore per-giro (ms). */
function nmapArgsConTimeoutMs(args: string, timeoutMs: number): string {
  const flag = `--host-timeout ${timeoutMs}ms`;
  return /--host-timeout\s+\S+/.test(args) ? args.replace(/--host-timeout\s+\S+/g, flag) : `${args} ${flag}`;
}

function nmapArgsConOpzioniGiro(args: string, opts: DiscoverNetworkOptions | undefined): string {
  if (!opts) return args;
  let a = args;
  if (opts.scanMode === "syn") a = a.replace(/(^|\s)-sT(\s|$)/, "$1-sS$2");
  if (opts.retries != null) {
    a = /--max-retries\s+\S+/.test(a)
      ? a.replace(/--max-retries\s+\S+/g, `--max-retries ${opts.retries}`)
      : `${a} --max-retries ${opts.retries}`;
  }
  if (opts.ratePps != null) {
    a = a.replace(/--min-rate\s+\S+/g, "").replace(/--max-rate\s+\S+/g, "");
    a = `${a.trim()} --max-rate ${opts.ratePps}`;
  }
  if (opts.tcpPorts === null) a = a.replace(/-p\s+\S+/g, "-p-");
  else if (opts.tcpPorts) {
    const noStampa = new Set<number>(PORTE_STAMPA_RAW);
    const elenco = opts.tcpPorts.split(",").filter((p) => !noStampa.has(Number(p))).join(",");
    a = a.replace(/-p\s+\S+/g, `-p ${elenco || "80,443"}`);
  }
  const escludi = `--exclude-ports ${PORTE_STAMPA_RAW.join(",")}`;
  a = /--exclude-ports\s+\S+/.test(a) ? a.replace(/--exclude-ports\s+\S+/g, escludi) : `${a} ${escludi}`;
  if (opts.timeoutMs != null) a = nmapArgsConTimeoutMs(a, opts.timeoutMs);
  return a.replace(/\s+/g, " ").trim();
}

async function runDiscovery(
  scanId: string,
  networkId: number,
  cidr: string,
  ips: string[],
  scanType: DiscoveryScanType,
  inizioGiro: string,
  nmapArgs?: string,
  snmpCommunity?: string | null,
  dnsServer?: string | null,
  discoverOpts?: DiscoverNetworkOptions
): Promise<DiscoveryResult> {
  const tenantInBackground = getCurrentTenantCode();
  console.info(`[Discovery] runDiscovery started — tenant context: ${tenantInBackground ?? "NONE (fallback to DEFAULT)"}, network: ${networkId}, scanType: ${scanType}`);

  /* ─── Executor del giro ───────────────────────────────────────────────────
   * LocalExecutor (o il doppio delle prove). Gli alias `pingSweep`,
   * `nmapDiscoverHosts`, `nmapPortScan` shadowano gli import top-level: tutti i
   * call site sottostanti li usano automaticamente senza modifiche.
   *
   * Un cliente rimasto in modalità «agente remoto» (tolta il 20/10/2026) fa
   * fallire il giro col messaggio di `esecutorePerGiro`: niente ripiego muto
   * sull'hub, che manderebbe offline host che da qui non si vedono. Un cliente
   * non trovato esegue in locale come prima, con l'avviso nel log.
   */
  const _exec: Executor | null = esecutorePerGiro(tenantInBackground);
  if (_exec) console.info(`[Discovery] Executor mode: ${_exec.mode}`);
  const rawPingSweep = _exec
    ? (ips: string[], concurrency: number = 50, onProgress?: (scanned: number, found: number) => void) =>
        _exec!.pingSweep(ips, concurrency, onProgress ? { onProgress } : undefined)
    : _localPingSweep;
  /* T3-19 (INV-2): il ping ha tre esiti. Gli IP con esito «sconosciuto» (ping che
   * non ha potuto girare) non sono candidati offline; se nessun IP ha avuto un
   * esito vero il giro fallisce qui, prima di scrivere qualunque host. */
  const pingSconosciuti = new Set<string>();
  const pingSweep = async (
    sweepIps: string[],
    concurrency: number = 50,
    onProgress?: (scanned: number, found: number) => void,
  ) => {
    const results = await rawPingSweep(sweepIps, concurrency, onProgress);
    controllaFermo();
    let sconosciuti = 0;
    let primoErrore: string | undefined;
    for (const r of results) {
      if (!r.alive && r.error) {
        pingSconosciuti.add(r.ip);
        sconosciuti++;
        primoErrore ??= r.error;
      } else {
        pingSconosciuti.delete(r.ip);
      }
    }
    if (results.length > 0 && sconosciuti === results.length) {
      throw new Error(
        `Ping non eseguibile su tutti i ${results.length} indirizzi (esito sconosciuto: ${primoErrore}): nessun host modificato`,
      );
    }
    if (sconosciuti > 0) log(`Ping: ${sconosciuti} indirizzi con esito sconosciuto, non marcati offline (${primoErrore})`);
    return results;
  };
  const nmapDiscoverHosts = _exec
    ? (target: string, timeoutMs?: number) => _exec!.nmapDiscoverHosts(target, timeoutMs)
    : _localNmapDiscoverHosts;
  const rawNmapPortScan = _exec
    ? (
        ip: string,
        customArgs?: string,
        timeoutMs?: number,
        opts?: Parameters<typeof _localNmapPortScan>[3],
      ) =>
        _exec!.nmapPortScan(
          ip,
          { customArgs, timeoutMs, skipUdp: opts?.skipUdp, udpPorts: opts?.udpPorts, osservaTcp: opts?.osservaTcp },
          opts?.onLog ? { onLog: opts.onLog } : undefined,
        )
    : _localNmapPortScan;
  /* Freno sugli impianti (72729, 06/11/2026). Il ping resta: un impianto tolto dalla lista `ips` a fine
   * giro finirebbe offline. Tutto il resto (nmap, naabu, TCP, SNMP, accessi) non lo tocca: `null` da nmap
   * vuol dire «nessun dato», quindi le porte già note restano, e sono loro a tenerlo riconosciuto.
   * L'inventario si rilegge: lo sweep può aver appena scritto un host nuovo. */
  let impiantiLetti = { il: 0, ip: new Set<string>() };
  const eIpImpianto = (ip: string): boolean => {
    if (Date.now() - impiantiLetti.il > 5000) {
      // Con gli impianti, anche gli host che una persona ha escluso dalle scansioni dell'Edge (10/11/2026).
      impiantiLetti = {
        il: Date.now(),
        ip: new Set([...getHostsByNetwork(networkId).filter(eImpianto).map((h) => h.ip), ...leggiEsclusi(networkId).map((e) => e.ip)]),
      };
    }
    return impiantiLetti.ip.has(ip);
  };
  const nmapPortScan: typeof rawNmapPortScan = async (ip, ...resto) => (eIpImpianto(ip) ? null : rawNmapPortScan(ip, ...resto));
  const querySnmpInfoMultiCommunity: typeof localSnmpInfo = async (ip, ...resto) =>
    eIpImpianto(ip)
      ? ({ sysName: null, sysDescr: null, sysObjectID: null, community: null, snmpVersion: null } as Awaited<ReturnType<typeof localSnmpInfo>>)
      : localSnmpInfo(ip, ...resto);
  const querySnmpSysGroupMultiCommunity: typeof localSnmpSysGroup = async (ip, ...resto) =>
    eIpImpianto(ip)
      ? ({ sysName: null, sysDescr: null, sysObjectID: null, community: null } as Awaited<ReturnType<typeof localSnmpSysGroup>>)
      : localSnmpSysGroup(ip, ...resto);
  const snmpGetDelGiro: typeof localSnmpGet = async (ip, ...resto) => (eIpImpianto(ip) ? [] : localSnmpGet(ip, ...resto));
  // Check locale di nmap (subprocess `nmap --version`).
  /* Porta delle prove (T3-16): con l'esecutore finto installato, anche le uscite
   * che non passano dall'esecutore (TCP del secondo passaggio, cache ARP locale,
   * ARP dagli apparati, controllo di nmap) restano nel banco. In produzione
   * `getScanIoOverride()` è null e tutto resta com'era. */
  const ioOverride = getScanIoOverride();
  const isNmapAvailable: () => Promise<boolean> = ioOverride
    ? async () => true
    : _localIsNmapAvailable;
  const rawTcpConnect = ioOverride
    ? (ioOverride.tcpConnect ?? (async () => false))
    : _localTcpConnect;
  const tcpConnect: typeof rawTcpConnect = async (ip, ...resto) => (eIpImpianto(ip) ? false : rawTcpConnect(ip, ...resto));
  const readArpCache = ioOverride
    ? (ioOverride.readArpCache ?? (async () => []))
    : _localReadArpCache;
  const runArpPollForScan = async (
    netId: number,
    opts?: { onlyEnrichIps?: string[]; skipDhcpLeases?: boolean },
  ): Promise<{ phase?: string; error?: string }> => {
    if (ioOverride) {
      return ioOverride.runArpPoll
        ? ioOverride.runArpPoll(netId, opts)
        : { error: "non eseguito (banco di prova)" };
    }
    const { runArpPoll } = await import("@/lib/cron/jobs");
    return runArpPoll(netId, opts);
  };

  const startTime = Date.now();
  const progressRef = getProgressMap().get(scanId);
  if (!progressRef) throw new Error(`Scan progress not found for ${scanId}`);
  const progress = progressRef; // TypeScript: guaranteed non-undefined after throw

  let onlineIps: string[] = [];
  const nmapResults: Map<string, HostScanData> = new Map();
  let confrontoRete: {
    perimetro: string;
    ipVerificati: Set<string>;
    osservati: Map<string, HostOsservatoNelGiro>;
  } | undefined;

  /**
   * Pre-pass Naabu.
   * - Default: solo se setting `port_discovery=naabu+nmap` (fail-soft → Nmap-only).
   * - `require: true` (scan_naabu): ignora il setting; se binario assente → disabled
   *   (il caller annulla lo scan). Map vuota dopo run riuscito = zero porte aperte,
   *   comunque `enabled: true` così Nmap usa union(always-useful, basePorts).
   */
  async function prepareNaabuPortDiscovery(
    hosts: string[],
    portsSpec: string,
    opts?: { require?: boolean }
  ): Promise<{ enabled: boolean; byIp: Map<string, number[]>; basePorts: number[] }> {
    const basePorts = parseTcpPortSpec(portsSpec);
    const disabled = (): { enabled: false; byIp: Map<string, number[]>; basePorts: number[] } => ({
      enabled: false,
      byIp: new Map(),
      basePorts,
    });
    const require = opts?.require === true;
    hosts = hosts.filter((ip) => !eIpImpianto(ip));
    try {
      const mode = (getSetting("port_discovery") ?? "nmap").trim();
      if (!require && (mode !== "naabu+nmap" || hosts.length === 0 || basePorts.length === 0)) {
        return disabled();
      }
      if (hosts.length === 0 || basePorts.length === 0) {
        return disabled();
      }
      const binPath = (getSetting("naabu_bin_path") ?? "").trim() || undefined;
      const available = await isNaabuAvailable(binPath);
      if (!available) {
        log(
          require
            ? "[naabu] richiesto ma non disponibile — installa naabu o imposta path in Impostazioni → Scansione"
            : "[naabu] unavailable, fallback nmap"
        );
        return disabled();
      }
      progress.phase = `Naabu TCP — ${hosts.length} host`;
      log(`[naabu] ${require ? "scan" : "pre-pass"} TCP su ${hosts.length} host (${basePorts.length} porte)`);
      const byIp = await runNaabuTcpPorts(hosts, {
        binPath,
        ports: tcpPortListToSpec(basePorts),
      });
      let hits = 0;
      for (const ports of byIp.values()) hits += ports.length;
      if (!require && (hits === 0 || byIp.size === 0)) {
        // Optional path: empty result treated as fail → Nmap-only full list
        log("[naabu] unavailable, fallback nmap");
        return disabled();
      }
      log(`[naabu] ${byIp.size} host con porte aperte (${hits} hit)`);
      return { enabled: true, byIp, basePorts };
    } catch {
      controllaFermo();
      log(
        require
          ? "[naabu] errore esecuzione — scan Naabu annullato"
          : "[naabu] unavailable, fallback nmap"
      );
      return disabled();
    }
  }

  function seedNaabuOpenPorts(byIp: Map<string, number[]>): void {
    for (const [ip, ports] of byIp) {
      if (!ports.length) continue;
      const existing = nmapResults.get(ip);
      const merged = [...(existing?.ports ?? [])];
      for (const port of ports) {
        if (!merged.some((p) => p.port === port && p.protocol === "tcp")) {
          merged.push({ port, protocol: "tcp", service: null, version: null });
        }
      }
      nmapResults.set(ip, {
        ...(existing ?? { os: null, mac: null }),
        ports: merged,
        os: existing?.os ?? null,
        mac: existing?.mac ?? null,
      });
    }
  }

  /** Targeted Nmap: union(naabu open, ALWAYS_USEFUL, prior quick/profile list). */
  function tcpArgsForHost(
    ip: string,
    fallbackArgs: string,
    naabuEnabled: boolean,
    byIp: Map<string, number[]>,
    basePorts: number[],
    hostTimeoutSeconds?: number
  ): string {
    if (!naabuEnabled) return fallbackArgs;
    return buildTargetedServiceTcpArgs(
      unionTcpPorts(byIp.get(ip) ?? [], ALWAYS_USEFUL_TCP_PORTS, basePorts),
      hostTimeoutSeconds != null ? { hostTimeoutSeconds } : undefined
    );
  }

  /** Aggiunge una riga al log live (max 200 righe, le più vecchie vengono rimosse) */
  function log(msg: string) {
    progress.logs!.push(`[${new Date().toLocaleTimeString("it-IT")}] ${msg}`);
    if (progress.logs!.length > 200) progress.logs = progress.logs!.slice(-200);
  }

  // scan_full è un alias semantico di network_discovery (UI: "Scan completo").
  // Mantiene il payload "network_discovery" lato persistenza/storia per non
  // sdoppiare metriche, ma rende esplicito in UI che esegue l'intera sequenza
  // ICMP → Nmap base → SNMP verify → Enrich (ARP/DHCP/AD).
  if (scanType === "scan_full") {
    scanType = "network_discovery";
    progress.scan_type = "network_discovery";
  }

  // ═══════════════════════════════════════════════════════════════
  // SCAN_NAABU: nuovo modo — ICMP (+ TCP second-pass) → Naabu obbligatorio
  // → Nmap -sV mirato sulle porte trovate ∪ profilo. Se naabu manca, stop.
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "scan_naabu") {
    progress.phase = "Ping sweep (ICMP)";
    const results = await pingSweep(ips, 50, (scanned, found) => {
      progress.scanned = scanned;
      progress.found = found;
    });
    onlineIps = results.filter((r) => r.alive).map((r) => r.ip);

    const onlineSet = new Set(onlineIps);
    const dbHosts = getHostsByNetwork(networkId);
    const tcpCandidates = dbHosts
      .filter((h) => h.status === "online" && !onlineSet.has(h.ip))
      .map((h) => h.ip);
    if (tcpCandidates.length > 0) {
      progress.phase = `Second-pass TCP — 0/${tcpCandidates.length}`;
      log(`ICMP miss: ${tcpCandidates.length} host noti online, tento TCP su ${FALLBACK_TCP_PORTS.join("/")}`);
      const TCP_BATCH = 32;
      let recovered = 0;
      let scanned = 0;
      for (let i = 0; i < tcpCandidates.length; i += TCP_BATCH) {
        controllaFermo();
        const batch = tcpCandidates.slice(i, i + TCP_BATCH);
        const probed = await Promise.all(
          batch.map(async (ip) => {
            for (const port of FALLBACK_TCP_PORTS) {
              if (await tcpConnect(ip, port, 2000)) return ip;
            }
            return null;
          })
        );
        for (const ip of probed) {
          scanned++;
          if (ip) {
            onlineIps.push(ip);
            recovered++;
          }
        }
        progress.phase = `Second-pass TCP — ${scanned}/${tcpCandidates.length}`;
      }
      if (recovered > 0) {
        log(`Second-pass TCP: recuperati ${recovered}/${tcpCandidates.length} host`);
      }
    }

    if (onlineIps.length === 0) {
      log("Nessun host raggiungibile — scan Naabu terminato");
    } else {
      const quickPortsSpec = getQuickScanTcpPorts();
      const naabuPrep = await prepareNaabuPortDiscovery(onlineIps, quickPortsSpec, { require: true });
      if (!naabuPrep.enabled) {
        progress.status = "failed";
        progress.phase = "Naabu non disponibile";
        progress.error =
          "Naabu non disponibile: installa il binary ProjectDiscovery o configura il path in Impostazioni → Scansione";
        log("Scan Naabu annullato: installa naabu (ProjectDiscovery) e/o configura path in Impostazioni → Scansione");
        setTimeout(() => getProgressMap().delete(scanId), 300_000).unref?.();
        return {
          network_id: networkId,
          total_ips: ips.length,
          hosts_found: onlineIps.length,
          hosts_online: onlineIps.length,
          hosts_offline: ips.length - onlineIps.length,
          new_hosts: 0,
          duration_ms: Date.now() - startTime,
        };
      }
      seedNaabuOpenPorts(naabuPrep.byIp);

      if (!(await isNmapAvailable())) {
        log("Nmap non disponibile — porte Naabu già acquisite; salto -sV");
      } else {
        const quickArgs = buildNetworkDiscoveryQuickTcpArgs();
        const quickExecMs = getNetworkDiscoveryQuickExecMs();
        const quickBatch = getNetworkDiscoveryQuickConcurrency();
        progress.phase = `Nmap -sV (post-naabu) — 0/${onlineIps.length}`;
        progress.total = onlineIps.length;
        progress.scanned = 0;
        log(`Naabu ok; Nmap -sV mirato su ${onlineIps.length} host (batch ${quickBatch})`);
        for (let i = 0; i < onlineIps.length; i += quickBatch) {
          controllaFermo();
          const batch = onlineIps.slice(i, i + quickBatch);
          const batchResults = await Promise.all(
            batch.map((ip) =>
              nmapPortScan(
                ip,
                tcpArgsForHost(ip, quickArgs, true, naabuPrep.byIp, naabuPrep.basePorts),
                quickExecMs,
                { skipUdp: true, onLog: log }
              )
            )
          );
          for (let j = 0; j < batch.length; j++) {
            const ip = batch[j];
            const result = batchResults[j];
            if (result) {
              nmapResults.set(ip, {
                ports: result.ports.map(portaDaSalvare),
                os: result.os,
                mac: result.mac || null,
              });
            }
          }
          progress.scanned = Math.min(i + quickBatch, onlineIps.length);
          progress.phase = `Nmap -sV (post-naabu) — ${progress.scanned}/${onlineIps.length}`;
          if (i + quickBatch < onlineIps.length) {
            await new Promise<void>((resolve) => setImmediate(resolve));
          }
        }
      }
      progress.found = onlineIps.length;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // SCAN_ICMP: sotto-fase 1.1 — ICMP sweep + second-pass TCP, persist host
  // online. Niente ARP/DHCP/AD (vivono in scan_enrich), niente nmap, niente
  // SNMP. Additivo: NON marca offline i non rispondenti.
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "scan_icmp") {
    progress.phase = "Ping sweep (ICMP)";
    const results = await pingSweep(ips, 50, (scanned, found) => {
      progress.scanned = scanned;
      progress.found = found;
    });
    onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
    log(`ICMP: ${onlineIps.length}/${ips.length} host rispondono`);

    // Second-pass TCP per host già online in DB ma silenziosi a ICMP
    const onlineSet = new Set(onlineIps);
    const dbHosts = getHostsByNetwork(networkId);
    const tcpCandidates = dbHosts
      .filter((h) => h.status === "online" && !onlineSet.has(h.ip))
      .map((h) => h.ip);
    if (tcpCandidates.length > 0) {
      progress.phase = `Second-pass TCP — 0/${tcpCandidates.length}`;
      log(`Second-pass TCP su ${tcpCandidates.length} host noti come online`);
      const TCP_BATCH = 32;
      let recovered = 0;
      let scanned = 0;
      for (let i = 0; i < tcpCandidates.length; i += TCP_BATCH) {
        controllaFermo();
        const batch = tcpCandidates.slice(i, i + TCP_BATCH);
        const probed = await Promise.all(
          batch.map(async (ip) => {
            for (const port of FALLBACK_TCP_PORTS) {
              if (await tcpConnect(ip, port, 2000)) return ip;
            }
            return null;
          })
        );
        for (const ip of probed) {
          scanned++;
          if (ip) {
            onlineIps.push(ip);
            recovered++;
          }
        }
        progress.phase = `Second-pass TCP — ${scanned}/${tcpCandidates.length}`;
      }
      log(`Second-pass TCP: recuperati ${recovered}/${tcpCandidates.length} host`);
    }

    // Persist additivo
    for (const ip of onlineIps) {
      try {
        upsertHost({
          network_id: networkId,
          ip,
          status: "online",
          hostname_source: "scan",
          bypassExclusion: true,
        });
      } catch { /* upsert singolo host non blocca lo sweep */ }
    }

    controllaFermo();
    progress.status = "completed";
    progress.phase = `ICMP completato (${onlineIps.length} online)`;
    progress.scanned = ips.length;
    progress.found = onlineIps.length;
    console.info(`[Discovery] scan_icmp completato: ${onlineIps.length}/${ips.length} online, ${Date.now() - startTime}ms`);
    setTimeout(() => getProgressMap().delete(scanId), 300_000).unref?.();
    return {
      network_id: networkId,
      total_ips: ips.length,
      hosts_found: onlineIps.length,
      hosts_online: onlineIps.length,
      hosts_offline: ips.length - onlineIps.length,
      new_hosts: 0,
      duration_ms: Date.now() - startTime,
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // SCAN_NMAP_BASE: sotto-fase 1.2 — nmap quick TCP sugli host già online
  // in DB (no ping iniziale). Popola nmapResults; il post-processing comune
  // qui sotto si occupa di DNS/vendor/fingerprint/classify/persist.
  // Additivo: NON marca offline i non rispondenti.
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "scan_nmap_base") {
    const inScopeNm = new Set(ips);
    const existingHosts = getHostsByNetwork(networkId);
    const targetIps = existingHosts
      .filter((h) => h.status === "online" && inScopeNm.has(h.ip))
      .map((h) => h.ip);
    onlineIps = targetIps;

    if (targetIps.length === 0) {
      log("Nessun host online in DB su cui eseguire Nmap base. Esegui prima ICMP o Scan completo.");
    } else if (!(await isNmapAvailable())) {
      log("Nmap non disponibile sul sistema/agent — scan annullato");
    } else {
      const quickPortsSpec = getQuickScanTcpPorts();
      const naabuPrep = await prepareNaabuPortDiscovery(targetIps, quickPortsSpec);
      if (naabuPrep.enabled) seedNaabuOpenPorts(naabuPrep.byIp);

      const quickArgs = buildNetworkDiscoveryQuickTcpArgs();
      const quickExecMs = getNetworkDiscoveryQuickExecMs();
      const quickBatch = getNetworkDiscoveryQuickConcurrency();
      progress.phase = `Nmap quick TCP — 0/${targetIps.length}`;
      progress.total = targetIps.length;
      log(
        naabuPrep.enabled
          ? `Nmap -sV mirato (post-naabu) su ${targetIps.length} host (batch ${quickBatch})`
          : `Nmap base su ${targetIps.length} host (batch ${quickBatch}, ~${Math.ceil(quickExecMs / 1000)}s max/host)`
      );

      for (let i = 0; i < targetIps.length; i += quickBatch) {
        controllaFermo();
        const batch = targetIps.slice(i, i + quickBatch);
        const batchResults = await Promise.all(
          batch.map((ip) =>
            nmapPortScan(
              ip,
              tcpArgsForHost(ip, quickArgs, naabuPrep.enabled, naabuPrep.byIp, naabuPrep.basePorts),
              quickExecMs,
              { skipUdp: true, onLog: log }
            )
          )
        );
        for (let j = 0; j < batch.length; j++) {
          const ip = batch[j];
          const result = batchResults[j];
          if (result) {
            nmapResults.set(ip, {
              ports: result.ports.map(portaDaSalvare),
              os: result.os,
              mac: result.mac || null,
            });
          }
        }
        progress.scanned = Math.min(i + quickBatch, targetIps.length);
        progress.phase = `Nmap quick TCP — ${progress.scanned}/${targetIps.length}`;
      }
      progress.found = onlineIps.length;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // SCAN_SNMP_VERIFY: sotto-fase 1.3 — SNMP sysObjectID probe sugli host
  // online del DB + SNMP-only discovery sugli IP non rispondenti. Popola
  // nmapResults; il post-processing comune persiste e classifica.
  // Additivo: NON marca offline.
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "scan_snmp_verify") {
    const inScopeSn = new Set(ips);
    const existingHosts = getHostsByNetwork(networkId);
    const onlineDbIps = existingHosts
      .filter((h) => h.status === "online" && inScopeSn.has(h.ip))
      .map((h) => h.ip);
    const offlineDbIps = ips.filter((ip) => !onlineDbIps.includes(ip));

    const communities = buildSnmpCommunitiesForHost(networkId, null, snmpCommunity ?? null);
    log(`SNMP verify — ${communityPerLog(communities)}`);

    // Probe sysObjectID su host online DB
    if (onlineDbIps.length > 0) {
      progress.phase = `SNMP sysObjectID — 0/${onlineDbIps.length}`;
      progress.total = onlineDbIps.length;
      const SNMP_BATCH = 24;
      for (let si = 0; si < onlineDbIps.length; si += SNMP_BATCH) {
        controllaFermo();
        const batch = onlineDbIps.slice(si, si + SNMP_BATCH);
        const batchResults = await Promise.all(
          batch.map(async (ip) => {
            try {
              const r = await querySnmpInfoMultiCommunity(ip, communities, 161, { onLog: log });
              if (r.sysName || r.sysDescr || r.sysObjectID) {
                return { ip, ...r };
              }
            } catch { /* ignore */ }
            return null;
          })
        );
        for (const r of batchResults) {
          if (!r) continue;
          registraVersioneSnmpApparato(r.ip, r.snmpVersion, log);
          if (!onlineIps.includes(r.ip)) onlineIps.push(r.ip);
          const parsedSnmp = parseModelFromSysDescr(r.sysDescr ?? null);
          nmapResults.set(r.ip, {
            ports: [{ port: 161, protocol: "udp", service: "snmp", version: null }],
            os: null,
            mac: null,
            snmpHostname: r.sysName ?? null,
            snmpSysDescr: r.sysDescr ?? null,
            snmpSysObjectID: r.sysObjectID ?? null,
            snmpSerial: r.serialNumber ?? null,
            snmpModel: r.model ?? null,
            snmpIfDescrSummary: r.ifDescrSummary ?? null,
            snmpHostResourcesSummary: r.hostResourcesSummary ?? null,
            snmpFingerprintOidMatches: r.fingerprintOidMatches ?? null,
            snmpFirmware: parsedSnmp.firmware ?? null,
          });
          log(`✓ ${r.ip} → ${r.sysName || "—"} (${r.sysDescr?.slice(0, 50) || "—"})`);
        }
        progress.scanned = Math.min(si + SNMP_BATCH, onlineDbIps.length);
        progress.phase = `SNMP sysObjectID — ${progress.scanned}/${onlineDbIps.length}`;
      }
    }

    // SNMP-only discovery sugli IP non rispondenti (solo se community custom)
    const hasCustomCommunity = communities.some((c) => c !== "public" && c !== "private");
    if (hasCustomCommunity && offlineDbIps.length > 0 && offlineDbIps.length <= 512) {
      const snmpGet = snmpGetDelGiro;
      progress.phase = `SNMP discovery (no-ICMP) — 0/${offlineDbIps.length}`;
      let discovered = 0;
      const SNMP_PROBE_BATCH = 32;
      for (let si = 0; si < offlineDbIps.length; si += SNMP_PROBE_BATCH) {
        controllaFermo();
        const batch = offlineDbIps.slice(si, si + SNMP_PROBE_BATCH);
        const batchResults = await Promise.all(
          batch.map(async (ip) => {
            try {
              for (const community of communities) {
                const varbinds = await snmpGet(ip, community, 161,
                  ["1.3.6.1.2.1.1.2.0", "1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0"], 2500);
                if (varbinds.length === 0) continue;
                let sysObjectID: string | null = null;
                let sysName: string | null = null;
                let sysDescr: string | null = null;
                for (const vb of varbinds) {
                  if (vb.type != null && [128, 129, 130].includes(vb.type)) continue;
                  const val = vb.value != null ? String(vb.value).trim() : null;
                  if (!val || val === "noSuchObject" || val === "noSuchInstance") continue;
                  if (String(vb.oid).includes("1.2.0")) sysObjectID = normalizeOidString(val);
                  else if (String(vb.oid).includes("1.5.0")) sysName = val;
                  else if (String(vb.oid).includes("1.1.0")) sysDescr = val;
                }
                if (sysObjectID || sysName || sysDescr) {
                  return { ip, sysObjectID, sysName, sysDescr };
                }
              }
            } catch { /* ignore */ }
            return null;
          })
        );
        for (const r of batchResults) {
          if (!r) continue;
          discovered++;
          if (!onlineIps.includes(r.ip)) onlineIps.push(r.ip);
          nmapResults.set(r.ip, {
            ports: [{ port: 161, protocol: "udp", service: "snmp", version: null }],
            os: null,
            mac: null,
            snmpHostname: r.sysName,
            snmpSysDescr: r.sysDescr,
            snmpSysObjectID: r.sysObjectID,
          });
          log(`✓ SNMP-only ${r.ip} → ${r.sysName || "—"} (${r.sysObjectID || "—"})`);
        }
        progress.scanned = Math.min(si + SNMP_PROBE_BATCH, offlineDbIps.length);
        progress.phase = `SNMP discovery (no-ICMP) — ${progress.scanned}/${offlineDbIps.length}`;
      }
      log(`SNMP no-ICMP: ${discovered} device scoperti`);
    }
    progress.found = onlineIps.length;
  }

  // ═══════════════════════════════════════════════════════════════
  // PING: solo ICMP sweep — veloce, nessun SNMP/nmap
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "ping") {
    progress.phase = "Ping sweep";
    const results = await pingSweep(ips, 50, (scanned, found) => {
      progress.scanned = scanned;
      progress.found = found;
    });
    onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
  }

  // ═══════════════════════════════════════════════════════════════
  // FAST: presenza rapida — nmap -sn sull'intero CIDR (fallback ping sweep ad
  // alta concorrenza) + secondo passaggio TCP sugli host già online + ARP/DHCP dal
  // router associato. Nessun port scan, niente fingerprint, niente SNMP per-host.
  // A fine giro (Phase 4) i non rispondenti PASSANO offline, come in
  // network_discovery: se la scansione veloce debba farlo è una decisione aperta
  // (ADR 0006); fino ad allora il codice resta così e questo commento dice cosa fa.
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "fast") {
    progress.phase = "Sweep rapido (nmap -sn)";
    let nmapOk = false;
    try {
      if (await isNmapAvailable()) {
        const aliveResults = await nmapDiscoverHosts(cidr, 180000);
        const upHosts = aliveResults.filter((r) => r.alive);
        onlineIps = upHosts.map((r) => r.ip);
        // Persiste TUTTI gli host vivi (con o senza MAC). Cross-subnet nmap non
        // ottiene MAC perché ARP scan è limitato alla stessa L2: senza questo
        // upsert gli host risponderebbero a ICMP ma non finirebbero in DB.
        for (const r of upHosts) {
          try {
            upsertHost({
              network_id: networkId,
              ip: r.ip,
              mac: r.mac ?? undefined,
              status: "online",
              hostname_source: "scan",
              // ICMP/nmap ha confermato il device vivo: nuovo device legittimo
              // anche se l'IP era stato escluso (tombstone) in passato.
              bypassExclusion: true,
            });
          } catch { /* upsert singolo host non blocca lo sweep */ }
        }
        progress.scanned = ips.length;
        progress.found = onlineIps.length;
        nmapOk = true;
        log(`nmap -sn: ${onlineIps.length} host vivi su ${ips.length} IP del CIDR`);
      }
    } catch (e) {
      // Un nmap ucciso dallo stop non è un nmap guasto: niente ripiego su tutta la rete.
      controllaFermo();
      log(`nmap -sn fallito (${e instanceof Error ? e.message : "errore"}): fallback ping sweep…`);
    }
    if (!nmapOk) {
      progress.phase = "Ping sweep (fallback)";
      const results = await pingSweep(ips, 128, (scanned, found) => {
        progress.scanned = scanned;
        progress.found = found;
      });
      onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
      log(`ping sweep: ${onlineIps.length}/${ips.length} host vivi`);
    }
    // Second-pass TCP per host già visti online ma silenziosi a ICMP/nmap-sn.
    // Stessa logica di network_discovery: previene falsi offline per device
    // che bloccano ICMP (Windows firewall, stampanti, IoT) ma rispondono su
    // porte TCP comuni.
    {
      const onlineSet = new Set(onlineIps);
      const dbHosts = getHostsByNetwork(networkId);
      const tcpCandidates = dbHosts
        // Un impianto che tace non si tocca: una connessione in più non serve a nessuno (72729, 06/11/2026).
        .filter((h) => h.status === "online" && !onlineSet.has(h.ip) && !eImpianto(h))
        .map((h) => h.ip);
      if (tcpCandidates.length > 0) {
        progress.phase = `Second-pass TCP — 0/${tcpCandidates.length}`;
        log(`fast: ${tcpCandidates.length} host già online non rilevati, tento TCP su ${FALLBACK_TCP_PORTS.join("/")}`);
        const TCP_BATCH = 32;
        let recovered = 0;
        let scanned = 0;
        for (let i = 0; i < tcpCandidates.length; i += TCP_BATCH) {
          controllaFermo();
          const batch = tcpCandidates.slice(i, i + TCP_BATCH);
          const probed = await Promise.all(
            batch.map(async (ip) => {
              for (const port of FALLBACK_TCP_PORTS) {
                if (await tcpConnect(ip, port, 2000)) return ip;
              }
              return null;
            })
          );
          for (const ip of probed) {
            scanned++;
            if (ip) {
              onlineIps.push(ip);
              recovered++;
            }
          }
          progress.phase = `Second-pass TCP — ${scanned}/${tcpCandidates.length}`;
        }
        log(`Second-pass TCP: recuperati ${recovered}/${tcpCandidates.length} host (silenziosi a ICMP, attivi su TCP)`);
      }
    }

    // ARP + DHCP dal router associato (se configurato): poll completo per
    // arricchire MAC/vendor/hostname. Dopo v0.2.492 NON tocca più lo status
    // degli host esistenti (vedi nota in cron/jobs.ts arp_poll), quindi è
    // sicuro chiamarlo prima del flip offline.
    progress.phase = "ARP/DHCP dal router…";
    try {
      const arpResult = await runArpPollForScan(networkId);
      if (arpResult.error) {
        log(`ARP/DHCP router: ${arpResult.error}`);
      } else {
        log(`ARP/DHCP router: ${arpResult.phase ?? "completato"}`);
      }
    } catch (arpErr) {
      controllaFermo();
      log(`ARP/DHCP router: ${arpErr instanceof Error ? arpErr.message : "errore"}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // NETWORK_DISCOVERY: ICMP → Nmap TCP quick (sequenziale) → poi DNS/DB; ARP router a fine run
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "network_discovery") {
    const pingConc = discoverOpts?.concorrenza ?? 50;
    const timeoutMsGiro = discoverOpts?.timeoutMs;
    progress.phase = "Ping sweep (ICMP)";
    const results = await pingSweep(ips, pingConc, (scanned, found) => {
      progress.scanned = scanned;
      progress.found = found;
    });
    onlineIps = results.filter((r) => r.alive).map((r) => r.ip);

    // Second-pass TCP per host già visti come online ma silenziosi a ICMP.
    // Molti device (Windows con firewall default, stampanti, IoT) bloccano ICMP
    // ma rispondono su porte TCP comuni; senza questo recupero finiscono nella
    // colonna "non rispondenti" e l'utente li vede sparire dalla rete.
    const onlineSet = new Set(onlineIps);
    const dbHosts = getHostsByNetwork(networkId);
    const ammessi = new Set(ips);
    const tcpCandidates = dbHosts
      .filter((h) => h.status === "online" && !onlineSet.has(h.ip) && ammessi.has(h.ip))
      .map((h) => h.ip);
    if (tcpCandidates.length > 0) {
      progress.phase = `Second-pass TCP — 0/${tcpCandidates.length}`;
      log(`ICMP miss: ${tcpCandidates.length} host noti come online non hanno risposto, tento TCP su ${FALLBACK_TCP_PORTS.join("/")}`);
      const TCP_BATCH = discoverOpts?.concorrenza ?? 32;
      const tcpTimeoutMs = timeoutMsGiro ?? 2000;
      let recovered = 0;
      let scanned = 0;
      for (let i = 0; i < tcpCandidates.length; i += TCP_BATCH) {
        controllaFermo();
        const batch = tcpCandidates.slice(i, i + TCP_BATCH);
        const probed = await Promise.all(
          batch.map(async (ip) => {
            for (const port of FALLBACK_TCP_PORTS) {
              if (await tcpConnect(ip, port, tcpTimeoutMs)) return ip;
            }
            return null;
          })
        );
        for (const ip of probed) {
          scanned++;
          if (ip) {
            onlineIps.push(ip);
            recovered++;
          }
        }
        progress.phase = `Second-pass TCP — ${scanned}/${tcpCandidates.length}`;
      }
      if (recovered > 0) {
        log(`Second-pass TCP: recuperati ${recovered}/${tcpCandidates.length} host (silenziosi a ICMP, attivi su TCP)`);
      } else {
        log(`Second-pass TCP: nessun recupero (${tcpCandidates.length} host davvero offline o porte TCP filtrate)`);
      }
    }

    const nmapAvailable = await isNmapAvailable();
    const quickPortsSpecNd = discoverOpts?.tcpPorts || getQuickScanTcpPorts();
    const naabuPrepNd = await prepareNaabuPortDiscovery(onlineIps, quickPortsSpecNd);
    if (naabuPrepNd.enabled) seedNaabuOpenPorts(naabuPrepNd.byIp);

    const quickArgsBase = buildNetworkDiscoveryQuickTcpArgs();
    const quickArgs = nmapArgsConOpzioniGiro(quickArgsBase, discoverOpts);
    // Quante porte prova davvero questo giro: a schermo c'era «Nmap quick TCP» anche con le 1000 del
    // profilo, e sembrava che la scelta non contasse (Riccardo, 10/11).
    const nPorteGiro = /(^|\s)-p-(\s|$)/.test(quickArgs) ? 65535 : (/-p\s+(\S+)/.exec(quickArgs)?.[1].split(",").length ?? 0);
    const nmapTcp = `Nmap TCP, ${nPorteGiro.toLocaleString("it-IT")} porte`;
    const quickExecMs = timeoutMsGiro != null ? timeoutMsGiro + 2000 : getNetworkDiscoveryQuickExecMs();
    const quickBatch = discoverOpts?.concorrenza ?? getNetworkDiscoveryQuickConcurrency();
    const skipUdpNd = !discoverOpts?.udpDalLancio;
    const targetConfronto = ips.filter((ip) => !eIpImpianto(ip)).sort();
    const ipVerificati = new Set(results.filter((r) => r.alive || !r.error).map((r) => r.ip));
    if (tenantInBackground && nmapAvailable && targetConfronto.length > 0 &&
        targetConfronto.every((ip) => ipVerificati.has(ip))) {
      confrontoRete = {
        perimetro: createHash("sha256").update(JSON.stringify([
          cidr, targetConfronto, _exec?.mode ?? "local", quickArgs, quickExecMs, timeoutMsGiro ?? 2000,
          naabuPrepNd.enabled, naabuPrepNd.basePorts,
        ])).digest("hex"),
        ipVerificati: new Set(targetConfronto),
        osservati: new Map(),
      };
    } else {
      log("Network Changes: perimetro senza copertura ICMP e TCP confrontabile");
    }

    if (nmapAvailable && onlineIps.length > 0) {
      progress.phase = `${nmapTcp} — 0/${onlineIps.length}`;
      progress.total = onlineIps.length;
      progress.scanned = 0;
      log(
        naabuPrepNd.enabled
          ? `ICMP: ${onlineIps.length} host; Nmap -sV mirato post-naabu (batch ${quickBatch})`
          : `ICMP: ${onlineIps.length} host rispondenti; ${nmapTcp} per host (batch ${quickBatch}, ~${Math.ceil(quickExecMs / 1000)}s max/host)`
      );
      for (let i = 0; i < onlineIps.length; i += quickBatch) {
        controllaFermo();
        const batch = onlineIps.slice(i, i + quickBatch);
        const batchResults = await Promise.all(
          batch.map((ip) =>
            nmapPortScan(
              ip,
              tcpArgsForHost(ip, quickArgs, naabuPrepNd.enabled, naabuPrepNd.byIp, naabuPrepNd.basePorts),
              quickExecMs,
              { skipUdp: skipUdpNd, udpPorts: skipUdpNd ? null : discoverOpts?.udpPorts, osservaTcp: confrontoRete?.ipVerificati.has(ip) }
            )
          )
        );
        for (let j = 0; j < batch.length; j++) {
          const ip = batch[j];
          const result = batchResults[j];
          if (confrontoRete?.ipVerificati.has(ip)) {
            if (result?.osservazioneTcp) {
              const { mac, porte } = result.osservazioneTcp;
              confrontoRete.osservati.set(ip, { ip, mac, porte });
            } else {
              log(`Network Changes: esito TCP incompleto per ${ip}, baseline conservata`);
              confrontoRete = undefined;
            }
          }
          if (result) {
            nmapResults.set(ip, {
              ports: result.ports.map(portaDaSalvare),
              os: result.os,
              mac: result.mac || null,
            });
          }
        }
        progress.scanned = Math.min(i + quickBatch, onlineIps.length);
        progress.phase = `${nmapTcp} — ${progress.scanned}/${onlineIps.length}`;
        if (i + quickBatch < onlineIps.length) {
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
      progress.found = onlineIps.length;
    } else if (!nmapAvailable) {
      log("⚠️ nmap NON installato sul server: port scan TCP SALTATO — nessuna porta verrà rilevata (solo host via ICMP). Installare con: sudo apt-get install -y nmap");
    }

    // ── SNMP sysObjectID quick probe: identifica vendor/prodotto con un singolo GET ──
    if (onlineIps.length > 0) {
      try {
        const { lookupSysObjectId } = await import("./snmp-sysobj-lookup");
        const communities = buildSnmpCommunitiesForHost(networkId, null, snmpCommunity ?? null);
        const SNMP_BATCH = 24;
        let identified = 0;
        progress.phase = `SNMP sysObjectID — 0/${onlineIps.length}`;
        log(`SNMP sysObjectID probe: ${onlineIps.length} host, ${communityPerLog(communities)}`);

        for (let si = 0; si < onlineIps.length; si += SNMP_BATCH) {
          controllaFermo();
          const batch = onlineIps.slice(si, si + SNMP_BATCH);
          // v0.2.644 audit perf SC1: probe leggero (solo sysGroup GET, no walk).
          // Prima `querySnmpInfoMultiCommunity` faceva FASE 1 + FASE 2 ENTITY-MIB
          // + FASE 3 walks + testFingerprintOids (5-15s/host) — e poi la stessa
          // pipeline veniva ripetuta nella "sessione unificata" successiva.
          // Ora ~200ms/host per la sola identificazione vendor via sysObjectID;
          // il walk completo resta una sola volta nel blocco unificato (riga ~1720).
          const batchResults = await Promise.all(
            batch.map(async (ip) => {
              try {
                const r = await querySnmpSysGroupMultiCommunity(ip, communities, 161);
                if (r.sysObjectID) {
                  return { ip, sysObjectID: r.sysObjectID, sysName: r.sysName ?? null, sysDescr: r.sysDescr ?? null, snmpVersion: r.snmpVersion };
                }
              } catch { /* ignore */ }
              return null;
            })
          );
          for (const r of batchResults) {
            if (!r) continue;
            registraVersioneSnmpApparato(r.ip, r.snmpVersion, log);
            const match = lookupSysObjectId(r.sysObjectID);
            const prev = nmapResults.get(r.ip);
            const ports = prev?.ports ? [...prev.ports] : [];
            if (!ports.some((p) => p.port === 161 && p.protocol === "udp")) {
              ports.push({ port: 161, protocol: "udp", service: "snmp", version: null });
            }
            nmapResults.set(r.ip, {
              ...prev,
              ports,
              os: prev?.os ?? null,
              mac: prev?.mac ?? null,
              snmpHostname: r.sysName,
              snmpSysDescr: r.sysDescr,
              snmpSysObjectID: r.sysObjectID,
              sysObjMatch: match ?? undefined,
            });
            if (match) {
              identified++;
              log(`✓ ${r.ip} → ${match.vendor} ${match.product} (${match.category})`);
            } else {
              log(`⚙ ${r.ip} sysObjectID=${r.sysObjectID} (non in tabella)`);
            }
          }
          progress.scanned = Math.min(si + SNMP_BATCH, onlineIps.length);
          progress.phase = `SNMP sysObjectID — ${progress.scanned}/${onlineIps.length}`;
        }
        log(`SNMP sysObjectID: ${identified} device identificati su ${onlineIps.length} host`);
      } catch (snmpErr) {
        controllaFermo();
        log(`SNMP sysObjectID probe fallito: ${snmpErr instanceof Error ? snmpErr.message : "errore"}`);
      }
    }

    // ── SNMP discovery su IP che NON hanno risposto a ICMP ──
    // Molti dispositivi (AP, switch managed) disabilitano ICMP ma rispondono a SNMP.
    // Questa fase prova un rapido SNMP GET (sysObjectID) sugli IP offline, se la rete ha community configurata.
    {
      const communities = buildSnmpCommunitiesForHost(networkId, null, snmpCommunity ?? null);
      // Esegui solo se c'è almeno una community non-default (segnale che l'utente ha configurato SNMP)
      const hasCustomCommunity = communities.some((c) => c !== "public" && c !== "private");
      const offlineIps = ips.filter((ip) => !onlineIps.includes(ip));
      if (hasCustomCommunity && offlineIps.length > 0 && offlineIps.length <= 512) {
        progress.phase = `SNMP discovery (no-ICMP) — 0/${offlineIps.length}`;
        log(`SNMP discovery su ${offlineIps.length} IP non rispondenti a ICMP (${communityPerLog(communities)})`);
        const SNMP_PROBE_BATCH = 32;
        let snmpDiscovered = 0;
        for (let si = 0; si < offlineIps.length; si += SNMP_PROBE_BATCH) {
          controllaFermo();
          const batch = offlineIps.slice(si, si + SNMP_PROBE_BATCH);
          const batchResults = await Promise.all(
            batch.map(async (ip) => {
              try {
                // Probe rapido: solo GET su sysObjectID + sysName + sysDescr con timeout corto
                const snmpGet = snmpGetDelGiro;
                for (const community of communities) {
                  const varbinds = await snmpGet(ip, community, 161,
                    ["1.3.6.1.2.1.1.2.0", "1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0"], 2500);
                  if (varbinds.length === 0) continue;
                  let sysObjectID: string | null = null;
                  let sysName: string | null = null;
                  let sysDescr: string | null = null;
                  for (const vb of varbinds) {
                    if (vb.type != null && [128, 129, 130].includes(vb.type)) continue;
                    const val = vb.value != null ? String(vb.value).trim() : null;
                    if (!val || val === "noSuchObject" || val === "noSuchInstance") continue;
                    if (String(vb.oid).includes("1.2.0")) sysObjectID = normalizeOidString(val);
                    else if (String(vb.oid).includes("1.5.0")) sysName = val;
                    else if (String(vb.oid).includes("1.1.0")) sysDescr = val;
                  }
                  if (sysObjectID || sysName || sysDescr) {
                    return { ip, sysObjectID, sysName, sysDescr, community };
                  }
                }
              } catch { /* timeout/errore = IP non risponde neanche a SNMP */ }
              return null;
            })
          );
          for (const r of batchResults) {
            if (!r) continue;
            snmpDiscovered++;
            // Aggiungi agli onlineIps (scoperto via SNMP)
            if (!onlineIps.includes(r.ip)) {
              onlineIps.push(r.ip);
            }
            const { lookupSysObjectId } = await import("./snmp-sysobj-lookup");
            const match = r.sysObjectID ? lookupSysObjectId(r.sysObjectID) : null;
            nmapResults.set(r.ip, {
              ports: [{ port: 161, protocol: "udp", service: "snmp", version: null }],
              os: null,
              mac: null,
              snmpHostname: r.sysName,
              snmpSysDescr: r.sysDescr,
              snmpSysObjectID: r.sysObjectID,
              snmpCommunity: r.community,
              sysObjMatch: match ?? undefined,
            });
            log(`✓ SNMP-only ${r.ip} → ${r.sysName || "—"} (${match ? `${match.vendor} ${match.product}` : r.sysObjectID || "sconosciuto"})`);
          }
          progress.scanned = Math.min(si + SNMP_PROBE_BATCH, offlineIps.length);
          progress.phase = `SNMP discovery (no-ICMP) — ${progress.scanned}/${offlineIps.length}`;
        }
        if (snmpDiscovered > 0) {
          log(`SNMP discovery: ${snmpDiscovered} device scoperti senza ICMP (totale online: ${onlineIps.length})`);
          progress.found = onlineIps.length;
        } else {
          log(`SNMP discovery: nessun device aggiuntivo trovato`);
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // WINDOWS: WinRM e WMI — catena dell'host dal motore (D2 = (a)); il motore di accesso sceglie la strada; salvataggio su IP
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "windows") {
    const existingHosts = getHostsByNetwork(networkId);
    const inScopeWin = new Set(ips);
    const windowsHosts = existingHosts.filter((h) => {
      if (eImpianto(h)) return false;
      if (!inScopeWin.has(h.ip)) return false;
      if (!h.open_ports) return false;
      try {
        const ports = JSON.parse(h.open_ports) as Array<{ port: number }>;
        return ports.some((p) => [445, 135, 5985, 5986].includes(p.port));
      } catch {
        return false;
      }
    });
    progress.total = windowsHosts.length;
    progress.scanned = 0;
    const defaultChain = getOrderedDetectCredentialIds(networkId, "windows");
    log(
      `Trovati ${windowsHosts.length} host Windows in DB; catena della rete: ${defaultChain.length ? defaultChain.map((id) => `#${id}`).join(" → ") : "nessuna"} (per ogni host prima le sue credenziali)`
    );
    if (windowsHosts.length === 0) {
      log("Nessun host con porte Windows. Esegui prima Nmap.");
    }
    progress.phase = `Scansione Windows — 0/${windowsHosts.length}`;
    // Anti-lockout (fix Critical post-review, §7.5): questo loop provava OGNI
    // credenziale in catena su OGNI host Windows senza consultare backoff né
    // budget di run — una credenziale di dominio con password sbagliata su 20
    // host Windows = fino a 20 logon falliti dello stesso account in pochi
    // minuti (rischio lockout AD). Riusa `CredentialRunBudget` (stessa logica
    // di `credential_validate`, non duplicata).
    const runBudget = new CredentialRunBudget(log);
    const accessoWindows = accessoWindowsDelGiro(runBudget, log);
    for (let i = 0; i < windowsHosts.length; i++) {
      controllaFermo();
      const host = windowsHosts[i];
      const ip = host.ip;
      const target = { hostId: host.id, ip, networkId };
      let catenaWinrm: ReturnType<typeof catenaHost>;
      let catenaWmi: ReturnType<typeof catenaHost>;
      try {
        catenaWinrm = catenaHost(target, "winrm", accessoWindows.candidati);
        catenaWmi = catenaHost(target, "wmi", accessoWindows.candidati);
      } catch (e) {
        scriviCandidatiIlleggibili(ip, e, log);
        progress.scanned = i + 1;
        continue;
      }
      // La voce che entra via WMI va prima, come quella validata via WinRM: le altre sarebbero logon rifiutati per niente.
      const validateWmi = catenaWmi.candidati.filter((c) => c.validated && c.credential_id != null).map((c) => c.credential_id as number);
      const chain = [...new Set([...validateWmi, ...catenaWinrm.ids, ...catenaWmi.ids])];
      if (chain.length === 0) {
        log(`✗ ${ip} — nessuna credenziale Windows (né dell'host né della rete)`);
        accessoWindows.nessunaVoce(host.id);
        progress.scanned = i + 1;
        progress.found = nmapResults.size;
        progress.phase = `Scansione Windows — ${i + 1}/${windowsHosts.length}`;
        continue;
      }
      const candidati = (strada: StradaWindows): ResolvedCredential[] => (strada === "wmi" ? catenaWmi : catenaWinrm).candidati;
      const porteAperte = porteDiHost(host.open_ports);
      const nowIso = new Date().toISOString();
      let ok = false;
      let muto = false;
      let fase = "";
      for (const credId of chain) {
        controllaFermo();
        const esito = await accessoWindows.prova({
          host,
          credId,
          porteAperte,
          nowIso,
          backoffDi: backoffDaCandidati(candidati, credId),
          stradaValidata: stradaValidataDaCandidati(candidati, credId),
          rilevata: true,
          soloNomeValido: true,
        });
        if (!esito) continue;
        fase = esito.fase;
        // Un host muto non risponde nemmeno alla voce dopo: sarebbero altri 20 secondi per strada, e la voce non c'entra.
        if (esito.motivo === "firewall") {
          muto = true;
          break;
        }
        if (esito.motivo === "ok") {
          nmapResults.set(ip, {
            ports: [{
              port: esito.porta,
              protocol: "tcp",
              service: esito.strada === "wmi" ? "msrpc" : esito.porta === 5986 ? "winrm-https" : "winrm",
              version: null,
            }],
            os: "Microsoft Windows",
            mac: null,
            snmpHostname: esito.nomeHost,
          });
          ok = true;
          break;
        }
      }
      if (muto) log(`✗ ${ip} — nessuna risposta: le altre voci non si provano`);
      else if (!ok) log(`✗ ${ip} — nessuna credenziale valida`);
      progress.scanned = i + 1;
      progress.found = nmapResults.size;
      progress.phase = `Scansione Windows — ${i + 1}/${windowsHosts.length}${fase ? ` (${ip}, ${fase})` : ""}`;
    }
    runBudget.logSummary();
    accessoWindows.riepilogo();
    // Online solo chi è entrato davvero (26/12/2026): prima lo diventava ogni host con porte Windows salvate, anche spento.
    onlineIps = windowsHosts.map((h) => h.ip).filter((ip) => nmapResults.has(ip));
  }

  // ═══════════════════════════════════════════════════════════════
  // SSH: catena dell'host dal motore (D2 = (a)); una connessione per credenziale; salvataggio su IP
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "ssh") {
    const existingHosts = getHostsByNetwork(networkId);
    const inScopeSsh = new Set(ips);
    const sshHosts = existingHosts.filter((h) => {
      if (eImpianto(h)) return false;
      if (!inScopeSsh.has(h.ip)) return false;
      if (!h.open_ports) return false;
      try {
        const ports = JSON.parse(h.open_ports) as Array<{ port: number }>;
        const has22 = ports.some((p) => p.port === 22);
        const has445 = ports.some((p) => p.port === 445);
        return has22 && !has445;
      } catch {
        return false;
      }
    });
    progress.total = sshHosts.length;
    progress.scanned = 0;
    const defaultSshChain = getOrderedSshLinuxCredentialIds(networkId);
    log(
      `Trovati ${sshHosts.length} host SSH in DB; catena della rete: ${defaultSshChain.length ? defaultSshChain.map((id) => `#${id}`).join(" → ") : "nessuna"} (per ogni host prima le sue credenziali)`
    );
    if (sshHosts.length === 0) {
      log("Nessun host con porta 22 (senza 445). Esegui prima Nmap.");
    }
    progress.phase = `Scansione SSH — 0/${sshHosts.length}`;

    const { sshExec: transportSshExec, SshError, segretoSsh } = await import("@/lib/devices/ssh-transport");

    // Anti-lockout (fix Critical post-review, §7.5): stesso motivo del loop
    // Windows sopra — riusa `CredentialRunBudget`, non duplica la logica.
    const runBudget = new CredentialRunBudget(log);
    for (let i = 0; i < sshHosts.length; i++) {
      controllaFermo();
      const host = sshHosts[i];
      const ip = host.ip;
      const { candidati: resolved, ids: chain } = catenaHost({ hostId: host.id, ip, networkId }, "ssh");
      if (chain.length === 0) {
        log(`✗ ${ip} — nessuna credenziale SSH (né dell'host né della rete)`);
        progress.scanned = i + 1;
        progress.found = nmapResults.size;
        progress.phase = `Scansione SSH — ${i + 1}/${sshHosts.length}`;
        continue;
      }
      const nowIso = new Date().toISOString();
      let ok = false;
      for (const credId of chain) {
        controllaFermo();
        // Tappa 1 credenziali: la porta propria della credenziale, poi la 22.
        // Tappa 2 (T14): utente con password o con chiave; il rifiuto dice perché.
        const creds = accessoSshCredenziale(credId);
        const sshPort = (creds.ok ? creds.port : null) ?? 22;
        const backoffUntil = resolved.find(
          (r) => r.credential_id === credId && r.protocol === "ssh" && r.port === sshPort
        )?.backoff_until ?? null;
        // credType "ssh" letterale: irrilevante se in catena c'è un cred "linux",
        // il gate distingue solo credType==="windows" (nessuna catena SSH può
        // contenerne uno — resolveCredentialsFor filtra per protocollo).
        if (!runBudget.gate({ ip, credId, credType: "ssh", hasWindowsIndicator: false, backoffUntil, nowIso })) continue;
        if (!creds.ok) {
          log(`✗ ${ip} cred#${credId} — ${creds.motivo}`);
          continue;
        }
        log(`SSH ${ip} — prova cred#${credId}`);
        try {
          const res = await transportSshExec(
            { host: ip, port: sshPort, username: creds.accesso.username, ...segretoSsh(creds.accesso), timeout: 6000, tempoComando: 30_000 },
            "hostname -f 2>/dev/null || hostname; uname -sr 2>/dev/null; cat /etc/os-release 2>/dev/null | head -5"
          );
          const output = res.stdout + res.stderr;
          const lines = output.trim().split("\n");
          const rawHn = lines[0]?.trim() || "";
          // Stessa difesa di WinRM: l'output di `hostname` su shell restricted
          // (rbash) o container minimi può ritornare errori o stringhe lunghe.
          const isValidHostname = rawHn.length > 0 && rawHn.length < 255 && /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(rawHn);
          const hn = isValidHostname ? rawHn : null;
          const kernel = lines[1]?.trim() || null;
          let osName: string | null = null;
          for (const line of lines) {
            const m = line.match(/^PRETTY_NAME="?(.+?)"?\s*$/);
            if (m) {
              osName = m[1];
              break;
            }
          }
          const osInfo = osName || kernel || "Linux";

          nmapResults.set(ip, {
            ports: [{ port: sshPort, protocol: "tcp", service: "ssh", version: null }],
            os: osInfo,
            mac: null,
            snmpHostname: hn,
          });
          addHostCredential(host.id, credId, "ssh", sshPort, { validated: true, auto_detected: true });
          recordCredentialSuccess(host.id, credId, "ssh", sshPort);
          runBudget.recordSuccess(credId);
          autoBindCredentialToDevice(ip, credId, "ssh", sshPort, host.id);
          log(`✓ ${ip} → ${hn || "—"}, OS: ${osInfo} (cred#${credId})`);
          ok = true;
          break;
        } catch (sshErr) {
          const msg = sshErr instanceof SshError
            ? `[${sshErr.kind}] ${sshErr.message}`
            : (sshErr as Error).message ?? String(sshErr);
          recordCredentialFailure(host.id, credId, "ssh", sshPort, msg.slice(0, 500));
          runBudget.recordFailure(credId);
          log(`✗ ${ip} cred#${credId}: ${msg.slice(0, 160)}`);
        }
      }
      if (!ok) log(`✗ ${ip} — nessuna credenziale valida`);
      progress.scanned = i + 1;
      progress.found = nmapResults.size;
      progress.phase = `Scansione SSH — ${i + 1}/${sshHosts.length}`;
    }
    runBudget.logSummary();
    // Come per Windows: online solo chi è entrato davvero.
    onlineIps = sshHosts.map((h) => h.ip).filter((ip) => nmapResults.has(ip));
  }

  // ═══════════════════════════════════════════════════════════════
  // IPAM_FULL: Pipeline completa ICMP → Nmap quick → SNMP → SSH
  // Sequenza automatica per arricchimento completo degli host
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "ipam_full") {
    const existingHosts = getHostsByNetwork(networkId);
    const ipToHostId = new Map<string, number>();
    for (const h of existingHosts) {
      ipToHostId.set(h.ip, h.id);
    }

    // Fase 1: ICMP ping sweep
    progress.phase = "IPAM [1/4] Ping sweep (ICMP)";
    log("Fase 1: ICMP ping sweep");
    const pingResults = await pingSweep(ips, 50, (scanned, found) => {
      progress.scanned = scanned;
      progress.found = found;
    });
    onlineIps = pingResults.filter((r) => r.alive).map((r) => r.ip);
    log(`ICMP: ${onlineIps.length}/${ips.length} host rispondenti`);

    // Fase 2: Nmap quick TCP (opzionale pre-pass naabu)
    const nmapAvailable = await isNmapAvailable();
    const quickPortsSpecIpam = getQuickScanTcpPorts();
    const naabuPrepIpam = await prepareNaabuPortDiscovery(onlineIps, quickPortsSpecIpam);
    if (naabuPrepIpam.enabled) seedNaabuOpenPorts(naabuPrepIpam.byIp);

    const quickArgs = buildNetworkDiscoveryQuickTcpArgs();
    const quickExecMs = getNetworkDiscoveryQuickExecMs();
    const quickBatch = getNetworkDiscoveryQuickConcurrency();

    if (nmapAvailable && onlineIps.length > 0) {
      progress.phase = `IPAM [2/4] Nmap quick — 0/${onlineIps.length}`;
      progress.total = onlineIps.length;
      progress.scanned = 0;
      log(
        naabuPrepIpam.enabled
          ? `Fase 2: Nmap -sV mirato post-naabu (batch ${quickBatch})`
          : `Fase 2: Nmap TCP quick (batch ${quickBatch}, ~${Math.ceil(quickExecMs / 1000)}s max/host)`
      );
      for (let i = 0; i < onlineIps.length; i += quickBatch) {
        controllaFermo();
        const batch = onlineIps.slice(i, i + quickBatch);
        const batchResults = await Promise.all(
          batch.map((ip) =>
            nmapPortScan(
              ip,
              tcpArgsForHost(ip, quickArgs, naabuPrepIpam.enabled, naabuPrepIpam.byIp, naabuPrepIpam.basePorts),
              quickExecMs,
              { skipUdp: true }
            )
          )
        );
        for (let j = 0; j < batch.length; j++) {
          const ip = batch[j];
          const result = batchResults[j];
          if (result) {
            nmapResults.set(ip, {
              ports: result.ports.map(portaDaSalvare),
              os: result.os,
              mac: result.mac || null,
            });
          }
        }
        progress.scanned = Math.min(i + quickBatch, onlineIps.length);
        progress.phase = `IPAM [2/4] Nmap quick — ${progress.scanned}/${onlineIps.length}`;
        if (i + quickBatch < onlineIps.length) {
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
      progress.found = onlineIps.length;
      log(`Nmap: ${nmapResults.size} host con porte aperte`);
    } else if (!nmapAvailable) {
      log("⚠️ nmap NON installato sul server: fase TCP SALTATA — nessuna porta verrà rilevata. Installare con: sudo apt-get install -y nmap");
    }

    // Fase 3: SNMP discovery leggero
    const SNMP_BATCH = 16;
    progress.phase = `IPAM [3/4] SNMP — 0/${onlineIps.length}`;
    progress.total = onlineIps.length;
    progress.scanned = 0;
    log(`Fase 3: SNMP discovery (batch ${SNMP_BATCH})`);
    for (let i = 0; i < onlineIps.length; i += SNMP_BATCH) {
      controllaFermo();
      const batch = onlineIps.slice(i, i + SNMP_BATCH);
      const results = await Promise.all(
        batch.map(async (ip) => {
          const hid = ipToHostId.get(ip) ?? null;
          const snmpCommunities = buildSnmpCommunitiesForHost(networkId, hid, snmpCommunity ?? null);
          const r = await querySnmpInfoMultiCommunity(ip, snmpCommunities, 161, { onLog: log });
          if (r.sysName || r.sysDescr || r.sysObjectID) {
            return { ip, ...r };
          }
          return null;
        })
      );
      for (const r of results) {
        if (r) {
          registraVersioneSnmpApparato(r.ip, r.snmpVersion, log, ipToHostId.get(r.ip) ?? null);
          const existing = nmapResults.get(r.ip);
          const parsedSnmp = parseModelFromSysDescr(r.sysDescr ?? null);
          const snmpManufacturerOnly = inferManufacturerFromSnmp(r.sysDescr ?? null, r.sysObjectID ?? null, r.fingerprintOidMatches ?? null);
          const mergedPorts = existing?.ports ?? [];
          const has161 = mergedPorts.some((p) => p.port === 161 && p.protocol === "udp");
          if (!has161) {
            mergedPorts.push({ port: 161, protocol: "udp", service: "snmp", version: null });
          }
          nmapResults.set(r.ip, {
            ports: mergedPorts,
            os: existing?.os ?? null,
            mac: existing?.mac ?? null,
            snmpHostname: r.sysName ?? null,
            snmpSysDescr: r.sysDescr ?? null,
            snmpSysObjectID: r.sysObjectID ?? null,
            snmpSerial: r.serialNumber ?? null,
            snmpModel: r.model ?? null,
            snmpMikrotikIdentity: r.mikrotikIdentity ?? null,
            snmpUnifiSummary: r.unifiSummary ?? null,
            snmpIfDescrSummary: r.ifDescrSummary ?? null,
            snmpHostResourcesSummary: r.hostResourcesSummary ?? null,
            snmpFingerprintOidMatches: r.fingerprintOidMatches ?? null,
            snmpFirmware: parsedSnmp.firmware ?? null,
            snmpManufacturer: snmpManufacturerOnly,
          });
          log(`SNMP ✓ ${r.ip} → ${r.sysName || "—"}`);
        }
      }
      progress.scanned = Math.min(i + SNMP_BATCH, onlineIps.length);
      progress.phase = `IPAM [3/4] SNMP — ${progress.scanned}/${onlineIps.length}`;
    }

    // ── SNMP discovery su IP che NON hanno risposto a ICMP (stessa logica di network_discovery) ──
    {
      const communities = buildSnmpCommunitiesForHost(networkId, null, snmpCommunity ?? null);
      const hasCustomCommunity = communities.some((c) => c !== "public" && c !== "private");
      const offlineIps = ips.filter((ip) => !onlineIps.includes(ip));
      if (hasCustomCommunity && offlineIps.length > 0 && offlineIps.length <= 512) {
        progress.phase = `IPAM [3b/4] SNMP no-ICMP — 0/${offlineIps.length}`;
        log(`SNMP discovery su ${offlineIps.length} IP non rispondenti a ICMP`);
        const SNMP_PROBE_BATCH = 32;
        let snmpDiscovered = 0;
        for (let si = 0; si < offlineIps.length; si += SNMP_PROBE_BATCH) {
          controllaFermo();
          const batch = offlineIps.slice(si, si + SNMP_PROBE_BATCH);
          const batchResults = await Promise.all(
            batch.map(async (ip) => {
              try {
                const snmpGet = snmpGetDelGiro;
                for (const community of communities) {
                  const varbinds = await snmpGet(ip, community, 161,
                    ["1.3.6.1.2.1.1.2.0", "1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0"], 2500);
                  if (varbinds.length === 0) continue;
                  let sysObjectID: string | null = null;
                  let sysName: string | null = null;
                  let sysDescr: string | null = null;
                  for (const vb of varbinds) {
                    if (vb.type != null && [128, 129, 130].includes(vb.type)) continue;
                    const val = vb.value != null ? String(vb.value).trim() : null;
                    if (!val || val === "noSuchObject" || val === "noSuchInstance") continue;
                    if (String(vb.oid).includes("1.2.0")) sysObjectID = normalizeOidString(val);
                    else if (String(vb.oid).includes("1.5.0")) sysName = val;
                    else if (String(vb.oid).includes("1.1.0")) sysDescr = val;
                  }
                  if (sysObjectID || sysName || sysDescr) {
                    return { ip, sysObjectID, sysName, sysDescr, community };
                  }
                }
              } catch { /* IP non risponde neanche a SNMP */ }
              return null;
            })
          );
          for (const r of batchResults) {
            if (!r) continue;
            snmpDiscovered++;
            if (!onlineIps.includes(r.ip)) onlineIps.push(r.ip);
            const { lookupSysObjectId } = await import("./snmp-sysobj-lookup");
            const match = r.sysObjectID ? lookupSysObjectId(r.sysObjectID) : null;
            nmapResults.set(r.ip, {
              ports: [{ port: 161, protocol: "udp", service: "snmp", version: null }],
              os: null,
              mac: null,
              snmpHostname: r.sysName,
              snmpSysDescr: r.sysDescr,
              snmpSysObjectID: r.sysObjectID,
              snmpCommunity: r.community,
              sysObjMatch: match ?? undefined,
            });
            log(`✓ SNMP-only ${r.ip} → ${r.sysName || "—"} (${match ? `${match.vendor} ${match.product}` : r.sysObjectID || "?"})`);
          }
          progress.scanned = Math.min(si + SNMP_PROBE_BATCH, offlineIps.length);
          progress.phase = `IPAM [3b/4] SNMP no-ICMP — ${progress.scanned}/${offlineIps.length}`;
        }
        if (snmpDiscovered > 0) {
          log(`SNMP discovery: ${snmpDiscovered} device scoperti senza ICMP (totale online: ${onlineIps.length})`);
          progress.found = onlineIps.length;
        }
      }
    }

    // Fase 4: SSH per host con porta 22 (senza 445)
    const sshHosts = onlineIps.filter((ip) => {
      if (eIpImpianto(ip)) return false;
      const data = nmapResults.get(ip);
      if (!data?.ports) return false;
      const has22 = data.ports.some((p) => p.port === 22);
      const has445 = data.ports.some((p) => p.port === 445);
      return has22 && !has445;
    });
    progress.phase = `IPAM [4/4] SSH — 0/${sshHosts.length}`;
    progress.total = sshHosts.length;
    progress.scanned = 0;
    const defaultSshChain = getOrderedSshLinuxCredentialIds(networkId);
    log(`Fase 4: SSH su ${sshHosts.length} host (porta 22, no 445); catena della rete: ${defaultSshChain.length ? defaultSshChain.map((id) => `#${id}`).join(" → ") : "nessuna"} (per ogni host prima le sue credenziali)`);

    // Prima la fase si saltava per tutta la rete con la catena della rete
    // vuota, anche per gli host con una credenziale propria (T17).
    if (sshHosts.length > 0) {
      const { sshExec: transportSshExec, SshError, segretoSsh } = await import("@/lib/devices/ssh-transport");

      // Anti-lockout (fix Critical post-review, §7.5): stesso motivo dei loop
      // windows/ssh sopra — riusa `CredentialRunBudget`, non duplica la logica.
      const runBudget = new CredentialRunBudget(log);
      // Host senza nessuna credenziale SSH: contati e detti una volta a fine fase, non uno per riga.
      let senzaCredenziali = 0;
      for (let i = 0; i < sshHosts.length; i++) {
        controllaFermo();
        const ip = sshHosts[i];
        const hostRow = existingHosts.find((h) => h.ip === ip);
        const hostId = hostRow?.id;
        // Un host nuovo di questo giro (non ancora nel DB) ha la sola catena della rete.
        const { candidati: resolved, ids: chain } = catenaHost({ hostId, ip, networkId }, "ssh");
        if (chain.length === 0) {
          senzaCredenziali += 1;
          progress.scanned = i + 1;
          progress.found = nmapResults.size;
          progress.phase = `IPAM [4/4] SSH — ${i + 1}/${sshHosts.length}`;
          continue;
        }

        const nowIso = new Date().toISOString();
        let ok = false;
        for (const credId of chain) {
          controllaFermo();
          // Tappa 1 credenziali: la porta propria della credenziale, poi la 22.
          // Tappa 2 (T14): utente con password o con chiave.
          const creds = accessoSshCredenziale(credId);
          const sshPort = (creds.ok ? creds.port : null) ?? 22;
          const backoffUntil = resolved.find(
            (r) => r.credential_id === credId && r.protocol === "ssh" && r.port === sshPort
          )?.backoff_until ?? null;
          if (!runBudget.gate({ ip, credId, credType: "ssh", hasWindowsIndicator: false, backoffUntil, nowIso })) continue;
          if (!creds.ok) {
            log(`SSH ✗ ${ip} cred#${credId}: ${creds.motivo}`);
            continue;
          }
          try {
            const res = await transportSshExec(
              { host: ip, port: sshPort, username: creds.accesso.username, ...segretoSsh(creds.accesso), timeout: 8000, tempoComando: 30_000 },
              "hostname -f 2>/dev/null || hostname; uname -sr 2>/dev/null; cat /etc/os-release 2>/dev/null | head -5"
            );
            const output = res.stdout + res.stderr;

            const lines = output.trim().split("\n");
            const hn = lines[0]?.trim() || null;
            const kernel = lines[1]?.trim() || null;
            let osName: string | null = null;
            for (const line of lines) {
              const m = line.match(/^PRETTY_NAME="?(.+?)"?\s*$/);
              if (m) {
                osName = m[1];
                break;
              }
            }
            const osInfo = osName || kernel || "Linux";

            const existing = nmapResults.get(ip);
            nmapResults.set(ip, {
              ...existing,
              ports: existing?.ports ?? [{ port: sshPort, protocol: "tcp", service: "ssh", version: null }],
              os: osInfo,
              mac: existing?.mac ?? null,
              snmpHostname: hn ?? existing?.snmpHostname ?? null,
            });
            if (hostId != null) {
              addHostCredential(hostId, credId, "ssh", sshPort, { validated: true, auto_detected: true });
              recordCredentialSuccess(hostId, credId, "ssh", sshPort);
            }
            runBudget.recordSuccess(credId);
            autoBindCredentialToDevice(ip, credId, "ssh", sshPort, hostId);
            log(`SSH ✓ ${ip} → ${hn || "—"}, OS: ${osInfo}`);
            ok = true;
            break;
          } catch (sshErr) {
            const msg = sshErr instanceof SshError
              ? `[${sshErr.kind}] ${sshErr.message}`
              : (sshErr as Error).message ?? String(sshErr);
            if (hostId != null) recordCredentialFailure(hostId, credId, "ssh", sshPort, msg.slice(0, 500));
            runBudget.recordFailure(credId);
            log(`SSH ✗ ${ip} cred#${credId}: ${msg.slice(0, 160)}`);
          }
        }
        if (!ok) log(`SSH ✗ ${ip} — nessuna credenziale valida`);
        progress.scanned = i + 1;
        progress.found = nmapResults.size;
        progress.phase = `IPAM [4/4] SSH — ${i + 1}/${sshHosts.length}`;
      }
      runBudget.logSummary();
      if (senzaCredenziali > 0) {
        log(`SSH: ${senzaCredenziali} host su ${sshHosts.length} senza credenziali SSH (né dell'host né della rete), non provati`);
      }
    } else {
      log("Nessun host con porta 22 (senza 445)");
    }

    progress.found = onlineIps.length;
    log(`Pipeline IPAM completata: ${onlineIps.length} host online, ${nmapResults.size} con dati`);
  }

  // ═══════════════════════════════════════════════════════════════
  // SNMP: solo discovery + enrichment — raccolta dati sysName, sysDescr, sysObjectID
  // Nessun ping, nessun nmap
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "snmp") {
    // SNMP: host in DB intersecati con l’insieme `ips` (subnet o selezione); se vuoto, fallback a `ips`
    const { getHostsByNetwork } = await import("@/lib/db");
    const existingHosts = getHostsByNetwork(networkId);
    const inScope = new Set(ips);
    let targetIps =
      existingHosts.length > 0
        ? existingHosts.map((h) => h.ip).filter((ip) => inScope.has(ip))
        : ips;
    if (targetIps.length === 0 && ips.length > 0) {
      targetIps = ips;
    }
    const ipToHostId = new Map<string, number>();
    for (const h of existingHosts) {
      ipToHostId.set(h.ip, h.id);
    }

    progress.phase = `Query SNMP — 0/${targetIps.length}`;
    progress.total = targetIps.length;
    log(
      `SNMP scan su ${targetIps.length} host (community per host: credenziale forzata in archivio o elenco rete)`
    );
    const BATCH = 16;
    for (let i = 0; i < targetIps.length; i += BATCH) {
      controllaFermo();
      const batch = targetIps.slice(i, i + BATCH);
      log(`SNMP batch ${Math.floor(i / BATCH) + 1}: ${batch.join(", ")}`);
      const results = await Promise.all(
        batch.map(async (ip) => {
          const hid = ipToHostId.get(ip) ?? null;
          const snmpCommunities = buildSnmpCommunitiesForHost(networkId, hid, snmpCommunity ?? null);
          const r = await querySnmpInfoMultiCommunity(ip, snmpCommunities, 161, { onLog: log });
          if (r.sysName || r.sysDescr || r.sysObjectID) {
            const parsed = parseModelFromSysDescr(r.sysDescr);
            const modelStr = r.model || parsed.model;
            const fwStr = parsed.firmware;
            const extra = [modelStr, fwStr, r.serialNumber].filter(Boolean).join(", ");
            const walkHint = [
              r.ifDescrSummary ? `if: ${r.ifDescrSummary.slice(0, 60)}` : "",
              r.arpEntryCount != null ? `ARP~${r.arpEntryCount}` : "",
              r.hostResourcesSummary ? `hr: ${r.hostResourcesSummary.slice(0, 80)}` : "",
            ]
              .filter(Boolean)
              .join(" · ");
            const fpOidHint = r.fingerprintOidMatches?.map((m) => m.device_label).join(", ");
            log(
              `✓ ${ip} → ${r.sysName || "—"} (${r.sysDescr?.slice(0, 50) || "—"})${extra ? ` [${extra}]` : ""}${walkHint ? ` {${walkHint}}` : ""}${fpOidHint ? ` [FP: ${fpOidHint}]` : ""}`
            );
            registraVersioneSnmpApparato(ip, r.snmpVersion, log, hid);
            return { ip, ...r };
          }
          log(`✗ ${ip} — nessuna risposta SNMP`);
          return null;
        })
      );
      for (const r of results) {
        if (r) {
          onlineIps.push(r.ip);
          // Recupera porte TCP esistenti dal DB per non perderle
          const existingHost = existingHosts.find((h) => h.ip === r.ip);
          let existingPorts: Array<{ port: number; protocol: string; service: string | null; version: string | null }> = [];
          if (existingHost?.open_ports) {
            try {
              existingPorts = JSON.parse(existingHost.open_ports);
            } catch { /* ignore */ }
          }
          // Aggiungi 161/udp se non presente
          const has161 = existingPorts.some((p) => p.port === 161 && p.protocol === "udp");
          const mergedPorts = has161
            ? existingPorts
            : [...existingPorts, { port: 161, protocol: "udp", service: "snmp", version: null }];
          const parsedSnmp = parseModelFromSysDescr(r.sysDescr ?? null);
          const snmpManufacturerOnly = inferManufacturerFromSnmp(r.sysDescr ?? null, r.sysObjectID ?? null, r.fingerprintOidMatches ?? null);

          nmapResults.set(r.ip, {
            ports: mergedPorts,
            os: null,
            mac: null,
            snmpHostname: r.sysName ?? null,
            snmpSysDescr: r.sysDescr ?? null,
            snmpSysObjectID: r.sysObjectID ?? null,
            snmpSerial: r.serialNumber ?? null,
            snmpModel: r.model ?? null,
            snmpMikrotikIdentity: r.mikrotikIdentity ?? null,
            snmpUnifiSummary: r.unifiSummary ?? null,
            snmpIfDescrSummary: r.ifDescrSummary ?? null,
            snmpHostResourcesSummary: r.hostResourcesSummary ?? null,
            snmpFingerprintOidMatches: r.fingerprintOidMatches ?? null,
            snmpFirmware: parsedSnmp.firmware ?? null,
            snmpManufacturer: snmpManufacturerOnly,
          });
        }
      }
      progress.scanned = Math.min(i + BATCH, targetIps.length);
      progress.found = onlineIps.length;
      progress.phase = `Query SNMP — ${progress.scanned}/${targetIps.length}`;
    }
    console.info(`[Discovery] SNMP: ${onlineIps.length}/${targetIps.length} host rispondono`);
  }

  // ═══════════════════════════════════════════════════════════════
  // NMAP: host discovery + port scan — verifica risposta, compila porte/os
  // SNMP non usato per raccolta dati (solo nmap)
  // ═══════════════════════════════════════════════════════════════
  else if (scanType === "nmap") {
    const isDiscoveryOnly = nmapArgs?.trim() === "-sn";
    const nmapAvailable = await isNmapAvailable();
    const isTargetedScan = ips.length < getAllHostIps(cidr).length;

    if (!nmapAvailable) {
      progress.phase = "Nmap non disponibile, fallback a ping";
      const results = await pingSweep(ips, 50, (scanned, found) => {
        progress.scanned = scanned;
        progress.found = found;
      });
      onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
    } else if (isTargetedScan) {
      progress.phase = "Ping — host selezionati";
      const results = await pingSweep(ips, 50, (scanned, found) => {
        progress.scanned = scanned;
        progress.found = found;
      });
      onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
      progress.scanned = ips.length;
      progress.found = onlineIps.length;
    } else {
      progress.phase = "Scoperta host (nmap -sn)";
      console.info(`[Discovery] Nmap: host discovery su ${cidr}`);
      try {
        const discoveryResults = await nmapDiscoverHosts(cidr);
        for (const result of discoveryResults) {
          if (result.alive) {
            onlineIps.push(result.ip);
            if (result.mac) {
              nmapResults.set(result.ip, { ports: [], os: null, mac: result.mac });
            }
          }
        }
        progress.scanned = ips.length;
        progress.found = onlineIps.length;
        if (onlineIps.length === 0) {
          progress.phase = "Nmap senza risultati, fallback a ping";
          const pingResults = await pingSweep(ips, 50, (scanned, found) => {
            progress.scanned = scanned;
            progress.found = found;
          });
          onlineIps = pingResults.filter((r) => r.alive).map((r) => r.ip);
        }
      } catch (error) {
        console.error("[Discovery] nmap discovery failed, fallback to ping:", error);
        progress.phase = "Nmap fallito, fallback a ping";
        const results = await pingSweep(ips, 50, (scanned, found) => {
          progress.scanned = scanned;
          progress.found = found;
        });
        onlineIps = results.filter((r) => r.alive).map((r) => r.ip);
      }
    }

    if (nmapAvailable && !isDiscoveryOnly && onlineIps.length > 0) {
      progress.phase = `Scansione porte — 0/${onlineIps.length}`;
      progress.scanned = 0;
      progress.total = onlineIps.length;
      // Usa porte esplicite dal profilo se presenti, altrimenti fallback a nmapArgs o default
      const portScanArgs = nmapArgs ?? buildTcpScanArgs(null, discoverOpts?.tcpPorts);
      const fullPortsSpec = tcpPortListToSpec(getFullScanTcpPortList(discoverOpts?.tcpPorts));
      const naabuPrepNmap = await prepareNaabuPortDiscovery(onlineIps, fullPortsSpec);
      if (naabuPrepNmap.enabled) seedNaabuOpenPorts(naabuPrepNmap.byIp);
      const udpPortsRaw = discoverOpts?.udpPorts;
      /** `""` = nessuna scansione UDP (solo TCP); `null`/`undefined` = elenco UDP predefinito (profilo legacy). */
      const skipUdpPhase = udpPortsRaw === "";
      const udpPortsArg = skipUdpPhase ? null : (udpPortsRaw ?? null);
      /** TCP + UDP in sequenza: host-timeout + margine avvio/chiusura; tetto 180s. */
      const htSec = getNmapHostTimeoutSeconds();
      const htMs = htSec * 1000;
      const nmapPortExecTimeoutMs = Math.min(180_000, htMs + 20_000);
      log(
        naabuPrepNmap.enabled
          ? `Nmap TCP mirato post-naabu (union naabu + always-useful + profilo); base: ${portScanArgs}`
          : `Profilo Nmap TCP: ${portScanArgs}`
      );
      if (skipUdpPhase) log("UDP: disattivato (nessuna porta UDP nel profilo)");
      else if (udpPortsArg) log(`Porte UDP profilo: ${udpPortsArg}`);
      else log("UDP: elenco predefinito applicazione (profilo senza elenco UDP)");
      /** v0.2.643 audit perf SC5: default 4→8, cap 8→12. Combinato con
       *  --max-retries 1 + --min-rate 200 lo scan profondo ~2-3× più veloce
       *  senza degrado rilevante. Override: DA_INVENT_NMAP_PORT_SCAN_CONCURRENCY */
      const BATCH_SIZE = Math.min(
        12,
        Math.max(1, parseInt(process.env.DA_INVENT_NMAP_PORT_SCAN_CONCURRENCY || "8", 10))
      );
      if (BATCH_SIZE < 4) log(`Nmap port scan: concorrenza ${BATCH_SIZE} host (consigliato per reti con hypervisor / TLS)`);
      for (let i = 0; i < onlineIps.length; i += BATCH_SIZE) {
        controllaFermo();
        const batch = onlineIps.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batch.map((ip) =>
            nmapPortScan(
              ip,
              tcpArgsForHost(
                ip,
                portScanArgs,
                naabuPrepNmap.enabled,
                naabuPrepNmap.byIp,
                naabuPrepNmap.basePorts,
                htSec
              ),
              nmapPortExecTimeoutMs,
              {
                onLog: log,
                udpPorts: udpPortsArg,
                skipUdp: skipUdpPhase,
              }
            )
          )
        );
        for (let j = 0; j < batch.length; j++) {
          const ip = batch[j];
          const result = batchResults[j];
          if (result) {
            const existing = nmapResults.get(ip);
            nmapResults.set(ip, {
              ports: result.ports.map(portaDaSalvare),
              os: result.os,
              mac: result.mac || existing?.mac || null,
              snmpHostname: null,
              snmpSysDescr: null,
              snmpSysObjectID: null,
            });
          }
        }
        progress.scanned = Math.min(i + BATCH_SIZE, onlineIps.length);
        progress.phase = `Scansione porte — ${progress.scanned}/${onlineIps.length}`;
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // SNMP nella stessa sessione di Nmap / network_discovery: somma porte + walk (produttore, modello, firmware, seriale)
  // ═══════════════════════════════════════════════════════════════
  if ((scanType === "nmap" || scanType === "network_discovery") && onlineIps.length > 0) {
    const hostsForSnmpMap = getHostsByNetwork(networkId);
    const ipToHostIdSnmp = new Map<string, number>();
    for (const h of hostsForSnmpMap) {
      ipToHostIdSnmp.set(h.ip, h.id);
    }
    progress.phase = `SNMP (sessione unificata) — 0/${onlineIps.length}`;
    log(
      `SNMP + walk nella sessione con Nmap: ${onlineIps.length} host (community per host: credenziale forzata o elenco rete)`
    );
    const SNMP_BATCH = 16;
    for (let si = 0; si < onlineIps.length; si += SNMP_BATCH) {
      controllaFermo();
      const batch = onlineIps.slice(si, si + SNMP_BATCH);
      const snmpRows = await Promise.all(
        batch.map((ip) => {
          const hid = ipToHostIdSnmp.get(ip) ?? null;
          const snmpCommunities = buildSnmpCommunitiesForHost(networkId, hid, snmpCommunity ?? null);
          return querySnmpInfoMultiCommunity(ip, snmpCommunities, 161, { onLog: log });
        })
      );
      for (let bi = 0; bi < batch.length; bi++) {
        const ip = batch[bi];
        const r = snmpRows[bi];
        if (!r.sysName && !r.sysDescr && !r.sysObjectID) continue;
        registraVersioneSnmpApparato(ip, r.snmpVersion, log, ipToHostIdSnmp.get(ip) ?? null);
        const prev = nmapResults.get(ip) ?? { ports: [], os: null, mac: null };
        const parsed = parseModelFromSysDescr(r.sysDescr ?? null);
        const mergedPorts = [...prev.ports];
        const has161 = mergedPorts.some((p) => p.port === 161 && p.protocol === "udp");
        if (!has161) {
          mergedPorts.push({ port: 161, protocol: "udp", service: "snmp", version: null });
        }
        const fpMatches = r.fingerprintOidMatches ?? null;
        const manufacturer = inferManufacturerFromSnmp(r.sysDescr ?? null, r.sysObjectID ?? null, fpMatches);
        nmapResults.set(ip, {
          ...prev,
          ports: mergedPorts,
          snmpHostname: r.sysName ?? prev.snmpHostname ?? null,
          snmpSysDescr: r.sysDescr ?? prev.snmpSysDescr ?? null,
          snmpSysObjectID: r.sysObjectID ?? prev.snmpSysObjectID ?? null,
          snmpSerial: r.serialNumber ?? prev.snmpSerial ?? null,
          snmpModel: r.model ?? prev.snmpModel ?? null,
          snmpPartNumber: r.partNumber ?? prev.snmpPartNumber ?? null,
          snmpMikrotikIdentity: r.mikrotikIdentity ?? prev.snmpMikrotikIdentity ?? null,
          snmpUnifiSummary: r.unifiSummary ?? prev.snmpUnifiSummary ?? null,
          snmpIfDescrSummary: r.ifDescrSummary ?? prev.snmpIfDescrSummary ?? null,
          snmpHostResourcesSummary: r.hostResourcesSummary ?? prev.snmpHostResourcesSummary ?? null,
          snmpFingerprintOidMatches: fpMatches ?? prev.snmpFingerprintOidMatches ?? null,
          snmpFirmware: parsed.firmware ?? prev.snmpFirmware ?? null,
          snmpManufacturer: manufacturer ?? prev.snmpManufacturer ?? null,
          snmpCommunity: r.community ?? prev.snmpCommunity ?? null,
          snmpSysUpTime: r.sysUpTime ?? prev.snmpSysUpTime ?? null,
          snmpArpEntryCount: r.arpEntryCount ?? prev.snmpArpEntryCount ?? null,
          vendorProfileId: r.vendorProfileId ?? prev.vendorProfileId ?? null,
          vendorProfileName: r.vendorProfileName ?? prev.vendorProfileName ?? null,
          vendorProfileConfidence: r.vendorProfileConfidence ?? prev.vendorProfileConfidence ?? null,
          vendorProfileCategory: r.vendorProfileCategory ?? prev.vendorProfileCategory ?? null,
          vendorProfileFirmware: r.vendorProfileFirmware ?? prev.vendorProfileFirmware ?? null,
          vendorProfileExtra: r.vendorProfileExtra ?? prev.vendorProfileExtra ?? undefined,
        });
        const extra = [r.model || parsed.model, parsed.firmware, r.serialNumber].filter(Boolean).join(", ");
        log(
          `✓ SNMP sessione ${ip} → ${r.sysName || "—"}${extra ? ` [${extra}]` : ""}${manufacturer ? ` · ${manufacturer}` : ""}`
        );
      }
      progress.scanned = Math.min(si + SNMP_BATCH, onlineIps.length);
      progress.phase = `SNMP (sessione unificata) — ${progress.scanned}/${onlineIps.length}`;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // CREDENTIAL VALIDATE: fase dedicata che testa tutte le credenziali della subnet sugli host
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "credential_validate") {
    const { getNetworkCredentials, addHostCredential, getHostsByNetwork } = await import("@/lib/db");
    const netCreds = getNetworkCredentials(networkId);
    if (netCreds.length === 0) {
      log("Nessuna credenziale configurata per questa subnet.");
      progress.status = "completed";
      progress.phase = "Completata — nessuna credenziale";
      addScanHistory({
        host_id: null,
        network_id: networkId,
        scan_type: "credential_validate",
        status: "Nessuna credenziale configurata",
        ports_open: null,
        raw_output: null,
        duration_ms: Date.now() - startTime,
      });
      setTimeout(() => getProgressMap().delete(scanId), 300_000).unref?.();
      return { network_id: networkId, total_ips: ips.length, hosts_found: 0, hosts_online: 0, hosts_offline: ips.length, new_hosts: 0, duration_ms: Date.now() - startTime };
    }

    const existingHosts = getHostsByNetwork(networkId);
    const inScope = new Set(ips);
    // Include host con porte note OPPURE con classificazione/OS che indica un tipo (da SNMP/AD)
    const targetHosts = existingHosts.filter((h) => {
      if (eImpianto(h)) return false;
      if (!inScope.has(h.ip)) return false;
      if (h.open_ports) return true;
      const cls = h.classification ?? "";
      const os = (h.os_info ?? "").toLowerCase();
      return cls.includes("windows") || cls === "workstation" || cls.includes("server") || cls.includes("linux")
        || cls === "networking" || os.includes("windows") || os.includes("linux");
    });

    log(`Validazione credenziali: ${netCreds.length} credenziali × ${targetHosts.length} host con porte note`);
    progress.total = targetHosts.length;
    progress.scanned = 0;

    let validated = 0;
    const { sshExec: transportSshExec, SshError, segretoSsh } = await import("@/lib/devices/ssh-transport");

    // Anti-lockout fase 1b (§7.5) / fix post-review Critical: budget di RUN per
    // credenziale, indipendente dall'host — dopo MAX_CONSECUTIVE_FAILURES_PER_RUN
    // fallimenti CONSECUTIVI della stessa credenziale in QUESTA esecuzione, la
    // escludiamo dal resto del run (mai troncamento silenzioso). Estratto in
    // `CredentialRunBudget` cosi' i loop detect windows/ssh e ipam_full fase 4
    // riusano la STESSA logica invece di duplicarla.
    const runBudget = new CredentialRunBudget(log);
    const accessoWindows = accessoWindowsDelGiro(runBudget, log);
    const haVoceWindows = netCreds.some((nc) => nc.credential_type.toLowerCase() === "windows");
    let ultimoWindows = "";

    /** Esiti di autenticazione → evidenze di attribuzione (Task 4, §7.3). Persiste
     * solo se c'è davvero qualcosa da dire: recordEvidence su array vuoto è un
     * no-op, ma recomputeAttributionSafe rifonderebbe comunque l'host per niente
     * su ogni singolo tentativo fallito — lo evitiamo quando non c'è evidenza. */
    function applyAuthEvidence(hostId: number, outcome: AuthOutcome): void {
      const evidences = evidenceFromAuthOutcome(outcome);
      if (evidences.length === 0) return;
      try {
        recordEvidence(getDb(), hostId, evidences);
        recomputeAttributionSafe(hostId, "scan");
      } catch (e) {
        log(`⚠ evidenza attribuzione non registrata per host ${hostId}: ${(e as Error).message ?? e}`);
      }
    }

    for (let i = 0; i < targetHosts.length; i++) {
      controllaFermo();
      const host = targetHosts[i];
      const ip = host.ip;
      let openPorts: Array<{ port: number; service?: string }> = [];
      try { openPorts = JSON.parse(host.open_ports || "[]"); } catch { /* skip */ }

      // L'ultimo esito Windows resta visibile mentre si prova l'host dopo: una prova può durare 20 secondi.
      progress.phase = `Validazione — ${i + 1}/${targetHosts.length} (${ip})${ultimoWindows}`;

      // Multihomed secondary: mai testare credenziali su un IP secondary di un
      // gruppo (§7.5, stessa policy di dedup di /api/devices/[id]/test — riusa
      // getMultihomedStatus invece di duplicarla). Skip dell'intero host: un
      // secondary non è mai il target giusto per NESSUNA credenziale/protocollo.
      const mh = getMultihomedStatus(host.id);
      if (mh && !mh.is_primary) {
        log(`⏭ ${ip}: host multihomed secondary (primary ${mh.primary_ip}) — credenziali non testate`);
        progress.scanned = i + 1;
        continue;
      }

      // Indicatori Windows: porte SMB/WinRM o classificazione/OS
      const hasWinrmPort = openPorts.some((p) => [5985, 5986].includes(p.port));
      const hasWindowsIndicator = hasWinrmPort
        || openPorts.some((p) => [445, 135].includes(p.port))
        || (host.classification ?? "").includes("windows")
        || (host.classification ?? "") === "workstation"
        || (host.os_info ?? "").toLowerCase().includes("windows");
      if (hasWindowsIndicator && !haVoceWindows) accessoWindows.nessunaVoce(host.id);

      const nowIso = new Date().toISOString();
      // Il motore rigoroso, come nel tipo `windows`: un errore del DB non si traduce in «nessun fermo» e in un login. Quel
      // protocollo su questo host non si prova, una riga sola nel registro, e il giro va avanti.
      const resolvedBackoffCache = new Map<CredProtocol, ResolvedCredential[]>();
      const getResolvedForProtocol = (protocol: CredProtocol): ResolvedCredential[] => {
        let r = resolvedBackoffCache.get(protocol);
        if (!r) {
          r = accessoWindows.candidati({ hostId: host.id, ip, networkId }, protocol);
          resolvedBackoffCache.set(protocol, r);
        }
        return r;
      };
      let candidatiIlleggibili = false;
      /** Legge i candidati: false se non si può, una riga nel registro per host. */
      const candidatiLeggibili = (...protocolli: CredProtocol[]): boolean => {
        try {
          for (const protocollo of protocolli) getResolvedForProtocol(protocollo);
          return true;
        } catch (e) {
          if (!candidatiIlleggibili) scriviCandidatiIlleggibili(ip, e, log);
          candidatiIlleggibili = true;
          return false;
        }
      };

      /** Gate anti-lockout unico (Task 3, via `CredentialRunBudget`): backoff
       * persistito (Task 1), divieto esplicito windows-senza-indicatore, budget
       * di run. Il multihomed è già filtrato a livello host sopra, quindi qui è
       * sempre false — passato comunque per tenere `shouldAttemptCredential`
       * come unica fonte di verità.
       *
       * Minor 1 (review): il lookup del backoff confronta anche protocollo e
       * porta effettivamente usata, non solo `credential_id` — una riga di
       * backoff su una porta diversa (es. stessa credenziale provata su 5985 e
       * 5986) non deve essere scambiata per quella della porta corrente. */
      const gateCredential = (protocol: CredProtocol, credId: number, credType: string, port: number): boolean => {
        if (!candidatiLeggibili(protocol)) return false;
        const resolved = getResolvedForProtocol(protocol).find(
          (r) => r.credential_id === credId && r.protocol === protocol && r.port === port
        );
        return runBudget.gate({
          ip,
          credId,
          credType,
          hasWindowsIndicator,
          backoffUntil: resolved?.backoff_until ?? null,
          nowIso,
        });
      };

      // Protocolli già validati per QUESTO host: una volta trovata la cred giusta
      // per un protocollo, NON provare le altre (fix C2 2026-06-23: senza, ogni
      // credenziale sbagliata era un logon fallito reale su ogni host → lockout AD).
      const validatedProtos = new Set<string>();
      let windowsMuto = false;
      for (const nc of netCreds) {
        controllaFermo();
        const credType = nc.credential_type.toLowerCase();
        const credId = nc.credential_id;

        // Match credenziale → porte aperte (+ indicatori OS)
        // SSH: porta esplicita oppure host Linux/networking/server senza indicatore Windows
        // Tappa 1 credenziali: una credenziale con porta propria vale su quella porta.
        const credPort = nc.credential_port ?? null;
        const hasSshPort = openPorts.some((p) => p.port === 22 || p.service === "ssh" || (credPort != null && p.port === credPort));
        const hasSshIndicator = hasSshPort
          || (!hasWindowsIndicator && (
            (host.classification ?? "").includes("server")
            || (host.classification ?? "").includes("linux")
            || (host.classification ?? "") === "networking"
            || (host.os_info ?? "").toLowerCase().includes("linux")
          ));
        if (tipiPerProtocollo("ssh").includes(credType) && hasSshIndicator && !validatedProtos.has("ssh")) {
          const sshPort = credPort ?? openPorts.find((p) => p.port === 22 || p.service === "ssh")?.port ?? 22;
          if (!gateCredential("ssh", credId, credType, sshPort)) continue;
          // Tappa 2 (T14): utente con password o con chiave.
          const creds = accessoSshCredenziale(credId);
          if (!creds.ok) {
            log(`✗ ${ip}:${sshPort} SSH cred#${credId} (${nc.credential_name}): ${creds.motivo}`);
            continue;
          }
          try {
            await transportSshExec(
              // Timeout 6000→15000 (§7.5): allineato al default del transport, evita
              // falsi negativi (quindi falsi FALLIMENTI persistiti) su link lenti.
              { host: ip, port: sshPort, username: creds.accesso.username, ...segretoSsh(creds.accesso), timeout: 15000, credentialName: nc.credential_name },
              "true"
            );
            recordCredentialSuccess(host.id, credId, "ssh", sshPort);
            autoBindCredentialToDevice(ip, credId, "ssh", sshPort, host.id);
            runBudget.recordSuccess(credId);
            log(`✓ ${ip}:${sshPort} SSH cred#${credId} (${nc.credential_name})`);
            validated++;
            validatedProtos.add("ssh");
            // Banner SSH non catturato dal transport attuale (ssh2 espone solo
            // stdout/stderr/errore, non l'identification string) — nessuna nuova
            // evidenza da qui finché ssh-transport.ts non viene esteso (fuori
            // scope qui: già in parte coperto da nmap_os/snmp_sysdescr altrove).
            applyAuthEvidence(host.id, { protocol: "ssh", ok: true, banner: null });
          } catch (e) {
            const msg = e instanceof SshError ? `[${e.kind}] ${e.message}` : (e as Error).message ?? String(e);
            recordCredentialFailure(host.id, credId, "ssh", sshPort, msg.slice(0, 500));
            runBudget.recordFailure(credId);
            log(`✗ ${ip}:${sshPort} SSH cred#${credId}: ${msg.slice(0, 160)}`);
            applyAuthEvidence(host.id, { protocol: "ssh", ok: false, banner: null });
          }
        }

        // Regola unica (T12): community e SNMP v3 (dalla 2c tipo `snmp_v3`).
        if (tipiPerProtocollo("snmp").includes(credType) && !validatedProtos.has("snmp")) {
          // Tappa 1 credenziali: porta propria della credenziale, poi la 161.
          const snmpPort = credPort ?? 161;
          if (!gateCredential("snmp", credId, credType, snmpPort)) continue;

          // Fase 4b Task 2 (§7.1/§7.4): credenziali con security_level
          // impostato (noAuthNoPriv/authNoPriv/authPriv) sono SNMPv3 vero —
          // niente community string, sessione dedicata via createV3Session.
          // Le credenziali v2c legacy (security_level assente/NULL) restano
          // sul percorso community esistente sotto. Stesso gate anti-lockout
          // (`gateCredential` sopra) e stessa persistenza esito di ogni altro
          // protocollo — nessun bypass del budget di run.
          const credRow = getCredentialById(credId);
          if (normalizzaTipo(credType) === "snmp_v3" || credRow?.security_level) {
            try {
              const v3 = await snmpValidateV3(ip, credId, { port: snmpPort });
              if (v3.ok) {
                recordCredentialSuccess(host.id, credId, "snmp", snmpPort);
                autoBindCredentialToDevice(ip, credId, "snmp", snmpPort, host.id);
                runBudget.recordSuccess(credId);
                log(`✓ ${ip}:${snmpPort} SNMPv3 cred#${credId} (${nc.credential_name})`);
                validated++;
                validatedProtos.add("snmp");
                // Nessuna evidenza aggiuntiva qui: sysObjectID/sysDescr restano
                // emessi da emitEvidenceFromSignals sui dati persistiti (Task 4) —
                // stesso motivo del percorso v2c sotto, snmpValidateV3 fa solo il
                // test di autenticazione, non il fingerprint completo.
              } else {
                const msg = v3.error ?? "autenticazione SNMPv3 non riuscita";
                recordCredentialFailure(host.id, credId, "snmp", snmpPort, msg.slice(0, 500));
                runBudget.recordFailure(credId);
                log(`✗ ${ip}:${snmpPort} SNMPv3 cred#${credId}: ${msg.slice(0, 160)}`);
              }
            } catch (e) {
              const msg = (e as Error).message ?? String(e);
              recordCredentialFailure(host.id, credId, "snmp", snmpPort, msg.slice(0, 500));
              runBudget.recordFailure(credId);
              log(`✗ ${ip}:${snmpPort} SNMPv3 cred#${credId}: ${msg.slice(0, 60)}`);
            }
            continue;
          }

          const com = getCredentialCommunityString(credId);
          if (!com) continue;
          try {
            const r = await querySnmpInfoMultiCommunity(ip, [com], snmpPort, { onLog: log });
            if (r.sysName || r.sysDescr || r.sysObjectID) {
              recordCredentialSuccess(host.id, credId, "snmp", snmpPort);
              autoBindCredentialToDevice(ip, credId, "snmp", snmpPort, host.id);
              registraVersioneSnmpApparato(ip, r.snmpVersion, log, host.id);
              runBudget.recordSuccess(credId);
              log(`✓ ${ip}:${snmpPort} SNMP cred#${credId} (${nc.credential_name})`);
              validated++;
              validatedProtos.add("snmp");
              // Nessuna evidenza aggiuntiva qui: sysObjectID/sysDescr sono già
              // emessi da emitEvidenceFromSignals sui dati persistiti (Task 4).
            } else {
              recordCredentialFailure(host.id, credId, "snmp", snmpPort, `Nessuna risposta SNMP (community non valida o host non raggiungibile su ${snmpPort})`);
              runBudget.recordFailure(credId);
              log(`✗ ${ip}:${snmpPort} SNMP cred#${credId}: nessuna risposta`);
            }
          } catch (e) {
            const msg = (e as Error).message ?? String(e);
            recordCredentialFailure(host.id, credId, "snmp", snmpPort, msg.slice(0, 500));
            runBudget.recordFailure(credId);
            log(`✗ ${ip}:${snmpPort} SNMP cred#${credId}: ${msg.slice(0, 60)}`);
          }
        }

        // Le due strade Windows contano come una: una voce riuscita via WinRM o WMI ferma le voci seguenti (fix C2).
        if (credType === "windows" && !validatedProtos.has("windows") && !windowsMuto) {
          // hasWindowsIndicator NON è più solo una condizione di ramo (§Task3): se falsa, gateCredential nega con motivo
          // loggato invece di saltare il blocco in silenzio. Con l'indicatore il gate è dentro il motore.
          if (!hasWindowsIndicator && !gateCredential("winrm", credId, credType, 5985)) continue;
          if (!candidatiLeggibili("winrm", "wmi")) continue;
          const esito = await accessoWindows.prova({
            host,
            credId,
            // Windows dalla classificazione, ma nessuna porta nota: si guarda quali rispondono. Con nessuna il motore chiude il caso
            // prima della verifica: niente logon, e niente LDAP o SMB per una macchina spenta.
            porteAperte: openPorts.length > 0 ? openPorts.map((p) => p.port) : await accessoWindows.porteVere(ip),
            nowIso,
            backoffDi: backoffDaCandidati(getResolvedForProtocol, credId),
            stradaValidata: stradaValidataDaCandidati(getResolvedForProtocol, credId),
            evidenza: (outcome) => applyAuthEvidence(host.id, outcome),
          });
          if (esito) ultimoWindows = ` · ${ip}, ${esito.fase}`;
          if (esito?.motivo === "ok") {
            validated++;
            validatedProtos.add("windows");
          }
          // Un host muto non risponde nemmeno alla voce dopo: sarebbero altri 20 secondi per strada, e la voce non c'entra.
          if (esito?.motivo === "firewall") windowsMuto = true;
        }

        // API: nessun test di autenticazione generico in questa fase (§7.4 fuori
        // scope) — TRANNE Redfish (BMC): se il service root anonimo
        // (`redfishDetect`) conferma un BMC su 443/8443, tentiamo l'autenticazione
        // vera. Fase 4b Task 4: `protocol_type` dedicato "redfish" (CHECK esteso
        // via migrazione rebuild, vedi db-tenant.ts) — non più "api" come nel
        // Task 1 originale, ora che il tipo esiste. La credenziale sottostante
        // resta `credential_type='api'` (semplice coppia user/pass, vedi
        // resolve.ts): il detect anonimo PRIMA dell'auth evita comunque lo sweep
        // (Global Constraints "nessuno sweep") anche con protocol_type dedicato.
        if (credType === "api" && openPorts.some((p) => [443, 8443].includes(p.port)) && !validatedProtos.has("redfish")) {
          const apiPort = openPorts.find((p) => [443, 8443].includes(p.port))!.port;

          const detected = await redfishDetect(ip, { port: apiPort, timeoutMs: 3000 }).catch(
            () => ({ present: false, vendorHint: null })
          );
          if (detected.present) {
            if (!gateCredential("redfish", credId, credType, apiPort)) continue;
            const creds = getCredentialLoginPair(credId, "api");
            if (creds) {
              const result = await redfishValidate(ip, creds.username, creds.password, { port: apiPort }).catch(
                (e) => ({ ok: false, error: (e as Error).message ?? String(e) })
              );
              if (result.ok) {
                recordCredentialSuccess(host.id, credId, "redfish", apiPort);
                autoBindCredentialToDevice(ip, credId, "redfish", apiPort, host.id);
                runBudget.recordSuccess(credId);
                log(`✓ ${ip}:${apiPort} Redfish (BMC) cred#${credId} (${nc.credential_name})`);
                validated++;
                validatedProtos.add("redfish");
                const infoResult = await redfishFetchInfo(ip, creds.username, creds.password, { port: apiPort }).catch(
                  () => null
                );
                if (infoResult) {
                  try {
                    recordEvidence(getDb(), host.id, redfishEvidence(infoResult));
                    recomputeAttributionSafe(host.id, "scan");
                  } catch (e) {
                    log(`⚠ evidenza Redfish non registrata per host ${host.id}: ${(e as Error).message ?? e}`);
                  }
                }
              } else {
                const msg = result.error ?? "credenziali non valide";
                recordCredentialFailure(host.id, credId, "redfish", apiPort, msg.slice(0, 500));
                runBudget.recordFailure(credId);
                log(`✗ ${ip}:${apiPort} Redfish (BMC) cred#${credId}: ${msg.slice(0, 160)}`);
              }
              continue; // esito reale (successo o fallimento) già registrato: non serve il fallback "non testato"
            }
          }
        }

        // ONVIF (telecamere), Fase 4b Task 3+4: a differenza di Redfish non
        // esiste un pre-check anonimo affidabile — dato dal campo 2026-07-28,
        // 13 telecamere Dahua reali rispondono VUOTO a `GetDeviceInformation`
        // anonimo, serve WS-Security fin dal primo tentativo. Per non tentare
        // un'autenticazione alla cieca contro ogni host con porta 80 aperta
        // (Global Constraints "nessuno sweep"), il tentativo è gated su un
        // indizio già presente PRIMA di questo scan: classificazione
        // "telecamera" (fingerprint/OUI, vedi device-fingerprint-classification.ts)
        // oppure porta 5000 aperta insieme alla 80 (firma tipica NVR/IP-cam
        // osservata sul campo, es. Dahua). `onvifGetDeviceInformation` prova
        // 80→8000→8080 internamente (fallback solo se 80 non risponde).
        const hasCameraIndicator =
          (host.classification ?? "").includes("telecamera") || openPorts.some((p) => p.port === 5000);
        if (
          credType === "api"
          && hasCameraIndicator
          && openPorts.some((p) => [80, 8000, 8080].includes(p.port))
          && !validatedProtos.has("onvif")
        ) {
          const onvifPort = openPorts.find((p) => [80, 8000, 8080].includes(p.port))!.port;
          if (!gateCredential("onvif", credId, credType, onvifPort)) continue;
          const creds = getCredentialLoginPair(credId, "api");
          if (creds) {
            const info = await onvifGetDeviceInformation(ip, creds.username, creds.password, { timeoutMs: 3000 }).catch(
              () => null
            );
            if (info) {
              recordCredentialSuccess(host.id, credId, "onvif", onvifPort);
              autoBindCredentialToDevice(ip, credId, "onvif", onvifPort, host.id);
              runBudget.recordSuccess(credId);
              log(`✓ ${ip}:${onvifPort} ONVIF cred#${credId} (${nc.credential_name})`);
              validated++;
              validatedProtos.add("onvif");
              try {
                recordEvidence(getDb(), host.id, onvifEvidence(info));
                recomputeAttributionSafe(host.id, "scan");
              } catch (e) {
                log(`⚠ evidenza ONVIF non registrata per host ${host.id}: ${(e as Error).message ?? e}`);
              }
            } else {
              const msg = "nessuna risposta ONVIF valida (credenziali non valide o servizio assente)";
              recordCredentialFailure(host.id, credId, "onvif", onvifPort, msg);
              runBudget.recordFailure(credId);
              log(`✗ ${ip}:${onvifPort} ONVIF cred#${credId}: ${msg}`);
            }
            continue; // esito reale (successo o fallimento) già registrato: non serve il fallback "non testato"
          }
        }

        // API generica (o Redfish/ONVIF non rilevati/credenziale non compatibile):
        // nessun test di autenticazione disponibile — registriamo il binding come
        // NON validato con motivo esplicito, mai più un "validated:false" muto (§Task3).
        if (credType === "api" && openPorts.some((p) => [80, 443, 8080, 8443].includes(p.port))) {
          const apiPort = openPorts.find((p) => [80, 443, 8080, 8443].includes(p.port))!.port;
          if (!gateCredential("api", credId, credType, apiPort)) continue;
          const noTestError = "nessun test disponibile per il protocollo api";
          addHostCredential(host.id, credId, "api", apiPort, { validated: false, auto_detected: true });
          getDb()
            .prepare(
              `UPDATE host_credentials SET last_error = ? WHERE host_id = ? AND credential_id = ? AND protocol_type = 'api' AND port = ?`
            )
            .run(noTestError, host.id, credId, apiPort);
          log(`⚙ ${ip}:${apiPort} API cred#${credId} (${nc.credential_name}) — ${noTestError}`);
        }
      }

      progress.scanned = i + 1;
      progress.found = validated;
    }

    // Riepilogo budget di run (§Task3: mai troncamento silenzioso) — quante
    // credenziali sono state escluse dal resto del run e quanti tentativi
    // sono stati risparmiati grazie all'esclusione.
    runBudget.logSummary();
    accessoWindows.riepilogo();

    log(`Validazione completata: ${validated} credenziali validate su ${targetHosts.length} host`);
    controllaFermo();
    progress.status = "completed";
    progress.phase = "Completata";
    progress.found = validated;

    addScanHistory({
      host_id: null,
      network_id: networkId,
      scan_type: "credential_validate",
      status: `${validated} credenziali validate su ${targetHosts.length} host`,
      ports_open: null,
      raw_output: null,
      duration_ms: Date.now() - startTime,
    });

    setTimeout(() => getProgressMap().delete(scanId), 300_000).unref?.();
    return { network_id: networkId, total_ips: ips.length, hosts_found: targetHosts.length, hosts_online: targetHosts.length, hosts_offline: 0, new_hosts: 0, duration_ms: Date.now() - startTime };
  }

  // ═══════════════════════════════════════════════════════════════
  // Phase 2: Read local ARP cache for MAC addresses
  // ═══════════════════════════════════════════════════════════════
  progress.phase = "Lettura cache ARP";
  const arpCache = await readArpCache();
  const arpMap = new Map(arpCache.map((e) => [e.ip, e.mac]));

  // ═══════════════════════════════════════════════════════════════
  // Phase 3: DNS + MAC vendor for discovered hosts, persist to DB
  // ═══════════════════════════════════════════════════════════════
  progress.phase = "Risoluzione DNS e vendor";
  progress.scanned = 0;
  progress.total = onlineIps.length;
  let newHosts = 0;

  /** TTL ICMP per fingerprint (solo scan nmap; batch 8, 50ms tra batch). */
  const ttlByIp = new Map<string, number | null>();
  const fpEnabled = process.env.DA_INVENT_FINGERPRINT !== "false";
  if (
    fpEnabled &&
    (scanType === "nmap" || scanType === "network_discovery" || scanType === "ipam_full" || scanType === "scan_nmap_base" || scanType === "scan_naabu") &&
    onlineIps.length > 0 &&
    process.env.DA_INVENT_FINGERPRINT_TTL !== "false"
  ) {
    progress.phase = "Fingerprint — TTL ICMP";
    const pingHost = ioOverride
      ? (aip: string, ms?: number) => ioOverride.executor.pingHost(aip, ms)
      : (await import("./ping")).pingHost;
    const TTL_BATCH = 8;
    for (let t = 0; t < onlineIps.length; t += TTL_BATCH) {
      controllaFermo();
      const chunk = onlineIps.slice(t, t + TTL_BATCH);
      const pings = await Promise.all(chunk.map((aip) => pingHost(aip, 2000)));
      for (let u = 0; u < chunk.length; u++) {
        ttlByIp.set(chunk[u], pings[u].ttl ?? null);
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    progress.phase = "Risoluzione DNS e vendor";
  }

  /** PTR + forward: usa valori già in DB se presenti (nessuna query di rete). Import dns solo se serve. */
  const dnsConcurrency = Math.min(64, Math.max(1, parseInt(process.env.DA_INVENT_DNS_CONCURRENCY || "16", 10)));
  const forceDnsRefresh = process.env.DA_INVENT_DNS_ALWAYS_REFRESH === "true";
  const dbHostsForDns = getHostsByNetwork(networkId);
  const hostRowByIp = new Map(dbHostsForDns.map((h) => [h.ip, h]));
  const dnsByIp = new Map<string, DnsResolution>();
  const ipsNeedingNetworkDns: string[] = [];
  for (const ip of onlineIps) {
    controllaFermo();
    const row = hostRowByIp.get(ip);
    if (!forceDnsRefresh && row?.dns_reverse) {
      dnsByIp.set(ip, { reverse: row.dns_reverse, forward: row.dns_forward ?? null });
    } else {
      ipsNeedingNetworkDns.push(ip);
    }
  }
  if (ipsNeedingNetworkDns.length > 0) {
    const onDnsProgress = (done: number, tot: number) => {
      progress.scanned = done;
      progress.phase = `Risoluzione DNS — ${done}/${tot}`;
    };
    const merged = ioOverride
      ? await ioOverride.executor.resolveDnsBatch(ipsNeedingNetworkDns, dnsServer, dnsConcurrency, { onProgress: onDnsProgress })
      : await (await import("./dns")).resolveDnsBatch(ipsNeedingNetworkDns, dnsServer, dnsConcurrency, onDnsProgress);
    for (const [k, v] of merged) dnsByIp.set(k, v);
  } else {
    progress.phase = "Risoluzione DNS (da archivio locale)";
    progress.scanned = onlineIps.length;
  }

  /** Oltre questa soglia non eseguiamo HTTP/SSH/SMB sul fingerprint (troppo lento in sequenza su scan Nmap). Default 8: oltre 8 host online solo firme porte/SNMP. */
  const fpProbesMaxHosts = parseInt(process.env.DA_INVENT_FINGERPRINT_PROBES_MAX_HOSTS || "8", 10);
  const fpHostOk = onlineIps.length <= Math.max(1, Math.min(500, fpProbesMaxHosts));
  const fingerprintAllowHeavyProbes =
    fpEnabled && fpHostOk && process.env.DA_INVENT_FINGERPRINT_PROBES !== "false";
  if (fpEnabled && !fpHostOk && (scanType === "nmap" || scanType === "snmp" || scanType === "network_discovery" || scanType === "ipam_full" || scanType === "scan_nmap_base" || scanType === "scan_snmp_verify" || scanType === "scan_naabu")) {
    console.warn(
      `[Discovery] Fingerprint: probe HTTP/SSH/SMB disattivati (${onlineIps.length} host online > ${fpProbesMaxHosts}); uso solo firme porte/SNMP. Alzare DA_INVENT_FINGERPRINT_PROBES_MAX_HOSTS solo su subnet piccole.`
    );
  }

  const fpUserRules = getFingerprintClassificationRulesForResolve();
  const fpDbRules = fpEnabled ? getEnabledDeviceFingerprintRules() : [];

  // Reset contatori per la fase host processing (evita 100% falso dopo DNS)
  progress.scanned = 0;
  progress.total = onlineIps.length;

  // Attribution v2 fase 3 — probe passivi (HTTP/TLS, mDNS, SSDP, WSD, SMB2): raccolti
  // qui durante la fase porte e lanciati in un'unica chiamata dopo il loop, per gli
  // scan che portano open_ports fresco (scan_naabu/scan_nmap_base/network_discovery).
  const probeEligibleScan =
    scanType === "scan_naabu" || scanType === "scan_nmap_base" || scanType === "network_discovery";
  const probeHosts: Array<{ id: number; ip: string; openPorts: number[] }> = [];

  for (let i = 0; i < onlineIps.length; i++) {
    controllaFermo();
    const ip = onlineIps[i];
    progress.scanned = i;
    progress.phase = `Elaborazione host — ${i + 1}/${onlineIps.length} (${ip})`;
    log(`Host ${i + 1}/${onlineIps.length}: ${ip}`);

    const nmapData = nmapResults.get(ip);
    const mac = nmapData?.mac || arpMap.get(ip) || null;
    const vendor = mac ? await lookupVendor(mac) : null;

    const snmpHostname = nmapData?.snmpHostname || null;

    const dnsPair = dnsByIp.get(ip) ?? { reverse: null, forward: null };
    const dnsReverse = dnsPair.reverse;
    const dnsForward = dnsPair.forward;

    // Hostname: priorità SNMP > DNS reverse
    const hostname = snmpHostname || dnsReverse;
    const hostnameSource = snmpHostname ? "snmp" : (dnsReverse ? "dns" : undefined);

    /** Somma sessione corrente + archivio: non si perdono TCP se lo scan ha solo UDP o viceversa */
    const existingPortsFromDb = hostRowByIp.get(ip)?.open_ports ?? null;
    const portsJson =
      nmapData?.ports?.length
        ? mergeOpenPortsJson(existingPortsFromDb, JSON.stringify(nmapData.ports))
        : undefined;

    /**
     * Per classificazione e fingerprint usa SEMPRE le porte merged (archivio + sessione corrente).
     * Se uno scan parziale non rileva una porta già nota (es. 8006 su Proxmox), la classificazione
     * non deve degradare a "unknown" solo perché questa singola sessione non l'ha trovata.
     */
    type PortEntry = { port: number; protocol?: string; service?: string | null; version?: string | null };
    let portsForClassification: PortEntry[] | null = null;
    try {
      portsForClassification = portsJson
        ? (JSON.parse(portsJson) as PortEntry[])
        : (nmapData?.ports ?? null);
    } catch {
      portsForClassification = nmapData?.ports ?? null;
    }

    const rulesDetailed = classifyDeviceDetailed({
      sysDescr: nmapData?.snmpSysDescr ?? null,
      sysObjectID: nmapData?.snmpSysObjectID ?? null,
      osInfo: nmapData?.os ?? null,
      openPorts: portsForClassification,
      hostname: hostname ?? null,
      vendor: vendor ?? null,
      snmpContext: buildSnmpContextForClassifier(nmapData),
    });
    const classificationFromRules = rulesDetailed.classification;

    // Estrai modello/firmware da ENTITY-MIB, oppure fallback su sysDescr
    const sysDescrParsed = parseModelFromSysDescr(nmapData?.snmpSysDescr ?? null);
    const hostFirmware = nmapData?.snmpFirmware ?? sysDescrParsed.firmware ?? undefined;
    const hostManufacturer =
      nmapData?.sysObjMatch?.vendor ??
      nmapData?.snmpManufacturer ??
      inferManufacturerFromSnmp(
        nmapData?.snmpSysDescr ?? null,
        nmapData?.snmpSysObjectID ?? null,
        nmapData?.snmpFingerprintOidMatches ?? null
      ) ??
      undefined;
    let fpSnap: DeviceFingerprintSnapshot | null = null;
    let detectionJson: string | undefined;
    // Vendor profile override — dichiarati fuori dal try per uso nel fallback snapshot
    let vpName = nmapData?.vendorProfileName ?? null;
    let vpId = nmapData?.vendorProfileId ?? null;
    let vpConf = nmapData?.vendorProfileConfidence ?? 0;
    let isGenericVp = vpId === "linux_generic" || vpId === "windows_snmp";
    if (fpEnabled && (scanType === "nmap" || scanType === "snmp" || scanType === "network_discovery" || scanType === "ipam_full" || scanType === "scan_nmap_base" || scanType === "scan_snmp_verify" || scanType === "scan_naabu")) {
      try {
        const { buildDeviceFingerprint } = await import("./device-fingerprint");
        const tcpPortCount = (portsForClassification ?? []).filter((p) => (p.protocol ?? "tcp") === "tcp").length;
        fpSnap = await buildDeviceFingerprint({
          ip,
          hostname: hostname ?? null,
          mac: mac ?? null,
          macVendor: vendor ?? null,
          ttl: ttlByIp.get(ip) ?? null,
          openPorts: portsForClassification ?? [],
          snmpSysDescr: nmapData?.snmpSysDescr ?? null,
          snmpSysObjectID: nmapData?.snmpSysObjectID ?? null,
          snmpSysName: snmpHostname ?? null,
          activeProbes:
            fingerprintAllowHeavyProbes &&
            (scanType === "nmap" || scanType === "network_discovery" || scanType === "ipam_full" || scanType === "scan_nmap_base" || scanType === "scan_naabu") &&
            tcpPortCount > 0,
        }, fpDbRules);
        // Se il vendor profile SNMP ha identificato un device specifico (non linux_generic/windows_snmp),
        // sovrascrivere il final_device del fingerprint con il nome del profilo.
        // Es: fingerprint dice "Linux/net-snmp" ma il vendor profile dice "Ubiquiti UniFi Switch" → usa quest'ultimo.
        // NB: vpName/vpId/vpConf/isGenericVp dichiarati sopra (fuori dal try) per il fallback snapshot.

        // Ubiquiti non identificato dal profilo: se l'enterprise MIB 41112 ha risposto (snmpUnifiSummary)
        // o se i fingerprintOidMatches contengono 41112, il device è Ubiquiti.
        // Combinare con hostname per determinare switch vs AP vs router.
        if (isGenericVp || !vpName) {
          const hasUnifiMib = !!nmapData?.snmpUnifiSummary ||
            nmapData?.snmpFingerprintOidMatches?.some((m) => m.oid_prefix.includes("41112"));
          const macIsUbiquiti = /ubiquiti/i.test(vendor ?? "");
          if (hasUnifiMib || macIsUbiquiti) {
            const hn = (hostname ?? "").toLowerCase();
            if (/^sw[-_]|^usw[-_]|^us[-_]\d|switch/i.test(hn)) {
              vpName = "Ubiquiti UniFi Switch";
              vpId = "ubiquiti_unifi_switch";
              vpConf = 0.92;
              isGenericVp = false;
            } else if (/^ap[-_]|^uap[-_]|^wifi[-_]|^u6[-_]|^u7[-_]/i.test(hn)) {
              vpName = "Ubiquiti UniFi AP";
              vpId = "ubiquiti_unifi_ap";
              vpConf = 0.92;
              isGenericVp = false;
            } else if (/^gw[-_]|^udm[-_]|^usg[-_]|^router[-_]/i.test(hn)) {
              vpName = "Ubiquiti EdgeRouter";
              vpId = "ubiquiti_edgerouter";
              vpConf = 0.92;
              isGenericVp = false;
            } else if (hasUnifiMib) {
              // UniFi MIB risponde ma hostname non indica il tipo → generico Ubiquiti
              vpName = "Ubiquiti Device";
              vpId = "ubiquiti_generic";
              vpConf = 0.90;
              isGenericVp = false;
            }
          }
        }

        fpSnap = applicaProfiloVendor(fpSnap, vpName, vpConf, isGenericVp);
        if (fpSnap) detectionJson = JSON.stringify(fpSnap);
      } catch (fpErr) {
        console.warn("[Fingerprint]", ip, fpErr);
      }
    }

    // Se non c'è fingerprint snapshot ma c'è un vendor profile specifico, crearne uno minimale
    // così la UI mostra il nome del profilo nella colonna "Rilevamento"
    if (!detectionJson && vpName && !isGenericVp) {
      const vpSnap: DeviceFingerprintSnapshot = {
        ip,
        hostname: hostname ?? null,
        mac: mac ?? null,
        ttl: null,
        os_hint: null,
        open_ports: [],
        matches: [],
        banner_http: null,
        banner_ssh: null,
        snmp_sysdescr: nmapData?.snmpSysDescr ?? null,
        snmp_vendor_oid: nmapData?.snmpSysObjectID ?? null,
        final_device: vpName,
        final_confidence: vpConf || 0.90,
        detection_sources: ["snmp_vendor_profile"],
        generated_at: new Date().toISOString(),
      };
      detectionJson = JSON.stringify(vpSnap);
    }

    // Classificazione — catena di priorità:
    // 0. VENDOR PROFILE SNMP (confidenza 90-99%) → massima affidabilità, basato su OID specifici
    // 1. OID enterprise SPECIFICO (non net-snmp 8072)  → alta affidabilità
    // 2. Fingerprint SPECIFICO (es. Synology DSM, QNAP QTS, MikroTik…) con confidenza ≥ soglia
    //    — ESCLUSI "Linux generico" e "Linux/net-snmp": sono agenti generici e cedono alle regole host
    // 3. Regole classiche: hostname prefix (SW-, AP-…), vendor MAC, porte, testo sysDescr
    // 4. OID generico (net-snmp 8072) — last resort, solo se nessuna fonte più specifica ha esito
    // 5. Fingerprint GENERICO (Linux generico / Linux/net-snmp) — ultimo fallback
    //
    // Razionale: "Linux/net-snmp" a 90% identifica il protocollo SNMP, non il device.
    // Uno switch Ubiquiti risponde come Linux via net-snmp ma è uno switch, non un server.
    const GENERIC_FINGERPRINT_DEVICES = new Set(["Linux generico", "Linux/net-snmp"]);

    // Profilo vendor SNMP: ha confidenza alta (90-99%) e usa OID specifici
    // NB: linux_generic e windows_snmp hanno confidenza più bassa (85%) e vengono bypassati
    const vendorProfileConf = nmapData?.vendorProfileConfidence ?? 0;
    const vendorProfileCat = nmapData?.vendorProfileCategory ?? null;
    const isVendorProfileHighConf = vendorProfileConf >= 0.90 && vendorProfileCat;
    const classificationFromVendorProfile = isVendorProfileHighConf
      ? (vendorProfileCat as import("@/lib/device-classifier").DeviceClassification)
      : undefined;

    // Hostname prefix → classificazione ad alta affidabilità (l'admin nomina "SW-" i suoi switch)
    type DC = import("@/lib/device-classifier").DeviceClassification;
    const HOSTNAME_CLASS_OVERRIDES: Array<{ pattern: RegExp; classification: DC }> = [
      { pattern: /^sw[-_]|^usw[-_]|^us[-_]\d/i, classification: "switch" },
      { pattern: /^ap[-_]|^uap[-_]|^wifi[-_]/i, classification: "access_point" },
      { pattern: /^gw[-_]|^udm[-_]|^usg[-_]|^rtr[-_]|^router[-_]/i, classification: "router" },
      { pattern: /^fw[-_]|^firewall[-_]/i, classification: "firewall" },
    ];
    const hnForOverride = (hostname ?? "").trim();
    let classFromHostnamePrefix: DC | undefined;
    for (const rule of HOSTNAME_CLASS_OVERRIDES) {
      if (rule.pattern.test(hnForOverride)) {
        classFromHostnamePrefix = rule.classification;
        break;
      }
    }

    // Se hostname prefix indica un tipo diverso dal vendor profile, hostname vince:
    // l'admin sa cosa collega; vendor OID generici (Ubiquiti 41112) possono sbagliare.
    const effectiveVendorProfileClass =
      (classificationFromVendorProfile && classFromHostnamePrefix &&
        classificationFromVendorProfile !== classFromHostnamePrefix)
        ? undefined
        : classificationFromVendorProfile;

    const firstOidMatch = nmapData?.snmpFingerprintOidMatches?.[0];
    const isGenericSnmpAgent = (firstOidMatch?.oid_prefix ?? "").includes("8072");
    const classificationFromFpOid = (firstOidMatch && !isGenericSnmpAgent)
      ? (firstOidMatch.classification as DC)
      : undefined;

    const fpClassRaw = fpSnap ? getClassificationFromFingerprintSnapshot(fpSnap, fpUserRules) : undefined;
    const fpDeviceName = fpSnap?.final_device ?? "";
    const isGenericFp = GENERIC_FINGERPRINT_DEVICES.has(fpDeviceName);
    const classificationFromFingerprint = (!isGenericFp && fpClassRaw) ? fpClassRaw : undefined;
    const classificationFromGenericFp = (isGenericFp && fpClassRaw) ? fpClassRaw : undefined;

    const classificationFromGenericOid = (firstOidMatch && isGenericSnmpAgent)
      ? (firstOidMatch.classification as DC)
      : undefined;

    // sysObjectID lookup (dalla tabella snmp-sysobj-lookup.ts): alta affidabilità, match esatto su OID standard.
    // La category della lookup è storicamente libera ("networking"/"wireless"): mapSysObjCategory la
    // normalizza a uno slug valido e ritorna undefined se il prodotto è ambiguo, così la cascade prosegue.
    const classFromSysObj: DC | undefined = nmapData?.sysObjMatch
      ? mapSysObjCategory(nmapData.sysObjMatch)
      : undefined;

    const classification = (
      effectiveVendorProfileClass ??
      classFromHostnamePrefix ??
      classFromSysObj ??
      classificationFromFpOid ??
      classificationFromFingerprint ??
      classificationFromRules ??
      classificationFromGenericOid ??
      classificationFromGenericFp
    ) ?? "unknown";

    const hostModel =
      nmapData?.snmpModel ||
      sysDescrParsed.model ||
      nmapData?.sysObjMatch?.product ||
      // Una firma di sole porte non è un modello (pilota 16/10: «QNAP QTS» su un UniFi Cloud Gateway).
      modelloDaImpronta(fpSnap) ||
      undefined;
    const hostSerial = nmapData?.snmpSerial || undefined;
    // Firmware: preferisci quello dal profilo vendor (OID specifici) se disponibile
    const finalFirmware = nmapData?.vendorProfileFirmware || hostFirmware || undefined;

    // Costruisce snmp_data JSON solo se SNMP ha risposto (sysDescr o sysObjectID o sysName)
    let snmpDataJson: string | undefined;
    if (nmapData?.snmpSysDescr || nmapData?.snmpSysObjectID || nmapData?.snmpHostname) {
      snmpDataJson = JSON.stringify({
        sysName: nmapData.snmpHostname ?? null,
        sysDescr: nmapData.snmpSysDescr ?? null,
        sysObjectID: nmapData.snmpSysObjectID ?? null,
        serialNumber: nmapData.snmpSerial ?? null,
        model: nmapData.snmpModel ?? null,
        partNumber: nmapData.snmpPartNumber ?? null,
        firmware: finalFirmware ?? null,
        manufacturer: hostManufacturer ?? null,
        community: nmapData.snmpCommunity ?? "public",
        port: 161,
        mikrotikIdentity: nmapData.snmpMikrotikIdentity ?? null,
        unifiSummary: nmapData.snmpUnifiSummary ?? null,
        ifDescrSummary: nmapData.snmpIfDescrSummary ?? null,
        hostResourcesSummary: nmapData.snmpHostResourcesSummary ?? null,
        sysUpTime: nmapData.snmpSysUpTime ?? null,
        arpEntryCount: nmapData.snmpArpEntryCount ?? null,
        // Dati profilo vendor SNMP (OID specifici)
        vendorProfileId: nmapData.vendorProfileId ?? null,
        vendorProfileName: nmapData.vendorProfileName ?? null,
        vendorProfileConfidence: nmapData.vendorProfileConfidence ?? null,
        vendorProfileExtra: nmapData.vendorProfileExtra ?? null,
        collected_at: new Date().toISOString(),
      });
    }

    // Persistenza per-host in try/catch (fix C4 2026-06-23): un singolo host che
    // fa throw (constraint, MAC mojibake, ecc.) NON deve abortire l'intero scan
    // né saltare l'offline-marking post-scan — come già fanno gli sweep fast/icmp.
    try {
    const prevHost = hostRowByIp.get(ip);
    const previousClassification = prevHost?.classification ?? null;

    // Classification slug: non scrivere in upsert. Fix C1 (fase 4): l'engine
    // legacy non gira più automaticamente qui — hosts.classification/inferred_*
    // sono ora una proiezione esclusiva dell'attribuzione v2 (vedi sotto,
    // recomputeAttributionSafe). INSERT usa comunque "unknown" come default.
    const host = upsertHost({
      network_id: networkId,
      ip,
      mac: mac || undefined,
      vendor: vendor || undefined,
      hostname: hostname || undefined,
      hostname_source: hostnameSource,
      dns_reverse: dnsReverse || undefined,
      dns_forward: dnsForward || undefined,
      status: "online",
      open_ports: portsJson,
      // Valore già unione DB + sessione (TCP+UDP+SNMP 161); persistenza puntuale
      open_ports_replace: portsJson !== undefined,
      os_info: nmapData?.snmpSysDescr || nmapData?.os || undefined,
      model: hostModel,
      serial_number: hostSerial,
      // preserve_existing: scan nmap/network_discovery/ipam_full non sovrascrivono dati già rilevati
      preserve_existing: scanType === "nmap" || scanType === "network_discovery" || scanType === "ipam_full" || scanType === "scan_nmap_base" || scanType === "scan_snmp_verify" || scanType === "scan_naabu",
      // Probe attivo ICMP-confermato: se l'IP era nel tombstone (host cancellato e poi
      // sostituito da un device nuovo), rimuovi l'esclusione e procedi alla creazione.
      bypassExclusion: true,
      ...(finalFirmware !== undefined || hostManufacturer !== undefined || vendor
        ? {
            firmware: finalFirmware ?? null,
            device_manufacturer: hostManufacturer ?? vendor ?? null,
          }
        : {}),
      ...(detectionJson !== undefined ? { detection_json: detectionJson } : {}),
      ...(snmpDataJson !== undefined ? { snmp_data: snmpDataJson } : {}),
    });

    if (!host) continue;
    if (host.first_seen === host.created_at) newHosts++;

    // SNMP ha risposto: la voce d'archivio di quella community vale come validata per l'host (credentials/snmp-letto.ts).
    // Annota una lettura già fatta, non prova niente; un difetto qui non ferma la scansione.
    if (snmpDataJson !== undefined && nmapData?.snmpCommunity) {
      try { segnaSnmpLetto(getDb(), host.id, networkId, nmapData.snmpCommunity); }
      catch (e) { console.error("[snmp-letto] annotazione non riuscita:", e instanceof Error ? e.message : e); }
    }

    // Fix C1 (fase 4, ritiro legacy): qui girava anche runClassificationEngineForHost
    // (motore di classificazione legacy) a OGNI scan schedulato — era rimasto l'ultimo
    // writer automatico di hosts.classification/inferred_*, e in conflitto vinceva lui:
    // il suo persist (src/lib/classification/persist.ts) scriveva inferred_confidence/
    // classification_reason/classification_json anche su host con classification_manual=1,
    // violando l'invariante sacro. Ritirato: l'UNICO motore attivo ora è l'attribuzione v2
    // (recomputeAttributionSafe sotto), che proietta su hosts.classification/inferred_*
    // rispettando SEMPRE il lock manuale (vedi src/lib/attribution/persist.ts).
    // Il motore legacy stesso non è stato rimosso (fuori scope): resta raggiungibile solo
    // dalle route admin di applicazione manuale (src/lib/classification/run.ts).

    // Attribution v2 (fase 1, parallel-run): rifusione evidenze sui dati appena persistiti
    const { recomputeAttributionSafe } = await import("@/lib/attribution/recompute");
    recomputeAttributionSafe(host.id, "scan");

    // Attribution v2 fase 3: raccolta host per i probe passivi post-loop (vedi sotto)
    if (probeEligibleScan) {
      probeHosts.push({ id: host.id, ip, openPorts: (portsForClassification ?? []).map((p) => p.port) });
    }

    // Sync network_device collegato (stesso IP): serve solo a scegliere le porte
    // candidate per protocollo/vendor (non scrive su hosts) — usa la cascade di
    // questo scan se ha prodotto qualcosa di più specifico di "unknown", altrimenti
    // l'ultimo valore noto (stesso fallback di prima, senza dipendere dal motore legacy).
    const slugForDevice = classification !== "unknown" ? classification : (previousClassification ?? classification);
    if (nmapData?.ports?.length && getNetworkDeviceByHost(ip)) {
      syncNetworkDeviceFromHostScan(ip, nmapData.ports, slugForDevice);
    }

    addStatusHistory(host.id, "online");

    addScanHistory({
      host_id: host.id,
      network_id: networkId,
      scan_type: scanType,
      status: "online",
      ports_open: nmapData?.ports.length
        ? JSON.stringify(nmapData.ports.map((p) => String(p.port)))
        : null,
      raw_output: nmapData?.os || null,
      duration_ms: null,
    });
    } catch (e) {
      log(`✗ persist host ${ip}: ${(e as Error).message?.slice(0, 120)}`);
    }

    progress.scanned = i + 1;
    progress.phase = `Elaborazione host — ${i + 1}/${onlineIps.length} (${ip})`;
  }

  // Attribution v2 fase 3 — probe passivi (HTTP/TLS, mDNS, SSDP, WSD, SMB2): al termine
  // della fase porte, sugli host con open_ports appena persistito. Gating (setting
  // globale + override per rete + porta aperta) e budget/concorrenza sono interamente
  // responsabilità dell'orchestratore; qui basta non propagare mai un suo errore.
  controllaFermo();
  if (probeEligibleScan && probeHosts.length > 0) {
    try {
      const { runAttributionProbes } = await import("@/lib/scanner/probes/run-probes");
      const probeResult = await runAttributionProbes(networkId, probeHosts);
      log(
        `Probe attribuzione: ${probeResult.hostsProbed} host probati, ${probeResult.evidenceWritten} evidenze scritte, ${probeResult.skipped} skip (${probeResult.elapsedMs}ms)`
      );
    } catch (e) {
      console.error(`[Discovery] probe attribuzione falliti per rete ${networkId}:`, e);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Post-scoperta rete: MAC dal router (solo IP già scoperti; niente nuovi host da ARP/DHCP)
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "network_discovery" || scanType === "ipam_full") {
    progress.phase = "ARP dal router…";
    log("Aggiornamento MAC da tabella ARP del router…");
    try {
      const arpResult = await runArpPollForScan(networkId, {
        onlyEnrichIps: onlineIps,
        skipDhcpLeases: true,
      });
      if (arpResult.error) {
        log(`ARP router: ${arpResult.error}`);
      } else {
        log("ARP router completato");
      }
    } catch (arpErr) {
      controllaFermo();
      log(`ARP router: ${arpErr instanceof Error ? arpErr.message : "errore"}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Phase 4: Gestione host non rispondenti
  // - network_discovery / fast / scan_naabu: dopo ICMP + second-pass TCP, marca
  //   offline (policy P1 strict): chi non risponde a ICMP NÉ a TCP è considerato
  //   spento. Per fast è una decisione aperta (ADR 0006). Aggiunge anche la nota
  //   per traccia diagnostica.
  // - nmap / ipam_full: restano additivi → annotano nelle note, non flippano
  //   (scan manuali, l'utente può avere visioni parziali su CIDR grandi).
  // - ping: marca offline (solo ICMP, comportamento classico).
  // Ogni passaggio a offline passa da passaggioOfflineConSoglia: solo host non
  // offline e non visti dopo `inizioGiro` (T3-20), con la soglia sugli
  // spegnimenti in massa (T3-21). Le scelte sono in docs/adr/0006.
  // ═══════════════════════════════════════════════════════════════
  // Un giro fermato non ha visto tutti: chi manca non è spento.
  controllaFermo();
  // T3-19: gli IP col ping «sconosciuto» restano fuori, né offline né annotati.
  const ipsDecisi = pingSconosciuti.size > 0 ? ips.filter((ip) => !pingSconosciuti.has(ip)) : ips;
  let codaStoriaSoglia = "";
  if (scanType === "network_discovery" || scanType === "fast" || scanType === "scan_naabu") {
    progress.phase = "Aggiornamento host offline";
    noteHostsNonResponding(networkId, onlineIps, ipsDecisi, scanType);
    // T3-20: solo host non ancora offline e non visti dopo l'inizio del giro.
    // T3-21: con la soglia di sicurezza (conferma per intersezione).
    const soglia = passaggioOfflineConSoglia(networkId, onlineIps, ipsDecisi, inizioGiro);
    codaStoriaSoglia = soglia.codaStoria;
    const onlineSet = new Set(onlineIps);
    const nonRispondenti = ipsDecisi.filter((ip) => !onlineSet.has(ip)).length;
    log(`Host non rispondenti (${nonRispondenti}) dopo ICMP + TCP fallback: ${soglia.passati} passati offline`);
    if (soglia.riga) log(soglia.riga);
  } else if (scanType === "nmap" || scanType === "ipam_full") {
    progress.phase = "Annotazione host non rispondenti";
    noteHostsNonResponding(networkId, onlineIps, ipsDecisi, scanType);
    log(`Host non rispondenti (${ips.length - onlineIps.length}): annotati nelle note per revisione`);
  } else if (scanType === "ping") {
    // Solo chi ha interrogato tutti può dire chi è spento. L'elenco è di tipi ammessi, non di esclusi (26/12/2026): `windows`
    // e `ssh` provano solo gli host del loro tipo e spegnevano tutti gli altri IP scelti senza averli interrogati.
    progress.phase = "Aggiornamento host offline";
    const soglia = passaggioOfflineConSoglia(networkId, onlineIps, ipsDecisi, inizioGiro);
    codaStoriaSoglia = soglia.codaStoria;
    log(`Host passati offline: ${soglia.passati}`);
    if (soglia.riga) log(soglia.riga);
  }

  // ═══════════════════════════════════════════════════════════════
  // Post-scan: collega computer Active Directory agli host scoperti
  // (usa i dati AD già sincronizzati in DB — non fa sync LDAP)
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "network_discovery" || scanType === "ipam_full" || scanType === "nmap") {
    progress.phase = "Collegamento dati Active Directory";
    try {
      const { relinkAdComputersForNetwork } = await import("@/lib/db");
      const adResult = relinkAdComputersForNetwork(networkId);
      if (adResult.linked > 0 || adResult.enriched > 0) {
        log(`Active Directory: ${adResult.linked} computer collegati, ${adResult.enriched} host arricchiti`);
      } else {
        log("Active Directory: nessun nuovo collegamento (dati già allineati o nessun computer AD)");
      }
    } catch (adErr) {
      log(`Active Directory: ${adErr instanceof Error ? adErr.message : "errore"}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Post-scan: sincronizza ip_assignment da DHCP leases + AD DHCP
  // (senza triggare sync DHCP/AD esterne — usa i dati già in DB)
  // ═══════════════════════════════════════════════════════════════
  progress.phase = "Aggiornamento assegnazioni IP (DHCP/AD)";
  try {
    syncIpAssignmentsForNetwork(networkId);
    log("Assegnazione IP (DHCP/AD) aggiornata");
  } catch (assignErr) {
    log(`Assegnazione IP: ${assignErr instanceof Error ? assignErr.message : "errore"}`);
  }

  // ═══════════════════════════════════════════════════════════════
  // Post-scan: rileva dispositivi multi-homed (stesso device su più subnet)
  // ═══════════════════════════════════════════════════════════════
  if (scanType === "network_discovery" || scanType === "ipam_full" || scanType === "nmap" || scanType === "scan_nmap_base" || scanType === "scan_snmp_verify" || scanType === "scan_naabu") {
    progress.phase = "Rilevamento dispositivi multi-homed";
    try {
      const { recomputeMultihomedLinks } = await import("@/lib/db");
      const mhResult = recomputeMultihomedLinks();
      if (mhResult.groups > 0) {
        log(`Multi-homed: ${mhResult.groups} gruppi, ${mhResult.hosts_linked} host collegati tra subnet`);
      }
    } catch (mhErr) {
      log(`Multi-homed: ${mhErr instanceof Error ? mhErr.message : "errore"}`);
    }
    // Un PC, un apparato (23/11/2026): l'apparato di un PC di AD segue la riga viva, i doppioni per IP si uniscono.
    try {
      const { getDb } = await import("@/lib/db");
      const { seguiIpVivoPc } = await import("@/lib/devices/stesso-pc-apparati");
      const { allineaTipoPostazioni } = await import("@/lib/devices/tipo-postazioni");
      const tipi = allineaTipoPostazioni(getDb(), (r) => log(r));
      if (tipi > 0) log(`Tipo «workstation» a ${tipi} apparati`);
      const pc = seguiIpVivoPc(getDb());
      if (pc.uniti + pc.spostati > 0) log(`Stesso PC: ${pc.uniti} apparati doppi uniti, ${pc.spostati} spostati sull'IP vivo`);
      if (pc.saltati.length > 0) log(`Stesso PC: saltati ${pc.saltati.map((x) => `${x.pc} (${x.motivo})`).join(", ")}`);
    } catch (pcErr) {
      log(`Stesso PC: ${pcErr instanceof Error ? pcErr.message : "errore"}`);
    }
  }

  const totalPorts = Array.from(nmapResults.values()).reduce((sum, r) => sum + r.ports.length, 0);
  if (confrontoRete) controllaFermo();
  // I giri d'accesso non dicono chi è spento: nella storia vanno gli entrati, non un «offline» che nessuno ha verificato.
  const esitoStoria = scanType === "windows" || scanType === "ssh"
    ? `${onlineIps.length} entrati`
    : `${onlineIps.length} online, ${ips.length - onlineIps.length} offline`;
  addScanHistory({
    host_id: null,
    network_id: networkId,
    scan_type: scanType,
    status: `${esitoStoria}${totalPorts > 0 ? `, ${totalPorts} porte aperte` : ""}${codaStoriaSoglia}`,
    ports_open: null,
    raw_output: null,
    duration_ms: Date.now() - startTime,
  });

  if (tenantInBackground && confrontoRete?.osservati.size) {
    const { perimetro, ipVerificati, osservati } = confrontoRete;
    if (![...osservati.values()].some((host) => host.mac)) {
      log("Network Changes: Nmap non ha osservato MAC direttamente in questo giro");
    }
    try {
      registraGiroRete(getTenantDb(tenantInBackground), {
        id: scanId,
        tenant: tenantInBackground,
        reteId: networkId,
        perimetro,
        fineMs: Date.now(),
        esito: "riuscito",
        ipVerificati: [...ipVerificati],
        // Include gli host confermati da SNMP dopo la fase TCP, senza attribuire loro un MAC.
        host: [...new Set(onlineIps)].filter((ip) => ipVerificati.has(ip)).map((ip) => osservati.get(ip) ?? { ip }),
      });
    } catch (errore) {
      log(`Network Changes: salvataggio fallito (${errore instanceof Error ? errore.message : "errore sconosciuto"})`);
    }
  }

  progress.status = "completed";
  progress.phase = "Completata";
  progress.scanned = progress.total;
  progress.found = onlineIps.length;

  console.info(`[Discovery] Completata: ${onlineIps.length} host, ${totalPorts} porte, ${Date.now() - startTime}ms`);

  setTimeout(() => getProgressMap().delete(scanId), 300_000).unref?.();

  return {
    network_id: networkId,
    total_ips: ips.length,
    hosts_found: onlineIps.length,
    hosts_online: onlineIps.length,
    hosts_offline: ips.length - onlineIps.length,
    new_hosts: newHosts,
    duration_ms: Date.now() - startTime,
  };
}
