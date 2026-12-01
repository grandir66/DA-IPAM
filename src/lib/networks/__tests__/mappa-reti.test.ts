/**
 * La mappa delle subnet (Riccardo, 01/12/2026): una casella per indirizzo, le reti più grandi di /24 spezzate
 * nelle zone /24 popolate, le vuote contate e non disegnate.
 *
 * Run: node --import tsx --test src/lib/networks/__tests__/mappa-reti.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { intervalliVuoti, mappaDellaRete, ordinaReti, reteTrovata, type HostMappa } from "../mappa-reti";

const h = (ip: string, status = "online", network_id = 1): HostMappa => ({ id: Number(ip.split(".").pop()), network_id, ip, status, nome: "" });

test("una /24 è una zona da 256 caselle, col gateway e gli stati", () => {
  const m = mappaDellaRete("192.168.4.0/24", "192.168.4.1", [h("192.168.4.1"), h("192.168.4.37"), h("192.168.4.40", "offline"), h("192.168.4.41", "unknown"), h("10.0.0.5")]);
  assert.equal(m.piuDi24, false);
  assert.equal(m.zone.length, 1);
  const z = m.zone[0]!;
  assert.equal(z.caselle.length, 256);
  assert.equal(z.host, 4);
  assert.equal(z.online, 2);
  assert.equal(z.caselle[1]!.tipo, "gateway");
  assert.equal(z.caselle[37]!.tipo, "online");
  assert.equal(z.caselle[40]!.tipo, "offline");
  assert.equal(z.caselle[41]!.tipo, "sconosciuto");
  assert.equal(z.caselle[2]!.tipo, "libero");
  assert.equal(z.caselle[37]!.ip, "192.168.4.37");
});

test("una rete più piccola di /24 ha solo le caselle che esistono", () => {
  const m = mappaDellaRete("172.16.9.0/27", null, [h("172.16.9.3")]);
  assert.equal(m.zone[0]!.caselle.length, 32);
  assert.equal(m.zone[0]!.cidr, "172.16.9.0/27");
});

test("una /16 mostra solo le zone /24 con host e conta le altre", () => {
  const host = [h("10.20.0.1"), h("10.20.0.9"), h("10.20.10.4", "offline"), h("10.20.200.7")];
  const m = mappaDellaRete("10.20.0.0/16", "10.20.0.1", host);
  assert.equal(m.piuDi24, true);
  assert.deepEqual(m.zone.map((z) => z.cidr), ["10.20.0.0/24", "10.20.10.0/24", "10.20.200.0/24"]);
  assert.equal(m.nascoste, 253);
  assert.equal(m.totali, 256);
  assert.equal(m.zone[0]!.caselle[1]!.tipo, "gateway");
  const v = intervalliVuoti("10.20.0.0/16", host);
  assert.deepEqual(v.intervalli, ["10.20.1.0 – 10.20.9.0", "10.20.11.0 – 10.20.199.0", "10.20.201.0 – 10.20.255.0"]);
  assert.equal(v.altri, 0);
});

test("una rete grande senza host non disegna zone", () => {
  const m = mappaDellaRete("10.0.0.0/22", null, []);
  assert.equal(m.zone.length, 0);
  assert.equal(m.nascoste, 4);
});

test("ordinamento e ricerca", () => {
  const reti = [
    { id: 1, name: "VLAN 40", cidr: "192.168.40.0/24", vlan_id: 40, location: "Sede", total_hosts: 76, offline_count: 50, last_scan: "2026-12-01 08:00:00" },
    { id: 2, name: "VLAN 4", cidr: "192.168.4.0/24", vlan_id: 4, location: "", total_hosts: 48, offline_count: 15, last_scan: null },
  ];
  assert.deepEqual(ordinaReti(reti, "nome").map((r) => r.id), [2, 1]);
  assert.deepEqual(ordinaReti(reti, "offline").map((r) => r.id), [1, 2]);
  assert.deepEqual(ordinaReti(reti, "cidr").map((r) => r.id), [2, 1]);
  const host = [h("192.168.4.37", "online", 2)];
  assert.equal(reteTrovata(reti[1]!, "192.168.4.200", host), true);
  assert.equal(reteTrovata(reti[0]!, "192.168.4.200", host), false);
  assert.equal(reteTrovata(reti[0]!, "sede", host), true);
  assert.equal(reteTrovata(reti[1]!, "vlan 4", host), true);
});
