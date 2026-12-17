/**
 * Lettore `vmware-vcenter` (Riccardo, 17/12/2026: «partire dall'oggetto che definisco come vCenter e immettere le
 * credenziali»). Piano: docs/superpowers/plans/2026-12-17-lettore-vcenter.md.
 *
 * Solo lettura: una ContainerView ricorsiva sull'inventario, proprietà scelte a blocchi, DestroyView e Logout anche su
 * errore. L'endpoint deve essere un VirtualCenter (il lettore ESXi resta solo HostAgent, ADR 0025). Le chiamate sono in
 * fila: il vCenter ha un limite basso di connessioni e superarlo blocca per circa 30 secondi tutti i client (lezione di
 * `DA-Proxmox/strumenti/strumenti/raccogli-vcenter.py`, manuale §11.5.3).
 *
 * Per ogni host si riusa `parseVmwareInventory`: stessa forma del collector diretto. Trappole del prototipo di ottobre:
 * `configurationEx.drsConfig` e `config.defaultPortConfig.vlan` come percorsi sono InvalidProperty, si legge l'oggetto
 * padre; `type` del MoRef e `xsi:type` sono attributi diversi.
 */
import type https from 'node:https';
import { acquisitionInputSchema, snapshotSchema } from './schema';
import { versioneCollector } from './catalogo';
import type { AcquisitionInput, AcquisitionRequest, AcquisitionSnapshot } from './schema';
import { withVsphereSession, VCENTER_METHODS, HOST_PROPERTIES, VM_PROPERTIES, DATASTORE_PROPERTIES, refsOf, object, text, escapeXml } from './vsphere-transport';
import type { PropertyObject, XmlObject } from './vsphere-transport';
import { parseVmwareInventory, numberValue, boolValue } from './vmware-parsers';
import type { VcenterData } from './vmware-schema';
import { redactSnapshot } from './redact';

export interface VcenterInventory {
    about: XmlObject;
    folders: PropertyObject[];
    datacenters: PropertyObject[];
    clusters: PropertyObject[];
    hosts: PropertyObject[];
    vms: PropertyObject[];
    datastores: PropertyObject[];
    switches: PropertyObject[];
    portgroups: PropertyObject[];
    warnings: string[];
}

const TIPI = ['Folder', 'Datacenter', 'ClusterComputeResource', 'HostSystem', 'VirtualMachine', 'Datastore', 'VmwareDistributedVirtualSwitch', 'DistributedVirtualPortgroup'] as const;
const PROPRIETA: Record<(typeof TIPI)[number], readonly string[]> = {
    Folder: ['name', 'parent'],
    Datacenter: ['name', 'parent'],
    ClusterComputeResource: ['name', 'parent', 'host', 'configurationEx'],
    HostSystem: [...HOST_PROPERTIES, 'parent'],
    VirtualMachine: VM_PROPERTIES,
    Datastore: DATASTORE_PROPERTIES,
    VmwareDistributedVirtualSwitch: ['name', 'uuid', 'summary'],
    DistributedVirtualPortgroup: ['name', 'key', 'config.distributedVirtualSwitch', 'config.defaultPortConfig', 'config.type', 'config.numPorts'],
};
/** Blocchi più piccoli: con dispositivi virtuali e rete dell'host 100 oggetti superano il limite di 1 MB di una risposta. */
const BLOCCO: Partial<Record<(typeof TIPI)[number], number>> = { VirtualMachine: 25, HostSystem: 2 };

