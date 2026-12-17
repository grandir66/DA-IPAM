/** Run: node --import tsx --test src/lib/macchine/__tests__/macchine.test.ts — nomi e indirizzi di esempio. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { componi, seSiFerma, type HostNoto, type Ingresso } from "../componi";
import { daHyperv, daProxmox, daVcenter, daVmware } from "../modello";
import { vistaPerScheda } from "../scheda";
import { contaChip, poolStorage, vlanVm } from "@/lib/scheda/hypervisor";
import type { VirtualizationData } from "@/lib/acquisition/vmware-schema";

const host = (id: number, ip: string, nome: string | null, mac: string | null = null): HostNoto => ({ id, ip, mac, nomi: [nome], visto: "2026-12-16 10:00:00" });
const ingresso = (x: Partial<Ingresso>): Ingresso => ({
  letture: [], hypervisor: [], hosts: [], reti: [{ cidr: "10.0.10.0/24", nome: "Server", vlan: 10 }], funzioni: new Map(), servizi: new Map(), aMano: new Map(), ...x,
});
const vm = (vmid: number, name: string, node: string, x: object = {}) => ({ vmid, name, node, status: "running", type: "qemu", agent: "1", maxcpu: 4, memory_mb: 8192, disk_gb: 50, ip_addresses: [], ...x });
const nodo = (hostname: string, ip: string) => ({ hostname, status: "unknown", cpu_total_cores: 32, memory_total_gb: 256, memory_usage_percent: 70.6, network_interfaces: [{ name: "vmbr0", ip_addresses: `${ip}/24` }] });
const px = (id: number, hosts: object[], vms: object[], scanned_at = "2026-12-16T10:00:00.000Z") => daProxmox(id, JSON.stringify({ hosts, vms, scanned_at }))!;

test("il cluster letto da due apparati è uno solo, e vale la lettura più recente", () => {
  const nodi = [nodo("n1", "10.0.10.1"), nodo("n2", "10.0.10.2")];
  const p = componi(ingresso({ letture: [
    px(7, nodi, [vm(100, "dc", "n1", { ip_addresses: ["10.0.10.11"] })]),
    px(5, nodi, [vm(100, "dc", "n2", { ip_addresses: ["10.0.10.11"] })], "2026-12-16T12:00:00.000Z"),
  ], hosts: [host(1, "10.0.10.11", "dc")] }));
  assert.equal(p.gruppi.length, 1);
  assert.deepEqual(p.gruppi[0].nodi.map((n) => n.nome), ["n1", "n2"]);
  assert.equal(p.macchine.length, 1);
  assert.equal(p.macchine[0].nodo, "n2");
  assert.equal(p.macchine[0].chiave, "px|5|100");
  assert.equal(p.macchine[0].hostId, 1);
});

test("due Proxmox separati che si chiamano tutti e due «pve» restano due", () => {
  const p = componi(ingresso({ letture: [px(1, [nodo("pve", "10.0.10.1")], [vm(100, "a", "pve")]), px(2, [nodo("pve", "10.0.20.1")], [vm(100, "b", "pve")])] }));
  assert.equal(p.gruppi.length, 2);
  assert.equal(new Set(p.macchine.map((m) => m.nodoId)).size, 2);
});

test("da guardare: senza agente, rete isolata, da abbinare; le spente mai", () => {
  const p = componi(ingresso({ letture: [px(1, [nodo("n1", "10.0.10.1")], [
    vm(1, "muta", "n1", { agent: "0" }), vm(2, "isolata", "n1", { ip_addresses: ["192.168.250.4"] }),
    vm(3, "nuova", "n1", { ip_addresses: ["10.0.10.77"] }), vm(4, "spenta", "n1", { agent: "0", status: "stopped" }),
    vm(5, "nota", "n1", { agent: "0", networks_details: [{ mac: "BC:24:11:00:00:05", bridge: "vmbr0", vlan: "30" }] }),
  ])], hosts: [host(9, "10.0.10.30", "altro-nome", "bc:24:11:00:00:05")] }));
  const di = (n: string) => p.macchine.find((m) => m.nome === n)!;
  assert.deepEqual([di("muta"), di("isolata"), di("nuova"), di("spenta"), di("nota")].map((m) => m.motivo), ["senza-agente", "rete-isolata", "da-abbinare", null, null]);
  assert.deepEqual([di("nota").indirizzo, di("nota").dedotto, di("nota").come, di("nota").vlan], ["10.0.10.30", true, "scheda di rete", ["30"]]);
});

test("l'indirizzo del ponte Docker, che hanno in due, non abbina nessuno", () => {
  const p = componi(ingresso({ letture: [px(1, [nodo("n1", "10.0.10.1")], [vm(1, "a", "n1", { ip_addresses: ["172.17.0.1", "10.0.10.21"] }), vm(2, "b", "n1", { ip_addresses: ["172.17.0.1"] })])],
    hosts: [host(1, "172.17.0.1", "x"), host(2, "10.0.10.21", "y")] }));
  assert.deepEqual(p.macchine.map((m) => [m.nome, m.hostId]), [["a", 2], ["b", null]]);
});

test("Hyper-V: si abbina per nome se il nome è di uno solo; l'abbinamento a mano vince; senza macchine non è un hypervisor", () => {
  const g = (n: number, name: string) => ({ id: `0000000${n}-0000-0000-0000-000000000000`, name, power_state: "running" as const, platform: "hyper-v" });
  assert.equal(daHyperv(3, "srv", [], "2026-12-16T10:00:00Z"), null);
  const l = daHyperv(3, "srv", [g(1, "TERMINAL"), g(2, "doppia"), g(3, "licenze")], "2026-12-16T10:00:00Z")!;
  const p = componi(ingresso({ letture: [l], hosts: [host(1, "10.0.10.50", "terminal.rete.lan"), host(2, "10.0.10.51", "doppia"), host(3, "10.0.10.52", "doppia"), host(4, "10.0.10.53", null)],
    aMano: new Map([["hv|00000003-0000-0000-0000-000000000000", 4]]) }));
  const di = (n: string) => p.macchine.find((m) => m.nome === n)!;
  assert.deepEqual([di("TERMINAL").indirizzo, di("TERMINAL").dedotto, di("TERMINAL").come], ["10.0.10.50", true, "nome"]);
  assert.equal(di("doppia").motivo, "da-abbinare");
  assert.deepEqual([di("licenze").hostId, di("licenze").come], [4, "a mano"]);
  assert.equal(p.gruppi[0].nodi[0].cpuPct, null);
});

const esxi = (vms: object[]) => ({
  api_version: "8.0.3.0", hardware: { cpu_cores: 10, cpu_mhz: 2000, memory_bytes: String(100 * 1024 ** 3) }, runtime: { cpu_usage_mhz: 4400, memory_usage_mib: 58 * 1024 },
  portgroups: [{ name: "Server", vlan_id: 20 }, { name: "Tronco", vlan_id: 4095 }], vmkernel: [{ ipv4_address: "10.0.10.5" }], datastores: [{ ref: "ds1", name: "DATI" }], virtual_machines: vms,
}) as unknown as VirtualizationData;
const vmx = (uuid: string, name: string, x: object = {}) => ({
  ref: "1", name, uuid, instance_uuid: uuid, guest_full_name: "Windows Server 2022", guest_hostname: null, power_state: "poweredOn", tools_running_status: "guestToolsRunning", cpu_count: 4, memory_mib: 8192, template: false,
  nics: [{ mac: "00:50:56:aa:bb:01", network_name: "Server", guest_addresses: [{ address: "10.0.10.40" }, { address: "fe80::1" }] }], disks: [{ capacity_bytes: String(80 * 1024 ** 3), datastore_ref: "ds1" }], guest_networks: [], ...x,
});

test("VMware: uso, VLAN del gruppo di porte, disco col suo datastore; i modelli non contano", () => {
  const l = daVmware(4, "esxi", esxi([vmx("u1", "posta"), vmx("u2", "modello", { template: true })]), "2026-12-16T10:00:00Z");
  assert.deepEqual([l.nodi[0].cpuPct, l.nodi[0].ramPct, l.nodi[0].core], [22, 58, 10]);
  assert.equal(l.macchine.length, 1);
  const m = l.macchine[0];
  assert.deepEqual([m.ips, m.vlan, m.dischi, m.ramGb, m.agente], [["10.0.10.40"], ["20"], [{ gb: 80, dove: "DATI" }], 8, true]);
});

test("VMware: una macchina spostata si conta dove è accesa", () => {
  const vecchio = daVmware(4, "esxi-a", esxi([vmx("u1", "posta", { power_state: "poweredOff" })]), "2026-12-16T12:00:00Z");
  const p = componi(ingresso({ letture: [vecchio, daVmware(5, "esxi-b", esxi([vmx("u1", "posta")]), "2026-12-16T10:00:00Z")] }));
  assert.deepEqual(p.macchine.map((m) => m.nodo), ["esxi-b"]);
});

test("hypervisor non letti: non quelli coperti dal cluster; cosa si ferma col nodo", () => {
  const p = componi(ingresso({
    letture: [px(1, [nodo("n1", "10.0.10.1"), nodo("n2", "10.0.10.2")], [vm(1, "db", "n1", { ip_addresses: ["10.0.10.30"] }), vm(2, "web", "n1"), vm(3, "off", "n1", { status: "stopped" })])],
    hosts: [host(30, "10.0.10.30", "db")], servizi: new Map([[30, [{ id: 1, nome: "Gestionale" }]]]),
    hypervisor: [
      { deviceId: 1, hostId: 101, nome: "n1", ip: "10.0.10.1", senzaCredenziale: false }, { deviceId: 2, hostId: 102, nome: "n2", ip: "10.0.10.2", senzaCredenziale: true },
      { deviceId: 3, hostId: 103, nome: "esxi-magazzino", ip: "10.0.10.9", senzaCredenziale: true },
    ],
  }));
  assert.deepEqual(p.nonLetti.map((h) => h.nome), ["esxi-magazzino"]);
  const n1 = p.gruppi[0].nodi[0];
  assert.equal(n1.hostId, 101);
  assert.deepEqual(seSiFerma(p, n1.id, "px|1|2"), { altre: 1, servizi: [{ id: 1, nome: "Gestionale" }], altriNodi: ["n2"] });
});

test("CPU e accensione di Proxmox solo se vengono dalla stessa lettura; scansione rovinata = niente", () => {
  const raw = JSON.stringify({ hosts: [nodo("n1", "10.0.10.1")], vms: [vm(1, "a", "n1")], scanned_at: "2026-12-16T10:00:00.000Z" });
  const extra = (lettoIl: string) => ({ lettoIl, nodi: [{ name: "n1", cpu_fraction: 0.34 }], guests: [{ vmid: 1, node: "n1", uptime_seconds: 3600 }] }) as unknown as Parameters<typeof daProxmox>[2];
  assert.equal(daProxmox(1, raw, extra("2026-12-16T10:00:00Z"))!.nodi[0].cpuPct, 34);
  assert.equal(daProxmox(1, raw, extra("2026-12-16T10:00:00Z"))!.macchine[0].accesaDaSecondi, 3600);
  assert.equal(daProxmox(1, raw, extra("2026-12-15T10:00:00Z"))!.nodi[0].cpuPct, null);
  assert.equal(daProxmox(1, "{rotto"), null);
});

test("scheda di un ESXi: stesse tab di Proxmox, con agente, VLAN e datastore; Hyper-V non passa per «senza agente»", () => {
  const d = { ...esxi([vmx("u1", "posta"), vmx("u2", "muta", { tools_running_status: "guestToolsNotRunning" })]), datastores: [{ ref: "ds1", name: "DATI", type: "VMFS", capacity_bytes: String(1000 * 1024 ** 3), free_bytes: String(250 * 1024 ** 3) }] } as unknown as VirtualizationData;
  const v = vistaPerScheda(daVmware(4, "esxi", d, "2026-12-16T10:00:00Z"), d);
  assert.deepEqual(contaChip(v.vms!), { accese: 2, spente: 0, senza_agente: 1, tutte: 2 });
  assert.deepEqual(vlanVm(v.vms![0]), ["20"]);
  assert.equal(Math.round(poolStorage(v)[0].percento!), 75);
  const h = vistaPerScheda(daHyperv(3, "srv", [{ id: "00000001-0000-0000-0000-000000000000", name: "t", power_state: "running", platform: "hyper-v" }], "2026-12-16T10:00:00Z")!, null);
  assert.equal(contaChip(h.vms!).senza_agente, 0);
});

test("stesso cluster letto alla stessa ora: vale la lettura che sa la CPU", () => {
  const nodi = [nodo("n1", "10.0.10.1")];
  const ricca = px(1, nodi, []); ricca.nodi[0].cpuPct = 34;
  assert.equal(componi(ingresso({ letture: [ricca, px(2, nodi, [])] })).gruppi[0].nodi[0].cpuPct, 34);
});

// vCenter (17/12/2026): un riquadro per cluster, l'host letto due volte una volta sola, il vCenter non è un suo host.
const vcenter = (hosts: Array<{ ref: string; name: string; cluster_ref: string | null; vms: object[]; ip: string }>) => ({
  scope: "vcenter", api_version: "8.0.3.0", full_name: null, instance_uuid: "vc", datacenters: [], clusters: [], distributed_switches: [], distributed_portgroups: [],
  hosts: hosts.map((h) => ({ ref: h.ref, name: h.name, cluster_ref: h.cluster_ref, datacenter: "DC", data: { ...esxi(h.vms), vmkernel: [{ ipv4_address: h.ip }] } })),
}) as unknown as Parameters<typeof daVcenter>[1];

test("vCenter: un riquadro per cluster e uno per l'host fuori cluster, macchine sul loro host", () => {
  const l = daVcenter(9, vcenter([
    { ref: "host-1", name: "esx1", cluster_ref: "c1", vms: [vmx("u1", "posta")], ip: "10.0.10.1" },
    { ref: "host-2", name: "esx2", cluster_ref: "c1", vms: [vmx("u2", "web")], ip: "10.0.10.2" },
    { ref: "host-3", name: "esx3", cluster_ref: null, vms: [vmx("u3", "lab")], ip: "10.0.10.3" },
  ]), "2026-12-17T10:00:00Z");
  const p = componi(ingresso({ letture: l, hypervisor: [{ deviceId: 9, hostId: 90, nome: "vcenter", ip: "10.0.10.9", senzaCredenziale: false }] }));
  assert.deepEqual(p.gruppi.map((g) => g.nodi.map((n) => n.nome)), [["esx1", "esx2"], ["esx3"]]);
  assert.equal(new Set(p.gruppi.map((g) => g.id)).size, 2);
  assert.deepEqual(p.macchine.map((m) => [m.nome, m.nodo]).sort(), [["lab", "esx3"], ["posta", "esx1"], ["web", "esx2"]]);
  // L'host da solo nel suo riquadro non diventa il vCenter.
  assert.notEqual(p.gruppi[1].nodi[0].hostId, 90);
  assert.deepEqual(p.nonLetti, []);
});

test("vCenter: l'host letto anche diretto si mostra una volta, con la lettura più recente", () => {
  const diretto = daVmware(4, "esx1", { ...esxi([vmx("u1", "posta")]), vmkernel: [{ ipv4_address: "10.0.10.1" }] } as VirtualizationData, "2026-12-17T08:00:00Z");
  const vc = daVcenter(9, vcenter([{ ref: "host-1", name: "esx1.dominio.lan", cluster_ref: "c1", vms: [vmx("u1", "posta")], ip: "10.0.10.1" }]), "2026-12-17T10:00:00Z");
  const p = componi(ingresso({ letture: [diretto, ...vc], hypervisor: [{ deviceId: 4, hostId: 40, nome: "esx1", ip: "10.0.10.1", senzaCredenziale: false }] }));
  assert.equal(p.gruppi.length, 1);
  assert.equal(p.gruppi[0].id, "vmware|9|c1");
  assert.equal(p.gruppi[0].nodi[0].hostId, 40);
  assert.equal(p.macchine.length, 1);
  assert.deepEqual(p.nonLetti, []);
});
