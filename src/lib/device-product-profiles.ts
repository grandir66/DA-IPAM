import type { NetworkDevice } from "@/types";
import { canonicalizza } from "./classification/canonico";
import { eAosCx } from "./acquisition/riconosci";

/**
 * Profilo prodotto: marca (vendor DB) + tipologia funzionale.
 * Assegnazione manuale; supporta scansioni dedicate e credenziali nominative per profilo.
 */
export const PRODUCT_PROFILE_IDS = [
  "mikrotik_router",
  "mikrotik_switch",
  "mikrotik_other",
  "ubiquiti_switch_base",
  "ubiquiti_switch_managed",
  "ubiquiti_access_point",
  "ubiquiti_router",
  "ubiquiti_other",
  "windows_server",
  "windows_client",
  "linux_server",
  "linux_client",
  "proxmox_ve",
  "proxmox_pbs",
  "synology_storage",
  "qnap_storage",
  "qnap_switch",
  "qnap_router",
  "hp_switch_procurve",
  "hp_switch_comware",
  "hp_switch_arubaos",
  "hp_server_ilo",
  "hp_stampante",
  "omada_switch",
  "omada_access_point",
  "omada_other",
  "stormshield_firewall",
  "fortinet_firewall",
  "paloalto_firewall",
  "checkpoint_firewall",
  "watchguard_firewall",
  "sonicwall_firewall",
  "cisco_switch",
  "cisco_router",
  "cisco_telefono",
  "vmware_vsphere",
  "vmware_vcenter",
  "macos_notebook",
  "macos_desktop",
  "macos_server",
  "generic_ups",
  "generic_voip",
  "generic_cam",
  "generic_stampante",
  "generic_iot",
  "generic_switch",
] as const;

export type ProductProfileId = (typeof PRODUCT_PROFILE_IDS)[number];

export const PRODUCT_PROFILE_LABELS: Record<ProductProfileId, string> = {
  mikrotik_router: "Router",
  mikrotik_switch: "Switch",
  mikrotik_other: "Altro",
  ubiquiti_switch_base: "Switch base",
  ubiquiti_switch_managed: "Switch gestito",
  ubiquiti_access_point: "Access Point",
  ubiquiti_router: "Router / Gateway",
  ubiquiti_other: "Altro",
  windows_server: "Server",
  windows_client: "Client",
  linux_server: "Server",
  linux_client: "Client",
  proxmox_ve: "VE (Proxmox VE)",
  proxmox_pbs: "PBS (Backup Server)",
  synology_storage: "Storage",
  qnap_storage: "Storage",
  qnap_switch: "Switch",
  qnap_router: "Router",
  hp_switch_procurve: "Switch ProCurve",
  hp_switch_comware: "Switch Comware",
  hp_switch_arubaos: "Switch ArubaOS",
  hp_server_ilo: "Server (iLO)",
  hp_stampante: "Stampante",
  omada_switch: "Switch",
  omada_access_point: "Access Point",
  omada_other: "Altro",
  stormshield_firewall: "Firewall",
  fortinet_firewall: "FortiGate",
  paloalto_firewall: "Firewall PAN-OS",
  checkpoint_firewall: "Firewall Gaia",
  watchguard_firewall: "Firebox",
  sonicwall_firewall: "Firewall SonicOS",
  cisco_switch: "Switch",
  cisco_router: "Router",
  cisco_telefono: "Telefono",
  vmware_vsphere: "vSphere / ESXi",
  // 17/12/2026: il vCenter si legge col suo collector (`vmware-vcenter`), non con quello dell'host diretto.
  vmware_vcenter: "vCenter Server",
  macos_notebook: "Notebook Mac",
  macos_desktop: "Desktop Mac",
  macos_server: "Server Mac",
  generic_ups: "UPS",
  generic_voip: "Telefono VoIP",
  generic_cam: "Telecamera",
  generic_stampante: "Stampante",
  generic_iot: "IoT",
  generic_switch: "Switch",
};

/** Vendor DB → elenco profili ammessi */
export const PRODUCT_PROFILES_BY_VENDOR: Record<NetworkDevice["vendor"], readonly ProductProfileId[]> = {
  mikrotik: ["mikrotik_router", "mikrotik_switch", "mikrotik_other"],
  ubiquiti: ["ubiquiti_router", "ubiquiti_switch_base", "ubiquiti_switch_managed", "ubiquiti_access_point", "ubiquiti_other"],
  windows: ["windows_server", "windows_client"],
  linux: ["linux_server", "linux_client"],
  proxmox: ["proxmox_ve", "proxmox_pbs"],
  synology: ["synology_storage"],
  qnap: ["qnap_storage", "qnap_switch", "qnap_router"],
  hp: ["hp_switch_procurve", "hp_switch_comware", "hp_switch_arubaos", "hp_server_ilo", "hp_stampante"],
  omada: ["omada_switch", "omada_access_point", "omada_other"],
  stormshield: ["stormshield_firewall"],
  fortinet: ["fortinet_firewall"],
  paloalto: ["paloalto_firewall"],
  checkpoint: ["checkpoint_firewall"],
  watchguard: ["watchguard_firewall"],
  sonicwall: ["sonicwall_firewall"],
  cisco: ["cisco_switch", "cisco_router", "cisco_telefono"],
  vmware: ["vmware_vsphere", "vmware_vcenter"],
  apple: ["macos_notebook", "macos_desktop", "macos_server"],
  other: ["generic_ups", "generic_voip", "generic_cam", "generic_stampante", "generic_iot", "generic_switch"],
};

const PERIPHERAL_ONLY_PROFILES = new Set<ProductProfileId>([
  "generic_ups",
  "generic_voip",
  "generic_cam",
  "generic_stampante",
  "generic_switch",
]);

const ENDPOINT_CLASSIFICATIONS = new Set([
  "notebook",
  "workstation",
  "tablet",
  "smartphone",
  "vm",
]);

/**
 * Switch sotto la piattaforma «Altro». `other` di suo vuol dire «Linux/SSH» nella lettura: uno switch finirebbe lì, senza
 * porte né VLAN (GS1900 alla 72729, 04/11/2026).
 */
export function eSwitchGenerico(device: { product_profile?: string | null }): boolean {
  return device.product_profile === "generic_switch";
}

