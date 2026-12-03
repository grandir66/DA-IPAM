// Indirizzi «nostri»: la macchina e i suoi container. Incidente del 02/12/2026: un container (lo Scanner-Edge) in cima
// a «Chi ha provato a entrare» come «sconosciuto», con 1.563 contatti all'esca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nostriDalleSchede } from "../nostri";
import { daAvvisare, type Tentativo } from "../tentativi";

const SCHEDE = {
  lo: [{ address: "127.0.0.1", cidr: "127.0.0.1/8", family: "IPv4" }],
  eth0: [{ address: "192.0.2.8", cidr: "192.0.2.8/24", family: "IPv4" }],
  "br-0a1b2c3d4e5f": [{ address: "172.19.0.1", cidr: "172.19.0.1/16", family: "IPv4" }],
  docker0: [{ address: "172.17.0.1", cidr: "172.17.0.1/16", family: "IPv4" }, { address: "fe80::1", cidr: "fe80::1/64", family: "IPv6" }],
};

test("la macchina e i suoi container sono nostri; gli altri della LAN no", () => {
  const n = nostriDalleSchede(SCHEDE);
  assert.equal(n.has("192.0.2.8"), true, "un indirizzo della macchina");
  assert.equal(n.has("172.19.0.7"), true, "un container sulla rete di un ponte di Docker");
  assert.equal(n.has("172.17.0.3"), true, "un container su docker0");
  assert.equal(n.has("192.0.2.9"), false, "un altro della stessa LAN non è nostro: eth0 non è un ponte di Docker");
  assert.equal(n.has("172.20.0.7"), false, "una rete di container che questa macchina non ha");
  assert.equal(n.eContainer("172.19.0.7"), true);
  assert.equal(n.eContainer("172.19.0.1"), false, "il ponte è della macchina, non un container");
  assert.equal(n.eContainer("192.0.2.8"), false);
});

test("un container che supera la soglia non fa partire l'avviso", () => {
  const ora = new Date("2026-12-02T10:00:00.000Z");
  const cinque = (ip: string): Tentativo[] => Array.from({ length: 5 }, (_, i) => ({ il: new Date(ora.getTime() - i * 60_000).toISOString(), fonte: "ssh", indirizzo: ip, utente: "admin", porta: 22 }) as Tentativo);
  const n = nostriDalleSchede(SCHEDE);
  assert.equal(daAvvisare(cinque("172.19.0.7"), ora, {}, n).length, 0);
  assert.equal(daAvvisare(cinque("192.0.2.9"), ora, {}, n).length, 1);
});
