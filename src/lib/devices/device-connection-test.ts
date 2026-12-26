import { getAdRealm, getDb, getDeviceCredentials, getHostByIp, portaSshApparato } from "@/lib/db";
import { scegliSegretoHostDb, type CredProtocol } from "@/lib/credentials/resolve";
import { createRouterClient } from "@/lib/devices/router-client";
import { createSwitchClient } from "@/lib/devices/switch-client";
import { createWinrmClient } from "@/lib/devices/winrm-client";
import { runWinrmCommand, type OpzioniWinrm } from "@/lib/devices/winrm-run";
import { eAccountDiDominio, freniDelLogon, logonRifiutato, type DipendenzeFreno } from "@/lib/credentials/freno-logon-windows";
import { sshExec, SshError } from "@/lib/devices/ssh-helper";
import { haSegretoSsh, segretoSsh } from "@/lib/devices/ssh-transport";
import { opzioniSsh, type AccessoSsh } from "@/lib/credentials/segreti";
import { GRUPPI } from "@/lib/credentials/diritti";
import { ProxmoxClient, resolveProxmoxApiPortOverride } from "@/lib/proxmox/proxmox-client";
import { testProxmoxSsh } from "@/lib/proxmox/proxmox-ssh";
import {
  buildProxmoxApiUrlForIp,
  MAX_PROXMOX_SCAN_TARGETS,
  proxmoxSshUsername,
  resolveProxmoxTargetIps,
} from "@/lib/proxmox/proxmox-targets";
import type { NetworkDevice } from "@/types";
import { networkDeviceUsesArpPoll } from "@/lib/network-device-arp";
import {
  getDefaultProductProfileForVendor,
  scanTargetHintFromProductProfile,
  suggestDeviceTypeFromProductProfile,
  vendorSubtypeFromProductProfile,
  type ProductProfileId,
} from "@/lib/device-product-profiles";
import { isProxmoxVeDevice } from "@/lib/devices/device-acquisition-resolve";

export interface DeviceTestResult {
  success: boolean;
  device_type?: string;
  error?: string;
  message?: string;
  proxmox_api_ok?: boolean;
  proxmox_ssh_ok?: boolean;
  proxmox_targets?: { ip: string; api: boolean; ssh: boolean }[];
}

export function isProxmoxDevice(device: {
  device_type?: string;
  protocol?: string;
  scan_target?: string | null;
  vendor?: string;
  product_profile?: string | null;
}): boolean {
  return isProxmoxVeDevice(device);
}

export function isWindowsDevice(device: { vendor?: string; protocol?: string; scan_target?: string | null }): boolean {
  if (device.scan_target === "windows") return true;
  return device.protocol === "winrm" || device.vendor === "windows";
}

/** Il test di questo apparato è un logon Windows? Lo stesso ordine di `runDeviceConnectionTest`: Proxmox e router vengono prima. */
export function testFaLogonWindows(device: NetworkDevice): boolean {
  return !isProxmoxDevice(device) && !networkDeviceUsesArpPoll(device) && isWindowsDevice(device);
}

/** Le prove si possono sostituire (niente rete). Di serie le prove vere. */
export interface DipendenzeTestApparato extends DipendenzeFreno {
  winrm?: typeof runWinrmCommand;
}

export function isSshScannableDevice(device: { vendor?: string; protocol?: string; scan_target?: string | null }): boolean {
  if (device.scan_target === "linux") return true;
  return device.protocol === "ssh" && (device.vendor === "linux" || device.vendor === "other" || device.vendor === "synology" || device.vendor === "qnap");
}

/**
 * L'apparato della prova dalla finestra, prima di salvarlo: indirizzo,
 * protocollo e le voci d'archivio scelte (tappa 2g credenziali, T26). Prima
 * portava anche utente, password e community in chiaro nelle colonne
 * dell'oggetto, che il motore non legge più.
 */
export interface ProvisionalDevice {
  host: string;
  vendor: string;
  protocol: string;
  port?: number;
  /** La voce scelta per il protocollo principale. */
  credential_id?: number | null;
  /** La voce SNMP scelta in più. */
  snmp_credential_id?: number | null;
  scan_target?: string | null;
  api_url?: string | null;
  /** Profilo prodotto (marca + tipologia); per test coerente con device_type e vendor_subtype */
  product_profile?: string | null;
  device_type?: string;
  /** Impronta del certificato già confermata sull'apparato con lo stesso indirizzo (17/12/2026). */
  tls_sha256?: string | null;
}