export function getProductProfilesForVendor(
  vendor: string | null | undefined,
  classification?: string | null,
): { id: ProductProfileId; label: string }[] {
  const v = (vendor || "other") as NetworkDevice["vendor"];
  let ids = [...(PRODUCT_PROFILES_BY_VENDOR[v] ?? PRODUCT_PROFILES_BY_VENDOR.other)];

  if (v === "other" && classification) {
    if (classification === "ups") {
      ids = ids.filter((id) => id === "generic_ups");
    } else if (ENDPOINT_CLASSIFICATIONS.has(classification)) {
      ids = ids.filter((id) => !PERIPHERAL_ONLY_PROFILES.has(id));
    } else if (["stampante", "telecamera", "voip", "iot", "switch"].includes(classification)) {
      const map: Partial<Record<string, ProductProfileId>> = {
        switch: "generic_switch",
        stampante: "generic_stampante",
        telecamera: "generic_cam",
        voip: "generic_voip",
        iot: "generic_iot",
      };
      const preferred = map[classification];
      ids = preferred ? ids.filter((id) => id === preferred) : ids;
    }
  }

  return ids.map((id) => ({ id, label: PRODUCT_PROFILE_LABELS[id] }));
}

export function getDefaultProductProfileForVendor(
  vendor: string | null | undefined,
  classification?: string | null,
): ProductProfileId {
  if (vendor === "apple") {
    if (classification === "workstation") return "macos_desktop";
    if (classification === "server" || classification === "server_linux") return "macos_server";
    return "macos_notebook";
  }
  const list = getProductProfilesForVendor(vendor, classification);
  return list[0]?.id ?? "generic_iot";
}

export function isValidProductProfileForVendor(
  vendor: string | null | undefined,
  profile: string | null | undefined
): profile is ProductProfileId {
  if (!profile) return false;
  const allowed = new Set(
    getProductProfilesForVendor(vendor).map((p) => p.id),
  );
  return allowed.has(profile as ProductProfileId);
}

/** Profili dei firewall: ognuno è un apparato `firewall`, qualunque classificazione abbia (Stormshield 08/11, le altre marche 09/11). */
export const PROFILI_FIREWALL: ReadonlySet<ProductProfileId> = new Set<ProductProfileId>([
  "stormshield_firewall",
  "fortinet_firewall",
  "paloalto_firewall",
  "checkpoint_firewall",
  "watchguard_firewall",
  "sonicwall_firewall",
]);

/** Marche dei firewall → il loro profilo (la classificazione «firewall» su queste piattaforme). */
const FIREWALL_DELLA_MARCA: Partial<Record<NetworkDevice["vendor"], ProductProfileId>> = {
  stormshield: "stormshield_firewall",
  fortinet: "fortinet_firewall",
  paloalto: "paloalto_firewall",
  checkpoint: "checkpoint_firewall",
  watchguard: "watchguard_firewall",
  sonicwall: "sonicwall_firewall",
};

/**
 * Periferiche con un tipo proprio (Riccardo, 09/11/2026): prima ripiegavano su `switch` e il giro ne leggeva porte e MAC.
 */
const TIPO_DEL_PROFILO_PERIFERICA: Partial<Record<ProductProfileId, NetworkDevice["device_type"]>> = {
  hp_stampante: "stampante",
  generic_stampante: "stampante",
  generic_ups: "ups",
  generic_voip: "voip",
  cisco_telefono: "voip",
  generic_cam: "telecamera",
  generic_iot: "iot",
};

/** Classificazioni delle periferiche → device_type. */
/** Classificazioni da postazione: l'apparato è di tipo «workstation» (23/11/2026). */
export const CLASSI_POSTAZIONE: ReadonlySet<string> = new Set(["workstation", "notebook", "thin_client"]);

export const TIPO_DELLA_CLASSIFICAZIONE_PERIFERICA: Readonly<Record<string, NetworkDevice["device_type"]>> = {
  stampante: "stampante",
  multifunzione: "stampante",
  scanner: "stampante",
  ups: "ups",
  voip: "voip",
  telecamera: "telecamera",
  iot: "iot",
  sensore: "iot",
  domotica: "iot",
};

/**
 * Suggerisce device_type in base al profilo (router/hypervisor/access point/firewall/periferiche; il resto `switch`).
 */
export function suggestDeviceTypeFromProductProfile(profile: ProductProfileId): NetworkDevice["device_type"] {
  if (PROFILI_FIREWALL.has(profile)) return "firewall";
  const periferica = TIPO_DEL_PROFILO_PERIFERICA[profile];
  if (periferica) return periferica;
  if (
    profile === "mikrotik_router" ||
    profile === "qnap_router" ||
    profile === "cisco_router" ||
    profile === "ubiquiti_router"
  ) {
    return "router";
  }
  if (
    profile === "proxmox_ve" ||
    profile === "proxmox_pbs" ||
    profile === "vmware_vsphere" ||
    profile === "vmware_vcenter"
  ) {
    return "hypervisor";
  }
  if (profile.startsWith("ubiquiti_access_point") || profile.includes("_access_point")) {
    return "access_point";
  }
  return "switch";
}

/** Profilo prodotto coerente con classification + vendor quando l'UI non ne invia uno. */
export function suggestProductProfileForClassification(
  vendor: NetworkDevice["vendor"],
  classification: string | null | undefined,
  explicit?: string | null
): ProductProfileId {
  if (explicit && isValidProductProfileForVendor(vendor, explicit)) {
    return explicit as ProductProfileId;
  }
  if (classification === "router") {
    const byVendor: Partial<Record<NetworkDevice["vendor"], ProductProfileId>> = {
      mikrotik: "mikrotik_router",
      ubiquiti: "ubiquiti_router",
      cisco: "cisco_router",
      qnap: "qnap_router",
    };
    const mapped = byVendor[vendor];
    if (mapped) return mapped;
  }
  if (classification === "firewall" && FIREWALL_DELLA_MARCA[vendor]) {
    return FIREWALL_DELLA_MARCA[vendor]!;
  }
  if (vendor === "apple") {
    return getDefaultProductProfileForVendor("apple", classification);
  }
  return getDefaultProductProfileForVendor(vendor, classification);
}

