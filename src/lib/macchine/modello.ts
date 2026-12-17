/**
 * «Macchine» (Riccardo, 16/12/2026, tavola approvata): la forma comune di una macchina virtuale, da qualunque hypervisor
 * venga. Tre lettori puri portano qui ciò che IPAM ha già salvato: la scansione Proxmox dell'apparato e gli snapshot dei
 * collector VMware e Windows (Hyper-V). Quello che una fonte non dà resta `null`: la pagina lo dice, non lo inventa.
 */
import type { z } from "zod";
import type { VirtualizationData, VcenterData } from "@/lib/acquisition/vmware-schema";
import type { clusterNodesSchema, guestsSchema } from "@/lib/acquisition/sistema-schema";
import { macOf, parseProxmoxScan } from "@/lib/topology/vms";

export type Piattaforma = "proxmox" | "vmware" | "hyperv";
export const NOME_PIATTAFORMA: Readonly<Record<Piattaforma, string>> = { proxmox: "Proxmox VE", vmware: "VMware ESXi", hyperv: "Hyper-V" };

export interface DiscoMacchina { gb: number | null; dove: string | null }

export interface MacchinaLetta {
  /** Identifica la macchina fra una lettura e l'altra: regge il cambio di nodo, serve all'abbinamento a mano. */
  chiave: string;
  nome: string;
  tipo: "vm" | "lxc";
  accesa: boolean;
  nodo: string;
  /** Numero della VM in Proxmox; le altre piattaforme non ne hanno uno da mostrare. */
  numero: number | null;
  ips: string[];
  macs: string[];
  vlan: string[];
  ponti: string[];
  cpu: number | null;
  ramGb: number | null;
  dischi: DiscoMacchina[];
  sistema: string | null;
  /** Il nome che la macchina ha dentro (VMware Tools). */
  nomeInterno: string | null;
  /** L'agente dentro la macchina risponde; null = la fonte non lo dice o non serve (container, Hyper-V). */
  agente: boolean | null;
  accesaDaSecondi: number | null;
}

export interface NodoLetto {
  nome: string;
  ips: string[];
  core: number | null;
  ramGb: number | null;
  cpuPct: number | null;
  ramPct: number | null;
  versione: string | null;
}

export interface LetturaHypervisor {
  deviceId: number;
  piattaforma: Piattaforma;
  lettoIl: string | null;
  nodi: NodoLetto[];
  macchine: MacchinaLetta[];
  /** Più riquadri dallo stesso apparato (un vCenter: uno per cluster). Assente = `piattaforma|deviceId`. */
  gruppo?: string;
  /** L'apparato che l'ha letto gestisce i nodi ma non è uno di loro (vCenter): un nodo solo non è l'apparato. */
  gestore?: boolean;
}

type Guest = z.infer<typeof guestsSchema>[number];
type NodoCluster = z.infer<typeof clusterNodesSchema>[number];

const GIB = 1024 ** 3;
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);
const testo = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const numero = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const positivo = (v: unknown): number | null => { const n = numero(v); return n !== null && n > 0 ? n : null; };
const unici = (v: Array<string | null>): string[] => [...new Set(v.filter((x): x is string => x !== null && x !== ""))];
const tondo = (n: number): number => Math.round(n * 10) / 10;
export const gibDaByte = (b: string | null | undefined): number | null => (b == null ? null : tondo(Number(b) / GIB));
const eIpv4 = (ip: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && !ip.startsWith("127.") && !ip.startsWith("169.254.");

/** «32G», «512M», «1T» di Proxmox in GB. */
function gbDaTaglia(v: unknown): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*([KMGT])?/i.exec(testo(v) ?? "");
  if (!m) return null;
  const per = { K: 1 / 1024 ** 2, M: 1 / 1024, G: 1, T: 1024 }[(m[2] ?? "G").toUpperCase()] ?? 1;
  return tondo(Number(m[1]) * per);
}

/** CPU in uso e tempo di accensione: il collector li legge, la scansione salvata no. Valgono solo se della stessa lettura. */
export interface ExtraProxmox { lettoIl: string; nodi: NodoCluster[]; guests: Guest[] }