export async function acquireVcenter(input: AcquisitionInput, request?: typeof https.request): Promise<VcenterInventory> {
    return withVsphereSession(input, { apiType: 'VirtualCenter', methods: VCENTER_METHODS }, async ({ service, about, warnings, call, ref, retrieve }) => {
        const root = text(service.rootFolder), viewManager = text(service.viewManager);
        if (!root || !viewManager)
            throw Error('API_SERVICE_REFERENCE_MISSING');
        const view = text((await call('CreateContainerView', ref('ViewManager', viewManager) + `<container type="Folder">${escapeXml(root)}</container>${TIPI.map(t => `<type>${t}</type>`).join('')}<recursive>true</recursive>`)).returnval);
        if (!view)
            throw Error('API_VIEW_NOT_CREATED');
        let refs: unknown;
        try {
            const rows = await retrieve('ContainerView', [view], ['view']);
            refs = rows[0]?.props.view;
        }
        finally {
            try {
                await call('DestroyView', ref('ContainerView', view), true);
            }
            catch {
                warnings.push('API_DESTROY_VIEW_FAILED');
            }
        }
        const leggi = async (tipo: (typeof TIPI)[number]) => {
            try {
                return await retrieve(tipo, refsOf(refs, tipo), PROPRIETA[tipo], BLOCCO[tipo]);
            }
            catch (e) {
                // Una parte che non si legge non ferma le altre: resta «non letta» col motivo.
                warnings.push(`SECTION_FAILED:${tipo}:${e instanceof Error && /^API_[A-Z_]+$/.test(e.message) ? e.message : 'API_COLLECTION_FAILED'}`);
                return [];
            }
        };
        const out: Record<string, PropertyObject[]> = {};
        for (const tipo of TIPI)
            out[tipo] = await leggi(tipo);
        return { about, folders: out.Folder, datacenters: out.Datacenter, clusters: out.ClusterComputeResource, hosts: out.HostSystem, vms: out.VirtualMachine, datastores: out.Datastore, switches: out.VmwareDistributedVirtualSwitch, portgroups: out.DistributedVirtualPortgroup, warnings };
    }, request);
}

const VLAN_MODE = (vlan: number | null) => vlan === 4095 ? 'trunk' as const : vlan === 0 ? 'untagged' as const : vlan !== null && vlan >= 1 && vlan <= 4094 ? 'access' as const : 'unknown' as const;

export function parseVcenterInventory(raw: VcenterInventory): VcenterData {
    const genitore = new Map<string, string>();
    for (const r of [...raw.folders, ...raw.datacenters, ...raw.clusters, ...raw.hosts]) {
        const p = text(r.props.parent);
        if (p)
            genitore.set(r.ref, p);
    }
    const nomeDc = new Map(raw.datacenters.map(d => [d.ref, text(d.props.name)]));
    /** Si risale dai genitori fino al datacenter: cartelle comprese, al più 64 salti. */
    const datacenter = (refId: string): string | null => {
        let cur: string | undefined = refId;
        for (let i = 0; cur && i < 64; i++) {
            if (nomeDc.has(cur))
                return nomeDc.get(cur) ?? null;
            cur = genitore.get(cur);
        }
        return null;
    };
    const clusterDi = new Map<string, string>();
    const clusters = raw.clusters.map(c => {
        const conf = object(c.props.configurationEx), hosts = refsOf(c.props.host, 'HostSystem');
        for (const h of hosts)
            clusterDi.set(h, c.ref);
        return { ref: c.ref, name: text(c.props.name), datacenter: datacenter(c.ref), host_refs: hosts, drs_enabled: boolValue(object(conf.drsConfig).enabled), ha_enabled: boolValue(object(conf.dasConfig).enabled) };
    });
    const vmPer = new Map(raw.vms.map(v => [v.ref, v])), dsPer = new Map(raw.datastores.map(d => [d.ref, d]));
    const hosts = raw.hosts.map(h => {
        const vms = refsOf(h.props.vm, 'VirtualMachine').flatMap(r => vmPer.get(r) ?? []);
        const datastores = refsOf(h.props.datastore, 'Datastore').flatMap(r => dsPer.get(r) ?? []);
        return { ref: h.ref, name: text(h.props.name), cluster_ref: clusterDi.get(h.ref) ?? null, datacenter: datacenter(h.ref), data: parseVmwareInventory({ about: raw.about, host: h, vms, datastores, warnings: [] }) };
    });
    const switches = raw.switches.map(d => ({ ref: d.ref, name: text(d.props.name), uuid: text(d.props.uuid), version: text(object(object(d.props.summary).productInfo).version) }));
    const portgroups = raw.portgroups.map(p => {
        const vlan = object(object(p.props['config.defaultPortConfig']).vlan), tipo = text(vlan['@_xsi:type']) ?? '';
        const id = /Trunk/i.test(tipo) ? 4095 : numberValue(vlan.vlanId);
        return { ref: p.ref, key: text(p.props.key), name: text(p.props.name), dvs_ref: text(p.props['config.distributedVirtualSwitch']), vlan_id: id, vlan_mode: VLAN_MODE(id), type: text(p.props['config.type']), ports: numberValue(p.props['config.numPorts']) };
    });
    return { scope: 'vcenter', api_version: text(raw.about.apiVersion), full_name: text(raw.about.fullName), instance_uuid: text(raw.about.instanceUuid), datacenters: raw.datacenters.map(d => ({ ref: d.ref, name: text(d.props.name) })), clusters, hosts, distributed_switches: switches, distributed_portgroups: portgroups };
}