/** device_type effettivo in create/update: classification ha priorità sul profilo switch di default. */
export function resolveDeviceTypeForCreate(input: {
  product_profile: ProductProfileId;
  device_type?: NetworkDevice["device_type"];
  classification?: string | null;
}): NetworkDevice["device_type"] {
  // Ogni Stormshield è un firewall (Riccardo, 08/11): sull'hub SNS EVA2 era «server» e restava fuori da scheda e giro.
  // Dal 09/11 vale per ogni marca di firewall (FortiGate, Palo Alto, Check Point, WatchGuard, SonicWall).
  if (PROFILI_FIREWALL.has(input.product_profile)) return "firewall";
  if (input.classification === "router") return "router";
  if (input.classification === "firewall") return "firewall";
  if (input.classification === "hypervisor") return "hypervisor";
  if (input.classification === "switch") return "switch";
  if (input.classification === "access_point") return "access_point";
  if (input.classification === "nas" || input.classification === "storage") return "nas";
  // Postazioni: un tipo proprio, mai più `switch` (23/11/2026; sul 70791 i PC degli apparati automatici erano «switch»).
  if (input.classification && CLASSI_POSTAZIONE.has(input.classification)) return "workstation";
  // Periferiche: un tipo proprio, mai più `switch` (09/11/2026).
  const periferica = input.classification ? TIPO_DELLA_CLASSIFICAZIONE_PERIFERICA[input.classification] : undefined;
  if (periferica) return periferica;
  if (
    input.classification === "server" ||
    input.classification === "server_linux" ||
    input.classification === "server_windows"
  ) {
    // La variante vince sulla classificazione generica: «Server» + Proxmox VE/PBS o vSphere è un hypervisor
    // (la topologia filtra per device_type; revisione finale 21/10, n. 6).
    return suggestDeviceTypeFromProductProfile(input.product_profile) === "hypervisor" ? "hypervisor" : "server";
  }
  if (input.device_type) return input.device_type;
  return suggestDeviceTypeFromProductProfile(input.product_profile);
}

/** Flag ARP: rispetta scelta esplicita; altrimenti default per router/firewall/stormshield. */
export function resolveUseForArpPoll(input: {
  use_for_arp_poll?: number | boolean | null;
  device_type: NetworkDevice["device_type"];
  classification?: string | null;
  vendor?: NetworkDevice["vendor"];
}): number {
  if (input.use_for_arp_poll === 1 || input.use_for_arp_poll === true) return 1;
  if (input.use_for_arp_poll === 0 || input.use_for_arp_poll === false) return 0;
  if (input.classification === "router" || input.classification === "firewall") return 1;
  if (input.device_type === "router" || input.device_type === "firewall") return 1;
  if (input.vendor === "stormshield") return 1;
  return 0;
}

/**
 * Allinea vendor_subtype (ProCurve/Comware) per compatibilità client SSH/SNMP esistenti.
 */
export function vendorSubtypeFromProductProfile(profile: ProductProfileId): "procurve" | "comware" | null {
  if (profile === "hp_switch_procurve") return "procurve";
  if (profile === "hp_switch_comware") return "comware";
  return null;
}

/** Profili degli switch HP che il sysDescr distingue; gli altri profili HP (iLO, stampanti) non si toccano. */
const PROFILI_SWITCH_HP = new Set<string | null>([null, "hp_switch_procurve", "hp_switch_comware", "hp_switch_arubaos"]);

/**
 * Il profilo di uno switch HP come lo dice il sysDescr, solo se diverso da quello registrato; null = niente da correggere.
 * Comware/H3C → `hp_switch_comware`; ProCurve o Aruba (ArubaOS-Switch) su un apparato registrato Comware →
 * `hp_switch_procurve`; AOS-CX resta com'è. A 70151 (22/10) cinque Comware creati in blocco col profilo di serie ProCurve
 * non ricevevano mai comandi e collector Comware.
 */
export function profiloHpDaSysDescr(
  device: { vendor: string; product_profile?: string | null },
  sysDescr: string | null | undefined,
): ProductProfileId | null {
  if (device.vendor !== "hp" || !sysDescr) return null;
  const attuale = device.product_profile ?? null;
  if (!PROFILI_SWITCH_HP.has(attuale)) return null;
  if (/\b(Comware|H3C)\b/i.test(sysDescr)) return attuale === "hp_switch_comware" ? null : "hp_switch_comware";
  if (attuale === "hp_switch_comware" && /\b(ProCurve|Aruba)\b/i.test(sysDescr) && !eAosCx(sysDescr)) {
    return "hp_switch_procurve";
  }
  return null;
}

/**
 * Allinea scan_target Proxmox (VE vs PBS).
 */
export function scanTargetHintFromProductProfile(profile: ProductProfileId): NetworkDevice["scan_target"] | null {
  if (profile === "proxmox_ve") return "proxmox";
  if (profile === "proxmox_pbs") return "linux";
  if (profile === "macos_notebook" || profile === "macos_desktop" || profile === "macos_server") return "macos";
  if (profile === "vmware_vsphere" || profile === "vmware_vcenter") return "vmware";
  if (profile === "windows_server" || profile === "windows_client") return "windows";
  if (profile === "linux_server" || profile === "linux_client") return "linux";
  return null;
}

/** Protocollo principale suggerito dal profilo (prima voce di acquisitionPriority). */
export function protocolHintFromProductProfile(profile: ProductProfileId): NetworkDevice["protocol"] | null {
  const prio = PRODUCT_PROFILE_KNOWLEDGE[profile]?.acquisitionPriority[0];
  if (!prio) return null;
  switch (prio) {
    case "winrm":
      return "winrm";
    case "ssh":
      return "ssh";
    case "snmp":
      return "snmp_v2";
    case "api":
      return "api";
    case "https":
      return "api";
    default:
      return null;
  }
}

/**
 * Campi coerenti con il profilo prodotto scelto (scan_target, protocollo, device_type, ARP).
 * Usato da form UI e PUT /api/devices/[id] quando cambia product_profile.
 */
