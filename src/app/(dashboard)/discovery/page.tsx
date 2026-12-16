"use client";
import { nomeGenerico } from "@/lib/hosts/nomi-generici";
import { notaSistema, testoSistema } from "@/lib/agenti/sistema";
import { EsportaElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { parseDbDate } from "@/lib/db-date";

import { Fragment, useEffect, useState, useCallback, useMemo, useRef, type ReactElement, type ReactNode } from "react";
import { librenmsDevicePath } from "@/lib/integrations/public-url";
import Link from "@/components/link";
import { useEAdmin } from "@/hooks/use-e-admin";
import { colonneDellaVista, contaPreset, etichettaPreset, GLOSSARIO, prendePreset, VISTE, type Vista } from "@/lib/discovery/viste-filtri";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
  DialogScrollableArea, DialogTitle, DIALOG_PANEL_WIDE_CLASS,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuSeparator, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  aggiungiFiltroValore, colonnaFiltrabile, passaFiltriValore, passaFiltroAcquisizione,
  togliFiltroValore, valoreLeggibile, type FiltroAcquisizione, type FiltroValore,
} from "@/lib/discovery/filtri-valore";
import { StatusBadge } from "@/components/shared/status-badge";
import { FingerprintConfidenceBadge } from "@/components/shared/fingerprint-confidence-badge";
import { ProtocolBadges } from "@/components/shared/protocol-badges";
import { LinkIpsDialog } from "@/components/devices/link-ips-dialog";
import { RendiApparatoDialog } from "@/components/devices/rendi-apparato-dialog";
import { FinestraScansioneAutomatica } from "@/components/jobs/finestra-scansione-automatica";
import { SeparaDialog } from "@/components/topology/unioni/separa-dialog";
import { UnisciDialog } from "@/components/topology/unioni/unisci-dialog";
import { InlineEditCell } from "@/components/shared/inline-edit-cell";
import { vociDAccesso } from "@/lib/credential-protocol-map";
import { etichettaTipo, normalizzaTipo } from "@/lib/credentials/tipi";
import { CreateFingerprintRuleDialog } from "@/components/shared/create-fingerprint-rule-dialog";
import { SortableTableHead } from "@/components/shared/sortable-table-head";
import { Pagination } from "@/components/shared/pagination";
import { useClientTableSort } from "@/hooks/use-table-sort";
import {
  DEVICE_CLASSIFICATIONS_ORDERED, getClassificationLabel, sortClassificationsByDisplayLabel,
  DEVICE_CATEGORY_GROUP_LABELS, DEVICE_CATEGORY_GROUP_ORDER, getDeviceCategoryGroup,
} from "@/lib/device-classifications";
import { figliePresenti, passaFiltroCategoria, PREFISSO_GRUPPO } from "@/lib/classification/scelta-categoria";
import { passaFiltroSistema, SISTEMA_IGNOTO, SISTEMI } from "@/lib/classification/sistema";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { etichettaFunzione } from "@/lib/classification/funzioni";
import { passaFiltroProduttore, produttoriTrovati, PRODUTTORE_IGNOTO } from "@/lib/classification/produttore";
import { FORMA_IGNOTA, FORME, passaFiltroForma } from "@/lib/classification/forma";
import { gruppiFunzioni } from "@/lib/classification/funzioni";
import { parseDetectedDeviceFromDetectionJson } from "@/lib/device-fingerprint-classification";
import {
  Search, RefreshCw, Columns3, ExternalLink,
  Pencil, X, Loader2, Save, PlusCircle, Sparkles, Activity, PackagePlus, Server,
  Wrench, Package, Boxes, Router as RouterIcon, Cable, Shield, ShieldAlert, HardDrive, Monitor,
  Terminal as TerminalIcon, Globe,
  Phone, Printer, Camera, Cpu, Database, Smartphone, Link2,
  Lock, KeyRound, Trash2, ShieldCheck, MoreVertical, Wifi, UserCheck,
  BatteryCharging, Network, ArrowUp, ArrowDown, Merge, Split, Filter, EyeOff, Copy,
  Check,
} from "lucide-react";

/**
 * Preset rapidi per filtrare per macro-categoria di device.
 * - "group:<key>" copre più classificazioni (Server raggruppa i server).
 * - I singoletti (router/switch/firewall/hypervisor) usano direttamente la classificazione,
 *   così la chip e l'opzione del dropdown classFilter restano allineate.
 */
/** v0.2.628: preset chip ora serializzabili (icon è una stringa, mappata a
 *  componente lucide a render time). I tipi sono in `./preset-types` per
 *  poter essere importati anche dal dialog di gestione. */
const ICON_MAP: Record<IconName, typeof Server> = {
  Server, Monitor, HardDrive, RouterIcon, Cable, Wifi, Shield, Network,
  BatteryCharging, Phone, Printer, Camera, Cpu, Smartphone, Database, Link2,
  Boxes, Activity, Package,
};

const DEFAULT_CLASS_PRESETS: ClassPreset[] = [
  { filter: "group:server",   label: "Server",     iconName: "Server",    match: ["server"], builtin: true },
  { filter: "group:client",   label: "Client",     iconName: "Monitor",   match: ["workstation", "notebook"], builtin: true },
  { filter: "hypervisor",     label: "Hypervisor", iconName: "HardDrive", match: ["hypervisor"], builtin: true },
  { filter: "router",         label: "Router",     iconName: "RouterIcon",match: ["router"], builtin: true },
  { filter: "switch",         label: "Switch",     iconName: "Cable",     match: ["switch"], builtin: true },
  { filter: "access_point",   label: "AP",         iconName: "Wifi",      match: ["access_point"], builtin: true },
  { filter: "firewall",       label: "Firewall",   iconName: "Shield",    match: ["firewall"], builtin: true },
  { filter: "group:net",      label: "NET",        iconName: "Network",   match: ["bridge", "repeater", "modem", "load_balancer", "vpn_gateway", "proxy", "rete_ot", "network_controller"], builtin: true },
  { filter: "ups",            label: "UPS",        iconName: "BatteryCharging", match: ["ups"], builtin: true },
  { filter: "group:tel",      label: "TEL",        iconName: "Phone",     match: ["voip"], builtin: true },
  { filter: "group:print",    label: "PRINT",      iconName: "Printer",   match: ["stampante", "scanner", "multifunzione"], builtin: true },
  { filter: "group:cam",      label: "CAM",        iconName: "Camera",    match: ["telecamera"], builtin: true },
  { filter: "group:iot",      label: "IOT",        iconName: "Cpu",       match: ["iot", "domotica", "smart_tv", "console", "sensore", "plc", "hmi"], builtin: true },
  { filter: "group:mobile",   label: "MOBILE",     iconName: "Smartphone",match: ["tablet", "smartphone"], builtin: true },
  { filter: "group:storage",  label: "STORAGE",    iconName: "Database",  match: ["nas"], builtin: true },
  { filter: "group:multihomed", label: "MH",       iconName: "Link2",     match: [] /* speciale: h.multihomed != null */, builtin: true },
  { filter: "group:other",    label: "ALTRO",      iconName: "Boxes",     match: [] /* catchall */, builtin: true },
];
import { toast } from "sonner";
import type { Host, LibreNMSHostMap, DeviceFingerprintSnapshot } from "@/types";
import { WazuhHostBadge, type WazuhHostStatus } from "@/components/integrations/wazuh-host-badge";
import { InstallAgentsDialog } from "@/components/patch/install-agents-dialog";
import { SshTerminalDialog } from "@/components/ssh-terminal/ssh-terminal-dialog";
import { MeshCentralHostBadge } from "@/components/integrations/meshcentral-host-badge";
import { porteAperte } from "@/lib/integrations/meshcentral/senza-agente-porte";
import type { ClassPreset, IconName } from "./preset-types";
import { BadgeAMano, BadgeSenzaProva } from "@/components/devices/credenziali-assegnate";
import { CategoriaInRiga } from "@/components/networks/categoria-in-riga";
import { hostGestitoSenzaProva } from "@/lib/devices/credenziali-assegnate";
import { PresetsDialog } from "@/components/devices/presets-dialog";
import type { InfoClusterDiscovery } from "@/lib/devices/cluster-discovery";
import { useUrlPerBrowser } from "@/components/shared/url-per-browser";
import { altriIpCsv, contatoriDiscovery, vistaRigaConCriteri } from "./filtro-cluster";
import { BadgeAltriIp } from "./cluster-ip";
import { AggiuntaLibrenmsBlocco } from "@/components/discovery/aggiunta-librenms-blocco";
import { CassettoHost } from "@/components/hosts/cassetto-host";
import { CellaUtenteAbituale, FinestraUtenteAbituale, testoUtenteAbituale, type BersaglioUtenteAbituale } from "@/components/discovery/utente-abituale";
import type { UtenteAbituale } from "@/lib/assegnatari/abituale";

const SORTED_CLASSIFICATIONS = sortClassificationsByDisplayLabel(DEVICE_CLASSIFICATIONS_ORDERED);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type EnrichedHost = Host & {
  network_name: string;
  network_cidr: string;
  vlan_id: number | null;
  location: string;
  device_id?: number;
  device_name?: string;
  device_vendor?: string;
  device_type?: string;
  /** Inventario letto dall'apparato (query o scansione Proxmox riuscita). */
  device_acquired?: boolean;
  device_acquired_at?: string | null;
  switch_port?: string;
  switch_device_name?: string;
  ad_dns_host_name?: string | null;
  /** Utente abituale della postazione (calcolato dagli accessi o scelto a mano), o null. */
  utente_abituale?: UtenteAbituale | null;
  validated_protocols?: string[];
  /** Cluster fisico accorpato (null = host solo o cluster ambiguo): chi è il principale e gli altri IP. */
  cluster?: InfoClusterDiscovery | null;
  /** 1 = classificazione scelta a mano (la scansione non la cambia). */
  classification_manual?: number;
  multihomed?: {
    group_id: string;
    match_type: string;
    /** Questo host è il primary del gruppo: riceve gli scan costosi (SNMP/test cred/software). */
    is_primary: boolean;
    /** Primary del gruppo (può coincidere con questo host se is_primary). */
    primary_host_id: number | null;
    primary_ip: string | null;
    peers: Array<{ ip: string; network_name: string; host_id: number; is_primary: boolean }>;
  } | null;
  vuln?: {
    max_severity: "Critical" | "High" | "Medium" | "Low";
    critical: number;
    high: number;
    medium: number;
    total: number;
  } | null;
  /** Stato di evoluzione: linkato a `inventory_assets` (NIS2, lifecycle, finanziari). */
  asset_id?: number;
  asset_tag?: string;
  asset_categoria?: string;
  /** Ultimo scan software con esito ok (se presente). */
  last_software_scan_id?: number;
  last_software_scan_apps?: number;
  last_software_scan_at?: string;
};

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

interface ColumnDef {
  id: string;
  label: string;
  defaultVisible: boolean;
  /** Group for the column picker */
  group: "base" | "rete" | "rilevamento" | "dettaglio";
}

// Ordine richiesto: dopo le colonne hardcoded (Checkbox in pos 1, Azioni-kebab in pos 2)
// le 19 colonne dati visibili di default seguono la sequenza concordata.
// Nota: `device_name` e `librenms_id` non sono più colonne a sé — confluiscono nelle
// icone cliccabili della cella "Profilo".
/** Le colonne del PDF di «Esporta»: quelle che stanno in una pagina A4 orizzontale. Il CSV le porta tutte. */
const COLONNE_PDF_APPARATI = ["ip", "hostname", "status", "device_manufacturer", "classification", "os_info", "mac", "network_name", "utente_abituale", "vuln_counts", "last_seen"];

const COLUMNS: ColumnDef[] = [
  // 3-21 — visibili di default, nell'ordine richiesto
  { id: "profilo",             label: "Profilo",         defaultVisible: true,  group: "base" },
  { id: "ip",                  label: "IP",              defaultVisible: true,  group: "base" },
  { id: "hostname",            label: "Nome",            defaultVisible: true,  group: "base" },
  { id: "status",              label: "Stato",           defaultVisible: true,  group: "base" },
  { id: "device_manufacturer", label: "Produttore",      defaultVisible: true,  group: "base" },
  { id: "classification",      label: "Classificazione", defaultVisible: true,  group: "base" },
  { id: "validated_creds",     label: "Cred",            defaultVisible: true,  group: "base" },
  { id: "known_host",          label: "Manuale",         defaultVisible: true,  group: "base" },
  { id: "ip_assignment",       label: "DHCP",            defaultVisible: true,  group: "base" },
  { id: "in_ad",               label: "AD",              defaultVisible: true,  group: "rete" },
  { id: "utente_abituale",     label: "Utente abituale", defaultVisible: true,  group: "rete" },
  { id: "vuln_max_severity",   label: "CVE",             defaultVisible: true,  group: "rilevamento" },
  { id: "vuln_counts",         label: "CVE C/H/M",       defaultVisible: true,  group: "rilevamento" },
  { id: "fp_confidence",       label: "Conf",            defaultVisible: true,  group: "base" },
  { id: "mac",                 label: "MAC",             defaultVisible: true,  group: "base" },
  { id: "network_name",        label: "Subnet",          defaultVisible: true,  group: "rete" },
  { id: "serial_number",       label: "Seriale",         defaultVisible: true,  group: "dettaglio" },
  { id: "open_ports_tcp",      label: "Porte TCP",       defaultVisible: true,  group: "rilevamento" },
  { id: "open_ports_udp",      label: "Porte UDP",       defaultVisible: true,  group: "rilevamento" },
  { id: "last_seen",           label: "Ultimo visto",    defaultVisible: true,  group: "base" },
  /* Riccardo, 05/11/2026: vedere il lavoro dei profili dalla tabella, senza aprire
   * la scheda. Visibile di serie e in fondo alle 19 di prima, che restano nell'ordine
   * concordato; da «Gestisci colonne» si sposta dove si vuole. */
  { id: "da_rivedere",         label: "Da rivedere",     defaultVisible: true,  group: "rilevamento" },

  // Extra disponibili nel column picker, nascoste di default
  { id: "vendor",          label: "Vendor",          defaultVisible: false, group: "base" },
  { id: "notes",           label: "Note",            defaultVisible: false, group: "base" },
  { id: "first_seen",      label: "Primo visto",     defaultVisible: false, group: "base" },
  { id: "vlan_id",         label: "VLAN",            defaultVisible: false, group: "rete" },
  { id: "location",        label: "Sede",            defaultVisible: false, group: "rete" },
  { id: "switch_port",     label: "Porta switch",    defaultVisible: false, group: "rete" },
  { id: "ad_dns",          label: "AD DNS",          defaultVisible: false, group: "rete" },
  { id: "multihomed",      label: "MH",              defaultVisible: false, group: "rete" },
  { id: "detected",        label: "Rilevato",        defaultVisible: false, group: "rilevamento" },
  /* Visibile di serie dal 05/11: l'OS letto da nmap/SNMP c'era in archivio e non si
   * vedeva da nessuna parte (Riccardo). Chi ha già salvato le sue colonne non la vede
   * comparire: le preferenze salvate vincono, si aggiunge da «Gestisci colonne». */
  { id: "os_info",         label: "OS",              defaultVisible: true,  group: "rilevamento" },
  { id: "open_ports",      label: "Porte aperte",    defaultVisible: false, group: "rilevamento" },
  { id: "response_time",   label: "RTT (ms)",        defaultVisible: false, group: "rilevamento" },
  { id: "model",           label: "Modello",         defaultVisible: false, group: "dettaglio" },
  { id: "firmware",        label: "Firmware",        defaultVisible: false, group: "dettaglio" },
  { id: "asset_tag",       label: "Asset tag",       defaultVisible: false, group: "dettaglio" },
  { id: "software_scan",   label: "App scansionate", defaultVisible: false, group: "dettaglio" },
  { id: "acquisizione",    label: "Dati acquisiti",  defaultVisible: false, group: "dettaglio" },

  // Nota: la colonna "Azioni" è hardcoded fuori da COLUMNS (vedi TableHead /
  // TableCell dedicati nel render della tabella) perché è sempre visibile e
  // non sortable. Resa come menu kebab (tre puntini) per ospitare l'elenco
  // crescente di azioni per riga (Tier 1, integrazione LibreNMS, Wazuh, ecc.).
];

/** Nomi leggibili dei campi che un profilo puo' aver scritto (colonna «Da rivedere»). */
const ETICHETTE_DA_RIVEDERE: Record<string, string> = {
  hostname: "nome",
  os_info: "sistema operativo",
  model: "modello",
  serial_number: "seriale",
  firmware: "firmware",
  device_manufacturer: "produttore",
};

const GROUP_LABELS: Record<string, string> = {
  base: "Base",
  rete: "Rete",
  rilevamento: "Rilevamento",
  dettaglio: "Dettaglio hardware",
};

const STORAGE_KEY = "discovery-columns";
const PAGE_SIZE_KEY = "discovery-page-size";
const PAGE_SIZE_OPTIONS = [15, 50, 100, 500];
const DEFAULT_PAGE_SIZE = 50;

function loadPageSize(): number {
  if (typeof window === "undefined") return DEFAULT_PAGE_SIZE;
  const raw = Number(window.localStorage.getItem(PAGE_SIZE_KEY));
  return PAGE_SIZE_OPTIONS.includes(raw) ? raw : DEFAULT_PAGE_SIZE;
}

// Colonne che devono essere sempre visibili indipendentemente dal localStorage.
// Profilo è il pivot della UI (ospita le icone di promozione e i link verso
// device / NIS2 / LibreNMS / Wazuh): non deve mai sparire.
const ALWAYS_VISIBLE = new Set(["profilo"]);

/** v0.2.623: ordine + visibilità colonne come array (l'ordine è significativo).
 *  Una colonna che non appare nell'array = nascosta. Backward compat: vecchio
 *  formato era già array, semplicemente l'ordine era casuale (Set iteration).
 *  ALWAYS_VISIBLE viene aggiunto in cima se assente. */
function defaultOrder(): string[] {
  return [...new Set(["profilo", ...COLUMNS.filter((c) => c.defaultVisible).map((c) => c.id)])];
}

function loadColumnOrder(): string[] {
  if (typeof window === "undefined") return defaultOrder();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as string[];
      if (Array.isArray(arr) && arr.length > 0) {
        const cleaned = arr.filter((id, i, a) => COLUMNS.some((c) => c.id === id) && a.indexOf(id) === i);
        // Garantisce ALWAYS_VISIBLE (profilo) presente — se assente, in testa
        for (const id of ALWAYS_VISIBLE) if (!cleaned.includes(id)) cleaned.unshift(id);
        return cleaned;
      }
    }
  } catch { /* ignore */ }
  return defaultOrder();
}

/** Persiste sia localStorage (load istantaneo) sia server-side per cross-device. */
function saveColumnOrder(order: string[]) {
  const value = JSON.stringify(order);
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* ignore */ }
  try {
    void fetch("/api/user/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "discovery-columns", value }),
      cache: "no-store",
    });
  } catch { /* ignore */ }
}