function buildDeviceFromProvisional(p: ProvisionalDevice): NetworkDevice {
  const profileId = (p.product_profile ?? getDefaultProductProfileForVendor(p.vendor)) as ProductProfileId;
  const fromProfile = suggestDeviceTypeFromProductProfile(profileId);
  const effectiveScan =
    (p.scan_target ?? scanTargetHintFromProductProfile(profileId)) as NetworkDevice["scan_target"] | null;
  const deviceType: NetworkDevice["device_type"] =
    isProxmoxDevice({
      ...p,
      device_type: fromProfile,
      scan_target: effectiveScan,
      vendor: p.vendor,
    } as Parameters<typeof isProxmoxDevice>[0])
      ? "hypervisor"
      : fromProfile;

  return {
    id: 0,
    name: p.host,
    host: p.host,
    device_type: deviceType,
    classification: null,
    vendor: p.vendor as NetworkDevice["vendor"],
    vendor_subtype: vendorSubtypeFromProductProfile(profileId),
    protocol: p.protocol as NetworkDevice["protocol"],
    // Le voci scelte nella finestra: il motore le prova come binding non ancora provati.
    voci_provvisorie: { principale: p.credential_id ?? null, snmp: p.snmp_credential_id ?? null },
    api_url: p.api_url ?? null,
    tls_sha256: p.tls_sha256 ?? null,
    port: p.port ?? (p.protocol === "ssh" ? 22 : p.protocol === "winrm" ? 5985 : p.protocol === "api" ? 443 : 161),
    enabled: 1,
    sysname: null,
    sysdescr: null,
    model: null,
    firmware: null,
    serial_number: null,
    part_number: null,
    last_info_update: null,
    last_device_info_json: null,
    stp_info: null,
    last_proxmox_scan_at: null,
    last_proxmox_scan_result: null,
    scan_target: effectiveScan,
    product_profile: profileId,
    use_for_arp_poll: 0,
    physical_device_id: null,
    created_at: "",
    updated_at: "",
  };
}

/**
 * L'accesso per la prova, scelto dal motore (tappa 2 credenziali, T8): utente
 * con password, o con chiave per l'SSH (T14).
 * Prima le fonti dell'apparato (getDeviceCredentials: binding d'archivio,
 * falliti esclusi); un apparato provvisorio, mai salvato, ha solo la voce
 * scelta nella finestra (`voci_provvisorie`). Poi le righe validate dell'host con lo stesso
 * indirizzo, per il protocollo di login dell'apparato (winrm, api, altrimenti
 * ssh). Prima il ripiego sull'host leggeva le voci senza guardarne il tipo.
 * Un apparato SNMP non ripiega sull'host: prima del T8 cercava righe 'snmp',
 * che non hanno utente e password, e un ripiego su 'ssh' gli farebbe tentare
 * un login SSH vero con la credenziale dell'host (revisione 2b).
 */
function resolveCredentials(device: NetworkDevice): AccessoSsh | null {
  const creds = getDeviceCredentials(device);
  if (creds?.username && haSegretoSsh(creds)) return creds;
  if (device.protocol === "snmp_v2" || device.protocol === "snmp_v3") return null;

  const host = getHostByIp(device.host);
  if (!host?.id) return null;
  const protocollo: CredProtocol = device.protocol === "winrm" ? "winrm" : device.protocol === "api" ? "api" : "ssh";
  const s = scegliSegretoHostDb(getDb(), { hostId: host.id, networkId: host.network_id, ip: device.host }, protocollo, {
    fonti: ["host_validated"],
  });
  if (!s.ok) return null;
  // La chiave vale solo per l'SSH; per WinRM e API serve la password (com'era).
  const a = opzioniSsh(s.segreto);
  return a && (protocollo === "ssh" || a.password) ? a : null;
}