export function applyProductProfileScanDefaults(
  profile: ProductProfileId,
  vendor: NetworkDevice["vendor"],
  classification?: string | null
): {
  device_type: NetworkDevice["device_type"];
  scan_target: NetworkDevice["scan_target"] | null;
  protocol: NetworkDevice["protocol"] | null;
  vendor_subtype: ReturnType<typeof vendorSubtypeFromProductProfile>;
  use_for_arp_poll: number;
} {
  const device_type = resolveDeviceTypeForCreate({ product_profile: profile, classification });
  return {
    device_type,
    scan_target: scanTargetHintFromProductProfile(profile),
    protocol: protocolHintFromProductProfile(profile),
    vendor_subtype: vendorSubtypeFromProductProfile(profile),
    use_for_arp_poll: resolveUseForArpPoll({ device_type, classification, vendor }),
  };
}

/** Protocolli/trasporti tipici per orchestrare acquisizione (ordine = priorità suggerita). */
export type AcquisitionProtocol = "icmp" | "snmp" | "ssh" | "api" | "winrm" | "https";

/**
 * Conoscenza operativa per profilo: obiettivo, stack di scan, credenziali attese, note.
 * Usabile da UI (tooltip), registry acquisizione e documentazione generata.
 */
export interface ProductProfileMeta {
  /** Scopo funzionale del profilo in una riga */
  intent: string;
  /** Ordine consigliato per reachability + raccolta dati (dopo ICMP di discovery globale) */
  acquisitionPriority: readonly AcquisitionProtocol[];
  /** Che tipo di credenziale nominata ha senso (senza segreti) */
  credentialHint: string;
  /** Note per operatori: limiti, varianti HW/SW, alternative */
  notes: string;
}

