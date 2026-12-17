/** Lettore `vmware-vcenter` (17/12/2026): risposte SOAP finte con la forma del vCenter vero letto il 21/10. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type https from 'node:https';
import { acquireVcenter, parseVcenterInventory, collectVmwareVcenter } from '../vmware-vcenter';
import type { VcenterInventory } from '../vmware-vcenter';
import { acquireVsphere } from '../vsphere-transport';
import type { PropertyObject } from '../vsphere-transport';
import { acquisitionInputSchema, snapshotSchema } from '../schema';

const pin = Array(32).fill('AB').join(':');
const envelope = (b: string) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><soap:Body>${b}</soap:Body></soap:Envelope>`;
function fakeApi(reply: (method: string, body: string) => string) {
    const calls: string[] = [];
    const request = ((_o: https.RequestOptions, callback: (r: unknown) => void) => {
        const req = new EventEmitter() as EventEmitter & { end: (b: string) => void; destroy: () => void };
        req.destroy = () => { };
        req.end = body => {
            const method = body.match(/<soapenv:Body><(\w+)/)?.[1] ?? '';
            calls.push(method);
            const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: Record<string, unknown> };
            res.statusCode = 200;
            res.headers = method === 'Login' ? { 'set-cookie': ['vmware_soap_session="S"; HttpOnly'] } : {};
            queueMicrotask(() => { callback(res); res.emit('data', Buffer.from(envelope(reply(method, body)))); res.emit('end'); });
        };
        queueMicrotask(() => { const s = new EventEmitter() as EventEmitter & { getPeerCertificate: () => { fingerprint256: string } }; s.getPeerCertificate = () => ({ fingerprint256: pin }); req.emit('socket', s); s.emit('secureConnect'); });
        return req;
    }) as unknown as typeof https.request;
    return { request, calls };
}
const service = (tipo: string) => `<RetrieveServiceContentResponse><returnval><rootFolder type="Folder">group-d1</rootFolder><about><name>VMware vCenter Server</name><fullName>VMware vCenter Server 8.0.3</fullName><apiType>${tipo}</apiType><apiVersion>8.0.3.0</apiVersion><instanceUuid>vc-uuid</instanceUuid></about><viewManager type="ViewManager">ViewManager</viewManager><sessionManager type="SessionManager">SessionManager</sessionManager><propertyCollector type="PropertyCollector">propertyCollector</propertyCollector></returnval></RetrieveServiceContentResponse>`;
const mo = (t: string, id: string) => `<ManagedObjectReference type="${t}">${id}</ManagedObjectReference>`;
const obj = (t: string, id: string, props: Record<string, string>) => `<objects><obj type="${t}">${id}</obj>${Object.entries(props).map(([k, v]) => `<propSet><name>${k}</name><val>${v}</val></propSet>`).join('')}</objects>`;
const rp = (objs: string) => `<RetrievePropertiesExResponse><returnval>${objs}</returnval></RetrievePropertiesExResponse>`;
function vcenter(opts: { vmFault?: boolean } = {}) {
    return (method: string, body: string) => {
        if (method === 'RetrieveServiceContent') return service('VirtualCenter');
        if (method === 'Login') return '<LoginResponse><returnval/></LoginResponse>';
        if (method === 'Logout') return '<LogoutResponse/>';
        if (method === 'CreateContainerView') return '<CreateContainerViewResponse><returnval type="ContainerView">session[1]view</returnval></CreateContainerViewResponse>';
        if (method === 'DestroyView') return '<DestroyViewResponse/>';
        const tipo = body.match(/<type>(\w+)<\/type>/)?.[1];
        if (tipo === 'ContainerView') return rp(obj('ContainerView', 'session[1]view', { view: ['Folder:group-h4', 'Datacenter:datacenter-3', 'ClusterComputeResource:domain-c8', 'HostSystem:host-10', 'HostSystem:host-11', 'VirtualMachine:vm-20', 'VirtualMachine:vm-21', 'Datastore:datastore-30', 'VmwareDistributedVirtualSwitch:dvs-40', 'DistributedVirtualPortgroup:dvportgroup-41', 'DistributedVirtualPortgroup:dvportgroup-42'].map(x => mo(...x.split(':') as [string, string])).join('') }));
        if (tipo === 'Folder') return rp(obj('Folder', 'group-h4', { name: 'host', parent: 'datacenter-3' }));
        if (tipo === 'Datacenter') return rp(obj('Datacenter', 'datacenter-3', { name: 'DC-LAB' }));
        if (tipo === 'ClusterComputeResource') return rp(obj('ClusterComputeResource', 'domain-c8', { name: 'CL-LAB', parent: 'group-h4', host: mo('HostSystem', 'host-10') + mo('HostSystem', 'host-11'), configurationEx: '<drsConfig><enabled>true</enabled></drsConfig><dasConfig><enabled>false</enabled></dasConfig>' }));
        if (tipo === 'HostSystem') return rp(['host-10', 'host-11'].filter(h => body.includes(`>${h}<`)).map(h => obj('HostSystem', h, { name: `esx-${h}`, parent: 'domain-c8', vm: h === 'host-10' ? mo('VirtualMachine', 'vm-20') + mo('VirtualMachine', 'vm-21') : '', datastore: mo('Datastore', 'datastore-30'), hardware: '<systemInfo><uuid>hw-' + h + '</uuid></systemInfo>' })).join(''));
        if (tipo === 'VirtualMachine') return opts.vmFault ? '<soap:Fault><faultstring>x</faultstring></soap:Fault>' : rp(obj('VirtualMachine', 'vm-20', { name: 'app-01', runtime: '<powerState>poweredOn</powerState>' }) + obj('VirtualMachine', 'vm-21', { name: 'db-01' }));
        if (tipo === 'Datastore') return rp(obj('Datastore', 'datastore-30', { name: 'ds-lab' }));
        if (tipo === 'VmwareDistributedVirtualSwitch') return rp(obj('VmwareDistributedVirtualSwitch', 'dvs-40', { name: 'DVS-LAB', uuid: '50 1a', summary: '<productInfo><version>8.0.3</version></productInfo>' }));
        if (tipo === 'DistributedVirtualPortgroup') return rp(obj('DistributedVirtualPortgroup', 'dvportgroup-41', { name: 'VLAN-20', key: 'dvportgroup-41', 'config.distributedVirtualSwitch': 'dvs-40', 'config.defaultPortConfig': '<vlan xsi:type="VmwareDistributedVirtualSwitchVlanIdSpec"><vlanId>20</vlanId></vlan>' }) + obj('DistributedVirtualPortgroup', 'dvportgroup-42', { name: 'UPLINK', key: 'dvportgroup-42', 'config.defaultPortConfig': '<vlan xsi:type="VmwareDistributedVirtualSwitchTrunkVlanSpec"><vlanId><start>0</start><end>4094</end></vlanId></vlan>' }));
        return '<soap:Fault><faultstring>unexpected</faultstring></soap:Fault>';
    };
}
const input = (collector: 'vmware-vcenter' | 'vmware-esxi' = 'vmware-vcenter') => acquisitionInputSchema.parse({ collector, host: '192.0.2.10', api: { username: 'lettura@vsphere.local', password: 'SEGRETO-VC', tls_sha256: pin } });

test('vCenter: inventario intero con una sessione, view distrutta e logout', async () => {
    const f = fakeApi(vcenter());
    const raw = await acquireVcenter(input(), f.request);
    assert.equal(raw.hosts.length, 2);
    assert.equal(raw.vms.length, 2);
    assert.equal(f.calls.filter(c => c === 'Login').length, 1);
    assert.ok(f.calls.indexOf('DestroyView') > f.calls.indexOf('CreateContainerView'));
    assert.equal(f.calls.at(-1), 'Logout');
    assert.deepEqual(raw.warnings, []);
});
test('vCenter: una parte che fallisce resta «non letta» col motivo, le altre si leggono', async () => {
    const f = fakeApi(vcenter({ vmFault: true }));
    const raw = await acquireVcenter(input(), f.request);
    assert.equal(raw.vms.length, 0);
    assert.equal(raw.hosts.length, 2);
    assert.deepEqual(raw.warnings, ['SECTION_FAILED:VirtualMachine:API_SOAP_FAULT']);
    assert.equal(f.calls.at(-1), 'Logout');
    const s = await collectVmwareVcenter(input(), async () => raw);
    assert.equal(s.vcenter?.status, 'partial');
});
test('vCenter: un host diretto è rifiutato prima del login, e il lettore ESXi rifiuta ancora il vCenter', async () => {
    const host = fakeApi(() => service('HostAgent'));
    await assert.rejects(acquireVcenter(input(), host.request), /API_TARGET_NOT_VCENTER/);
    assert.deepEqual(host.calls, ['RetrieveServiceContent']);
    const vc = fakeApi(vcenter());
    await assert.rejects(acquireVsphere(input('vmware-esxi'), vc.request), /API_TARGET_NOT_ESXI/);
    assert.deepEqual(vc.calls, ['RetrieveServiceContent']);
});
test('vCenter: datacenter risalendo le cartelle, cluster con DRS/HA, VM sul loro host, VLAN dei port group', async () => {
    const d = parseVcenterInventory(await acquireVcenter(input(), fakeApi(vcenter()).request));
    assert.deepEqual(d.clusters.map(c => [c.name, c.datacenter, c.host_refs.length, c.drs_enabled, c.ha_enabled]), [['CL-LAB', 'DC-LAB', 2, true, false]]);
    const h10 = d.hosts.find(h => h.ref === 'host-10')!;
    assert.equal(h10.cluster_ref, 'domain-c8');
    assert.equal(h10.datacenter, 'DC-LAB');
    assert.deepEqual(h10.data.virtual_machines.map(v => v.name), ['app-01', 'db-01']);
    assert.equal(h10.data.hardware.uuid, 'hw-host-10');
    assert.equal(d.hosts.find(h => h.ref === 'host-11')!.data.virtual_machines.length, 0);
    assert.deepEqual(d.distributed_portgroups.map(p => [p.name, p.vlan_id, p.vlan_mode]), [['VLAN-20', 20, 'access'], ['UPLINK', 4095, 'trunk']]);
    assert.equal(d.instance_uuid, 'vc-uuid');
});
test('vCenter collector: snapshot valido, nessuna password, errore senza dettagli', async () => {
    const raw = await acquireVcenter(input(), fakeApi(vcenter()).request);
    const s = await collectVmwareVcenter(input(), async () => raw);
    assert.equal(snapshotSchema.safeParse(s).success, true);
    assert.equal(s.vcenter?.status, 'ok');
    assert.ok(!JSON.stringify(s).includes('SEGRETO-VC'));
    const e = await collectVmwareVcenter(input(), async () => { throw Error('SEGRETO-VC dettaglio'); });
    assert.equal(e.status, 'error');
    assert.deepEqual(e.identity.warnings, ['API_COLLECTION_FAILED']);
    assert.ok(!JSON.stringify(e).includes('SEGRETO-VC'));
});
test('vCenter: oggetti con proprietà mancanti dichiarati', async () => {
    const raw: VcenterInventory = await acquireVcenter(input(), fakeApi(vcenter()).request);
    (raw.hosts[0] as PropertyObject).missing = ['hardware'];
    const s = await collectVmwareVcenter(input(), async () => raw);
    assert.ok(s.vcenter?.warnings.includes('OBJECT_PROPERTIES_UNAVAILABLE:HostSystem'));
});