export function daProxmox(deviceId: number, raw: string | null, extra: ExtraProxmox | null = null): LetturaHypervisor | null {
  const { vms, hosts } = parseProxmoxScan(deviceId, raw);
  if (vms.length === 0 && hosts.length === 0) return null;
  const json = rec(JSON.parse(raw as string));
  const grezze = lista(json.vms);
  const grezzi = lista(json.hosts);
  const lettoIl = testo(json.scanned_at);
  const x = extra && lettoIl && Date.parse(extra.lettoIl) === Date.parse(lettoIl) ? extra : null;
  return {
    deviceId, piattaforma: "proxmox", lettoIl,
    nodi: hosts.map((h) => {
      const g = grezzi.find((r) => testo(r.hostname) === h.hostname) ?? {};
      const frazione = x?.nodi.find((n) => n.name === h.hostname)?.cpu_fraction ?? null;
      const ram = numero(g.memory_usage_percent);
      const versione = testo(g.proxmox_version);
      return {
        nome: h.hostname, ips: h.ips.filter(eIpv4), core: positivo(g.cpu_total_cores), ramGb: positivo(g.memory_total_gb),
        cpuPct: frazione === null ? null : Math.round(frazione * 100), ramPct: ram === null ? null : Math.round(ram), versione,
      };
    }),
    macchine: vms.map((v) => {
      const g = grezze.find((r) => numero(r.vmid) === v.vmid && (testo(r.node) ?? "") === v.node) ?? {};
      const reti = lista(g.networks_details);
      const dischi = lista(g.disks_details).map((d) => ({ gb: gbDaTaglia(d.size), dove: testo(d.storage) })).filter((d) => d.gb !== null);
      const totale = positivo(g.disk_gb);
      const ram = positivo(g.memory_mb);
      const lxc = v.type === "lxc";
      const accesa = v.status === "running";
      return {
        chiave: `px|${deviceId}|${v.vmid}`, nome: v.name, tipo: lxc ? "lxc" as const : "vm" as const, accesa, nodo: v.node, numero: v.vmid,
        ips: v.ips.filter(eIpv4), macs: v.macs, vlan: unici(reti.map((r) => testo(r.vlan))), ponti: unici(reti.map((r) => testo(r.bridge))),
        cpu: positivo(g.maxcpu), ramGb: ram === null ? null : tondo(ram / 1024),
        dischi: dischi.length > 0 ? dischi : totale === null ? [] : [{ gb: tondo(totale), dove: null }],
        // L'API scrive `agent` come «1», «0» o «1,fstrim_cloned_disks=1».
        sistema: null, nomeInterno: null, agente: lxc ? null : /^(1|enabled=1)/.test(String(g.agent ?? "")),
        accesaDaSecondi: accesa ? positivo(x?.guests.find((q) => q.vmid === v.vmid && q.node === v.node)?.uptime_seconds) : null,
      };
    }),
  };
}