/** Metadati generati da pratica comune su reti enterprise / SMB. */
export const PRODUCT_PROFILE_KNOWLEDGE: Record<ProductProfileId, ProductProfileMeta> = {
  mikrotik_router: {
    intent: "Router/gateway RouterOS: routing, firewall, NAT, VPN, DHCP.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "Credenziale SSH (admin) o SNMP community/v3 per solo lettura tabelle.",
    notes: "RouterOS espone CLI/API coerenti; per inventario completo servono permessi che consentano export o lettura strutturata. API REST su HTTPS se abilitata.",
  },
  mikrotik_switch: {
    intent: "Switch/CAP RouterOS (CRS/CSS): bridge, VLAN, spanning tree, MAC.",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "SSH con utente che può leggere bridge e interface; SNMP per MAC/VLAN senza sessione interattiva.",
    notes: "CRS spesso in bridge: distinguere porte fisiche da bridge logici. LLDP se abilitato in rete.",
  },
  mikrotik_other: {
    intent: "Dispositivo MikroTik non classificato come router/switch dedicato (CHR, tunnel, altro ruolo).",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "SSH; SNMP se serve solo telemetria.",
    notes: "Verificare ruolo reale sul campo: stesso vendor ma comandi e sezioni inventario diverse.",
  },
  ubiquiti_switch_base: {
    intent: "Switch UniFi ‘lite’ / Layer2 senza feature avanzate gestite via controller.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP read-only; SSH solo se abilitato e utile (non sempre presente su tutti i modelli).",
    notes: "Molti dati (VLAN, porte) passano dal controller UniFi; inventario lato device spesso limitato senza integrazione controller.",
  },
  ubiquiti_switch_managed: {
    intent: "Switch UniFi gestiti (UniFi OS / controller): VLAN, STP, aggregazione, statistiche porte.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP + eventuale API/controller con token dedicato (profilo separato).",
    notes: "Per vista coerente con la dashboard ufficiale spesso serve anche la lettura via controller, non solo SNMP diretto.",
  },
  ubiquiti_access_point: {
    intent: "AP UniFi: radio, SSID, client associati, canale, potenza.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP; credenziali device se serve CLI/debug.",
    notes: "Dettagli client e RF spesso nel controller; sul singolo AP restano contatori e stato radio via SNMP dove esposto.",
  },
  ubiquiti_router: {
    intent: "Router/gateway UniFi (UDM, UDM-Pro, USG, EdgeRouter): routing, NAT, DHCP relay, ARP.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "SSH (EdgeRouter) o SNMP read-only; API UniFi OS se abilitata.",
    notes: "Per polling ARP/MAC abilitare «Usa come sorgente ARP» e protocollo SSH su EdgeRouter o SNMP su USG/UDM.",
  },
  ubiquiti_other: {
    intent: "Ecosistema UniFi non switch/AP (gateway UDM, ecc.) o classificazione generica.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "SSH o API UniFi secondo modello.",
    notes: "Allineare il profilo al ruolo reale: stesso vendor, profili d’acquisizione diversi.",
  },
  windows_server: {
    intent: "Server Windows: ruoli (AD, file, DNS, IIS), servizi, patch, hardware, storage.",
    acquisitionPriority: ["winrm", "ssh", "snmp"],
    credentialHint: "Credenziale WinRM (locale o dominio) con lettura WMI/CIM; SNMP solo se agente presente.",
    notes: "Per inventario profondo: account con permessi di lettura WMI e non interattivo. Server Core vs GUI: stesso WinRM.",
  },
  windows_client: {
    intent: "Workstation Windows: software, patch, rete, utenti locali.",
    acquisitionPriority: ["winrm", "ssh"],
    credentialHint: "WinRM con utente standard o helpdesk; firewall client può bloccare: policy GPO.",
    notes: "Client spesso in DHCP e senza SNMP; WinRM deve essere abilitato e consentito in rete.",
  },
  linux_server: {
    intent: "Server GNU/Linux: systemd, pacchetti, rete, storage, container.",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "Utente SSH con sudo senza password per script o gruppo dedicato inventario.",
    notes: "SNMP utile se net-snmp configurato; altrimenti SSH + comandi idempotenti. Attenzione a distro minimal/container.",
  },
  linux_client: {
    intent: "Desktop Linux: servizi utente, rete, ultimo login.",
    acquisitionPriority: ["ssh"],
    credentialHint: "SSH con utente con shell; spesso niente SNMP.",
    notes: "Permessi utente limitano cosa si può leggere senza sudo.",
  },
  proxmox_ve: {
    intent: "Proxmox VE: cluster, nodi, VM/CT, storage, backup job lato hypervisor.",
    acquisitionPriority: ["api", "ssh", "snmp"],
    credentialHint: "Token API o utente @pam + segreto; SSH root o chiave per comandi pvesh.",
    notes: "API porta 8006; verificare certificati o usare http per test. Multi-nodo: stesso cluster, più IP.",
  },
  proxmox_pbs: {
    intent: "Proxmox Backup Server: datastore, gruppi backup, schedulazione, dedup.",
    acquisitionPriority: ["api", "ssh"],
    credentialHint: "API PBS (utente dedicato inventario) o SSH per lettura configurazione.",
    notes: "Non confondere con PVE: stesso ecosistema ma metriche e oggetti diversi. Scan target ‘linux’ + profilo PBS per coerenza.",
  },
  synology_storage: {
    intent: "NAS Synology DSM: volumi, shared folder, iSCSI, snapshot, account.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "Utente amministratore DSM o dedicato; SNMP DSM standard; API HTTPS se esposta.",
    notes: "Feature variano per modello e pacchetti (es. Virtualization). SSH spesso disabilitato di default.",
  },
  qnap_storage: {
    intent: "NAS QNAP QTS/QuTS: volumi, share, snapshot, app container.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "Admin QTS o utente con permessi; SNMP se attivato.",
    notes: "Interfaccia ricca: preferire API documentate o SSH controllato per non sovraccaricare il NAS.",
  },
  qnap_switch: {
    intent: "Switch gestiti QNAP (serie QSW): VLAN, porte, mirroring.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP + credenziali web/CLI se esposte per automazione.",
    notes: "Firmware e CLI possono differire tra serie; validare su campo.",
  },
  qnap_router: {
    intent: "Router QNAP (es. QHora): WAN/LAN, VPN, NAT, Wi‑Fi integrato.",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "SSH o SNMP secondo firmware; profilo simile a router SMB.",
    notes: "Non assumere piena compatibilità con i comandi MikroTik/Cisco: semantics propria.",
  },
  hp_switch_procurve: {
    intent: "Switch HPE Aruba (ex ProCurve): VLAN, trunks, MAC, LLDP, spanning tree.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP read-only + manager/operator SSH; comandi CLI classici ProCurve.",
    notes: "Modelli molto long-life: alcune feature solo su firmware recente. SNMP MIB standard + enterprise.",
  },
  hp_switch_comware: {
    intent: "Switch H3C/Comware (HPE A‑serie): IRF/stacking, routing leggero.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SSH privilegiato; SNMP v3 consigliato in produzione.",
    notes: "CLI diversa da ProCurve: non mischiare template comandi. Stack IRF = una sola entità logica.",
  },
  hp_switch_arubaos: {
    intent: "Switch ArubaOS‑CX / OS‑Switch: fabric, EVPN, policy, porte.",
    acquisitionPriority: ["ssh", "snmp", "api"],
    credentialHint: "SSH API/REST su piattaforme CX; SNMP dove supportato.",
    notes: "Central/cloud cambia dove risiede la verità configurativa; switch può essere solo agent.",
  },
  hp_server_ilo: {
    intent: "Management out‑of‑band iLO: hardware, sensori, log, power, virtual media.",
    acquisitionPriority: ["https", "snmp"],
    credentialHint: "Account iLO dedicato (lettura); Redfish preferibile a XML legacy dove disponibile.",
    notes: "Non è il SO del server: inventario OS va raccolto via agent o scan OS separato.",
  },
  hp_stampante: {
    intent: "Stampante HP Jetdirect: contatori, toner, errori, rete.",
    acquisitionPriority: ["snmp", "https"],
    credentialHint: "SNMP standard stampanti; pagina web se abilitata.",
    notes: "Spesso solo SNMP v1/v2 community ‘public’ in LAN; valutare hardening.",
  },
  omada_switch: {
    intent: "Switch Omada SDN: VLAN, PoE, profili porte.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP diretto; integrazione controller Omada per vista unificata.",
    notes: "Stesso vendor della linea TP‑Link business ma stack gestione Omada.",
  },
  omada_access_point: {
    intent: "Access point Omada EAP: SSID, radio, client, roaming.",
    acquisitionPriority: ["snmp", "ssh"],
    credentialHint: "SNMP; controller Omada per dettagli RF/client.",
    notes: "Modalità standalone vs controller cambiano cosa è leggibile in locale.",
  },
  omada_other: {
    intent: "Controller Omada (OC200/300, software) o dispositivi non AP/switch puri.",
    acquisitionPriority: ["https", "ssh", "snmp"],
    credentialHint: "Credenziale web controller o SSH se esposto.",
    notes: "Qui l’inventario è spesso ‘logico’ (siti, WLAN) più che fisico singolo.",
  },
  stormshield_firewall: {
    intent: "Firewall Stormshield (ex Netasq): policy, VPN IPsec/SSL, oggetti, log.",
    acquisitionPriority: ["ssh", "snmp", "https"],
    credentialHint: "Admin Stormshield o API; SNMP limitato a metriche.",
    notes: "CLI proprietaria; per export coerenti usare strumenti ufficiali o API documentata.",
  },
  fortinet_firewall: {
    intent: "Firewall Fortinet FortiGate (FortiOS): policy, VPN IPsec/SSL, SD-WAN, HA, interfacce.",
    acquisitionPriority: ["ssh", "snmp", "https"],
    credentialHint: "Utente admin in sola lettura (profilo read-only) per SSH; SNMP v2c/v3; token REST API su HTTPS.",
    notes: "FortiOS espone CLI coerente e REST API documentata; VDOM: verificare in quale contesto si legge.",
  },
  paloalto_firewall: {
    intent: "Firewall Palo Alto Networks (PAN-OS): policy, zone, VPN, HA, interfacce.",
    acquisitionPriority: ["https", "ssh", "snmp"],
    credentialHint: "Chiave API (XML/REST) di un amministratore in sola lettura; SSH CLI; SNMP v2c/v3.",
    notes: "Con Panorama la configurazione vera sta lì: il singolo firewall può avere solo parte delle policy.",
  },
  checkpoint_firewall: {
    intent: "Firewall Check Point (Gaia): gateway di sicurezza, cluster, interfacce, VPN.",
    acquisitionPriority: ["ssh", "snmp", "https"],
    credentialHint: "Utente Gaia (clish) in sola lettura per SSH; SNMP v2c/v3; Management API sul server di gestione.",
    notes: "Le policy stanno nel server di gestione (SmartConsole), non sul gateway: sul gateway restano sistema e interfacce.",
  },
  watchguard_firewall: {
    intent: "Firewall WatchGuard Firebox (Fireware): policy, VPN, interfacce, HA.",
    acquisitionPriority: ["snmp", "ssh", "https"],
    credentialHint: "SNMP v2c/v3; utente status (sola lettura) per CLI SSH sulla porta 4118.",
    notes: "La CLI SSH ascolta sulla 4118, non sulla 22; la Web UI sulla 8080.",
  },
  sonicwall_firewall: {
    intent: "Firewall SonicWall (SonicOS): policy, VPN, zone, interfacce, HA.",
    acquisitionPriority: ["ssh", "snmp", "https"],
    credentialHint: "Utente amministratore in sola lettura per SSH; SNMP v2c/v3; SonicOS API su HTTPS se abilitata.",
    notes: "SonicOS 7 ha API REST; le versioni 6.x solo CLI e SNMP.",
  },
  cisco_switch: {
    intent: "Switch Cisco IOS/IOS‑XE/NX‑OS (layer access/distribution): VLAN, trunk, STP, port‑channel.",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "Utente privilegiato o SNMPv3 authPriv; attenzione a VRF e AAA.",
    notes: "NX‑OS vs IOS differiscono per comandi; modular vs fixed cambia output. CDP/LLDP utili per topologia.",
  },
  cisco_router: {
    intent: "Router Cisco ISR/ASR/CSR: routing, VPN, QoS, interfacce.",
    acquisitionPriority: ["ssh", "snmp"],
    credentialHint: "SSH TACACS/RADIUS o locale; SNMP per routing table e interface.",
    notes: "Configurazioni grandi: preferire show strutturati o JSON dove supportato (piattaforma dipendente).",
  },
  cisco_telefono: {
    intent: "Telefono IP Cisco (SCCP/SIP): linee, registrazione, firmware.",
    acquisitionPriority: ["https", "snmp"],
    credentialHint: "Web phone o SNMP se abilitato; CUCM lato centralino per verità massima.",
    notes: "Molti dati sono nel CUCM; sul device restano stato e network.",
  },
  vmware_vsphere: {
    intent: "VMware ESXi o stack vSphere: host, VM, datastore, networking vSphere.",
    acquisitionPriority: ["https", "ssh", "snmp"],
    credentialHint: "Account ESXi locale o AD; API vSphere per inventario completo; SNMP limitato su host.",
    notes: "vCenter centralizza: inventario ‘vero’ spesso da API vCenter, non solo host singolo.",
  },
  vmware_vcenter: {
    intent: "VMware vCenter Server: cluster, host ESXi, VM, datastore e switch distribuiti con una credenziale.",
    acquisitionPriority: ["https"],
    credentialHint: "API REST/vSphere: utente del vCenter di sola lettura; impronta SHA256 se il certificato è autofirmato.",
    notes: "Il lettore apre una sessione sola e legge in fila: il vCenter ha un limite basso di connessioni.",
  },
  macos_notebook: {
    intent: "Notebook Apple (MacBook): hardware, macOS, software via GLPI Agent push.",
    acquisitionPriority: ["ssh"],
    credentialHint: "Inventario software via GLPI Agent; SSH opzionale per gestione remota.",
    notes: "Preferire push GLPI Agent. SSH richiede Remote Login abilitato sul Mac.",
  },
  macos_desktop: {
    intent: "Desktop Apple (iMac, Mac mini, Mac Studio): inventario via GLPI Agent.",
    acquisitionPriority: ["ssh"],
    credentialHint: "GLPI Agent per applicazioni, licenze e runtime.",
    notes: "Non usare profili SNMP generici (UPS/IoT) su postazioni Mac.",
  },
  macos_server: {
    intent: "Postazione/server macOS amministrata.",
    acquisitionPriority: ["ssh"],
    credentialHint: "GLPI Agent + SSH amministrativo.",
    notes: "Per fleet MDM valutare integrazioni esterne oltre all'agent.",
  },
  generic_ups: {
    intent: "UPS/PDU intelligenti: stato batteria, carico, eventi, autonomia.",
    acquisitionPriority: ["snmp", "https"],
    credentialHint: "SNMP (MIB UPS standard/IETF o vendor); interfaccia web se presente.",
    notes: "Marche diverse (APC, Eaton, …) con OID diversi: profilo generico = adattatori per MIB.",
  },
  generic_voip: {
    intent: "Telefono VoIP generico (SIP): account, codec, rete.",
    acquisitionPriority: ["https", "snmp"],
    credentialHint: "HTTP/HTTPS device; SNMP se esposto.",
    notes: "Provisioning da PBX centralizzato: inventario distribuito vs centralizzato va esplicitato.",
  },
  generic_cam: {
    intent: "Telecamera IP: stream, motion, firmware, rete.",
    acquisitionPriority: ["https", "snmp"],
    credentialHint: "Credenziale ONVIF o web; SNMP raro.",
    notes: "ONVIF per profilo device; attenzione a firmware obsoleti e credenziali default.",
  },
  generic_stampante: {
    intent: "Stampante non-HP: contatori, supply, errori (Jetdirect‑like).",
    acquisitionPriority: ["snmp", "https"],
    credentialHint: "SNMP Printer MIB; pagina web.",
    notes: "Vendor diversi (Kyocera, Epson, Brother) con OID specifici oltre allo standard minimo.",
  },
  generic_iot: {
    intent: "Dispositivo IoT/sensore/PLC leggero: telemetry, stato, firmware.",
    acquisitionPriority: ["https", "snmp", "ssh"],
    credentialHint: "Molto variabile: MQTT/API REST custom, SNMP minimale, SSH su gateway.",
    notes: "Profilo catch‑all: spesso serve integrazione dedicata per protocollo verticale.",
  },
  generic_switch: {
    intent: "Switch di una marca senza piattaforma propria (Zyxel, Netgear, D-Link…): porte, VLAN, MAC, LLDP dalle MIB standard.",
    acquisitionPriority: ["snmp"],
    credentialHint: "SNMP v2c o v3 in sola lettura.",
    notes: "Nessun comando SSH: legge IF-MIB, BRIDGE-MIB, Q-BRIDGE-MIB e LLDP-MIB. PoE solo se la POWER-ETHERNET-MIB risponde.",
  },
};

