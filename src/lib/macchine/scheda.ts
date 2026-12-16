/**
 * VMware e Hyper-V nella scheda dell'hypervisor: la lettura salvata nella stessa forma della scansione Proxmox
 * (`proxmox_data`), così le tab «VM», «Nodi», «Storage» e «Rete» sono le stesse. Puro. Ciò che la fonte non dà manca.
 */
import type { VirtualizationData } from "@/lib/acquisition/vmware-schema";
import type { ProxmoxScanViewModel } from "@/components/scheda/dati";
import { gibDaByte, type LetturaHypervisor } from "./modello";

function durata(s: number | null): string | null {
  if (s === null) return null;
  const g = Math.floor(s / 86400), o = Math.floor((s % 86400) / 3600);
  return g > 0 ? `${g}d ${o}h` : `${o}h ${Math.floor((s % 3600) / 60)}m`;
}

/** `vmid` qui è solo la posizione nell'elenco: serve da chiave alle tabelle, non si mostra (`_fonte` lo dice alla scheda). */
export function vistaPerScheda(l: LetturaHypervisor, v: VirtualizationData | null): ProxmoxScanViewModel {
  const nodo = l.nodi[0];
  const usata = v?.runtime.memory_usage_mib != null ? Math.round((v.runtime.memory_usage_mib / 1024) * 10) / 10 : null;
  return {
    _fonte: l.piattaforma,
    ...(l.lettoIl ? { scanned_at: l.lettoIl } : {}),
    hosts: nodo ? [{
      hostname: nodo.nome, status: "unknown", proxmox_version: nodo.versione, cpu_total_cores: nodo.core, memory_total_gb: nodo.ramGb,
      memory_usage_percent: nodo.ramPct, memory_used_gb: usata, memory_free_gb: usata !== null && nodo.ramGb !== null ? nodo.ramGb - usata : null,
      ...(v ? {
        cpu_model: v.hardware.cpu_model, cpu_sockets: v.hardware.cpu_packages, cpu_mhz: v.hardware.cpu_mhz, uptime_seconds: v.runtime.uptime_seconds, uptime_human: durata(v.runtime.uptime_seconds),
        hardware_manufacturer: v.hardware.manufacturer, hardware_model: v.hardware.model, hardware_serial: v.hardware.serial_number,
        storage: v.datastores.map((d) => {
          const totale = gibDaByte(d.capacity_bytes), libero = gibDaByte(d.free_bytes);
          return {
            name: d.name ?? d.ref ?? "?", type: d.type ?? "?",
            ...(totale !== null ? { total_gb: totale } : {}), ...(libero !== null ? { available_gb: libero } : {}), ...(totale !== null && libero !== null ? { used_gb: Math.max(0, totale - libero) } : {}),
          };
        }),
        network_interfaces: v.vmkernel.map((k) => ({ name: k.device ?? "vmk", type: "vmkernel", mac_address: k.mac, ip_addresses: k.ipv4_address, bridge: k.portgroup })),
      } : {}),
    }] : [],
    vms: l.macchine.map((m, i) => ({
      node: m.nodo, vmid: i + 1, name: m.nome, type: m.agente === null ? "vm" : "vmware", status: m.accesa ? "running" : "stopped",
      maxcpu: m.cpu ?? 0, memory_mb: (m.ramGb ?? 0) * 1024, disk_gb: m.dischi.reduce((a, d) => a + (d.gb ?? 0), 0), ip_addresses: m.ips,
      networks_details: m.vlan.map((vlan) => ({ vlan })), ...(m.agente === null ? {} : { agent: m.agente ? 1 : 0 }),
    })),
  };
}