export async function runDeviceConnectionTest(device: NetworkDevice, timeoutMs?: number, deps: DipendenzeTestApparato = {}): Promise<DeviceTestResult> {
  const effectiveTimeout = timeoutMs ?? (isProxmoxDevice(device) ? Math.min(180_000, 15_000 + resolveProxmoxTargetIps(device).length * 25_000) : 15_000);

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error(`Timeout: il dispositivo non ha risposto entro ${Math.round(effectiveTimeout / 1000)} secondi`)),
      effectiveTimeout
    )
  );

  const testPromise = (async (): Promise<DeviceTestResult> => {
    if (isProxmoxDevice(device)) {
      const creds = resolveCredentials(device);
      if (!creds) {
        throw new Error("Configura le credenziali (SSH o API) per questo dispositivo. Per Proxmox usa root con la password (API e SSH) o con una chiave (solo SSH).");
      }
      // Con una voce a chiave (T14) si prova solo l'SSH: l'API di Proxmox vuole la password, e il messaggio lo dice.
      const { username, password } = creds;
      const targets = resolveProxmoxTargetIps(device);
      if (targets.length === 0) {
        throw new Error("Indica un host o IP valido (es. 192.168.40.1 o 192.168.40.1,2,3).");
      }
      if (targets.length > MAX_PROXMOX_SCAN_TARGETS) {
        throw new Error(`Troppi indirizzi (max ${MAX_PROXMOX_SCAN_TARGETS}).`);
      }

      const apiUsername = username.includes("@") ? username : `${username}@pam`;
      const sshUsername = proxmoxSshUsername(username);
      // `device.port` è la porta dell'API (8006): l'SSH va sulla porta del candidato SSH dell'apparato, o 22 (T8).
      const sshPort = portaSshApparato(device);

      let anyApi = false;
      let anySsh = false;
      const proxmox_targets: { ip: string; api: boolean; ssh: boolean }[] = [];

      for (const ip of targets) {
        const apiUrl = buildProxmoxApiUrlForIp(ip, device.api_url ?? undefined);
        let apiOk = false;
        if (password) {
          try {
            const apiPort = resolveProxmoxApiPortOverride(apiUrl, device.port ?? undefined);
            const client = new ProxmoxClient({
              host: apiUrl,
              ...(apiPort !== undefined ? { port: apiPort } : {}),
              username: apiUsername,
              password,
              verifySsl: false,
            });
            await client.login();
            apiOk = true;
            anyApi = true;
          } catch {
            /* tentativo API su questo IP fallito */
          }
        }
        let sshOk = false;
        try {
          sshOk = await testProxmoxSsh({
            host: ip,
            port: sshPort,
            username: sshUsername,
            ...segretoSsh(creds),
          });
          if (sshOk) anySsh = true;
        } catch {
          /* SSH fallita su questo IP */
        }
        proxmox_targets.push({ ip, api: apiOk, ssh: sshOk });
      }

      const esito = anyApi && anySsh
        ? `Connessione OK (API + SSH)`
        : anyApi
        ? `Connessione OK (solo API)`
        : anySsh
        ? `Connessione OK (solo SSH)`
        : undefined;
      const senzaApi = password ? "" : "API non provata: la credenziale è a chiave SSH, l'API di Proxmox vuole utente e password.";
      return {
        success: anyApi || anySsh,
        device_type: "hypervisor",
        proxmox_api_ok: anyApi,
        proxmox_ssh_ok: anySsh,
        proxmox_targets,
        message: esito && senzaApi ? `${esito}. ${senzaApi}` : esito,
        ...(!anySsh && senzaApi ? { error: `SSH non riuscita. ${senzaApi}` } : {}),
      };
    }

    // VMware (17/12/2026): login vSphere vero sulla 443 (o la porta dell'apparato, se non è quella SSH).
    if (device.vendor === "vmware" && device.scan_target !== "linux") {
      const c = getDeviceCredentials(device);
      if (!c?.username || !c.password) throw new Error("Assegna una credenziale di tipo API (utente e password del vCenter o dell'ESXi).");
      const { provaVsphere } = await import("@/lib/acquisition/vsphere-prova");
      const r = await provaVsphere({
        host: device.host.replace(/^https?:\/\//i, "").split(/[:/]/)[0],
        porta: device.port && device.port !== 22 ? device.port : 443,
        username: c.username, password: c.password, tls_sha256: device.tls_sha256 ?? null,
        vcenter: device.product_profile === "vmware_vcenter",
      });
      return { success: r.ok, device_type: "hypervisor", ...(r.ok ? { message: r.messaggio } : { error: r.messaggio }) };
    }

    if (networkDeviceUsesArpPoll(device)) {
      const client = await createRouterClient(device);
      const ok = await client.testConnection();
      return {
        success: ok,
        device_type: device.device_type,
        message: ok ? "Connessione OK (router/firewall)" : undefined,
      };
    }

    if (isWindowsDevice(device)) {
      // `testConnection` inghiotte l'errore: lo si legge qui, per sapere se il logon è stato un rifiuto.
      const esegui = deps.winrm ?? runWinrmCommand;
      let ultimoErrore: unknown = null;
      const client = await createWinrmClient(device, async (...args: Parameters<typeof runWinrmCommand>) => {
        try {
          return await esegui(...args);
        } catch (e) {
          ultimoErrore = e;
          throw e;
        }
      });
      // Un clic è un logon vero: gli stessi freni della prova del legame. Con la password non verificata un trasporto solo.
      const creds = getDeviceCredentials(device);
      const realm = getAdRealm()?.realm ?? null;
      let opzioni: OpzioniWinrm | undefined;
      let passwordValida = false;
      let chiudiLogon: (rifiutato: boolean) => void = () => undefined;
      if (creds?.username && creds.password && eAccountDiDominio(creds.username, realm)) {
        const freno = await freniDelLogon(creds.username, creds.password, deps, { realm });
        if ("fermata" in freno) return { success: false, device_type: "windows", error: freno.fermata.messaggio };
        if (freno.password !== "valida") opzioni = { unSoloLogon: true };
        passwordValida = freno.password === "valida";
        chiudiLogon = freno.chiudi;
      }
      let ok = false;
      try {
        ok = await client.testConnection(opzioni);
      } finally {
        chiudiLogon(!ok && logonRifiutato(ultimoErrore, passwordValida));
      }
      return { success: ok, device_type: "windows", message: ok ? "Connessione WinRM OK" : undefined };
    }

    if (isSshScannableDevice(device)) {
      const creds = resolveCredentials(device);
      if (!creds?.username || !haSegretoSsh(creds)) {
        throw new Error("Credenziali mancanti. Assegna una credenziale SSH (password o chiave) al dispositivo.");
      }
      const host = device.host.replace(/^https?:\/\//i, "").split(":")[0];
      const dtype = device.vendor === "synology" || device.vendor === "qnap" ? "storage" : "linux";
      try {
        const res = await sshExec(
          { host, port: device.port ?? 22, username: creds.username, ...segretoSsh(creds), timeout: 15000 },
          "hostname 2>/dev/null || echo ok"
        );
        return { success: res.code === 0, device_type: dtype, message: res.code === 0 ? `Connessione SSH OK` : undefined };
      } catch (e) {
        if (e instanceof SshError) {
          const detail = e.hint ? `${e.message} ${e.hint}` : e.message;
          throw new Error(`[${e.kind}] ${detail}`);
        }
        throw e;
      }
    }

    const client = await createSwitchClient(device);
    const ok = await client.testConnection();
    return { success: ok, device_type: "switch", message: ok ? "Connessione OK (switch)" : undefined };
  })();

  return Promise.race([testPromise, timeoutPromise]);
}

export async function runProvisionalDeviceTest(provisional: ProvisionalDevice, deps: DipendenzeTestApparato = {}): Promise<DeviceTestResult> {
  const device = buildDeviceFromProvisional(provisional);
  return runDeviceConnectionTest(device, undefined, deps);
}

export function getWindowsHint(errorMessage: string): string {
  if (errorMessage.includes("pywinrm") || errorMessage.includes("Modulo Python")) {
    return " Sul server Linux che ospita DA-IPAM installa pywinrm: ~/.da-invent-venv/bin/pip install pywinrm requests-ntlm requests-credssp oppure esegui scripts/install.sh come root (crea il venv). Opzioni: WINRM_PYTHON, WINRM_TRANSPORT (kerberos/ntlm) in .env.local.";
  }
  if (
    errorMessage.includes("NTLM") ||
    errorMessage.includes("401") ||
    errorMessage.toLowerCase().includes("credentials were rejected")
  ) {
    return " Per AD usa utente@dominio.fqdn o DOMINIO\\utente, per un account locale .\\utente. L'utente deve stare in «" + GRUPPI.gestioneRemota + "» o in «" + GRUPPI.amministratoriLocali + "» della macchina.";
  }
  if (errorMessage.includes("Credenziali mancanti")) {
    return " Assegna una credenziale di tipo Windows al dispositivo.";
  }
  if (errorMessage.includes("Connessione rifiutata") || errorMessage.includes("ECONNREFUSED")) {
    return " Su Windows: winrm quickconfig e firewall in ingresso verso questo server (5985/5986 per WinRM; 135 e le porte RPC per WMI). DA-IPAM prova da solo sia WinRM sia WMI e si ferma alla prima strada che risponde: basta che una sia aperta.";
  }
  return "";
}