/** Per inventario: chiavi JSON / sezioni UI consigliate (estendibile). */
export const PRODUCT_PROFILE_INVENTORY_HINTS: Record<
  ProductProfileId,
  { summary: string; specificFields: string[] }
> = {
  mikrotik_router: {
    summary: "Interfacce, route, firewall, NAT, VPN, DHCP, queue",
    specificFields: ["interfaces", "routes", "firewall", "dhcp", "ip_pool", "vpn"],
  },
  mikrotik_switch: { summary: "Bridge, VLAN, MAC, STP", specificFields: ["bridge", "vlan", "mac_table", "stp"] },
  mikrotik_other: { summary: "Identità, risorse, servizi", specificFields: ["system", "resource", "services"] },
  ubiquiti_switch_base: { summary: "Porte, stato link, VLAN base", specificFields: ["ports", "vlan", "link_status"] },
  ubiquiti_switch_managed: {
    summary: "Porte, VLAN, STP, LLDP, PoE, statistiche",
    specificFields: ["ports", "vlan", "stp", "lldp", "poe", "counters"],
  },
  ubiquiti_access_point: {
    summary: "Radio 2.4/5/6 GHz, SSID, client, canale, potenza",
    specificFields: ["wifi", "ssid", "clients", "channel", "tx_power"],
  },
  ubiquiti_router: {
    summary: "Interfacce, route, NAT, firewall, DHCP relay, ARP",
    specificFields: ["interfaces", "routes", "nat", "firewall", "dhcp", "arp"],
  },
  ubiquiti_other: { summary: "Sistema, servizi, ruolo", specificFields: ["system", "services", "role"] },
  windows_server: {
    summary: "Ruoli, servizi, patch, hardware, disco, rete, AD (se DC)",
    specificFields: ["roles", "services", "updates", "hardware", "disks", "network", "ad"],
  },
  windows_client: {
    summary: "Software, patch, rete, utenti, antivirus",
    specificFields: ["software", "updates", "network", "users", "av"],
  },
  linux_server: {
    summary: "Pacchetti, systemd, rete, storage, container",
    specificFields: ["packages", "services", "network", "storage", "containers"],
  },
  linux_client: { summary: "Servizi, rete, ultimo accesso", specificFields: ["services", "network", "sessions"] },
  proxmox_ve: {
    summary: "Nodi, VM/CT, storage, rete virtuale, backup",
    specificFields: ["nodes", "vms", "storage", "network", "backups", "cluster"],
  },
  proxmox_pbs: { summary: "Datastore, gruppi backup, catalogo, schedulazione", specificFields: ["datastores", "groups", "jobs", "catalog"] },
  synology_storage: {
    summary: "Volumi, shared folder, iSCSI, snapshot, DSM, utenti",
    specificFields: ["volumes", "shares", "iscsi", "snapshots", "dsm", "users"],
  },
  qnap_storage: {
    summary: "Volumi, cartelle, app, snapshot, rete",
    specificFields: ["volumes", "shares", "apps", "snapshots", "network"],
  },
  qnap_switch: { summary: "Porte, VLAN, mirroring, PoE", specificFields: ["ports", "vlan", "mirror", "poe"] },
  qnap_router: { summary: "Interfacce, NAT, VPN, Wi‑Fi", specificFields: ["interfaces", "nat", "vpn", "wifi"] },
  hp_switch_procurve: {
    summary: "Porte, VLAN, MAC, LLDP, trunks, PoE",
    specificFields: ["ports", "vlan", "mac", "lldp", "trunks", "poe"],
  },
  hp_switch_comware: { summary: "Porte, VLAN, IRF, routing statico", specificFields: ["ports", "vlan", "irf", "routing"] },
  hp_switch_arubaos: {
    summary: "Porte, policy, VSX/VSF, EVPN (se presente)",
    specificFields: ["ports", "policy", "stacking", "evpn"],
  },
  hp_server_ilo: {
    summary: "Modello seriale, sensori, log IML, power, firmware iLO",
    specificFields: ["hardware", "sensors", "events", "power", "firmware_ilo"],
  },
  hp_stampante: { summary: "Contatori pagine, toner, vassoio, errori", specificFields: ["counters", "supplies", "alerts"] },
  omada_switch: { summary: "VLAN, PoE, profili, statistiche", specificFields: ["ports", "vlan", "poe", "profiles"] },
  omada_access_point: { summary: "SSID, radio, client, WLAN group", specificFields: ["ssid", "radio", "clients", "wlan"] },
  omada_other: { summary: "Siti, WLAN, controller, adoption", specificFields: ["sites", "wlan", "controller", "devices"] },
  stormshield_firewall: {
    summary: "Policy, oggetti, VPN, HA, log filtrati",
    specificFields: ["rules", "objects", "vpn", "ha", "logs"],
  },
  fortinet_firewall: { summary: "Policy, VPN, SD-WAN, HA, interfacce", specificFields: ["rules", "vpn", "sdwan", "ha", "interfaces"] },
  paloalto_firewall: { summary: "Policy, zone, VPN, HA, interfacce", specificFields: ["rules", "zones", "vpn", "ha", "interfaces"] },
  checkpoint_firewall: { summary: "Sistema, cluster, interfacce, VPN", specificFields: ["system", "cluster", "interfaces", "vpn"] },
  watchguard_firewall: { summary: "Policy, VPN, interfacce, HA", specificFields: ["rules", "vpn", "interfaces", "ha"] },
  sonicwall_firewall: { summary: "Policy, VPN, zone, interfacce, HA", specificFields: ["rules", "vpn", "zones", "interfaces", "ha"] },
  cisco_switch: {
    summary: "Porte, VLAN, STP, EtherChannel, MAC, PoE",
    specificFields: ["ports", "vlan", "stp", "port_channel", "mac", "poe"],
  },
  cisco_router: {
    summary: "Interfacce, routing, VPN, ACL, QoS",
    specificFields: ["interfaces", "routing", "vpn", "acl", "qos"],
  },
  cisco_telefono: { summary: "Linee SIP/SCCP, registrazione, firmware", specificFields: ["lines", "registration", "firmware"] },
  vmware_vsphere: {
    summary: "Host, VM, datastore, vSwitch/portgroup, risorse",
    specificFields: ["hosts", "vms", "datastores", "networking", "resources"],
  },
  vmware_vcenter: {
    summary: "Cluster, host ESXi, VM, datastore, switch distribuiti",
    specificFields: ["hosts", "vms", "datastores", "networking", "resources"],
  },
  macos_notebook: {
    summary: "Hardware Apple, macOS, software e licenze (GLPI Agent)",
    specificFields: ["hardware", "os", "software", "licenses", "runtime"],
  },
  macos_desktop: {
    summary: "Desktop Mac, macOS, applicazioni installate",
    specificFields: ["hardware", "os", "software", "licenses"],
  },
  macos_server: {
    summary: "macOS gestito, inventario via agent",
    specificFields: ["hardware", "os", "software", "services"],
  },
  generic_ups: { summary: "Stato UPS, batteria, carico, eventi, test autonomia", specificFields: ["status", "battery", "load", "events", "runtime"] },
  generic_voip: { summary: "Registrazione SIP, account, codec, NAT", specificFields: ["sip", "accounts", "codec", "nat"] },
  generic_cam: { summary: "Risoluzione, stream, motion, firmware, rete", specificFields: ["stream", "motion", "firmware", "network"] },
  generic_stampante: { summary: "Contatori, supply, modello, errori", specificFields: ["counters", "supplies", "alerts"] },
  generic_iot: { summary: "Telemetry, stato, firmware, connettività", specificFields: ["telemetry", "state", "firmware", "connectivity"] },
  generic_switch: { summary: "Porte, VLAN, MAC, LLDP", specificFields: ["ports", "vlan", "mac", "lldp"] },
};