export function daVmware(deviceId: number, nome: string, d: VirtualizationData, lettoIl: string, versione: string | null = null): LetturaHypervisor {
  const mhz = d.hardware.cpu_mhz && d.hardware.cpu_cores ? d.hardware.cpu_mhz * d.hardware.cpu_cores : null;
  const ramGb = gibDaByte(d.hardware.memory_bytes);
  const vlanDi = new Map(d.portgroups.map((p) => [p.name, p.vlan_id]));
  const datastore = new Map(d.datastores.map((x) => [x.ref, x.name]));
  return {
    deviceId, piattaforma: "vmware", lettoIl,
    nodi: [{
      nome, ips: unici(d.vmkernel.map((v) => v.ipv4_address)).filter(eIpv4), core: d.hardware.cpu_cores, ramGb,
      cpuPct: mhz && d.runtime.cpu_usage_mhz !== null ? Math.round((d.runtime.cpu_usage_mhz / mhz) * 100) : null,
      ramPct: ramGb && d.runtime.memory_usage_mib !== null ? Math.round((d.runtime.memory_usage_mib / 1024 / ramGb) * 100) : null,
      versione: versione ?? d.api_version,
    }],
    // I modelli non sono macchine: non si accendono.
    macchine: d.virtual_machines.filter((v) => v.template !== true).map((v, i) => {
      const reti = unici([...v.nics.map((n) => n.network_name), ...v.guest_networks.map((n) => n.network_name)]);
      const accesa = v.power_state === "poweredOn";
      return {
        chiave: `vm|${v.instance_uuid ?? v.uuid ?? `${deviceId}|${v.ref ?? i}`}`, nome: v.name ?? v.guest_hostname ?? `macchina ${v.ref ?? i + 1}`,
        tipo: "vm", accesa, nodo: nome, numero: null,
        ips: unici([...v.nics.flatMap((n) => n.guest_addresses), ...v.guest_networks.flatMap((n) => n.addresses)].map((a) => a.address)).filter(eIpv4),
        macs: unici([...v.nics.map((n) => macOf(n.mac)), ...v.guest_networks.map((n) => macOf(n.mac))]),
        // 0 = senza etichetta, 4095 = tutte le VLAN: nessuna delle due è «la VLAN» della macchina.
        vlan: unici(reti.map((r) => { const n = vlanDi.get(r); return n && n > 0 && n < 4095 ? String(n) : null; })),
        ponti: reti, cpu: v.cpu_count, ramGb: v.memory_mib === null ? null : tondo(v.memory_mib / 1024),
        dischi: v.disks.map((k) => ({ gb: gibDaByte(k.capacity_bytes), dove: datastore.get(k.datastore_ref) ?? null })).filter((k) => k.gb !== null),
        sistema: v.guest_full_name, nomeInterno: v.guest_hostname,
        agente: v.tools_running_status === null ? null : v.tools_running_status === "guestToolsRunning", accesaDaSecondi: null,
      };
    }),
  };
}

/**
 * Un vCenter (17/12/2026): un riquadro per cluster, un riquadro per ogni host fuori cluster. Ogni host passa da `daVmware`,
 * quindi le macchine hanno le stesse chiavi (`vm|instance_uuid`) che hanno lette dall'host diretto: niente doppioni.
 */
export function daVcenter(deviceId: number, d: VcenterData, lettoIl: string, versione: string | null = null): LetturaHypervisor[] {
  const perGruppo = new Map<string, LetturaHypervisor>();
  for (const h of d.hosts) {
    const nome = h.name ?? h.ref ?? "host";
    const una = daVmware(deviceId, nome, h.data, lettoIl, h.data.api_version ?? versione);
    const chiave = h.cluster_ref ?? `host:${h.ref ?? nome}`;
    const g = perGruppo.get(chiave);
    if (g) { g.nodi.push(...una.nodi); g.macchine.push(...una.macchine); }
    else perGruppo.set(chiave, { ...una, gruppo: `vmware|${deviceId}|${chiave}`, gestore: true });
  }
  return [...perGruppo.values()];
}

/** Hyper-V dà solo nome e stato. Nessuna macchina = il ruolo non c'è o è vuoto: non è un hypervisor da mostrare. */
export function daHyperv(deviceId: number, nome: string, guests: readonly Guest[], lettoIl: string, versione: string | null = null): LetturaHypervisor | null {
  const sue = guests.filter((g) => g.platform === "hyper-v");
  if (sue.length === 0) return null;
  return {
    deviceId, piattaforma: "hyperv", lettoIl,
    nodi: [{ nome, ips: [], core: null, ramGb: null, cpuPct: null, ramPct: null, versione }],
    macchine: sue.map((g) => ({
      chiave: `hv|${g.id}`, nome: g.name ?? g.id, tipo: "vm", accesa: g.power_state === "running", nodo: nome, numero: null, ips: [], macs: [], vlan: [], ponti: [],
      cpu: null, ramGb: null, dischi: [], sistema: null, nomeInterno: null, agente: null, accesaDaSecondi: null,
    })),
  };
}