/** Carica preferenza dal server. Ritorna null se assente o non valida. */
async function fetchServerColumnOrder(): Promise<string[] | null> {
  try {
    const r = await fetch("/api/user/preferences?key=discovery-columns", { cache: "no-store" });
    if (!r.ok) return null;
    const data = await r.json() as { value: string | null };
    if (!data.value) return null;
    const arr = JSON.parse(data.value) as string[];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const cleaned = arr.filter((id, i, a) => COLUMNS.some((c) => c.id === id) && a.indexOf(id) === i);
    for (const id of ALWAYS_VISIBLE) if (!cleaned.includes(id)) cleaned.unshift(id);
    return cleaned;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function displayName(h: EnrichedHost): string {
  // La riga viva di un apparato che ha cambiato IP può non avere nome: vale quello delle sue altre righe (23/11/2026).
  // «Mac» e «iPhone» sono di tutti: se un'altra riga dello stesso apparato ha un nome che distingue, vale quello.
  if (!h.custom_name && nomeGenerico(h.hostname) && h.cluster?.nome) return h.cluster.nome;
  return h.custom_name || h.hostname || h.dns_reverse || h.ad_dns_host_name || h.cluster?.nome || "";
}

function formatDate(d: string | null): string {
  if (!d) return "—";
  return parseDbDate(d).toLocaleString("it-IT", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function parsePorts(json: string | null): string {
  if (!json) return "";
  try {
    const arr = JSON.parse(json) as Array<{ port: number; protocol?: string }>;
    if (!Array.isArray(arr)) return "";
    return arr.slice(0, 12).map((p) => p.protocol === "udp" ? `${p.port}/u` : String(p.port)).join(", ")
      + (arr.length > 12 ? ` +${arr.length - 12}` : "");
  } catch { return ""; }
}

/** Lista completa porte separate per protocollo (no troncamento). Usata in CSV/export
 *  e per le colonne dedicate "Porte TCP" / "Porte UDP". */
function parsePortsByProtocol(json: string | null, protocol: "tcp" | "udp"): string {
  if (!json) return "";
  try {
    const arr = JSON.parse(json) as Array<{ port: number; protocol?: string }>;
    if (!Array.isArray(arr)) return "";
    return arr
      .filter((p) => (p.protocol ?? "tcp") === protocol)
      .map((p) => String(p.port))
      .join(", ");
  } catch { return ""; }
}

function getFpConfidence(h: EnrichedHost): number {
  const raw = (h as unknown as { detection_json?: string | null }).detection_json;
  if (!raw) return 0;
  try {
    const snap = JSON.parse(raw) as { final_confidence?: number; final_device?: string };
    return snap.final_confidence ?? 0;
  } catch { return 0; }
}

function getFpDevice(h: EnrichedHost): string | null {
  const raw = (h as unknown as { detection_json?: string | null }).detection_json;
  if (!raw) return null;
  try {
    const snap = JSON.parse(raw) as { final_device?: string };
    return snap.final_device ?? null;
  } catch { return null; }
}

/** Produttore effettivo: device_manufacturer se presente, altrimenti MAC vendor come fallback */
function getManufacturer(h: EnrichedHost): { text: string; fromVendor: boolean } {
  if (h.device_manufacturer) return { text: h.device_manufacturer, fromVendor: false };
  if (h.vendor) return { text: h.vendor, fromVendor: true };
  return { text: "", fromVendor: false };
}

// ---------------------------------------------------------------------------
// Bulk edit form types
// ---------------------------------------------------------------------------

interface BulkField<T> {
  enabled: boolean;
  value: T;
}

interface DiscoveryBulkForm {
  // Campi su `hosts` (sempre applicabili)
  classification: BulkField<string>;
  device_manufacturer: BulkField<string | null>;
  ip_assignment: BulkField<string>;
  known_host: BulkField<0 | 1>;
  notes: BulkField<string | null>;
  // Credenziale: viene aggiunta in `host_credentials` e propagata a network_devices/bindings
  credential_id: BulkField<number | null>;
  credential_protocol: BulkField<string>;
  credential_port: BulkField<number>;
  // Campi su `network_devices` (applicati solo agli host già promossi a device)
  device_type: BulkField<string>;
  vendor: BulkField<string>;
  scan_target: BulkField<string>;
  // Campi NIS2 su `inventory_assets` (applicati solo agli host con asset linkato)
  asset_categoria_nis2: BulkField<string>;
  asset_criticita_nis2: BulkField<string>;
}

function emptyBulkForm(): DiscoveryBulkForm {
  return {
    classification: { enabled: false, value: "" },
    device_manufacturer: { enabled: false, value: null },
    ip_assignment: { enabled: false, value: "static" },
    known_host: { enabled: false, value: 1 },
    notes: { enabled: false, value: null },
    credential_id: { enabled: false, value: null },
    credential_protocol: { enabled: false, value: "ssh" },
    credential_port: { enabled: false, value: 22 },
    device_type: { enabled: false, value: "" },
    vendor: { enabled: false, value: "" },
    scan_target: { enabled: false, value: "" },
    asset_categoria_nis2: { enabled: false, value: "" },
    asset_criticita_nis2: { enabled: false, value: "" },
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/** Le voci di un menu di riga: le stesse dentro i tre puntini e nel menu del tasto destro. */
interface VoceMenuProps {
  children?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  render?: ReactElement;
  variant?: "default" | "destructive";
}
interface KitMenu {
  Voce: (p: VoceMenuProps) => ReactNode;
  Separatore: () => ReactNode;
}
const KIT_TENDINA: KitMenu = {
  Voce: (p) => <DropdownMenuItem {...p} />,
  Separatore: () => <DropdownMenuSeparator />,
};
const KIT_TASTO_DESTRO: KitMenu = {
  Voce: (p) => <ContextMenuItem {...p} />,
  Separatore: () => <ContextMenuSeparator />,
};

/** Riga e cella su cui si è premuto il tasto destro; `colonna` null = checkbox o azioni. */
interface BersaglioMenu {
  host: EnrichedHost;
  colonna: string | null;
  valore: string;
}

/** Il menu del tasto destro resta quello del browser dove serve scrivere (caselle di testo). */
function nelCampoDiTesto(t: EventTarget | null): boolean {
  return t instanceof Element && t.closest("input, textarea, select, [contenteditable=true]") != null;
}

/** Testo di una cella (CSV, filtri dal tasto destro); «Profilo» lo calcola la pagina. */
function testoCella(h: EnrichedHost, colId: string): string {
  switch (colId) {
    case "ip": return h.ip;
    case "hostname": return displayName(h);
    case "status": return h.status;
    case "mac": return h.mac ?? "";
    case "vendor": return h.vendor ?? "";
    case "classification": return h.classification || "";
    case "known_host": return h.known_host ? "Si" : "No";
    case "ip_assignment": return h.ip_assignment;
    case "notes": return h.notes || "";
    case "network_name": return `${h.network_name} (${h.network_cidr})`;
    case "vlan_id": return h.vlan_id != null ? String(h.vlan_id) : "";
    case "location": return h.location || "";
    case "switch_port": return h.switch_port ?? "";
    case "ad_dns": return h.ad_dns_host_name ?? "";
    case "os_info": return testoSistema(h) ?? "";
    case "open_ports": return parsePorts(h.open_ports);
    case "open_ports_tcp": return parsePortsByProtocol(h.open_ports, "tcp");
    case "open_ports_udp": return parsePortsByProtocol(h.open_ports, "udp");
    case "validated_creds": return (h.validated_protocols ?? []).join(", ");
    case "detected": { const d = parseDetectedDeviceFromDetectionJson(h.detection_json); return d?.label ?? ""; }
    case "multihomed": return h.multihomed ? `${h.multihomed.peers.length + 1} IF` : "";
    case "in_ad": return h.ad_dns_host_name ? "Si" : "No";
    case "utente_abituale": return testoUtenteAbituale(h.utente_abituale);
    case "response_time": return h.last_response_time_ms != null ? String(h.last_response_time_ms) : "";
    case "device_manufacturer": return getManufacturer(h).text;
    case "model": return h.model ?? "";
    case "serial_number": return h.serial_number ?? "";
    case "da_rivedere": return h.campi_da_rivedere ?? "";
    case "firmware": return h.firmware ?? "";
    case "last_seen": return formatDate(h.last_seen);
    case "first_seen": return formatDate(h.first_seen);
    case "fp_confidence": {
      const c = getFpConfidence(h);
      return c > 0 ? `${Math.round(c * 100)}%` : "";
    }
    case "vuln_max_severity": return h.vuln?.max_severity ?? "";
    case "vuln_counts":
      return h.vuln ? `${h.vuln.critical}/${h.vuln.high}` : "";
    case "asset_tag": return h.asset_tag ?? "";
    case "software_scan":
      return h.last_software_scan_apps != null ? String(h.last_software_scan_apps) : "";
    case "acquisizione":
      if (h.device_acquired) return h.device_acquired_at ? formatDate(h.device_acquired_at) : "Sì";
      return h.device_id ? "Mai" : "";
    default: return "";
  }
}

/** Valore del filtro di categoria per le righe senza categoria. */
const SENZA_CATEGORIA = "__senza__";

export default function DiscoveryPage() {
  const [hosts, setHosts] = useState<EnrichedHost[]>([]);
  const [librenmsMap, setLibrenmsMap] = useState<Map<string, LibreNMSHostMap>>(new Map());
  const [wazuhMap, setWazuhMap] = useState<Map<number, WazuhHostStatus | null>>(new Map());
  type MeshPresence = { present: boolean; nodeId?: string; conn?: number; syncedAt?: string } | null;
  const [meshMap, setMeshMap] = useState<Map<number, MeshPresence>>(new Map());
  // RDP/VNC senza agente disponibili su questa appliance (modulo Mesh + flag), dal batch host-status.
  const [senzaAgenteOn, setSenzaAgenteOn] = useState(false);
  /* Colonna «Da rivedere» (05/11): chip per vedere solo le righe che aspettano una
   * conferma, e conferma in blocco sulle selezionate. */
  const [soloDaRivedere, setSoloDaRivedere] = useState(false);
  const [confermaRivisti, setConfermaRivisti] = useState(false);
  const [cassettoId, setCassettoId] = useState<number | null>(null);
  const [credentials, setCredentials] = useState<{ id: number; name: string; credential_type: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  // v0.2.646 audit perf UI3: debounce 250ms sulla search per non rifare il
  // filter+sort su tutto l'array hosts ad ogni keystroke. Il filter è O(N)
  // con JSON.parse in alcuni accessor → su 1000+ host ogni tasto = 100-300ms.
  const [qDebounced, setQDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const [statusFilter, setStatusFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [networkFilter, setNetworkFilter] = useState("");
  const [vulnFilter, setVulnFilter] = useState<"" | "critical_high" | "critical" | "with_findings">("");
  const [sistemaFilter, setSistemaFilter] = useState("");
  const [produttoreFilter, setProduttoreFilter] = useState("");
  const [filtriAperti, setFiltriAperti] = useState(false);
  const produttori = useMemo(() => produttoriTrovati(hosts), [hosts]);
  const [formaFilter, setFormaFilter] = useState("");
  const [funzioneFilter, setFunzioneFilter] = useState("");
  /** Le funzioni degli host, lette a parte (`/api/hosts/funzioni`): host_id → slug delle funzioni. */
  const [funzioniHost, setFunzioniHost] = useState<Record<number, Array<{ funzione: string }>>>({});
  useEffect(() => {
    let vivo = true;
    void fetch("/api/hosts/funzioni", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<number, Array<{ funzione: string }>>) => { if (vivo) setFunzioniHost(d); })
      .catch(() => { /* le funzioni sono un di più: senza, l'elenco resta com'è */ });
    return () => { vivo = false; };
  }, []);
  // Riccardo, 29/10: «solo quelli in cui l'acquisizione dei dati è stata fatta», e i filtri sul
  // valore di una cella dal menu del tasto destro.
  const [acqFilter, setAcqFilter] = useState<FiltroAcquisizione>("");
  const [filtriValore, setFiltriValore] = useState<FiltroValore[]>([]);
  // Un solo menu del tasto destro per tutta la tabella: la cella premuta fissa il bersaglio
  // prima che il ContextMenuTrigger (sul corpo della tabella) chieda di aprire.
  const bersaglioRef = useRef<BersaglioMenu | null>(null);
  const [menuRiga, setMenuRiga] = useState<BersaglioMenu | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(loadPageSize);
  const [columnOrder, setColumnOrder] = useState<string[]>(loadColumnOrder);
  // v0.2.624: column manager in Dialog separato (Base UI Menu non ammette
  // <button> arbitrari come children → errore #31).
  const [columnsDialogOpen, setColumnsDialogOpen] = useState(false);
  // v0.2.628: preset chip personalizzabili dall'utente
  const [presets, setPresets] = useState<ClassPreset[]>(DEFAULT_CLASS_PRESETS);
  const [presetsDialogOpen, setPresetsDialogOpen] = useState(false);
  // v0.2.632: classification custom per-tenant. Fetch al mount, refresh on focus.
  const [customClassifications, setCustomClassifications] = useState<Array<{ slug: string; label: string; parent_slug: string }>>([]);
  useEffect(() => {
    const load = () => {
      void fetch("/api/classifications/custom", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((data) => setCustomClassifications(data.items ?? []))
        .catch(() => { /* ignore */ });
    };
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  // Map slug → label per override custom. Built-in fallback via getClassificationLabel.
  const customLabelMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of customClassifications) m.set(c.slug, c.label);
    return m;
  }, [customClassifications]);
  /** Le categorie aggiunte dal cliente, per la scelta a gruppi (gruppo «Categorie del cliente»). */
  const vociCliente = useMemo(() => customClassifications.map((c) => ({ slug: c.slug, etichetta: c.label })), [customClassifications]);
  const effectiveLabel = useCallback((slug: string) => customLabelMap.get(slug) ?? getClassificationLabel(slug), [customLabelMap]);
  const effectiveClassifications = useMemo(
    () => [...DEVICE_CLASSIFICATIONS_ORDERED, ...customClassifications.map((c) => c.slug)],
    [customClassifications]
  );

  // Carica preset salvati al mount (localStorage immediato + sync server)
  useEffect(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("discovery-presets") : null;
      if (raw) {
        const parsed = JSON.parse(raw) as ClassPreset[];
        if (Array.isArray(parsed) && parsed.length > 0) setPresets(parsed);
      }
    } catch { /* ignore */ }
    void fetch("/api/user/preferences?key=discovery-presets", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { value: string | null } | null) => {
        if (!data?.value) return;
        const parsed = JSON.parse(data.value) as ClassPreset[];
        if (Array.isArray(parsed) && parsed.length > 0) setPresets(parsed);
      })
      .catch(() => { /* ignore */ });
  }, []);

  function savePresets(next: ClassPreset[]) {
    const value = JSON.stringify(next);
    try { localStorage.setItem("discovery-presets", value); } catch { /* ignore */ }
    try {
      void fetch("/api/user/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "discovery-presets", value }),
        cache: "no-store",
      });
    } catch { /* ignore */ }
  }

  // v0.2.622+623: sync server-side. Server vince su localStorage se diverso.
  useEffect(() => {
    void fetchServerColumnOrder().then((srv) => {
      if (!srv) return;
      const localStr = JSON.stringify(columnOrder);
      const srvStr = JSON.stringify(srv);
      if (localStr !== srvStr) setColumnOrder(srv);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Tier 1 row actions: state per disabilitare il bottone durante l'azione ─
  const [rowActionBusy, setRowActionBusy] = useState<{ id: number; kind: "test" | "query" | "delete" } | null>(null);

  // ─── Selezione e bulk edit ────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  /** Utente abituale: la finestra di scelta (un host o la selezione) e lo stato del giro degli accessi. */
  const [bersaglioAbituale, setBersaglioAbituale] = useState<BersaglioUtenteAbituale | null>(null);
  const [abitualeInfo, setAbitualeInfo] = useState<{ giroAcceso: boolean; giorni: number } | null>(null);
  useEffect(() => {
    void fetch("/api/hosts/utente-abituale", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() as Promise<{ giroAcceso: boolean; giorni: number }> : null))
      .then((d) => { if (d) setAbitualeInfo({ giroAcceso: d.giroAcceso, giorni: d.giorni }); })
      .catch(() => { /* la colonna resta senza il dettaglio dei giorni */ });
  }, []);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkForm, setBulkForm] = useState<DiscoveryBulkForm>(emptyBulkForm);
  // Bulk "Aggiorna selezionati" e "Crea asset NIS2"
  const [bulkScanRunning, setBulkScanRunning] = useState(false);
  const [bulkScanProgress, setBulkScanProgress] = useState<{ current: number; total: number; label: string } | null>(null);
  const [bulkScanResults, setBulkScanResults] = useState<Array<{
    host_id: number;
    ip: string;
    name: string;
    query_status: "ok" | "error" | "skipped";
    query_message: string;
    software_status: "ok" | "error" | "skipped" | "not-applicable";
    software_message: string;
  }>>([]);
  const [bulkScanResultsOpen, setBulkScanResultsOpen] = useState(false);
  const [bulkAssetRunning, setBulkAssetRunning] = useState(false);

  // ─── Add to devices (bulk promote host → device) ──────────
  const [addDevicesOpen, setAddDevicesOpen] = useState(false);
  // Scansione automatica degli host scelti (J1-J2): solo admin.
  const [scansioneAutomaticaOpen, setScansioneAutomaticaOpen] = useState(false);
  const [linkSameDeviceOpen, setLinkSameDeviceOpen] = useState(false);
  // Unioni a mano sulla mappa (piano 2026-10-16, Task 6): solo admin; «Unisci…» / «Separa…» per gli host selezionati.
  // Azioni riservate agli admin (unioni, terminale, desktop remoto, test, modifiche): al viewer
  // non si offrono, il server le rifiuterebbe (analisi del 19/10, F07).
  const admin = useEAdmin();
  const [unisciOpen, setUnisciOpen] = useState(false);
  const [separaOpen, setSeparaOpen] = useState(false);
  // ─── LibreNMS: URL base e aggiunta singolo host ─────────
  const [librenmsUrlSalvato, setLibrenmsUrl] = useState("");
  // LibreNMS dell'appliance con l'host del browser (21/10).
  const perBrowser = useUrlPerBrowser();
  const librenmsUrl = perBrowser(librenmsUrlSalvato);
  const [librenmsAdding, setLibrenmsAdding] = useState<Set<number>>(new Set());
  // Aggiunta in blocco (tavola 2026-10-23, oggetti 8-9): solo con LibreNMS attivo; gli oggetti fissati all'apertura.
  const [librenmsAttivo, setLibrenmsAttivo] = useState(false);
  const [lnmsBlocco, setLnmsBlocco] = useState<Array<{ id: number; nome: string; ip: string }> | null>(null);

  function segnaInLibrenms(h: Pick<EnrichedHost, "network_id" | "ip" | "status">, librenmsDeviceId: number) {
    setLibrenmsMap((prev) => {
      const next = new Map(prev);
      next.set(`${h.network_id}:${h.ip}`, {
        id: 0,
        network_id: h.network_id,
        host_ip: h.ip,
        librenms_device_id: librenmsDeviceId,
        librenms_hostname: h.ip,
        last_status: h.status ?? null,
        last_synced_at: new Date().toISOString(),
      });
      return next;
    });
  }

  async function addHostToLibreNMS(h: EnrichedHost) {
    setLibrenmsAdding((prev) => new Set(prev).add(h.id));
    try {
      const res = await fetch("/api/integrations/librenms/host", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host_id: h.id }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`${h.ip} aggiunto a LibreNMS (#${data.librenms_device_id})`);
        segnaInLibrenms(h, data.librenms_device_id);
      } else {
        toast.error(data.error ?? "Errore aggiunta a LibreNMS");
      }
    } catch {
      toast.error("Errore di rete");
    } finally {
      setLibrenmsAdding((prev) => { const next = new Set(prev); next.delete(h.id); return next; });
    }
  }

  // ─── Creazione regola fingerprint ─────────────────────────
  const [createRuleOpen, setCreateRuleOpen] = useState(false);
  const [ruleHost, setRuleHost] = useState<EnrichedHost | null>(null);

  function openCreateRule(h: EnrichedHost) {
    setRuleHost(h);
    setCreateRuleOpen(true);
  }

  function getRuleFingerprint(): DeviceFingerprintSnapshot | null {
    if (!ruleHost) return null;
    const raw = (ruleHost as unknown as { detection_json?: string | null }).detection_json;
    if (!raw) return null;
    try { return JSON.parse(raw) as DeviceFingerprintSnapshot; } catch { return null; }
  }

  // ─── Azioni per riga: elimina + test credenziali ──────────
  const [deleteHostRow, setDeleteHostRow] = useState<EnrichedHost | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testHostRow, setTestHostRow] = useState<EnrichedHost | null>(null);
  // Riga per cui è aperto il dialog "Installa agent/moduli" (Wazuh/GLPI/Mesh/choco).
  const [installAgentsRow, setInstallAgentsRow] = useState<EnrichedHost | null>(null);
  // Riga per cui è aperto il terminale SSH interattivo.
  const [sshTermRow, setSshTermRow] = useState<EnrichedHost | null>(null);
  const [testRowCredId, setTestRowCredId] = useState<string>("");
  const [testRowPort, setTestRowPort] = useState<string>("");
  const [testRowRunning, setTestRowRunning] = useState(false);

  function openTestForRow(h: EnrichedHost) {
    setTestHostRow(h);
    setTestRowCredId("");
    setTestRowPort("");
  }

  function defaultPortFor(type: string): string {
    // Tipo d'archivio (T12): `linux` è `ssh`, la v3 è `snmp_v3`.
    const t = normalizzaTipo(type);
    if (t === "ssh") return "22";
    if (t === "windows") return "5985";
    if (t === "snmp" || t === "snmp_v3") return "161";
    return "";
  }

  const [confermando, setConfermando] = useState(false);
  async function confermaProposte() {
    setConfermando(true);
    try {
      const r = await fetch("/api/assegnatari/abbinamenti", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ daApparati: Array.from(selectedIds) }),
      });
      const d = (await r.json().catch(() => ({}))) as { assegnati?: number; daVedere?: number; saltati?: unknown[]; error?: string };
      if (!r.ok) { toast.error(`Errore: ${d.error ?? "conferma non riuscita"}`); return; }
      const resto = (d.daVedere ?? 0) + (d.saltati?.length ?? 0);
      if ((d.assegnati ?? 0) === 0 && resto === 0) toast.info("Nessuna proposta fra le righe scelte");
      else toast.success(`${d.assegnati ?? 0} confermate${resto > 0 ? ` · ${resto} da vedere in Abbinamenti` : ""}`);
      void fetchData();
    } finally {
      setConfermando(false);
    }
  }

  async function handleDeleteHost() {
    if (!deleteHostRow) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/hosts/${deleteHostRow.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(`Host ${deleteHostRow.ip} eliminato`);
        const removedId = deleteHostRow.id;
        setDeleteHostRow(null);
        setSelectedIds((prev) => { const next = new Set(prev); next.delete(removedId); return next; });
        fetchData();
      } else {
        toast.error(data?.error ?? "Errore nell'eliminazione");
      }
    } catch {
      toast.error("Errore di rete");
    } finally {
      setDeleting(false);
    }
  }

  async function handleTestRowCredential() {
    if (!testHostRow || !testRowCredId) {
      toast.error("Seleziona una credenziale");
      return;
    }
    setTestRowRunning(true);
    try {
      const body: { host: string; port?: number } = { host: testHostRow.ip };
      const portNum = parseInt(testRowPort, 10);
      if (!isNaN(portNum) && portNum > 0) body.port = portNum;
      const res = await fetch(`/api/credentials/${testRowCredId}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || "Test credenziale riuscito");
        setTestHostRow(null);
        fetchData();
      } else {
        toast.error(data.error || "Test credenziale fallito");
      }
    } catch {
      toast.error("Errore nel test");
    } finally {
      setTestRowRunning(false);
    }
  }

  // ---------- fetch ----------
  // v0.2.635 audit B1: in caso di errore di rete o HTTP, toast esplicito invece
  // di tabella silenziosamente vuota (l'utente non distingueva "nessun host"
  // da "API down"). Logica del catch invariata sui side-fetch non critici.
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // v0.2.647 audit perf UI1: lite mode esclude snmp_data/conflict_flags
      // (non usati dalla tabella) → payload tipicamente -30/50%.
      const res = await fetch("/api/hosts/discovery?lite=1");
      if (res.ok) {
        const data: EnrichedHost[] = await res.json();
        setHosts(data);
        // Carica librenms map per le reti presenti — solo se il modulo è attivo:
        // a modulo spento erano N richieste a vuoto a ogni caricamento (UI-13).
        const modRes = await fetch("/api/modules").catch(() => null);
        const mods = modRes?.ok
          ? ((await modRes.json()) as { modules?: Array<{ key: string; enabled: boolean }> }).modules ?? []
          : [];
        const librenmsOn = mods.some((m) => m.key === "librenms" && m.enabled);
        const networkIds = librenmsOn ? [...new Set(data.map((h) => h.network_id))] : [];
        const maps: LibreNMSHostMap[] = [];
        await Promise.all(
          networkIds.map(async (nid) => {
            try {
              const r = await fetch(`/api/integrations/librenms/sync?network_id=${nid}`);
              if (r.ok) {
                const rows = (await r.json()) as LibreNMSHostMap[];
                maps.push(...rows);
              }
            } catch { /* non critico */ }
          })
        );
        const m = new Map<string, LibreNMSHostMap>();
        for (const row of maps) m.set(`${row.network_id}:${row.host_ip}`, row);
        setLibrenmsMap(m);

        // Batch fetch Wazuh status per tutti gli host della vista — singola query.
        try {
          const ids = data.map((h) => h.id).filter((v): v is number => Number.isFinite(v));
          if (ids.length > 0) {
            const wr = await fetch("/api/integrations/wazuh/host-status", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ host_ids: ids }),
            });
            if (wr.ok) {
              const wj = (await wr.json()) as { statuses: Record<string, WazuhHostStatus | null> };
              const wm = new Map<number, WazuhHostStatus | null>();
              for (const id of ids) wm.set(id, wj.statuses?.[id] ?? null);
              setWazuhMap(wm);
            }
          }
        } catch { /* non critico */ }

        // Batch fetch presenza MeshCentral per tutti gli host della vista — singola query.
        try {
          const ids = data.map((h) => h.id).filter((v): v is number => Number.isFinite(v));
          if (ids.length > 0) {
            const mr = await fetch("/api/integrations/meshcentral/host-status", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ host_ids: ids.slice(0, 1000) }),
            });
            if (mr.ok) {
              const mj = (await mr.json()) as {
                statuses: Record<string, { mesh: MeshPresence } | null>;
                senzaAgente?: boolean;
              };
              setSenzaAgenteOn(mj.senzaAgente === true);
              const mm = new Map<number, MeshPresence>();
              for (const id of ids) mm.set(id, mj.statuses?.[id]?.mesh ?? null);
              setMeshMap(mm);
            }
          }
        } catch { /* non critico */ }
      } else {
        setHosts([]);
        toast.error(`Errore caricamento host: HTTP ${res.status}`);
      }
    } catch (e) {
      setHosts([]);
      toast.error(`Errore di rete nel caricamento host: ${e instanceof Error ? e.message : String(e)}`);
    }
    finally {
      setLoading(false);
      setSelectedIds(new Set());
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ─── Tier 1 row actions: handler condivisi col device-list-by-classification ──
  // Stesse API esistenti (no nuovo backend). fetchData() a fine azione riallinea
  // la tabella con lo stato DB aggiornato.
  const handleRowTestCred = useCallback(async (deviceId: number) => {
    setRowActionBusy({ id: deviceId, kind: "test" });
    try {
      const res = await fetch(`/api/devices/${deviceId}/test`, { cache: "no-store" });
      const data = await res.json();
      if (data?.success) toast.success("Credenziali verificate");
      else toast.error(data?.error ?? "Test credenziali fallito");
    } catch {
      toast.error("Errore di connessione al device");
    } finally {
      setRowActionBusy(null);
    }
  }, []);

  const handleRowRescan = useCallback(async (deviceId: number) => {
    setRowActionBusy({ id: deviceId, kind: "query" });
    try {
      const res = await fetch(`/api/devices/${deviceId}/query`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        toast.success(data?.message ?? "Riscansione completata");
        fetchData();
      } else {
        toast.error(data?.error ?? "Errore nella riscansione");
      }
    } catch {
      toast.error("Errore di connessione al device");
    } finally {
      setRowActionBusy(null);
    }
  }, [fetchData]);

  const handleRowDeleteDevice = useCallback(async (deviceId: number, name: string) => {
    if (!confirm(`Eliminare il dispositivo "${name}"? L'host resta nel database.`)) return;
    setRowActionBusy({ id: deviceId, kind: "delete" });
    try {
      const res = await fetch(`/api/devices/${deviceId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Dispositivo eliminato");
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error ?? "Errore nell'eliminazione");
      }
    } catch {
      toast.error("Errore di connessione");
    } finally {
      setRowActionBusy(null);
    }
  }, [fetchData]);

  const handleRowDeleteHost = useCallback(async (hostId: number, label: string) => {
    if (!confirm(`Eliminare l'host "${label}"? Sarà rimosso dal database (verrà ricreato al prossimo scan se ancora rilevato).`)) return;
    setRowActionBusy({ id: hostId, kind: "delete" });
    try {
      const res = await fetch(`/api/hosts/${hostId}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Host eliminato");
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error ?? "Errore nell'eliminazione");
      }
    } catch {
      toast.error("Errore di connessione");
    } finally {
      setRowActionBusy(null);
    }
  }, [fetchData]);

  // Carica credenziali per il dialog bulk + URL LibreNMS
  useEffect(() => {
    fetch("/api/credentials").then((r) => r.json()).then((data: { id: number; name: string; credential_type: string }[]) => {
      if (Array.isArray(data)) setCredentials(data);
    }).catch(() => {});
    fetch("/api/integrations/active").then((r) => r.json()).then((data: Record<string, { enabled: boolean; directUrl?: string; url: string }>) => {
      const lnms = data?.librenms;
      setLibrenmsAttivo(!!lnms?.enabled);
      if (lnms?.enabled) {
        const base = (lnms.directUrl || "").replace(/\/+$/, "");
        if (base) setLibrenmsUrl(base);
      }
    }).catch(() => {});
  }, []);

  // ---------- derived lists for filter dropdowns ----------
  const classifications = useMemo(() => {
    const set = new Set<string>();
    for (const h of hosts) if (h.classification && h.classification !== "unknown") set.add(h.classification);
    return [...set].sort((a, b) => a.localeCompare(b, "it"));
  }, [hosts]);
  /** Le categorie che hanno almeno un host, per il filtro a due livelli. */
  const categoriePresenti = useMemo(() => {
    const presenti = new Set(classifications.map((c) => getDeviceCategoryGroup(c)));
    return DEVICE_CATEGORY_GROUP_ORDER.filter((g) => presenti.has(g)).map((g) => ({ valore: `${PREFISSO_GRUPPO}${g}`, titolo: DEVICE_CATEGORY_GROUP_LABELS[g] }));
  }, [classifications]);

  // Per id, non per nome: due subnet con lo stesso nome si fondevano (UI-13).
  const networks = useMemo(() => {
    const map = new Map<string, { name: string; cidr: string }>();
    for (const h of hosts) map.set(String(h.network_id), { name: h.network_name, cidr: h.network_cidr });
    return [...map.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, "it") || a[1].cidr.localeCompare(b[1].cidr));
  }, [hosts]);

  // ---------- pre-arricchimento ----------
  // v0.2.646 audit perf UI3: precalcola i campi parsati una sola volta dopo
  // fetchData, invece di chiamare JSON.parse dentro ogni accessor del sort
  // (eseguito O(N log N) volte ad ogni render). Mappa hostId → extras.
  const hostExtras = useMemo(() => {
    const m = new Map<number, { detectedLabel: string; openPortsTcp: string; openPortsUdp: string; fpConfidence: number }>();
    for (const h of hosts) {
      const det = parseDetectedDeviceFromDetectionJson(h.detection_json);
      m.set(h.id, {
        detectedLabel: det?.label ?? "",
        openPortsTcp: parsePortsByProtocol(h.open_ports, "tcp"),
        openPortsUdp: parsePortsByProtocol(h.open_ports, "udp"),
        fpConfidence: getFpConfidence(h),
      });
    }
    return m;
  }, [hosts]);

  // ---------- filter ----------
  // v0.2.646 audit perf UI3: usa qDebounced (250ms) per il filter, non `q`.
  // L'input rimane reattivo (controlled component), ma il filter su 1000+ host
  // gira al massimo 1 volta ogni 250ms invece di a ogni keystroke.
  // Un apparato fisico = una riga (cluster.principale): i secondari sono nascosti, ma ogni filtro (stato,
  // classificazione, CVE, ricerca) guarda anche loro, così un problema solo su un IP secondario non sparisce
  // (revisione finale 22/10, regola in filtro-cluster.ts). Tabella, CSV e contatori leggono `filtered`.
  const { filtered, comeSecondario } = useMemo(() => {
    const lower = qDebounced.toLowerCase().trim();
    const perId = new Map(hosts.map((h) => [h.id, h]));
    const prendi = (id: number, f: (h: EnrichedHost) => boolean) => { const h = perId.get(id); return h ? f(h) : false; };
    const criteri: Array<(id: number) => boolean> = [];
    if (statusFilter) criteri.push((id) => prendi(id, (h) => h.status === statusFilter));
    if (classFilter) {
      // Una regola sola per tabella e conteggi delle chip (revisione del 19/10): i
      // preset personali `user:<slug>` prima svuotavano la tabella.
      const preset = presets.find((p) => p.filter === classFilter);
      if (classFilter === SENZA_CATEGORIA) criteri.push((id) => prendi(id, (h) => !h.classification || h.classification === "unknown"));
      else criteri.push((id) => prendi(id, (h) => (preset ? prendePreset(preset, h, presets) : passaFiltroCategoria(classFilter, h.classification))));
    }
    if (sistemaFilter) criteri.push((id) => prendi(id, (h) => passaFiltroSistema(sistemaFilter, h)));
    if (produttoreFilter) criteri.push((id) => prendi(id, (h) => passaFiltroProduttore(produttoreFilter, h.vendor)));
    if (formaFilter) criteri.push((id) => prendi(id, (h) => passaFiltroForma(formaFilter, h)));
    if (funzioneFilter) criteri.push((id) => prendi(id, (h) => (funzioniHost[h.id] ?? []).some((f) => f.funzione === funzioneFilter)));
    if (vulnFilter === "critical_high") criteri.push((id) => prendi(id, (h) => !!h.vuln && (h.vuln.critical > 0 || h.vuln.high > 0)));
    if (vulnFilter === "critical") criteri.push((id) => prendi(id, (h) => !!h.vuln && h.vuln.critical > 0));
    if (vulnFilter === "with_findings") criteri.push((id) => prendi(id, (h) => !!h.vuln && h.vuln.total > 0));
    if (acqFilter) criteri.push((id) => prendi(id, (h) => passaFiltroAcquisizione(acqFilter, h)));
    if (filtriValore.length > 0) criteri.push((id) => prendi(id, (h) => passaFiltriValore(filtriValore, (c) => testoCella(h, c))));
    if (soloDaRivedere) criteri.push((id) => prendi(id, (h) => (h.campi_da_rivedere ?? "").trim() !== ""));
    if (lower) {
      criteri.push((id) => prendi(id, (h) =>
        [h.ip, h.mac, displayName(h), h.vendor, h.network_name, h.network_cidr, h.notes, testoSistema(h), h.os_info, h.device_manufacturer, h.utente_abituale?.nome, h.utente_abituale?.account]
          .filter(Boolean).join(" ").toLowerCase().includes(lower)));
    }
    const trovati = new Map<number, string[]>();
    const righe = hosts.filter((h) => {
      const v = vistaRigaConCriteri(h, networkFilter || null, criteri);
      if (!v.visibile) return false;
      if (v.corrispondeSecondario.length > 0) trovati.set(h.id, v.corrispondeSecondario);
      return true;
    });
    return { filtered: righe, comeSecondario: trovati };
  }, [hosts, qDebounced, statusFilter, classFilter, sistemaFilter, produttoreFilter, formaFilter, funzioneFilter, funzioniHost, networkFilter, vulnFilter, acqFilter, filtriValore, presets, soloDaRivedere]);

  // Base delle chip e del «di M»: le righe dopo l'accorpamento, senza filtri.
  const hostVisibili = useMemo(() => hosts.filter((h) => !(h.cluster && !h.cluster.principale)), [hosts]);
  /** Le categorie madri presenti, col numero di righe, più «Più IP» e «Senza categoria»: un pulsante l'una. */
  const categorieMadri = useMemo(() => {
    const conta = new Map<string, number>();
    for (const h of hostVisibili) {
      const g = getDeviceCategoryGroup(h.classification);
      conta.set(g, (conta.get(g) ?? 0) + 1);
    }
    const scelto = classFilter.startsWith(PREFISSO_GRUPPO) ? classFilter.slice(PREFISSO_GRUPPO.length)
      : classFilter && classFilter !== SENZA_CATEGORIA && !classFilter.includes(":") ? getDeviceCategoryGroup(classFilter) : null;
    const madri: Array<{ valore: string; titolo: string; cosa: string; quanti: number; attiva: boolean }> = DEVICE_CATEGORY_GROUP_ORDER
      .filter((g) => (conta.get(g) ?? 0) > 0)
      .map((g) => ({ valore: `${PREFISSO_GRUPPO}${g}`, titolo: DEVICE_CATEGORY_GROUP_LABELS[g], cosa: `Tutta la categoria «${DEVICE_CATEGORY_GROUP_LABELS[g]}». Per una sola classe: Filtri → Classificazione`, quanti: conta.get(g) ?? 0, attiva: scelto === g }));
    const senza = conta.get("unknown") ?? 0;
    if (senza > 0) madri.push({ valore: SENZA_CATEGORIA, titolo: "Senza categoria", cosa: "Le righe che non hanno ancora una categoria", quanti: senza, attiva: classFilter === SENZA_CATEGORIA });
    const piuIp = hostVisibili.filter((h) => h.multihomed != null).length;
    if (piuIp > 0) madri.push({ valore: "group:multihomed", titolo: "Più IP", cosa: "Gli apparati con più di un indirizzo", quanti: piuIp, attiva: classFilter === "group:multihomed" });
    return madri;
  }, [hostVisibili, classFilter]);
  /** La madre scelta (anche quando è scelta una sua figlia) e le sue classi presenti. */
  const madreScelta = categorieMadri.find((c) => c.attiva && c.valore.startsWith(PREFISSO_GRUPPO))?.valore.slice(PREFISSO_GRUPPO.length) ?? null;
  const figlie = useMemo(() => (madreScelta ? figliePresenti(hostVisibili, madreScelta) : []), [hostVisibili, madreScelta]);

  const hostPerId = useMemo(() => new Map(hosts.map((h) => [h.id, h])), [hosts]);

  // ---------- sort ----------
  const sortAccessors = useMemo(() => ({
    ip:                  (h: EnrichedHost) => h.ip,
    hostname:            (h: EnrichedHost) => displayName(h),
    status:              (h: EnrichedHost) => h.status,
    mac:                 (h: EnrichedHost) => h.mac ?? "",
    vendor:              (h: EnrichedHost) => h.vendor ?? "",
    classification:      (h: EnrichedHost) => h.classification,
    known_host:          (h: EnrichedHost) => h.known_host,
    ip_assignment:       (h: EnrichedHost) => h.ip_assignment,
    notes:               (h: EnrichedHost) => h.notes,
    network_name:        (h: EnrichedHost) => h.network_name,
    vlan_id:             (h: EnrichedHost) => h.vlan_id ?? 0,
    location:            (h: EnrichedHost) => h.location,
    device_name:         (h: EnrichedHost) => h.device_name ?? "",
    switch_port:         (h: EnrichedHost) => h.switch_port ?? "",
    ad_dns:              (h: EnrichedHost) => h.ad_dns_host_name ?? "",
    os_info:             (h: EnrichedHost) => (testoSistema(h) ?? "").replace("≈ ", ""),
    open_ports:          (h: EnrichedHost) => h.open_ports ?? "",
    response_time:       (h: EnrichedHost) => h.last_response_time_ms ?? 0,
    device_manufacturer: (h: EnrichedHost) => getManufacturer(h).text,
    model:               (h: EnrichedHost) => h.model ?? "",
    serial_number:       (h: EnrichedHost) => h.serial_number ?? "",
    firmware:            (h: EnrichedHost) => h.firmware ?? "",
    last_seen:           (h: EnrichedHost) => h.last_seen ? parseDbDate(h.last_seen).getTime() : 0,
    first_seen:          (h: EnrichedHost) => h.first_seen ? parseDbDate(h.first_seen).getTime() : 0,
    // v0.2.646 audit perf UI3: accessor leggono dalla Map precalcolata (O(1))
    // invece di JSON.parse per ogni invocazione (sort = O(N log N) × parse).
    fp_confidence:       (h: EnrichedHost) => hostExtras.get(h.id)?.fpConfidence ?? 0,
    validated_creds:     (h: EnrichedHost) => (h.validated_protocols || []).length,
    detected:            (h: EnrichedHost) => hostExtras.get(h.id)?.detectedLabel ?? "",
    multihomed:          (h: EnrichedHost) => h.multihomed ? h.multihomed.peers.length + 1 : 0,
    open_ports_tcp:      (h: EnrichedHost) => hostExtras.get(h.id)?.openPortsTcp ?? "",
    open_ports_udp:      (h: EnrichedHost) => hostExtras.get(h.id)?.openPortsUdp ?? "",
    in_ad:               (h: EnrichedHost) => h.ad_dns_host_name ? 1 : 0,
    utente_abituale:     (h: EnrichedHost) => testoUtenteAbituale(h.utente_abituale).toLowerCase(),
    vuln_max_severity:   (h: EnrichedHost) => {
      const rank: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3, Log: 4 };
      return h.vuln ? (rank[h.vuln.max_severity] ?? 9) : 99;
    },
    vuln_counts:         (h: EnrichedHost) => h.vuln ? (h.vuln.critical * 1000 + h.vuln.high) : -1,
    acquisizione:        (h: EnrichedHost) => h.device_acquired
      ? (h.device_acquired_at ? parseDbDate(h.device_acquired_at).getTime() : 1)
      : (h.device_id ? 0 : -1),
  }), [hostExtras]);

  const { sortedRows, sortColumn, sortDirection, onSort } = useClientTableSort(
    filtered, sortAccessors, "ip", "asc",
  );

  // ---------- pagination ----------
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safeP = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => sortedRows.slice((safeP - 1) * pageSize, safeP * pageSize),
    [sortedRows, safeP, pageSize],
  );

  // reset page on filter change
  const cancellaFiltri = () => { setStatusFilter(""); setClassFilter(""); setNetworkFilter(""); setSistemaFilter(""); setProduttoreFilter(""); setFormaFilter(""); setFunzioneFilter(""); setVulnFilter(""); setAcqFilter(""); setSoloDaRivedere(false); };
  /** I filtri accesi, come etichette che si tolgono una per una. */
  const filtriAttivi: Array<{ chiave: string; testo: string; togli: () => void }> = [];
  if (statusFilter) filtriAttivi.push({ chiave: "stato", testo: `Stato: ${statusFilter}`, togli: () => setStatusFilter("") });
  if (classFilter) {
    const madre = categorieMadri.find((c) => c.valore === classFilter);
    const preset = presets.find((x) => x.filter === classFilter);
    filtriAttivi.push({ chiave: "categoria", testo: `Categoria: ${madre?.titolo ?? (preset ? etichettaPreset(preset) : getClassificationLabel(classFilter))}`, togli: () => setClassFilter("") });
  }
  if (networkFilter) filtriAttivi.push({ chiave: "subnet", testo: `Subnet: ${networks.find(([id]) => String(id) === networkFilter)?.[1].name ?? networkFilter}`, togli: () => setNetworkFilter("") });
  if (sistemaFilter) filtriAttivi.push({ chiave: "sistema", testo: `Sistema: ${sistemaFilter === SISTEMA_IGNOTO ? "non si sa" : SISTEMI.find((x) => x.valore === sistemaFilter)?.etichetta ?? sistemaFilter}`, togli: () => setSistemaFilter("") });
  if (produttoreFilter) filtriAttivi.push({ chiave: "produttore", testo: `Produttore: ${produttoreFilter === PRODUTTORE_IGNOTO ? "non si sa" : produttoreFilter}`, togli: () => setProduttoreFilter("") });
  if (formaFilter) filtriAttivi.push({ chiave: "forma", testo: "Fisico o virtuale", togli: () => setFormaFilter("") });
  if (funzioneFilter) filtriAttivi.push({ chiave: "funzione", testo: `Funzione: ${etichettaFunzione(funzioneFilter)}`, togli: () => setFunzioneFilter("") });
  if (vulnFilter) filtriAttivi.push({ chiave: "vuln", testo: "Vulnerabilità", togli: () => setVulnFilter("") });
  if (acqFilter) filtriAttivi.push({ chiave: "acq", testo: "Dati acquisiti", togli: () => setAcqFilter("") });
  if (soloDaRivedere) filtriAttivi.push({ chiave: "rivedere", testo: "Da rivedere", togli: () => setSoloDaRivedere(false) });

  useEffect(() => { setPage(1); }, [q, statusFilter, classFilter, sistemaFilter, produttoreFilter, formaFilter, funzioneFilter, networkFilter, vulnFilter, acqFilter, filtriValore]);

  // persiste la dimensione pagina e torna a pagina 1 quando cambia
  const handlePageSizeChange = useCallback((size: number) => {
    setPageSize(size);
    setPage(1);
    if (typeof window !== "undefined") window.localStorage.setItem(PAGE_SIZE_KEY, String(size));
  }, []);

  // ---------- selection helpers ----------
  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllPage() {
    const pageIds = pagedRows.map((h) => h.id);
    const allSelected = pageIds.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of pageIds) next.delete(id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of pageIds) next.add(id);
        return next;
      });
    }
  }

  /** «Rendi apparato» sugli host scelti: la finestra unica propone, prova le credenziali e crea (tappa 3). */
  function openAddDevices() {
    // La finestra lavora su 50 host per volta: si dice, gli altri restano selezionati (revisione finale, n. 12).
    if (selectedIds.size > 50) toast.warning(`Ne propongo 50 su ${selectedIds.size}: gli altri restano selezionati per il giro dopo`);
    setAddDevicesOpen(true);
  }

  function openBulkEdit() {
    setBulkForm(emptyBulkForm());
    setBulkEditOpen(true);
  }

  function updateBulkField<K extends keyof DiscoveryBulkForm>(key: K, patch: Partial<BulkField<unknown>>) {
    setBulkForm((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  }

  /** Conferma i campi scritti dai profili sugli host selezionati: toglie il segno, non tocca i valori. */
  const handleConfermaRivisti = async () => {
    const ids = hosts.filter((h) => selectedIds.has(h.id) && (h.campi_da_rivedere ?? "").trim() !== "").map((h) => h.id);
    if (ids.length === 0) return;
    setConfermaRivisti(true);
    try {
      const res = await fetch("/api/hosts/conferma-rivisti", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostIds: ids }),
      });
      if (!res.ok) throw new Error(await res.text());
      const esito = (await res.json()) as { host: number; apparati: number };
      toast.success(
        `Confermati: ${esito.host} ${esito.host === 1 ? "host" : "host"}${esito.apparati > 0 ? ` e ${esito.apparati} ${esito.apparati === 1 ? "apparato" : "apparati"}` : ""}`,
      );
      fetchData();
    } catch (e) {
      toast.error(`Conferma non riuscita: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setConfermaRivisti(false);
    }
  };

  /**
   * Bulk "Aggiorna selezionati": cicla sui device promossi e per ciascuno esegue
   * /query + (se vendor=windows|linux) /software-scan. Sequenziale per non
   * sovraccaricare la rete cliente. Mostra progress incrementale via toast.
   */
  async function handleBulkUpdateAll() {
    if (selectedIds.size === 0) return;
    const selectedHosts = hosts.filter((h) => selectedIds.has(h.id));
    const targets = selectedHosts.filter((h) => h.device_id);
    const nonPromoted = selectedHosts.filter((h) => !h.device_id);
    setBulkScanRunning(true);
    const results: typeof bulkScanResults = [];
    // Pre-popola gli skipped (non promossi a device) cosi` compaiono nel modale finale
    for (const h of nonPromoted) {
      results.push({
        host_id: h.id,
        ip: h.ip,
        name: displayName(h) || h.ip,
        query_status: "skipped",
        query_message: "Host non promosso a device. Usa 'Aggiungi a dispositivi' prima.",
        software_status: "not-applicable",
        software_message: "",
      });
    }
    for (let i = 0; i < targets.length; i++) {
      const h = targets[i];
      const row: (typeof results)[number] = {
        host_id: h.id,
        ip: h.ip,
        name: displayName(h) || h.ip,
        query_status: "skipped",
        query_message: "",
        software_status: "not-applicable",
        software_message: "",
      };
      setBulkScanProgress({ current: i + 1, total: targets.length, label: `${h.ip} — query` });
      // Query
      try {
        const qr = await fetch(`/api/devices/${h.device_id}/query`, { method: "POST" });
        const qd = (await qr.json()) as { id?: string; progress?: unknown; error?: string; message?: string };
        if (!qr.ok) {
          row.query_status = "error";
          row.query_message = qd.error ?? `HTTP ${qr.status}`;
        } else if (qd.id) {
          // v0.2.636 audit B2: polling con max-retry e cleanup. Prima il setInterval
          // poteva girare all'infinito se lo scan restava 'running' (es. crash
          // background task senza progress update) → bottone "Aggiorna selezionati"
          // bloccato per sempre. Ora dopo POLL_MAX_ATTEMPTS (400 × 1500ms = 10min)
          // forza failed.
          const POLL_INTERVAL_MS = 1500;
          const POLL_MAX_ATTEMPTS = 400;
          const finalPhase = await new Promise<{ status: string; phase: string }>((resolve) => {
            let attempts = 0;
            const poll = setInterval(async () => {
              attempts++;
              if (attempts >= POLL_MAX_ATTEMPTS) {
                clearInterval(poll);
                resolve({ status: "failed", phase: "timeout dopo 10 minuti di polling" });
                return;
              }
              try {
                const pr = await fetch(`/api/scans/progress/${qd.id}`);
                if (!pr.ok) return;
                const pd = (await pr.json()) as { status: string; phase: string };
                if (pd.status === "completed" || pd.status === "failed") {
                  clearInterval(poll);
                  resolve(pd);
                }
              } catch { /* ignore: il prossimo tick riproverà fino al max */ }
            }, POLL_INTERVAL_MS);
          });
          if (finalPhase.status === "completed") {
            row.query_status = "ok";
            row.query_message = finalPhase.phase || "completato";
          } else {
            row.query_status = "error";
            row.query_message = finalPhase.phase || "scansione fallita";
          }
        } else {
          // Risposta sincrona (Proxmox/legacy)
          row.query_status = "ok";
          row.query_message = qd.message ?? "completato";
        }
      } catch (e) {
        row.query_status = "error";
        row.query_message = e instanceof Error ? e.message : String(e);
      }
      // Software scan se vendor=windows|linux
      if (h.device_vendor === "windows" || h.device_vendor === "linux") {
        setBulkScanProgress({ current: i + 1, total: targets.length, label: `${h.ip} — software` });
        try {
          const sr = await fetch(`/api/devices/${h.device_id}/software-scan`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          const sd = (await sr.json()) as {
            status?: string;
            appsCount?: number;
            errorMessage?: string;
            error?: string;
          };
          if (sr.ok && sd.status === "ok") {
            row.software_status = "ok";
            row.software_message = `${sd.appsCount ?? 0} applicazioni`;
          } else {
            row.software_status = "error";
            row.software_message = sd.errorMessage ?? sd.error ?? "scan fallito";
          }
        } catch (e) {
          row.software_status = "error";
          row.software_message = e instanceof Error ? e.message : String(e);
        }
      }
      results.push(row);
    }
    setBulkScanRunning(false);
    setBulkScanProgress(null);
    setBulkScanResults(results);
    setBulkScanResultsOpen(true);
    await fetchData();
  }

  /**
   * Bulk "Crea asset NIS2": chiama /api/inventory/bulk-from-hosts che usa
   * ensureInventoryAssetForHost (idempotente, skip se asset esiste).
   */
  async function handleBulkCreateAssets() {
    if (selectedIds.size === 0) return;
    if (!confirm(`Creare/aggiornare asset NIS2 per ${selectedIds.size} host selezionati?`)) return;
    setBulkAssetRunning(true);
    try {
      const r = await fetch("/api/inventory/bulk-from-hosts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host_ids: Array.from(selectedIds) }),
      });
      const data = (await r.json()) as { message?: string; error?: string };
      if (r.ok) {
        toast.success(data.message ?? "Asset NIS2 aggiornati");
        await fetchData();
        setSelectedIds(new Set());
      } else {
        toast.error(data.error ?? "Errore creazione asset");
      }
    } finally {
      setBulkAssetRunning(false);
    }
  }

  async function handleBulkSave() {
    const payload: Record<string, unknown> = {
      host_ids: Array.from(selectedIds),
    };

    let hasField = false;
    // Campi su `hosts`
    for (const key of ["classification", "device_manufacturer", "ip_assignment", "known_host", "notes"] as const) {
      const field = bulkForm[key];
      if (field.enabled) {
        payload[key] = field.value;
        hasField = true;
      }
    }
    // Credenziali (credential_protocol e credential_port seguono credential_id)
    if (bulkForm.credential_id.enabled && bulkForm.credential_id.value != null && bulkForm.credential_id.value > 0) {
      payload.credential_id = bulkForm.credential_id.value;
      payload.credential_protocol = bulkForm.credential_protocol.value;
      payload.credential_port = bulkForm.credential_port.value;
      hasField = true;
    }
    // Campi su `network_devices` (applicati solo a host già promossi a device)
    for (const key of ["device_type", "vendor", "scan_target"] as const) {
      const field = bulkForm[key];
      if (field.enabled && field.value) {
        payload[key] = field.value;
        hasField = true;
      }
    }
    // Campi su `inventory_assets` (applicati solo a host con asset linkato)
    for (const key of ["asset_categoria_nis2", "asset_criticita_nis2"] as const) {
      const field = bulkForm[key];
      if (field.enabled && field.value) {
        payload[key] = field.value;
        hasField = true;
      }
    }

    if (!hasField) {
      toast.error("Abilitare almeno un campo da modificare");
      return;
    }

    setBulkSaving(true);
    try {
      const res = await fetch("/api/hosts/bulk-update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message);
        setBulkEditOpen(false);
        setSelectedIds(new Set());
        fetchData();
      } else {
        toast.error(data.error ?? "Errore nell'aggiornamento");
      }
    } catch {
      toast.error("Errore nell'aggiornamento");
    } finally {
      setBulkSaving(false);
    }
  }

  // ---------- column toggle / reorder (v0.2.623) ----------
  const toggleCol = (id: string) => {
    if (ALWAYS_VISIBLE.has(id)) return; // protezione
    setColumnOrder((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveColumnOrder(next);
      return next;
    });
  };
  const showAll = () => {
    // Mantieni l'ordine corrente per quelle già visibili, aggiungi le mancanti in fondo
    const next = [...columnOrder, ...COLUMNS.map((c) => c.id).filter((id) => !columnOrder.includes(id))];
    setColumnOrder(next);
    saveColumnOrder(next);
  };
  const resetCols = () => {
    const def = defaultOrder();
    setColumnOrder(def);
    saveColumnOrder(def);
  };
  /** v0.2.623: sposta una colonna di una posizione su (-1) o giù (+1) dentro l'ordine. */
  const moveCol = (id: string, dir: -1 | 1) => {
    setColumnOrder((prev) => {
      const i = prev.indexOf(id);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      saveColumnOrder(next);
      return next;
    });
  };

  const isVisible = (id: string) => columnOrder.includes(id);
  /** Mappa ordinata: itera sull'ordine custom, filtra le sconosciute. */
  const orderedVisibleCols = useMemo(
    () => columnOrder.map((id) => COLUMNS.find((c) => c.id === id)).filter((c): c is typeof COLUMNS[number] => !!c),
    [columnOrder]
  );
  // Viste per attività (analisi del 19/10, F09): filtrano le colonne mostrate senza
  // toccare l'ordine salvato, che resta «Tutte». Ricordata per browser.
  const [vista, setVistaStato] = useState<Vista>(() => {
    try {
      const v = typeof window !== "undefined" ? window.localStorage.getItem("discovery-vista") : null;
      return v === "inventario" || v === "sicurezza" || v === "rete" ? v : "tutte";
    } catch {
      return "tutte";
    }
  });
  const setVista = (v: Vista) => {
    setVistaStato(v);
    try { window.localStorage.setItem("discovery-vista", v); } catch { /* solo comodità */ }
  };
  const colonneMostrate = useMemo(
    () => vista === "tutte"
      ? orderedVisibleCols
      : colonneDellaVista(vista, columnOrder).map((id) => COLUMNS.find((c) => c.id === id)).filter((c): c is typeof COLUMNS[number] => !!c),
    [vista, orderedVisibleCols, columnOrder]
  );
  // Filtri rapidi a zero: da parte, dietro «Altre categorie».
  const [mostraVuote, setMostraVuote] = useState(false);

  // ---------- Esporta (Riccardo, 08/12/2026: «tutti i device presenti nella scheda apparati, non solo quelli promossi») ----------
  // Il PDF porta le colonne che stanno in una pagina; il CSV le porta tutte, anche quelle nascoste a schermo.
  // «Altri IP» in fondo: gli IP accorpati non hanno riga propria.
  const colonnaReport = (id: string): ColonnaEsporta<EnrichedHost> => ({
    titolo: COLUMNS.find((c) => c.id === id)?.label ?? id,
    mono: id === "ip" || id === "mac",
    // «Profilo» a schermo è una fila di icone e per l'ordinamento un punteggio: nel report si scrive a parole.
    valore: (h) => (id === "profilo" ? profiloAParole(h) : getCellText(h, id)),
  });
  const profiloAParole = (h: EnrichedHost): string => {
    const voci = ["Rilevato"];
    if (h.device_id) voci.push("Dispositivo configurato");
    if (h.asset_id) voci.push("Asset");
    if (librenmsMap.get(`${h.network_id}:${h.ip}`)) voci.push("LibreNMS");
    if (h.multihomed) voci.push("Più interfacce");
    const mesh = meshMap.get(h.id);
    if (mesh?.present && ((mesh.conn ?? 0) & 1) === 1) voci.push("MeshCentral in linea");
    return voci.join(" · ");
  };
  const altriIpReport: ColonnaEsporta<EnrichedHost> = { titolo: "Altri IP", valore: (h) => altriIpCsv(h.cluster) };
  const colonneReportPdf = COLONNE_PDF_APPARATI.map(colonnaReport);
  const colonneReportCsv = [...COLUMNS.map((c) => colonnaReport(c.id)), altriIpReport];

  // ---------- render helpers ----------
  // Testo della cella per CSV, ordinamento e filtri del tasto destro: «Profilo» dipende dalle
  // integrazioni caricate in pagina, il resto da `testoCella` (fuori dal componente).
  function getCellText(h: EnrichedHost, colId: string): string {
    if (colId !== "profilo") return testoCella(h, colId);
    // Score per sort: bitfield delle promozioni raggiunte.
    // discovery=1 (sempre), device=2, asset=4, librenms=8, multihomed=16 → max 31.
    let score = 1;
    if (h.device_id) score += 2;
    if (h.asset_id) score += 4;
    if (librenmsMap.get(`${h.network_id}:${h.ip}`)) score += 8;
    if (h.multihomed) score += 16;
    // Presenza MeshCentral attiva (online + sync fresco) pesa nel sort "Profilo".
    const mesh = meshMap.get(h.id);
    if (mesh?.present && ((mesh.conn ?? 0) & 1) === 1) score += 32;
    return String(score);
  }

  /** v0.2.618: salva un campo host inline e aggiorna lo state locale.
   *  Usato dalle celle InlineEditCell di /discovery (classification, manufacturer, …). */
  async function saveHostFieldInline(hostId: number, patch: Record<string, unknown>) {
    const res = await fetch(`/api/hosts/${hostId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error || "Errore salvataggio");
      throw new Error(err?.error || "save failed");
    }
    setHosts((prev) => prev.map((h) => h.id === hostId ? { ...h, ...patch } : h));
    toast.success("Salvato", { duration: 1200 });
  }

  function renderCell(h: EnrichedHost, colId: string) {
    switch (colId) {
      case "ip":
        return (
          <div className="flex flex-col items-start gap-0.5">
            <span className="inline-flex items-center gap-1.5">
              <Link href={`/objects/${h.id}`} className="font-mono text-sm text-primary hover:underline inline-flex items-center gap-1">
                {h.ip} <ExternalLink className="h-3 w-3 opacity-50" />
              </Link>
              {h.cluster?.principale && h.cluster.altri.length > 0 && <BadgeAltriIp cluster={h.cluster} nome={displayName(h) || h.ip} />}
            </span>
            {comeSecondario.has(h.id) && (
              <span className="inline-flex items-center gap-1 rounded-md border-2 px-1.5 text-[13px] font-semibold leading-tight bg-[#FFD400] text-[#0D2537] border-[#C9A800]">
                ↳ corrisponde <span className="font-mono">{comeSecondario.get(h.id)!.join(", ")}</span> (IP secondario)
              </span>
            )}
            {h.cluster && !h.cluster.principale && (
              <span className="text-[13px] text-muted-foreground">IP secondario di <span className="font-mono">{hostPerId.get(h.cluster.principale_host_id)?.ip ?? "—"}</span></span>
            )}
          </div>
        );
      case "hostname": {
        const autoName = h.hostname || h.dns_reverse || h.ad_dns_host_name || "";
        return (
          <InlineEditCell
            mode="text"
            value={h.custom_name ?? ""}
            placeholder={autoName || "Nome host…"}
            onSave={(v) => saveHostFieldInline(h.id, { custom_name: v.trim() ? v.trim() : null })}
            display={
              displayName(h)
                ? <span className="font-medium truncate max-w-[200px] block" title={displayName(h)}>{displayName(h)}</span>
                : <span className="text-muted-foreground text-xs">—</span>
            }
            title="Clicca per modificare il nome visualizzato"
          />
        );
      }
      case "status":
        return (
          <StatusBadge
            status={h.status}
            lastSeen={h.last_seen}
            scanIntervalMinutes={(h as { scan_interval_minutes?: number | null }).scan_interval_minutes ?? null}
          />
        );
      case "mac":
        return <span className="font-mono text-xs">{h.mac ?? "—"}</span>;
      case "vendor":
        return <span className="text-sm text-muted-foreground truncate max-w-[140px] block" title={h.vendor ?? ""}>{h.vendor ?? "—"}</span>;
      case "classification": {
        // v0.2.618: editabile inline (select). Save → PUT /api/hosts/:id { classification }.
        // v0.2.621: ordinamento alfabetico per LABEL visibile (es. "Access Point", "Bridge", ...)
        // v0.2.632: include classification custom (effectiveClassifications + effectiveLabel).
        // 11/11/2026: la scelta a gruppi con ricerca al posto dell'elenco piatto (Riccardo: «assegnarlo a una
        // categoria in modo efficace»). «Torna automatica» fa quello che faceva «— Sconosciuta —».
        const haClasse = !!h.classification && h.classification !== "unknown";
        return (
          <CategoriaInRiga
            attuale={haClasse ? h.classification : null}
            proposta={haClasse && h.classification_manual !== 1 ? h.classification : null}
            extra={vociCliente}
            title="Scegli la categoria"
            onScegli={(v) => saveHostFieldInline(h.id, { classification: v })}
            onAutomatica={haClasse ? () => saveHostFieldInline(h.id, { classification: "unknown" }) : undefined}
          >
            {haClasse
              ? (
                <span className="inline-flex items-center gap-1.5">
                  <Badge variant="outline" className="text-xs">{effectiveLabel(h.classification as string) || h.classification}</Badge>
                  {h.classification_manual === 1 && <BadgeAMano piccolo />}
                </span>
              )
              : <span className="rounded-md border border-dashed px-2 py-0.5 text-[13px] text-muted-foreground">Senza categoria</span>}
          </CategoriaInRiga>
        );
      }
      case "known_host":
        // v0.2.622: toggleable inline. Click → PUT { known_host: 0|1 }.
        // Quando attivo (lucchetto), l'host non viene rimosso/marcato offline
        // dagli scan automatici — usato per device statici noti (router/server).
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void saveHostFieldInline(h.id, { known_host: h.known_host ? 0 : 1 });
            }}
            title={h.known_host
              ? "Host fisso (clicca per disattivare). Non rimosso automaticamente dagli scan."
              : "Clicca per marcare come host fisso (non rimuovere automaticamente)."}
            className={`inline-flex items-center justify-center rounded p-0.5 hover:bg-muted/60 ${h.known_host ? "text-primary" : "text-muted-foreground/40 hover:text-muted-foreground"}`}
          >
            <Lock className="h-3.5 w-3.5" />
          </button>
        );
      case "ip_assignment": {
        const labels: Record<string, string> = { dynamic: "DHCP", static: "Statico", reserved: "Riservato", unknown: "—" };
        const colors: Record<string, string> = { dynamic: "bg-blue-500/10 text-blue-600 border-blue-300/40", static: "bg-amber-500/10 text-amber-600 border-amber-300/40", reserved: "bg-purple-500/10 text-purple-600 border-purple-300/40" };
        return h.ip_assignment !== "unknown"
          ? <Badge variant="outline" className={`text-xs ${colors[h.ip_assignment] ?? ""}`}>{labels[h.ip_assignment] ?? h.ip_assignment}</Badge>
          : <span className="text-muted-foreground text-xs">—</span>;
      }
      case "notes":
        // v0.2.627: editabile inline (text). Note libere sull'host.
        return (
          <InlineEditCell
            mode="text"
            value={h.notes ?? ""}
            placeholder="Aggiungi note…"
            onSave={(v) => saveHostFieldInline(h.id, { notes: v })}
            display={h.notes
              ? <span className="text-xs text-muted-foreground truncate max-w-[150px] block" title={h.notes}>{h.notes}</span>
              : <span className="text-muted-foreground text-xs">—</span>}
            title="Clicca per modificare le note"
          />
        );
      case "network_name":
        return <span className="text-sm" title={h.network_cidr}>{h.network_name}</span>;
      case "vlan_id":
        return <span className="text-sm">{h.vlan_id != null ? h.vlan_id : "—"}</span>;
      case "location":
        return <span className="text-sm">{h.location || "—"}</span>;
      case "switch_port":
        return h.switch_port
          ? <span className="text-xs font-mono" title={h.switch_device_name ? `${h.switch_device_name} ${h.switch_port}` : h.switch_port}>{h.switch_port}</span>
          : <span className="text-muted-foreground text-xs">—</span>;
      case "ad_dns":
        return h.ad_dns_host_name
          ? <Badge variant="outline" className="text-xs bg-indigo-500/10 text-indigo-600 border-indigo-300/40">AD</Badge>
          : <span className="text-muted-foreground text-xs">—</span>;
      case "os_info":
        return <span className="text-xs truncate max-w-[150px] block" title={notaSistema(h)}>{testoSistema(h) ?? "—"}</span>;
      case "open_ports": {
        const txt = parsePorts(h.open_ports);
        return <span className="text-xs font-mono truncate max-w-[180px] block" title={txt}>{txt || "—"}</span>;
      }
      case "response_time":
        return h.last_response_time_ms != null
          ? <span className="text-xs font-mono">{h.last_response_time_ms} ms</span>
          : <span className="text-muted-foreground text-xs">—</span>;
      case "device_manufacturer": {
        // v0.2.618: editabile inline. getManufacturer() ritorna o device_manufacturer
        // o fallback MAC vendor: editiamo device_manufacturer (preferito), MAC vendor
        // resta fallback automatico.
        const mfr = getManufacturer(h);
        return (
          <InlineEditCell
            mode="text"
            value={h.device_manufacturer ?? ""}
            placeholder={mfr.fromVendor ? `MAC: ${mfr.text}` : "Es: HP, Dell, Cisco…"}
            onSave={(v) => saveHostFieldInline(h.id, { device_manufacturer: v || null })}
            display={mfr.text
              ? <span className={`text-sm ${mfr.fromVendor ? "text-muted-foreground italic" : ""}`} title={mfr.fromVendor ? "Da MAC vendor (editabile)" : ""}>{mfr.text}</span>
              : <span className="text-muted-foreground text-xs">—</span>}
            title="Clicca per modificare il produttore"
          />
        );
      }
      case "model":
        return <span className="text-sm truncate max-w-[160px] block" title={h.model ?? ""}>{h.model ?? "—"}</span>;
      case "serial_number":
        return <span className="text-xs font-mono truncate max-w-[160px] block" title={h.serial_number ?? ""}>{h.serial_number ?? "—"}</span>;
      case "firmware":
        return <span className="text-xs truncate max-w-[160px] block" title={h.firmware ?? ""}>{h.firmware ?? "—"}</span>;
      case "da_rivedere": {
        const campi = (h.campi_da_rivedere ?? "").split(",").map((c) => c.trim()).filter(Boolean);
        if (campi.length === 0) return <span className="text-muted-foreground text-xs">—</span>;
        return (
          <span
            className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] whitespace-nowrap"
            title={`Scritto da un profilo di scansione e non ancora confermato: ${campi.map((c) => ETICHETTE_DA_RIVEDERE[c] ?? c).join(", ")}`}
          >
            {campi.map((c) => ETICHETTE_DA_RIVEDERE[c] ?? c).join(" · ")}
          </span>
        );
      }
      case "last_seen":
        return <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(h.last_seen)}</span>;
      case "first_seen":
        return <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(h.first_seen)}</span>;
      case "fp_confidence": {
        const conf = getFpConfidence(h);
        const device = getFpDevice(h);
        return conf > 0
          ? (
            <span className="inline-flex items-center gap-1">
              <FingerprintConfidenceBadge confidence={conf} deviceLabel={device} />
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 shrink-0"
                title="Crea regola da fingerprint"
                onClick={(e) => { e.stopPropagation(); openCreateRule(h); }}
              >
                <Sparkles className="h-3 w-3" />
              </Button>
            </span>
          )
          : <span className="text-muted-foreground text-xs">—</span>;
      }
      case "validated_creds":
        return hostGestitoSenzaProva(h.device_id, h.validated_protocols)
          ? <BadgeSenzaProva corto />
          : <ProtocolBadges protocols={h.validated_protocols || []} />;
      case "detected": {
        const det = parseDetectedDeviceFromDetectionJson(h.detection_json);
        if (!det) return <span className="text-muted-foreground text-xs">—</span>;
        const pct = det.confidence != null ? `${Math.round(det.confidence * 100)}%` : null;
        return (
          <span className="text-sm truncate max-w-[180px] block" title={pct ? `Confidenza: ${pct}` : "Fingerprint"}>
            {det.label}
            {pct ? <span className="text-muted-foreground text-xs ml-1">({pct})</span> : null}
          </span>
        );
      }
      case "multihomed":
        return h.multihomed ? (
          <Badge variant="outline" className="text-[10px] px-1 py-0 bg-cyan-500/15 text-cyan-600 border-cyan-300 dark:text-cyan-400">
            {h.multihomed.peers.length + 1} IF
          </Badge>
        ) : <span className="text-muted-foreground text-xs">—</span>;
      case "open_ports_tcp": {
        const txt = parsePortsByProtocol(h.open_ports, "tcp");
        return txt ? <span className="font-mono text-xs truncate max-w-[180px] block" title={txt}>{txt}</span> : <span className="text-muted-foreground text-xs">—</span>;
      }
      case "open_ports_udp": {
        const txt = parsePortsByProtocol(h.open_ports, "udp");
        return txt ? <span className="font-mono text-xs truncate max-w-[180px] block" title={txt}>{txt}</span> : <span className="text-muted-foreground text-xs">—</span>;
      }
      case "in_ad":
        return h.ad_dns_host_name
          ? <Badge className="bg-blue-500/15 text-blue-700 border-blue-300/40 dark:text-blue-400 text-xs">Si</Badge>
          : <span className="text-muted-foreground text-xs">No</span>;
      case "utente_abituale":
        return (
          <CellaUtenteAbituale
            valore={h.utente_abituale}
            giorni={abitualeInfo?.giorni ?? null}
            onModifica={admin ? () => setBersaglioAbituale({ hostIds: [h.id], etichetta: displayName(h) || h.ip, attuale: h.utente_abituale ?? null }) : undefined}
          />
        );
      case "vuln_max_severity": {
        if (!h.vuln) return <span className="text-muted-foreground text-xs">—</span>;
        const sev = h.vuln.max_severity;
        const styles: Record<string, string> = {
          Critical: "bg-red-600 text-white border-red-700",
          High: "bg-orange-500 text-white border-orange-600",
          Medium: "bg-yellow-500 text-black border-yellow-600",
          Low: "bg-blue-500 text-white border-blue-600",
          Log: "bg-muted text-muted-foreground",
        };
        return (
          <Link href={`/hosts/${h.id}`} className="inline-block">
            <Badge className={`text-xs ${styles[sev] ?? ""}`} title={`${h.vuln.total} findings totali`}>
              {sev}
            </Badge>
          </Link>
        );
      }
      case "vuln_counts": {
        if (!h.vuln) return <span className="text-muted-foreground text-xs">—</span>;
        const { critical, high, medium } = h.vuln;
        if (critical === 0 && high === 0 && medium === 0)
          return <span className="text-muted-foreground text-xs">—</span>;
        const sep = <span className="text-muted-foreground">/</span>;
        return (
          <span className="text-xs font-mono whitespace-nowrap" title="Critical / High / Medium">
            <span className={critical > 0 ? "text-red-600 font-semibold" : "text-muted-foreground"}>{critical}</span>
            {sep}
            <span className={high > 0 ? "text-orange-600 font-semibold" : "text-muted-foreground"}>{high}</span>
            {sep}
            <span className={medium > 0 ? "text-yellow-600 font-semibold" : "text-muted-foreground"}>{medium}</span>
          </span>
        );
      }
      case "profilo": {
        // Cella "Profilo": una pastiglia di 4 icone che rappresentano le
        // integrazioni a cui l'host è (o non è) agganciato. Le icone "verdi"
        // sono link diretti alla risorsa; le grigie sono placeholder informativi.
        // L'icona Discovery (Boxes) è stata rimossa perché sempre attiva = ridondante.
        // Wazuh è placeholder: l'integrazione SIEM/HIDS è in roadmap.
        const isManaged = !!h.device_id;
        const isAsset = !!h.asset_id;
        const lnms = librenmsMap.get(`${h.network_id}:${h.ip}`);
        const lnmsDeviceLink = lnms && librenmsUrl
          ? librenmsDevicePath(librenmsUrl, lnms.librenms_device_id)
          : null;

        return (
          <span className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {/* Dispositivo gestito → /devices/:id */}
            {isManaged ? (
              <Link
                href={`/devices/${h.device_id}`}
                title={`Apri dispositivo${h.device_name ? ` — ${h.device_name}` : ""}`}
                className="inline-flex items-center text-blue-600 hover:text-blue-700"
              >
                <Wrench className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <span title="Host non promosso a dispositivo" className="inline-flex items-center text-muted-foreground/30">
                <Wrench className="h-3.5 w-3.5" />
              </span>
            )}

            {/* Asset NIS2 → /inventory/:asset_id */}
            {isAsset ? (
              <Link
                href={`/inventory/${h.asset_id}`}
                title={`Apri asset NIS2${h.asset_tag ? ` — ${h.asset_tag}` : ""}`}
                className="inline-flex items-center text-emerald-600 hover:text-emerald-700"
              >
                <Package className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <span title="Host non registrato come asset NIS2" className="inline-flex items-center text-muted-foreground/30">
                <Package className="h-3.5 w-3.5" />
              </span>
            )}

            {/* LibreNMS → link esterno se ID + URL configurati, badge interno altrimenti */}
            {lnms ? (
              lnmsDeviceLink ? (
                <a
                  href={lnmsDeviceLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Apri in LibreNMS — #${lnms.librenms_device_id}`}
                  className="inline-flex items-center text-success hover:opacity-80"
                >
                  <Activity className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span title={`In LibreNMS — #${lnms.librenms_device_id} (URL non configurato)`} className="inline-flex items-center text-success">
                  <Activity className="h-3.5 w-3.5" />
                </span>
              )
            ) : (
              <span title="Non monitorato in LibreNMS — usa il menu Azioni per aggiungerlo" className="inline-flex items-center text-muted-foreground/30">
                <Activity className="h-3.5 w-3.5" />
              </span>
            )}

            {/* Wazuh — icona attiva: presente=Shield colorato (verde/rosso), assente=PlusCircle grigio
                (apre dialog enrollment con comandi install per Linux/Windows). */}
            <WazuhHostBadge
              hostId={h.id}
              hostName={h.hostname ?? h.custom_name ?? null}
              hostIp={h.ip}
              prefetched={wazuhMap.get(h.id) ?? null}
              mode="icon"
            />

            {/* MeshCentral — presenza RMM agent (3 stati: assente/attivo/stale).
                Stato prefetchato in batch (meshMap), nessuna fetch per-riga. */}
            <MeshCentralHostBadge
              hostId={h.id}
              mesh={meshMap.get(h.id) ?? null}
              mode="icon"
            />

            {/* Accesso rapido: desktop remoto senza agente (RDP via MeshCentral) e
                terminale SSH di DA-IPAM. Colorati se la scansione ha visto la porta,
                grigi ma cliccabili altrimenti (la scansione veloce può non vederla). */}
            {senzaAgenteOn && admin && (
              <Link
                href={`/rmm/${h.id}/senza-agente?p=rdp`}
                title={porteAperte(h.open_ports ?? null).includes(3389)
                  ? "Desktop remoto (RDP)"
                  : "Desktop remoto (RDP) — la scansione non ha visto la porta 3389"}
                className={porteAperte(h.open_ports ?? null).includes(3389)
                  ? "inline-flex items-center text-primary hover:opacity-80"
                  : "inline-flex items-center text-muted-foreground/40 hover:text-primary"}
              >
                <Monitor className="h-3.5 w-3.5" />
              </Link>
            )}
            {admin && (
              <button
                type="button"
                onClick={() => setSshTermRow(h)}
                title={porteAperte(h.open_ports ?? null).includes(22)
                  ? "Terminale SSH"
                  : "Terminale SSH — la scansione non ha visto la porta 22"}
                className={porteAperte(h.open_ports ?? null).includes(22)
                  ? "inline-flex items-center text-primary hover:opacity-80"
                  : "inline-flex items-center text-muted-foreground/40 hover:text-primary"}
              >
                <TerminalIcon className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Multihomed — host con più IP correlati allo stesso device fisico.
                Icona Link2:
                - colore cyan-600 + tag "P" se è il primary del gruppo (riceve gli scan)
                - colore cyan-300 (più chiaro) se secondary (scan deduplicato sul primary)
                - grigia se non multihomed
                Cliccabile: porta al primary se secondary, al detail host se primary. */}
            {h.multihomed ? (
              h.multihomed.is_primary ? (
                <Link
                  href={`/objects/${h.id}`}
                  title={
                    `Multihomed PRIMARY — ${h.multihomed.peers.length + 1} interfacce (match: ${h.multihomed.match_type})\n`
                    + `Gli scan costosi (SNMP/test cred/software) girano su questo IP.\n`
                    + `• ${h.ip} (${h.network_name}) — primary (questo)\n`
                    + h.multihomed.peers.map((p) => `• ${p.ip} (${p.network_name})${p.is_primary ? " — primary" : ""}`).join("\n")
                  }
                  className="inline-flex items-center gap-0.5 text-cyan-600 hover:text-cyan-700 font-bold"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="text-[9px] leading-none">P</span>
                </Link>
              ) : (
                // v0.2.651: secondary ora cyan-600 (era cyan-300, poco visibile)
                // + badge "/N" col numero di interfacce del cluster per evidenziare
                // chiaramente che è un device multihomed e non un host isolato.
                <Link
                  href={h.multihomed.primary_host_id ? `/objects/${h.multihomed.primary_host_id}` : `/objects/${h.id}`}
                  title={
                    `Multihomed SECONDARY — scan deduplicato sul primary.\n`
                    + `Primary: ${h.multihomed.primary_ip ?? "(non assegnato)"}\n`
                    + `• ${h.ip} (${h.network_name}) — questo (secondary)\n`
                    + h.multihomed.peers.map((p) => `• ${p.ip} (${p.network_name})${p.is_primary ? " — primary" : ""}`).join("\n")
                  }
                  className="inline-flex items-center gap-0.5 text-cyan-600 hover:text-cyan-700"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="text-[9px] leading-none">/{h.multihomed.peers.length + 1}</span>
                </Link>
              )
            ) : (
              <span title="Single-homed: un solo IP per questo device" className="inline-flex items-center text-muted-foreground/30">
                <Link2 className="h-3.5 w-3.5" />
              </span>
            )}
          </span>
        );
      }
      case "asset_tag":
        return h.asset_id ? (
          <Link
            href={`/inventory/${h.asset_id}`}
            className="font-mono text-xs text-primary hover:underline"
            title={h.asset_categoria ?? ""}
          >
            {h.asset_tag ?? `#${h.asset_id}`}
          </Link>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        );
      case "software_scan":
        if (!h.last_software_scan_id || h.last_software_scan_apps == null) {
          return <span className="text-muted-foreground text-xs">—</span>;
        }
        return (
          <span className="text-xs whitespace-nowrap" title={h.last_software_scan_at ?? ""}>
            {h.last_software_scan_apps} app
          </span>
        );
      case "acquisizione":
        // Segno + parola (STILE-UI regola 7): ✓ con la data, «– mai» per un apparato non ancora letto.
        if (h.device_acquired) {
          return (
            <span className="inline-flex items-center gap-1 whitespace-nowrap" title="Inventario letto dall'apparato">
              <span aria-hidden className="font-semibold">✓</span>
              <span className="font-mono text-[13px]">{h.device_acquired_at ? formatDate(h.device_acquired_at) : "sì"}</span>
            </span>
          );
        }
        return h.device_id
          ? <span className="text-[13px] text-muted-foreground whitespace-nowrap" title="Apparato senza inventario letto: usa «Riscansiona dispositivo»">– mai</span>
          : <span className="text-muted-foreground text-xs">—</span>;
      default:
        return null;
    }
  }

  // Voci del menu di una riga: le stesse nei tre puntini e nel tasto destro (Riccardo, 29/10).
  function vociAzioniRiga(h: EnrichedHost, k: KitMenu) {
    const isDev = h.device_id != null;
    const busyHere = isDev && rowActionBusy?.id === h.device_id;
    const label = h.hostname || h.ip;
    const lnms = librenmsMap.get(`${h.network_id}:${h.ip}`);
    const isAddingLnms = librenmsAdding.has(h.id);
    // Multihomed secondary: disabilita le azioni device-scan che
    // lato server rifiuterebbero con 409 (vedi route /api/devices/*/{query,test,software-scan}).
    // L'utente vede UNA spiegazione coerente invece di un errore generico.
    const isMhSecondary = !!(h.multihomed && !h.multihomed.is_primary);
    const mhPrimaryIp = h.multihomed?.primary_ip ?? null;
    const mhSecondaryHint = mhPrimaryIp
      ? `Secondary multihomed — esegui sul primary ${mhPrimaryIp}`
      : "Secondary multihomed — esegui sul primary";
    const lnmsDeviceLink = lnms && librenmsUrl
      ? librenmsDevicePath(librenmsUrl, lnms.librenms_device_id)
      : null;
    return (
      <>
        {/* v0.2.601: dal menu sempre alla scheda asset unica /objects/[id].
            Se isDev → ?edit=1 auto-apre EditDeviceDialog.
            Se !isDev (host non promosso) → ?promote=1 auto-apre RendiApparatoDialog. */}
        <k.Voce
          render={
            <Link href={`/objects/${h.id}${!admin ? "" : isDev ? "?edit=1" : "?promote=1"}`}>
              <Pencil className="h-3.5 w-3.5" />
              {!admin ? "Apri la scheda" : isDev ? "Modifica dispositivo" : "Promuovi a dispositivo"}
            </Link>
          }
        />
        {isDev && admin && (
          <>
            <k.Voce
              disabled={busyHere || isMhSecondary}
              onClick={() => handleRowTestCred(h.device_id!)}
              title={isMhSecondary ? mhSecondaryHint : undefined}
            >
              <ShieldCheck className={`h-3.5 w-3.5 ${rowActionBusy?.kind === "test" && busyHere ? "animate-pulse" : ""}`} />
              Testa credenziali device
              {isMhSecondary && <span className="ml-auto text-[10px] text-muted-foreground">MH</span>}
            </k.Voce>
            <k.Voce
              disabled={busyHere || isMhSecondary}
              onClick={() => handleRowRescan(h.device_id!)}
              title={isMhSecondary ? mhSecondaryHint : undefined}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rowActionBusy?.kind === "query" && busyHere ? "animate-spin" : ""}`} />
              Riscansiona dispositivo
              {isMhSecondary && <span className="ml-auto text-[10px] text-muted-foreground">MH</span>}
            </k.Voce>
          </>
        )}
        {admin && (
        <>
        <k.Voce onClick={() => openTestForRow(h)}>
          <KeyRound className="h-3.5 w-3.5" />
          Test credenziali host
        </k.Voce>

        {/* Installa agent/moduli (Windows/WinRM): Chocolatey,
            MeshAgent RMM, GLPI inventario, Wazuh. Riusa gli
            endpoint /api/patch/* verificati; la validazione
            Windows/WinRM è lato server. */}
        <k.Voce onClick={() => setInstallAgentsRow(h)}>
          <Package className="h-3.5 w-3.5" />
          Installa agent/moduli
        </k.Voce>

        {/* Terminale SSH interattivo (host con credenziali SSH salvate) */}
        <k.Voce onClick={() => setSshTermRow(h)}>
          <TerminalIcon className="h-3.5 w-3.5" />
          Terminale SSH
        </k.Voce>

        {/* Desktop remoto senza agente, aperto dal server MeshCentral
            dell'appliance (solo con modulo e flag accesi). */}
        {senzaAgenteOn && (
          <>
            <k.Voce
              render={
                <Link href={`/rmm/${h.id}/senza-agente?p=rdp`}>
                  <Monitor className="h-3.5 w-3.5" />
                  Desktop remoto (RDP)
                </Link>
              }
            />
            <k.Voce
              render={
                <Link href={`/rmm/${h.id}/senza-agente?p=vnc`}>
                  <Monitor className="h-3.5 w-3.5" />
                  VNC
                </Link>
              }
            />
          </>
        )}

        </>
        )}

        {/* Apri un servizio web dell'host in una tab separata (porta/schema editabili) */}
        <k.Voce
          onClick={() => {
            const url = window.prompt(
              `Apri servizio web su ${h.ip} (modifica schema/porta):`,
              `https://${h.ip}`,
            );
            if (url) window.open(url, "_blank", "noopener,noreferrer");
          }}
        >
          <Globe className="h-3.5 w-3.5" />
          Apri web (http/s)
        </k.Voce>

        <k.Separatore />

        {/* Integrazione LibreNMS */}
        {lnms ? (
          lnmsDeviceLink ? (
            <k.Voce
              render={
                <a href={lnmsDeviceLink} target="_blank" rel="noopener noreferrer">
                  <Activity className="h-3.5 w-3.5 text-success" />
                  Apri in LibreNMS
                  <ExternalLink className="h-3 w-3 ml-auto opacity-50" />
                </a>
              }
            />
          ) : (
            <k.Voce disabled>
              <Activity className="h-3.5 w-3.5 text-success" />
              In LibreNMS (URL non configurato)
            </k.Voce>
          )
        ) : admin ? (
          <k.Voce
            disabled={isAddingLnms}
            onClick={() => addHostToLibreNMS(h)}
          >
            {isAddingLnms
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : <PlusCircle className="h-3.5 w-3.5" />}
            Aggiungi a LibreNMS
          </k.Voce>
        ) : null}

        {/* Wazuh: stato informativo nel menu kebab. L'azione (apri dashboard /
            enrollment) sta sull'icona Shield della colonna "Profilo" che apre
            il rispettivo dialog. */}
        {(() => {
          const ws = wazuhMap.get(h.id);
          if (ws) {
            const c = ws.status === "active"
              ? "text-emerald-600"
              : "text-rose-600";
            return (
              <k.Voce disabled>
                <Shield className={`h-3.5 w-3.5 ${c}`} />
                <span className={c}>In Wazuh ({ws.status ?? "?"})</span>
              </k.Voce>
            );
          }
          return (
            <k.Voce disabled>
              <ShieldAlert className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-muted-foreground">Aggiungi a Wazuh (icona profilo)</span>
            </k.Voce>
          );
        })()}

        {admin && <k.Separatore />}

        {!admin ? null : isDev ? (
          <k.Voce
            variant="destructive"
            disabled={busyHere}
            onClick={() => handleRowDeleteDevice(h.device_id!, label)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Elimina dispositivo
          </k.Voce>
        ) : (
          <k.Voce
            variant="destructive"
            onClick={() => setDeleteHostRow(h)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Elimina host
          </k.Voce>
        )}
      </>
    );
  }

  function etichettaColonna(id: string): string {
    return COLUMNS.find((c) => c.id === id)?.label ?? id;
  }

  /** Dove si preme il tasto destro (o si tiene premuto col dito): fissa riga, colonna e valore della cella. */
  function puntaMenu(e: { target: EventTarget | null; stopPropagation: () => void }, h: EnrichedHost, colonna: string | null) {
    if (nelCampoDiTesto(e.target)) {
      // Nelle caselle di testo resta il menu del browser (copia/incolla).
      e.stopPropagation();
      bersaglioRef.current = null;
      return;
    }
    bersaglioRef.current = { host: h, colonna, valore: colonna ? getCellText(h, colonna) : "" };
  }

  function menuTastoDestro({ host: h, colonna, valore }: BersaglioMenu) {
    const filtrabile = colonna != null && colonnaFiltrabile(colonna);
    const leggibile = valoreLeggibile(valore);
    return (
      <>
        <ContextMenuLabel className="max-w-72 truncate" title={`${displayName(h) || h.ip} — ${h.ip}`}>
          {displayName(h) ? `${displayName(h)} · ${h.ip}` : h.ip}
        </ContextMenuLabel>
        <ContextMenuSeparator />
        {filtrabile && (
          <>
            <ContextMenuLabel className="max-w-72 truncate" title={valore}>
              {etichettaColonna(colonna)}: <span className="font-mono text-foreground">{leggibile}</span>
            </ContextMenuLabel>
            <ContextMenuItem onClick={() => setFiltriValore((f) => aggiungiFiltroValore(f, { colonna, valore, escludi: false }))}>
              <Filter className="h-3.5 w-3.5" />
              Mostra solo questo valore
            </ContextMenuItem>
            <ContextMenuItem onClick={() => setFiltriValore((f) => aggiungiFiltroValore(f, { colonna, valore, escludi: true }))}>
              <EyeOff className="h-3.5 w-3.5" />
              Nascondi questo valore
            </ContextMenuItem>
            {valore.trim() !== "" && valore !== "—" && (
              <ContextMenuItem
                onClick={() => {
                  void navigator.clipboard?.writeText(valore)
                    .then(() => toast.success("Copiato"))
                    .catch(() => toast.error("Il browser non permette di copiare"));
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copia il valore
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
          </>
        )}
        {vociAzioniRiga(h, KIT_TASTO_DESTRO)}
      </>
    );
  }

  // ---------- counts ----------
  const { online, offline, sconosciuti: unknown, accorpati, totale } = contatoriDiscovery(hosts, filtered);

  const pageAllSelected = pagedRows.length > 0 && pagedRows.every((h) => selectedIds.has(h.id));

  return (
    <div className="space-y-3">
      {/* Testata compatta (Riccardo, 20/10): titolo, contatori e filtri su una riga; la frase
          descrittiva e i quattro riquadri di conteggio occupavano ~260 px sopra la tabella. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-2xl font-bold tracking-tight">Apparati</h1>
            <span className="text-sm text-muted-foreground">
              <span
                className="font-semibold text-foreground"
                title={"Righe mostrate dopo i filtri: un apparato con più IP conta 1. Online, offline e sconosciuti sono lo stato della riga principale (il secondario offline si vede in «+N IP»)."}
              >{filtered.length}</span> apparati e host
              {filtered.length !== totale ? <span title="Tutte le righe dopo l'accorpamento, senza filtri"> di {totale}</span> : ""}
              {accorpati > 0 && <span title="IP secondari nascosti dentro le righe mostrate: si aprono dal «+N IP» della riga principale"> · {accorpati} IP accorpati</span>}
              {" · "}<span className="font-semibold text-success">● {online}</span> online
              {" · "}<span className="font-semibold text-destructive">○ {offline}</span> offline
              {" · "}<span className="font-semibold">{unknown}</span> sconosciuti
            </span>
          </div>

            <div className="flex flex-wrap gap-2 items-center">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cerca IP, MAC, nome..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-8 w-48 sm:w-56"
                />
              </div>

              {/* Barra compatta (Riccardo, 12/11/2026): le tendine stanno nel pannello a destra, i filtri accesi sono
                  etichette che si tolgono. Stessa forma della pagina della subnet. */}
              <Button variant="outline" onClick={() => setFiltriAperti(true)}>
                <Filter className="h-4 w-4 mr-1" />
                Filtri{filtriAttivi.length > 0 ? ` · ${filtriAttivi.length}` : ""}
              </Button>
              {filtriAttivi.map((f) => (
                <button
                  key={f.chiave}
                  type="button"
                  onClick={f.togli}
                  title="Togli questo filtro"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-primary/60 bg-primary/10 px-2 text-[13px] hover:bg-primary/20"
                >
                  {f.testo}
                  <X className="h-3 w-3" />
                </button>
              ))}
              {filtriAttivi.length > 1 && (
                <Button variant="ghost" size="sm" onClick={cancellaFiltri}>Togli tutti</Button>
              )}
              <span className="ml-auto" />
              <select
                aria-label="Colonne mostrate"
                title="Quali colonne mostrare"
                value={vista}
                onChange={(e) => setVista(e.target.value as typeof vista)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                {(["tutte", "inventario", "sicurezza", "rete"] as const).map((v) => (
                  <option key={v} value={v}>Colonne: {v === "tutte" ? "le tue" : VISTE[v].etichetta.toLowerCase()}</option>
                ))}
              </select>

              {/* Column picker */}
              <Button variant="outline" size="icon" title="Gestisci colonne (ordine + visibilità)" onClick={() => { setVista("tutte"); setColumnsDialogOpen(true); }}>
                <Columns3 className="h-4 w-4" />
              </Button>

              {/* Export CSV */}
              <EsportaElenco<EnrichedHost>
                compatto
                titolo="Apparati"
                nomeFile="apparati"
                colonne={colonneReportPdf}
                colonneCsv={colonneReportCsv}
                righe={sortedRows}
                filtri={[
                  qDebounced.trim() && `Ricerca: «${qDebounced.trim()}»`,
                  sortedRows.length !== hostVisibili.length && `Filtri accesi: ${sortedRows.length.toLocaleString("it-IT")} apparati su ${hostVisibili.length.toLocaleString("it-IT")}`,
                ]}
              />

              {/* Refresh */}
              <Button variant="outline" size="icon" onClick={fetchData} disabled={loading} title="Aggiorna">
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
      </div>

      <Sheet open={filtriAperti} onOpenChange={setFiltriAperti}>
        <SheetContent side="right" className="sm:max-w-sm overflow-y-auto" showCloseButton>
          <SheetHeader>
            <SheetTitle>Filtri</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-4 [&_[data-slot=select-trigger]]:w-full">
              {/* Status filter */}
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "")}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Stato" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutti</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="offline">Offline</SelectItem>
                  <SelectItem value="unknown">Sconosciuto</SelectItem>
                </SelectContent>
              </Select>

              {/* Classification filter */}
              <Select value={classFilter} onValueChange={(v) => setClassFilter(v ?? "")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Classificazione" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte</SelectItem>
                  {/* 11/11/2026: prima le categorie intere (solo quelle che hanno host), poi le classi col loro nome. */}
                  {categoriePresenti.map((g) => (
                    <SelectItem key={g.valore} value={g.valore}>{g.titolo}: tutte</SelectItem>
                  ))}
                  {classifications.map((c) => (
                    <SelectItem key={c} value={c}>{effectiveLabel(c)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Network filter */}
              <Select value={networkFilter} onValueChange={(v) => setNetworkFilter(v ?? "")}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Subnet" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte le subnet</SelectItem>
                  {networks.map(([id, n]) => (
                    <SelectItem key={id} value={id}>{n.name} ({n.cidr})</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Sistema (11/11/2026): vale per ogni categoria, server e macchine virtuali comprese. */}
              <Select value={sistemaFilter} onValueChange={(v) => setSistemaFilter(v ?? "")}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Sistema" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutti i sistemi</SelectItem>
                  {SISTEMI.map((x) => <SelectItem key={x.valore} value={x.valore}>{x.etichetta}</SelectItem>)}
                  <SelectItem value={SISTEMA_IGNOTO}>Non si sa</SelectItem>
                </SelectContent>
              </Select>

              {/* Produttore dal MAC (12/11/2026): l'elenco è quello dei valori trovati, dal più frequente. */}
              <Select value={produttoreFilter} onValueChange={(v) => setProduttoreFilter(v ?? "")}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Produttore" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutti i produttori</SelectItem>
                  {produttori.trovati.map((x) => <SelectItem key={x.valore} value={x.valore}>{x.valore} ({x.quanti})</SelectItem>)}
                  {produttori.ignoti > 0 && <SelectItem value={PRODUTTORE_IGNOTO}>Non si sa ({produttori.ignoti})</SelectItem>}
                </SelectContent>
              </Select>

              {/* Fisico o virtuale (11/11/2026): attributo a sé, non decide la categoria. */}
              <Select value={formaFilter} onValueChange={(v) => setFormaFilter(v ?? "")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Fisico o virtuale" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Fisici e virtuali</SelectItem>
                  {FORME.map((x) => <SelectItem key={x.valore} value={x.valore}>{x.etichetta}</SelectItem>)}
                  <SelectItem value={FORMA_IGNOTA}>Non si sa</SelectItem>
                </SelectContent>
              </Select>

              {/* Funzione (11/11/2026): che cosa fa l'apparato, riconosciuto dalle letture o messo a mano. */}
              <Select value={funzioneFilter} onValueChange={(v) => setFunzioneFilter(v ?? "")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Funzione" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte le funzioni</SelectItem>
                  {gruppiFunzioni().flatMap((g) => g.voci.map((v) => (
                    <SelectItem key={v.slug} value={v.slug}>{g.titolo} · {v.etichetta}</SelectItem>
                  )))}
                </SelectContent>
              </Select>

              {/* Vulnerability filter */}
              <Select value={vulnFilter} onValueChange={(v) => setVulnFilter((v ?? "") as "" | "critical_high" | "critical" | "with_findings")}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Vulnerabilità" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutti gli host</SelectItem>
                  <SelectItem value="critical">Con CVE Critical</SelectItem>
                  <SelectItem value="critical_high">Con CVE Critical o High</SelectItem>
                  <SelectItem value="with_findings">Con qualsiasi finding</SelectItem>
                </SelectContent>
              </Select>

              {/* Dati acquisiti: inventario letto dall'apparato (query o scansione Proxmox riuscita) */}
              <Select value={acqFilter} onValueChange={(v) => setAcqFilter((v ?? "") as FiltroAcquisizione)}>
                <SelectTrigger className="w-52" title="Apparati di cui DA-IPAM ha già letto l'inventario (modello, seriale, firmware…)">
                  <SelectValue placeholder="Dati acquisiti" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Dati acquisiti: tutti</SelectItem>
                  <SelectItem value="acquisiti">Solo con dati acquisiti</SelectItem>
                  <SelectItem value="non_acquisiti">Senza dati acquisiti</SelectItem>
                </SelectContent>
              </Select>

            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={soloDaRivedere} onCheckedChange={(v) => setSoloDaRivedere(v === true)} />
              Solo le righe da rivedere
            </label>
            <div className="flex justify-between gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={cancellaFiltri} disabled={filtriAttivi.length === 0}>Togli tutti</Button>
              <Button size="sm" onClick={() => setFiltriAperti(false)}>Mostra {filtered.length} righe</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Main table card */}
      <Card>
        <CardHeader className="pb-2">
          {/* Preset chips: filtro rapido per macro-categoria. Cliccando una chip
              attiva imposta classFilter al preset; il dropdown "Classificazione"
              resta utilizzabile per scelte fini. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {/* Riga «Vista» a tutta larghezza con la paginazione a destra (Riccardo, 20/10): sotto
              la scheda la paginazione occupava ~100 px, nella riga del titolo mandava a capo i filtri. */}
          <div className="flex w-full items-center gap-2">
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto" role="group" aria-label="Categoria">
              <Button variant={classFilter === "" ? "default" : "outline"} size="sm" className="h-7 shrink-0 text-[13px]" onClick={() => setClassFilter("")}>
                Tutti <span className="ml-1.5 tabular-nums opacity-70">{hostVisibili.length}</span>
              </Button>
              {categorieMadri.map((c) => (
                <Fragment key={c.valore}>
                  <Button
                    key={c.valore}
                    variant={c.attiva ? "default" : "outline"}
                    size="sm"
                    className="h-7 shrink-0 text-[13px]"
                    title={c.cosa}
                    onClick={() => setClassFilter(c.attiva ? "" : c.valore)}
                  >
                    {c.titolo} <span className="ml-1.5 tabular-nums opacity-70">{c.quanti}</span>
                  </Button>
                  {madreScelta !== null && c.valore === `${PREFISSO_GRUPPO}${madreScelta}` && figlie.map((f) => (
                  <Button
                    key={f.slug}
                    variant={classFilter === f.slug ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 shrink-0 border border-dashed text-[13px]"
                    title={`Solo «${f.etichetta}»`}
                    onClick={() => setClassFilter(classFilter === f.slug ? `${PREFISSO_GRUPPO}${madreScelta}` : f.slug)}
                  >
                    › {f.etichetta} <span className="ml-1.5 tabular-nums opacity-70">{f.quanti}</span>
                  </Button>
                ))}
                </Fragment>
              ))}
              <Link
                href="/controllo-classificazione"
                className="inline-flex h-7 shrink-0 items-center rounded-md px-2 text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                title="Controlla e correggi la classificazione"
              >
                Attribuzione
              </Link>
            </div>
            <div className="ml-auto shrink-0">
              <Pagination
                inTesta
                page={safeP}
                totalPages={totalPages}
                onPageChange={setPage}
                pageSize={pageSize}
                onPageSizeChange={handlePageSizeChange}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                total={sortedRows.length}
              />
            </div>
          </div>
          </div>
          {filtriValore.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-[13px] text-muted-foreground">Filtri dal tasto destro:</span>
              {filtriValore.map((f, i) => (
                <Button
                  key={`${f.colonna}:${f.valore}:${f.escludi}`}
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-[13px]"
                  title="Togli questo filtro"
                  onClick={() => setFiltriValore((prec) => togliFiltroValore(prec, i))}
                >
                  {f.escludi ? <EyeOff className="h-3.5 w-3.5" /> : <Filter className="h-3.5 w-3.5" />}
                  {etichettaColonna(f.colonna)} {f.escludi ? "≠" : "="} <span className="font-mono">{valoreLeggibile(f.valore)}</span>
                  <X className="h-3.5 w-3.5" />
                </Button>
              ))}
              {filtriValore.length > 1 && (
                <Button variant="ghost" size="sm" className="h-7 text-[13px] text-muted-foreground" onClick={() => setFiltriValore([])}>
                  Togli tutti
                </Button>
              )}
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {/* ── Barra selezione ── */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-primary/5 border-b">
              <span className="text-sm font-medium">
                {selectedIds.size} host selezionat{selectedIds.size === 1 ? "o" : "i"}
              </span>
              <Button size="sm" variant="default" className="gap-1.5" onClick={openBulkEdit}>
                <Pencil className="h-3.5 w-3.5" />
                Modifica multipla
              </Button>
              {admin && (
                <Button size="sm" variant="outline" className="gap-1.5"
                  onClick={() => setBersaglioAbituale({ hostIds: Array.from(selectedIds), etichetta: `${selectedIds.size} host selezionat${selectedIds.size === 1 ? "o" : "i"}`, attuale: null })}>
                  <Lock className="h-3.5 w-3.5" />
                  Utente abituale…
                </Button>
              )}
              {admin && (
                // Conferma le proposte (08/12/2026): delle righe scelte, le persone proposte dagli accessi diventano
                // assegnatarie di host e asset insieme; i casi dubbi restano in Assegnazione › Abbinamenti.
                <Button size="sm" variant="outline" className="gap-1.5" disabled={confermando} onClick={() => void confermaProposte()}>
                  <UserCheck className="h-3.5 w-3.5" />
                  Conferma le proposte
                </Button>
              )}
              <Button size="sm" variant="outline" className="gap-1.5" onClick={openAddDevices}>
                <PackagePlus className="h-3.5 w-3.5" />
                {selectedIds.size > 50 ? `Rendi apparato (50 su ${selectedIds.size})` : "Rendi apparato"}
              </Button>
              {selectedIds.size >= 2 && (
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setLinkSameDeviceOpen(true)}>
                  <Link2 className="h-3.5 w-3.5" />
                  Stesso device fisico
                </Button>
              )}
              {admin && selectedIds.size === 1 && (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5 text-[13px]" onClick={() => setUnisciOpen(true)}>
                    <Merge className="h-3.5 w-3.5" />
                    Unisci con…
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 text-[13px]" onClick={() => setSeparaOpen(true)}>
                    <Split className="h-3.5 w-3.5" />
                    Separa…
                  </Button>
                </>
              )}
              {admin && selectedIds.size >= 2 && (
                <Button size="sm" variant="outline" className="gap-1.5 text-[13px]" onClick={() => setUnisciOpen(true)}>
                  <Merge className="h-3.5 w-3.5" />
                  Unisci ({selectedIds.size})…
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={handleBulkUpdateAll}
                disabled={bulkScanRunning}
                title="Esegue query SNMP/ARP + inventario software sui device gia` promossi"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${bulkScanRunning ? "animate-spin" : ""}`} />
                {bulkScanRunning && bulkScanProgress
                  ? `${bulkScanProgress.current}/${bulkScanProgress.total} · ${bulkScanProgress.label}`
                  : "Aggiorna selezionati"}
              </Button>
              {admin && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setScansioneAutomaticaOpen(true)}
                  title="Crea un job che rilegge da solo gli apparati scelti, con le credenziali memorizzate"
                >
                  ↻ {selectedIds.size > 50 ? `Scansione automatica… (50 su ${selectedIds.size})` : "Scansione automatica…"}
                </Button>
              )}
              {admin && hosts.some((h) => selectedIds.has(h.id) && (h.campi_da_rivedere ?? "").trim() !== "") && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={confermaRivisti}
                  onClick={handleConfermaRivisti}
                  title="Toglie il segno «da rivedere» dagli host selezionati e dai loro apparati. Non cambia nessun valore."
                >
                  {confermaRivisti ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Conferma i campi letti
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={handleBulkCreateAssets}
                disabled={bulkAssetRunning}
                title="Crea/aggiorna asset NIS2 per gli host selezionati"
              >
                {bulkAssetRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Boxes className="h-3.5 w-3.5" />}
                Crea asset NIS2
              </Button>
              {admin && librenmsAttivo && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setLnmsBlocco(hosts.filter((h) => selectedIds.has(h.id)).map((h) => ({ id: h.id, nome: displayName(h) || h.ip, ip: h.ip })))}
                  title="Aggiunge gli host selezionati a LibreNMS, uno alla volta, senza aggiunta forzata"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Aggiungi a LibreNMS ({selectedIds.size})
                </Button>
              )}
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => setSelectedIds(new Set())}>
                <X className="h-3.5 w-3.5" />
                Deseleziona
              </Button>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-muted-foreground">Caricamento...</div>
          ) : hosts.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              Nessun host trovato. Esegui una scansione per popolare i dati.
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              Nessun risultato per i filtri selezionati.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table fissa riserva={40}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={pageAllSelected}
                        onCheckedChange={toggleSelectAllPage}
                      />
                    </TableHead>
                    <TableHead className="w-10 whitespace-nowrap text-center">Azioni</TableHead>
                    {colonneMostrate.map((col) => (
                      <SortableTableHead
                        key={col.id}
                        columnId={col.id}
                        sortColumn={sortColumn}
                        sortDirection={sortDirection}
                        onSort={onSort}
                        className="whitespace-nowrap"
                      >
                        {GLOSSARIO[col.id] ? (
                          <span title={GLOSSARIO[col.id]} className="underline decoration-dotted underline-offset-4 cursor-help">{col.label}</span>
                        ) : col.label}
                        {col.id === "utente_abituale" && abitualeInfo?.giroAcceso === false && (
                          <span className="ml-1 rounded border px-1 text-xs font-normal" title="Il giro degli accessi ai PC è spento per questo cliente: la colonna mostra solo le scelte a mano. Si accende in Opzioni, «Chi si collega ai PC».">giro spento</span>
                        )}
                      </SortableTableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <ContextMenu open={menuRiga !== null} onOpenChange={(o) => {
                  setMenuRiga(o ? bersaglioRef.current : null);
                  if (!o) bersaglioRef.current = null;
                }}>
                <ContextMenuTrigger render={<TableBody />}>
                  {pagedRows.map((h) => (
                    <TableRow
                      key={h.id}
                      className={`cursor-pointer hover:bg-muted/40 ${selectedIds.has(h.id) ? "bg-primary/5" : ""}`}
                      title="Prima lettura: OS, servizi, identità"
                      onClick={(e) => {
                        const el = e.target as HTMLElement;
                        if (el.closest("a, button, input, [role=checkbox], [role=menuitem]")) return;
                        setCassettoId(h.id);
                      }}
                    >
                      <TableCell className="py-2" onClick={(e) => e.stopPropagation()} onContextMenu={(e) => puntaMenu(e, h, null)} onTouchStart={(e) => puntaMenu(e, h, null)}>
                        <Checkbox
                          checked={selectedIds.has(h.id)}
                          onCheckedChange={() => toggleSelect(h.id)}
                        />
                      </TableCell>
                      <TableCell className="py-2 text-center" onContextMenu={(e) => puntaMenu(e, h, null)} onTouchStart={(e) => puntaMenu(e, h, null)}>
                        {/* Menu azioni "kebab" (tre puntini): contiene tutte le azioni
                            per riga. Estendibile aggiungendo nuove voci qui sotto
                            (es. Wazuh, esportazioni, sync verso integrazioni). */}
                        <div onClick={(e) => e.stopPropagation()} className="inline-flex">
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  title="Azioni (anche col tasto destro sulla riga)"
                                  aria-label={`Azioni per ${h.hostname || h.ip}`}
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              }
                            />
                            <DropdownMenuContent align="end" className="w-56">
                              {vociAzioniRiga(h, KIT_TENDINA)}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                      {colonneMostrate.map((col) => (
                        <TableCell key={col.id} className="py-2" onContextMenu={(e) => puntaMenu(e, h, col.id)} onTouchStart={(e) => puntaMenu(e, h, col.id)}>
                          {renderCell(h, col.id)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </ContextMenuTrigger>
                <ContextMenuContent className="w-64">{menuRiga && menuTastoDestro(menuRiga)}</ContextMenuContent>
                </ContextMenu>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ════════════════ DIALOG MODIFICA MULTIPLA HOST ════════════════ */}
      <FinestraUtenteAbituale bersaglio={bersaglioAbituale} onChiudi={() => setBersaglioAbituale(null)} onSalvato={() => void fetchData()} />
      <Dialog open={bulkEditOpen} onOpenChange={setBulkEditOpen}>
        <DialogContent className={`${DIALOG_PANEL_WIDE_CLASS} border-2 border-primary/30 shadow-2xl`}>
          <DialogHeader className="shrink-0 border-b border-border px-5 pt-5 pb-3 bg-muted/30">
            <DialogTitle className="text-lg flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />
              Modifica {selectedIds.size} host{selectedIds.size === 1 ? "" : ""}
            </DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Solo i campi <strong className="text-primary">attivi</strong> (riquadrati in blu) saranno applicati ai {selectedIds.size} host selezionati. Spunta la casella per attivare un campo.
            </p>
          </DialogHeader>
          <DialogScrollableArea className="max-h-[70vh] px-5 py-4">
            <div className="space-y-5">
              {/* ═══ Sezione 1: Campi host ═══ */}
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <div className="h-5 w-1 bg-primary rounded-full" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Campi sull&apos;host</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">

              {/* Classificazione */}
              <BulkFieldRow
                label="Classificazione"
                enabled={bulkForm.classification.enabled}
                onToggle={(v) => updateBulkField("classification", { enabled: v })}
              >
                <CategoriaInRiga
                  attuale={bulkForm.classification.value || null}
                  extra={vociCliente}
                  disabled={!bulkForm.classification.enabled}
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-left text-sm disabled:opacity-50"
                  onScegli={(v) => updateBulkField("classification", { value: v })}
                >
                  {bulkForm.classification.value ? effectiveLabel(bulkForm.classification.value) : "Scegli la categoria…"}
                </CategoriaInRiga>
              </BulkFieldRow>

              {/* Produttore */}
              <BulkFieldRow
                label="Produttore"
                enabled={bulkForm.device_manufacturer.enabled}
                onToggle={(v) => updateBulkField("device_manufacturer", { enabled: v })}
              >
                <Input
                  value={bulkForm.device_manufacturer.value ?? ""}
                  onChange={(e) => updateBulkField("device_manufacturer", { value: e.target.value || null })}
                  placeholder="Es: HP, Cisco, Ubiquiti..."
                  disabled={!bulkForm.device_manufacturer.enabled}
                />
              </BulkFieldRow>

              {/* Tipo assegnazione IP */}
              <BulkFieldRow
                label="Assegnazione IP"
                enabled={bulkForm.ip_assignment.enabled}
                onToggle={(v) => updateBulkField("ip_assignment", { enabled: v })}
              >
                <Select
                  value={bulkForm.ip_assignment.value}
                  onValueChange={(v) => updateBulkField("ip_assignment", { value: v ?? "static" })}
                  disabled={!bulkForm.ip_assignment.enabled}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="static">Statico</SelectItem>
                    <SelectItem value="dynamic">DHCP</SelectItem>
                    <SelectItem value="reserved">Riservato</SelectItem>
                    <SelectItem value="unknown">Sconosciuto</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              {/* Conosciuto */}
              <BulkFieldRow
                label="Host conosciuto"
                enabled={bulkForm.known_host.enabled}
                onToggle={(v) => updateBulkField("known_host", { enabled: v })}
              >
                <div className="flex items-center gap-2">
                  <Switch
                    checked={bulkForm.known_host.value === 1}
                    onCheckedChange={(v) => updateBulkField("known_host", { value: v ? 1 : 0 })}
                    disabled={!bulkForm.known_host.enabled}
                  />
                  <span className="text-xs text-muted-foreground">
                    {bulkForm.known_host.value === 1 ? "Si" : "No"}
                  </span>
                </div>
              </BulkFieldRow>

              {/* Note */}
              <BulkFieldRow
                label="Note"
                enabled={bulkForm.notes.enabled}
                onToggle={(v) => updateBulkField("notes", { enabled: v })}
              >
                <Input
                  value={bulkForm.notes.value ?? ""}
                  onChange={(e) => updateBulkField("notes", { value: e.target.value || null })}
                  placeholder="Note da applicare a tutti gli host..."
                  disabled={!bulkForm.notes.enabled}
                />
              </BulkFieldRow>

              {/* Credenziali */}
              <BulkFieldRow
                label="Assegna credenziale"
                enabled={bulkForm.credential_id.enabled}
                onToggle={(v) => updateBulkField("credential_id", { enabled: v })}
              >
                <div className="space-y-2">
                  <Select
                    value={bulkForm.credential_id.value != null ? String(bulkForm.credential_id.value) : "__empty__"}
                    onValueChange={(v) => updateBulkField("credential_id", { value: v === "__empty__" ? null : Number(v) })}
                    disabled={!bulkForm.credential_id.enabled}
                  >
                    <SelectTrigger><SelectValue placeholder="Seleziona credenziale..." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__empty__">— Seleziona —</SelectItem>
                      {/* Solo voci d'accesso: UniFi, Omada e AD il server le rifiuta per ogni protocollo (revisione 2c). */}
                      {vociDAccesso(credentials).map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name} ({etichettaTipo(c.credential_type)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Label className="text-[10px] text-muted-foreground">Protocollo</Label>
                      <Select
                        value={bulkForm.credential_protocol.value}
                        onValueChange={(v) => {
                          const port = v === "snmp" ? 161 : v === "winrm" ? 5985 : v === "api" ? 443 : 22;
                          updateBulkField("credential_protocol", { value: v ?? "ssh" });
                          updateBulkField("credential_port", { value: port });
                        }}
                        disabled={!bulkForm.credential_id.enabled}
                      >
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ssh">SSH</SelectItem>
                          <SelectItem value="snmp">SNMP</SelectItem>
                          <SelectItem value="winrm">WinRM</SelectItem>
                          <SelectItem value="api">API</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="w-20">
                      <Label className="text-[10px] text-muted-foreground">Porta</Label>
                      <Input
                        type="number" min={1} max={65535}
                        value={bulkForm.credential_port.value}
                        onChange={(e) => updateBulkField("credential_port", { value: Number(e.target.value) || 22 })}
                        className="h-8"
                        disabled={!bulkForm.credential_id.enabled}
                      />
                    </div>
                  </div>
                </div>
              </BulkFieldRow>
                </div>
              </div>

              {/* ═══ Sezione 2: Device gestiti ═══ */}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <div className="h-5 w-1 bg-blue-500 rounded-full" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Device gestiti</h3>
                </div>
                <p className="text-[10px] text-muted-foreground mb-2.5 pl-3">
                  Applicato solo agli host gia` promossi a network_device (linkati via IP).
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">

              <BulkFieldRow
                label="Tipologia device"
                enabled={bulkForm.device_type.enabled}
                onToggle={(v) => updateBulkField("device_type", { enabled: v })}
              >
                <Select
                  value={bulkForm.device_type.value || "__empty__"}
                  onValueChange={(v) => updateBulkField("device_type", { value: v === "__empty__" ? "" : v })}
                  disabled={!bulkForm.device_type.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona tipologia..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Seleziona —</SelectItem>
                    <SelectItem value="router">Router</SelectItem>
                    <SelectItem value="switch">Switch</SelectItem>
                    <SelectItem value="firewall">Firewall</SelectItem>
                    <SelectItem value="hypervisor">Hypervisor</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              <BulkFieldRow
                label="Vendor / Produttore"
                enabled={bulkForm.vendor.enabled}
                onToggle={(v) => updateBulkField("vendor", { enabled: v })}
              >
                <Select
                  value={bulkForm.vendor.value || "__empty__"}
                  onValueChange={(v) => updateBulkField("vendor", { value: v === "__empty__" ? "" : v })}
                  disabled={!bulkForm.vendor.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona vendor..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Seleziona —</SelectItem>
                    <SelectItem value="mikrotik">Mikrotik</SelectItem>
                    <SelectItem value="ubiquiti">Ubiquiti</SelectItem>
                    <SelectItem value="hp">HP</SelectItem>
                    <SelectItem value="cisco">Cisco</SelectItem>
                    <SelectItem value="omada">Omada</SelectItem>
                    <SelectItem value="stormshield">Stormshield</SelectItem>
                    <SelectItem value="proxmox">Proxmox</SelectItem>
                    <SelectItem value="vmware">VMware</SelectItem>
                    <SelectItem value="linux">Linux</SelectItem>
                    <SelectItem value="windows">Windows</SelectItem>
                    <SelectItem value="synology">Synology</SelectItem>
                    <SelectItem value="qnap">QNAP</SelectItem>
                    <SelectItem value="other">Altro</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              <BulkFieldRow
                label="Target scan"
                enabled={bulkForm.scan_target.enabled}
                onToggle={(v) => updateBulkField("scan_target", { enabled: v })}
              >
                <Select
                  value={bulkForm.scan_target.value || "__empty__"}
                  onValueChange={(v) => updateBulkField("scan_target", { value: v === "__empty__" ? "" : v })}
                  disabled={!bulkForm.scan_target.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona target..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Seleziona —</SelectItem>
                    <SelectItem value="windows">Windows</SelectItem>
                    <SelectItem value="linux">Linux</SelectItem>
                    <SelectItem value="proxmox">Proxmox</SelectItem>
                    <SelectItem value="vmware">VMware</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>
                </div>
              </div>

              {/* ═══ Sezione 3: Asset NIS2 ═══ */}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <div className="h-5 w-1 bg-emerald-500 rounded-full" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Asset NIS2</h3>
                </div>
                <p className="text-[10px] text-muted-foreground mb-2.5 pl-3">
                  Applicato solo agli host con un inventory_asset linkato.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">

              <BulkFieldRow
                label="Categoria NIS2"
                enabled={bulkForm.asset_categoria_nis2.enabled}
                onToggle={(v) => updateBulkField("asset_categoria_nis2", { enabled: v })}
              >
                <Select
                  value={bulkForm.asset_categoria_nis2.value || "__empty__"}
                  onValueChange={(v) => updateBulkField("asset_categoria_nis2", { value: v === "__empty__" ? "" : v })}
                  disabled={!bulkForm.asset_categoria_nis2.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona categoria..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Seleziona —</SelectItem>
                    <SelectItem value="server_dominio">Server di dominio</SelectItem>
                    <SelectItem value="server_applicativo">Server applicativo</SelectItem>
                    <SelectItem value="server_database">Server database</SelectItem>
                    <SelectItem value="server_backup">Server backup</SelectItem>
                    <SelectItem value="server_file">File server</SelectItem>
                    <SelectItem value="server_email">Server email</SelectItem>
                    <SelectItem value="endpoint_critico">Endpoint critico</SelectItem>
                    <SelectItem value="apparato_di_rete">Apparato di rete</SelectItem>
                    <SelectItem value="dispositivo_sicurezza">Dispositivo di sicurezza</SelectItem>
                    <SelectItem value="altro">Altro</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              <BulkFieldRow
                label="Criticità NIS2"
                enabled={bulkForm.asset_criticita_nis2.enabled}
                onToggle={(v) => updateBulkField("asset_criticita_nis2", { enabled: v })}
              >
                <Select
                  value={bulkForm.asset_criticita_nis2.value || "__empty__"}
                  onValueChange={(v) => updateBulkField("asset_criticita_nis2", { value: v === "__empty__" ? "" : v })}
                  disabled={!bulkForm.asset_criticita_nis2.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona criticità..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Seleziona —</SelectItem>
                    <SelectItem value="critica">Critica</SelectItem>
                    <SelectItem value="alta">Alta</SelectItem>
                    <SelectItem value="media">Media</SelectItem>
                    <SelectItem value="bassa">Bassa</SelectItem>
                  </SelectContent>
                </Select>
              </BulkFieldRow>
                </div>
              </div>
            </div>
          </DialogScrollableArea>
          <DialogFooter className="border-t border-border px-5 py-3 bg-muted/30">
            <Button variant="outline" onClick={() => setBulkEditOpen(false)} disabled={bulkSaving}>
              Annulla
            </Button>
            <Button onClick={handleBulkSave} disabled={bulkSaving} className="gap-2">
              {bulkSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Applica a {selectedIds.size} host
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════════════════ DIALOG RIEPILOGO BULK SCAN ════════════════ */}
      <Dialog open={bulkScanResultsOpen} onOpenChange={setBulkScanResultsOpen}>
        <DialogContent className={DIALOG_PANEL_WIDE_CLASS}>
          <DialogHeader className="shrink-0 border-b border-border/50 px-4 pt-4 pb-3">
            <DialogTitle>Riepilogo aggiornamento bulk</DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">
              {bulkScanResults.length} host processati ·{" "}
              <span className="text-emerald-600 font-medium">
                {bulkScanResults.filter((r) => r.query_status === "ok").length} OK
              </span>{" "}·{" "}
              <span className="text-red-600 font-medium">
                {bulkScanResults.filter((r) => r.query_status === "error").length} errore
              </span>{" "}·{" "}
              <span className="text-muted-foreground font-medium">
                {bulkScanResults.filter((r) => r.query_status === "skipped").length} skip
              </span>{" "}·{" "}
              <span className="text-blue-600 font-medium">
                {bulkScanResults.filter((r) => r.software_status === "ok").length} software OK
              </span>{" "}·{" "}
              <span className="text-amber-600 font-medium">
                {bulkScanResults.filter((r) => r.software_status === "error").length} software errore
              </span>
            </p>
          </DialogHeader>
          <DialogScrollableArea>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Host</TableHead>
                  <TableHead>Query</TableHead>
                  <TableHead>Software</TableHead>
                  <TableHead>Dettaglio</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bulkScanResults.map((r) => (
                  <TableRow key={r.host_id}>
                    <TableCell className="font-mono text-xs">
                      <Link href={`/hosts/${r.host_id}`} className="text-primary hover:underline">
                        {r.ip}
                      </Link>
                      <div className="text-[10px] text-muted-foreground">{r.name}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={
                        r.query_status === "ok"
                          ? "border-emerald-400 text-emerald-700 bg-emerald-50"
                          : r.query_status === "error"
                            ? "border-red-400 text-red-700 bg-red-50"
                            : "border-muted text-muted-foreground"
                      }>
                        {r.query_status === "ok" ? "OK" : r.query_status === "error" ? "Errore" : "Skip"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={
                        r.software_status === "ok"
                          ? "border-blue-400 text-blue-700 bg-blue-50"
                          : r.software_status === "error"
                            ? "border-amber-400 text-amber-700 bg-amber-50"
                            : "border-muted text-muted-foreground"
                      }>
                        {r.software_status === "ok" ? "OK"
                          : r.software_status === "error" ? "Errore"
                            : r.software_status === "not-applicable" ? "n/a" : "—"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs max-w-md">
                      {r.query_status === "error" && (
                        <div className="text-red-700 break-words">Query: {r.query_message}</div>
                      )}
                      {r.software_status === "error" && (
                        <div className="text-amber-700 break-words mt-0.5">Software: {r.software_message}</div>
                      )}
                      {r.query_status === "ok" && r.software_status === "ok" && (
                        <div className="text-muted-foreground">{r.software_message}</div>
                      )}
                      {r.query_status === "ok" && r.software_status === "not-applicable" && (
                        <div className="text-muted-foreground">{r.query_message}</div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DialogScrollableArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkScanResultsOpen(false)}>
              Chiudi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════════════════ FINESTRA RENDI APPARATO ════════════════ */}
      {lnmsBlocco && (
        <AggiuntaLibrenmsBlocco
          oggetti={lnmsBlocco}
          open
          onOpenChange={(v) => { if (!v) setLnmsBlocco(null); }}
          onAggiunto={(id, librenmsDeviceId) => {
            const h = hosts.find((x) => x.id === id);
            if (h) segnaInLibrenms(h, librenmsDeviceId);
          }}
        />
      )}

      {addDevicesOpen && selectedIds.size > 0 && (
        <RendiApparatoDialog
          hosts={hosts.filter((h) => selectedIds.has(h.id)).slice(0, 50)}
          open={addDevicesOpen}
          onOpenChange={setAddDevicesOpen}
          // Si tolgono dalla selezione solo gli host proposti, non quelli oltre i 50.
          onCreated={() => {
            const proposti = new Set(hosts.filter((h) => selectedIds.has(h.id)).slice(0, 50).map((h) => h.id));
            setSelectedIds((prec) => new Set([...prec].filter((id) => !proposti.has(id))));
            fetchData();
          }}
        />
      )}

      {/* ════════════════ FINESTRA SCANSIONE AUTOMATICA (J2) ════════════════ */}
      {admin && scansioneAutomaticaOpen && selectedIds.size > 0 && (
        <FinestraScansioneAutomatica
          modo="crea"
          open={scansioneAutomaticaOpen}
          onOpenChange={setScansioneAutomaticaOpen}
          // Agisce solo sugli id selezionati (al più 50 per job); la selezione resta dopo la creazione.
          hostIds={hosts.filter((h) => selectedIds.has(h.id)).slice(0, 50).map((h) => h.id)}
          selezionati={selectedIds.size}
          onRendiApparato={() => { setScansioneAutomaticaOpen(false); openAddDevices(); }}
        />
      )}

      {/* ════════════════ DIALOG CREA REGOLA FINGERPRINT ════════════════ */}
      {ruleHost && getRuleFingerprint() && (
        <CreateFingerprintRuleDialog
          open={createRuleOpen}
          onOpenChange={setCreateRuleOpen}
          fingerprint={getRuleFingerprint()!}
          currentClassification={ruleHost.classification}
          hostIp={ruleHost.ip}
          hostname={ruleHost.hostname}
        />
      )}

      {/* ════════════════ DIALOG ELIMINA HOST ════════════════ */}
      <Dialog open={deleteHostRow !== null} onOpenChange={(o) => { if (!o) setDeleteHostRow(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Elimina host
            </DialogTitle>
          </DialogHeader>
          {deleteHostRow && (
            <div className="space-y-2 text-sm">
              <p>
                Eliminare definitivamente l&apos;host <strong className="font-mono">{deleteHostRow.ip}</strong>
                {displayName(deleteHostRow) && <> (<span className="font-mono">{displayName(deleteHostRow)}</span>)</>}?
              </p>
              <p className="text-xs text-muted-foreground">
                Rimuove anche credenziali associate e binding. Operazione non reversibile.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteHostRow(null)} disabled={deleting}>Annulla</Button>
            <Button variant="destructive" onClick={handleDeleteHost} disabled={deleting}>
              {deleting ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />Eliminazione...</> : <><Trash2 className="h-4 w-4 mr-1.5" />Elimina</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════════════════ DIALOG TEST CREDENZIALI SU HOST ════════════════ */}
      <Dialog open={testHostRow !== null} onOpenChange={(o) => { if (!o) setTestHostRow(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              Test credenziali
            </DialogTitle>
          </DialogHeader>
          {testHostRow && (
            <div className="space-y-3">
              <div className="text-sm">
                Host: <strong className="font-mono">{testHostRow.ip}</strong>
              </div>
              <div>
                <Label className="text-xs">Credenziale</Label>
                <Select
                  value={testRowCredId}
                  onValueChange={(v) => {
                    const val = v ?? "";
                    setTestRowCredId(val);
                    const cred = credentials.find((c) => String(c.id) === val);
                    if (cred) setTestRowPort(defaultPortFor(cred.credential_type));
                  }}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Seleziona credenziale" />
                  </SelectTrigger>
                  <SelectContent>
                    {credentials.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name} <span className="text-muted-foreground text-xs">({etichettaTipo(c.credential_type)})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Porta (opzionale)</Label>
                <Input
                  className="mt-1"
                  value={testRowPort}
                  onChange={(e) => setTestRowPort(e.target.value)}
                  placeholder="es. 22, 161, 5985"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTestHostRow(null)} disabled={testRowRunning}>Annulla</Button>
            <Button onClick={handleTestRowCredential} disabled={testRowRunning || !testRowCredId}>
              {testRowRunning ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />Test in corso...</> : <><Activity className="h-4 w-4 mr-1.5" />Esegui test</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Installa agent/moduli sull'host selezionato dal kebab (Windows/WinRM) */}
      {installAgentsRow && (
        <InstallAgentsDialog
          hostId={installAgentsRow.id}
          hostLabel={displayName(installAgentsRow) || installAgentsRow.ip}
          open={installAgentsRow !== null}
          onOpenChange={(o) => { if (!o) setInstallAgentsRow(null); }}
        />
      )}

      {/* Terminale SSH interattivo sull'host selezionato dal kebab */}
      {sshTermRow && (
        <SshTerminalDialog
          hostId={sshTermRow.id}
          hostLabel={displayName(sshTermRow) || sshTermRow.ip}
          open={sshTermRow !== null}
          onOpenChange={(o) => { if (!o) setSshTermRow(null); }}
        />
      )}

      {/* v0.2.594+: bulk link manuale "stesso device fisico" */}
      <LinkIpsDialog
        open={linkSameDeviceOpen}
        onOpenChange={setLinkSameDeviceOpen}
        preSelectedHostIds={Array.from(selectedIds)}
        preSelectedHostLabels={Object.fromEntries(
          hosts
            .filter((h) => selectedIds.has(h.id))
            .map((h) => [h.id, `${h.ip}${h.hostname ? ` (${h.hostname})` : ""}`])
        )}
        onLinked={() => { setSelectedIds(new Set()); fetchData(); }}
      />

      {/* Unioni a mano sulla mappa: i dialoghi stanno montati solo da aperti, con la selezione di quel momento */}
      {unisciOpen && selectedIds.size > 0 && (() => {
        const scelti = Array.from(selectedIds).map((id) => `host:${id}`);
        const primo = hosts.find((h) => h.id === Array.from(selectedIds)[0]);
        return (
          <UnisciDialog
            open
            onOpenChange={setUnisciOpen}
            da={scelti[0]}
            nomeDa={primo?.hostname || primo?.ip || scelti[0]}
            scelti={scelti.length >= 2 ? scelti : undefined}
            onFatto={() => { setUnisciOpen(false); setSelectedIds(new Set()); void fetchData(); }}
          />
        );
      })()}
      {separaOpen && selectedIds.size === 1 && (() => {
        const id = Array.from(selectedIds)[0];
        return (
          <SeparaDialog
            open
            onOpenChange={setSeparaOpen}
            oggetto={`host:${id}`}
            onFatto={() => { setSeparaOpen(false); setSelectedIds(new Set()); void fetchData(); }}
          />
        );
      })()}

      {/* v0.2.628: Preset chip manager */}
      <PresetsDialog
        open={presetsDialogOpen}
        onOpenChange={setPresetsDialogOpen}
        presets={presets}
        availableClassifications={effectiveClassifications}
        getLabel={effectiveLabel}
        onSave={(next) => {
          setPresets(next);
          savePresets(next);
        }}
        onReset={() => {
          setPresets(DEFAULT_CLASS_PRESETS);
          savePresets(DEFAULT_CLASS_PRESETS);
        }}
      />

      {/* v0.2.624: Column manager in Dialog dedicato (Base UI Menu non ammette
          button arbitrari come children → errore #31). */}
      <Dialog open={columnsDialogOpen} onOpenChange={setColumnsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="border-b border-border/50 px-4 pt-4 pb-3">
            <DialogTitle>Gestisci colonne</DialogTitle>
          </DialogHeader>
          <DialogScrollableArea className="px-4 py-3 max-h-[60vh]">
            <div className="flex gap-2 mb-3">
              <Button variant="outline" size="sm" onClick={showAll}>Mostra tutte</Button>
              <Button variant="outline" size="sm" onClick={resetCols}>Predefinite</Button>
            </div>

            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-2">
              Ordine attuale ({orderedVisibleCols.length} visibili)
            </div>
            <div className="border rounded-md divide-y mb-4">
              {orderedVisibleCols.map((col, idx) => {
                const isLocked = ALWAYS_VISIBLE.has(col.id);
                return (
                  <div key={col.id} className="flex items-center gap-1 px-2 py-1.5 hover:bg-muted/40">
                    <span className="text-[10px] text-muted-foreground font-mono w-6 text-center">{idx + 1}</span>
                    <span className="flex-1 text-sm truncate" title={col.label}>{col.label}</span>
                    <button
                      type="button"
                      disabled={idx === 0 || isLocked}
                      onClick={() => moveCol(col.id, -1)}
                      title="Sposta su"
                      className="p-1 rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedVisibleCols.length - 1 || isLocked}
                      onClick={() => moveCol(col.id, 1)}
                      title="Sposta giù"
                      className="p-1 rounded hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => toggleCol(col.id)}
                      title={isLocked ? "Colonna sempre visibile" : "Nascondi colonna"}
                      className="p-1 rounded hover:bg-destructive/15 hover:text-destructive disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium mb-2">
              Tutte le colonne disponibili
            </div>
            {Object.entries(GROUP_LABELS).map(([group, label]) => {
              const colsInGroup = COLUMNS.filter((c) => c.group === group);
              if (colsInGroup.length === 0) return null;
              return (
                <div key={group} className="mb-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground/60 px-1 pb-1">{label}</div>
                  <div className="grid grid-cols-2 gap-1">
                    {colsInGroup.map((col) => {
                      const checked = columnOrder.includes(col.id);
                      const isLocked = ALWAYS_VISIBLE.has(col.id);
                      return (
                        <label
                          key={col.id}
                          className={`flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-muted/60 cursor-pointer ${checked ? "bg-primary/5" : ""} ${isLocked ? "opacity-60 cursor-not-allowed" : ""}`}
                          title={isLocked ? "Sempre visibile" : checked ? `Nascondi ${col.label}` : `Mostra ${col.label}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isLocked}
                            onChange={() => toggleCol(col.id)}
                            className="h-3.5 w-3.5 rounded border-border accent-primary"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </DialogScrollableArea>
          <DialogFooter className="px-4 py-3 border-t border-border/50">
            <Button variant="outline" onClick={() => setColumnsDialogOpen(false)}>Chiudi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CassettoHost hostId={cassettoId} onClose={() => setCassettoId(null)} />
    </div>
  );
}

/** Riga campo bulk con checkbox abilita/disabilita + controllo.
 * Quando abilitata mostra accent border + background leggero per evidenziare i
 * campi attivi nel batch. Quando disabilitata mantiene label leggibile (no grigio
 * spento) ma riduce contrasto del controllo. */
function BulkFieldRow({
  label, enabled, onToggle, children, hint,
}: {
  label: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label
      className={`relative flex items-start gap-3 rounded-lg border p-3 transition-all cursor-pointer ${
        enabled
          ? "border-primary/60 bg-primary/5 shadow-sm"
          : "border-border bg-background hover:border-muted-foreground/40"
      }`}
    >
      <div className="pt-0.5 shrink-0">
        <Checkbox checked={enabled} onCheckedChange={onToggle} className={enabled ? "border-primary" : ""} />
      </div>
      <div className={`flex-1 space-y-1 min-w-0 ${enabled ? "" : "opacity-70"}`}>
        <div className="flex items-center gap-2">
          <Label className={`text-xs font-semibold cursor-pointer ${enabled ? "text-foreground" : "text-foreground/80"}`}>{label}</Label>
          {enabled && <Badge variant="outline" className="text-[9px] py-0 border-primary/60 text-primary">attivo</Badge>}
        </div>
        {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
        <div className={enabled ? "" : "pointer-events-none"}>
          {children}
        </div>
      </div>
    </label>
  );
}