/** Restituisce metadati operativi per un profilo (o null se sconosciuto). */
export function getProductProfileKnowledge(profile: string | null | undefined): ProductProfileMeta | null {
  if (!profile) return null;
  return PRODUCT_PROFILE_KNOWLEDGE[profile as ProductProfileId] ?? null;
}

/** Inventario richiede credenziale nominata (non opzionale per scan gestiti). */
export function productProfileRequiresNamedCredential(profile: ProductProfileId): boolean {
  return true;
}

export function inferProductProfileFromLegacy(
  vendor: NetworkDevice["vendor"],
  deviceType: NetworkDevice["device_type"],
  vendorSubtype: NetworkDevice["vendor_subtype"],
  scanTarget: NetworkDevice["scan_target"]
): ProductProfileId | null {
  if (vendor === "mikrotik") {
    return deviceType === "router" ? "mikrotik_router" : "mikrotik_switch";
  }
  if (vendor === "hp") {
    if (vendorSubtype === "procurve") return "hp_switch_procurve";
    if (vendorSubtype === "comware") return "hp_switch_comware";
    return "hp_switch_arubaos";
  }
  /** QNAP: router/switch/storage (slug DB vendor `qnap`). */
  if (vendor === "qnap") {
    if (deviceType === "router") return "qnap_router";
    if (deviceType === "switch") return "qnap_switch";
    return "qnap_storage";
  }
  if (vendor === "proxmox") {
    if (scanTarget === "proxmox" || deviceType === "hypervisor") return "proxmox_ve";
    return "proxmox_pbs";
  }
  if (vendor === "vmware") return "vmware_vsphere";
  return getDefaultProductProfileForVendor(vendor);
}