type Stato = 'ok' | 'partial' | 'error' | 'skipped' | 'unsupported';
const part = <T>(data: T, status: Stato = 'skipped', sources: string[] = [], warnings: string[] = []) => ({ data, status, collected_at: new Date().toISOString(), sources, warnings });

export async function collectVmwareVcenter(request: AcquisitionRequest, acquire: (input: AcquisitionInput) => Promise<VcenterInventory> = i => acquireVcenter(i)): Promise<AcquisitionSnapshot> {
    const input = acquisitionInputSchema.parse(request);
    if (input.collector !== 'vmware-vcenter')
        throw Error('COLLECTOR_MISMATCH');
    const start = Date.now(), nonQui = ['NOT_COLLECTED_BY_VCENTER_API'];
    const snapshot: AcquisitionSnapshot = { schema_version: '1.0', collector: 'vmware-vcenter', collector_version: versioneCollector('vmware-vcenter'), target: input.host, collected_at: new Date(start).toISOString(), duration_ms: 0, status: 'error', identity: part(null, 'error'), interfaces: part([], 'skipped', [], nonQui), vlans: part([], 'skipped', [], nonQui), forwarding: part([], 'skipped', [], nonQui), neighbors: part([], 'skipped', [], nonQui), spanning_tree: part({ enabled: null, protocol: null, ports: [] }, 'skipped', [], nonQui), aggregation: part([], 'skipped', [], nonQui), poe: part([], 'unsupported', [], ['NOT_APPLICABLE']), sensors: part([], 'skipped', [], ['PER_HOST_IN_VCENTER_SECTION']), network: part({ ipv4_addresses: [], arp: [] }, 'skipped', [], nonQui) };
    const finish = () => { snapshot.duration_ms = Date.now() - start; return snapshotSchema.parse(redactSnapshot(snapshot, input)); };
    let raw: VcenterInventory;
    try {
        raw = await acquire(input);
    }
    catch (e) {
        snapshot.identity.warnings.push(e instanceof Error && /^API_[A-Z_]+$/.test(e.message) ? e.message : 'API_COLLECTION_FAILED');
        return finish();
    }
    const warnings = [...raw.warnings];
    for (const r of [...raw.hosts, ...raw.vms, ...raw.datastores, ...raw.clusters])
        if (r.missing.length && !warnings.includes('OBJECT_PROPERTIES_UNAVAILABLE:' + r.type))
            warnings.push('OBJECT_PROPERTIES_UNAVAILABLE:' + r.type);
    const data = parseVcenterInventory(raw);
    // Una sezione mai letta non diventa «vuota»: senza host o senza VM la lettura resta parziale col motivo.
    const fallite = warnings.some(w => w.startsWith('SECTION_FAILED:'));
    snapshot.vcenter = part(data, fallite || warnings.length ? 'partial' : 'ok', TIPI.map(t => 'api:' + t), warnings);
    snapshot.identity = part({ manufacturer: 'VMware', model: text(raw.about.name), firmware: [text(raw.about.fullName), text(raw.about.build)].filter(Boolean).join(' / ') || null, serial_number: null, hostname: input.host, mac: null, sys_object_id: null, uptime_seconds: null }, 'ok', ['api:ServiceContent.about']);
    snapshot.status = 'partial';
    return finish();
}