/**
 * Classificazioni con cui ogni profilo ha senso. Un profilo assente (`*_other`) non
 * è mai proposto come variante: «Altro» non dice nulla in più della classificazione.
 */
const CLASSIFICAZIONI_DEL_PROFILO: Partial<Record<ProductProfileId, readonly string[]>> = {
  mikrotik_router: ["router"],
  mikrotik_switch: ["switch"],
  ubiquiti_router: ["router", "firewall"],
  ubiquiti_switch_base: ["switch"],
  ubiquiti_switch_managed: ["switch"],
  ubiquiti_access_point: ["access_point"],
  windows_server: ["server", "hypervisor", "vm"],
  windows_client: ["workstation", "notebook", "tablet"],
  linux_server: ["server", "hypervisor", "vm"],
  linux_client: ["workstation", "notebook", "tablet"],
  proxmox_ve: ["server", "hypervisor"],
  proxmox_pbs: ["server", "hypervisor"],
  synology_storage: ["nas"],
  qnap_storage: ["nas"],
  qnap_switch: ["switch"],
  qnap_router: ["router"],
  hp_switch_procurve: ["switch"],
  hp_switch_comware: ["switch"],
  hp_switch_arubaos: ["switch"],
  hp_server_ilo: ["server"],
  hp_stampante: ["stampante", "multifunzione", "scanner"],
  omada_switch: ["switch"],
  omada_access_point: ["access_point"],
  stormshield_firewall: ["firewall"],
  fortinet_firewall: ["firewall"],
  paloalto_firewall: ["firewall"],
  checkpoint_firewall: ["firewall"],
  watchguard_firewall: ["firewall"],
  sonicwall_firewall: ["firewall"],
  cisco_switch: ["switch"],
  cisco_router: ["router"],
  cisco_telefono: ["voip"],
  vmware_vsphere: ["hypervisor", "server"],
  vmware_vcenter: ["hypervisor", "server"],
  macos_notebook: ["notebook"],
  macos_desktop: ["workstation"],
  macos_server: ["server"],
  generic_ups: ["ups"],
  generic_voip: ["voip"],
  generic_cam: ["telecamera"],
  generic_stampante: ["stampante", "multifunzione", "scanner"],
  generic_iot: ["iot", "sensore", "domotica"],
  generic_switch: ["switch"],
};

/**
 * Varianti da chiedere all'utente (finestra «Rendi apparato», 21/10): i profili della
 * piattaforma compatibili con la classificazione, nell'ordine del catalogo. Con zero o
 * una sola il campo «Variante» non si mostra (MikroTik switch → una sola); con più di una
 * serve la scelta (HPE switch → ProCurve · Comware · ArubaOS; Proxmox server → VE · PBS).
 */
export function variantiPer(vendor: string, classificazione: string): ProductProfileId[] {
  const classe = canonicalizza(classificazione).classificazione;
  if (!classe) return [];
  const profili = (PRODUCT_PROFILES_BY_VENDOR as Record<string, readonly ProductProfileId[]>)[vendor] ?? [];
  return profili.filter((p) => CLASSIFICAZIONI_DEL_PROFILO[p]?.includes(classe));
}
