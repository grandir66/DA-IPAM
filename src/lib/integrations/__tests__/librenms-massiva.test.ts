// La sincronia di rete usa lo stesso criterio dell'aggiunta singola e toglie da LibreNMS solo ciò che è uscito dall'inventario
// (26/12/2026): prima cancellava, con tutto lo storico, gli host entrati grazie alla sola credenziale SNMP validata.
//
// Run: DA_INVENT_DATA_DIR=$(mktemp -d) node --import tsx --test src/lib/integrations/__tests__/librenms-massiva.test.ts
import { removeTestHubDb } from "./support/hub-isolato";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeHubDb } from "@/lib/db-hub";
import { encrypt } from "@/lib/crypto";
import { deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { setIntegrationConfig } from "../config";
import { escludiDaLibrenms } from "../librenms-db";
import { syncNetworkToLibreNMS } from "../librenms-sync";

const T = "TESTLIBRENMSMASSIVA";
const fetchVero = globalThis.fetch;
after(() => {
  globalThis.fetch = fetchVero;
  deleteTenantDatabase(T);
  closeHubDb();
  removeTestHubDb();
});

test("restano gli host con la sola credenziale validata e quelli senza dati SNMP; se ne va solo chi non è più in inventario", async () => {
  const chiamate: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const percorso = new URL(String(input)).pathname.replace(/^\/api\/v0/, "");
    const metodo = init?.method ?? "GET";
    if (metodo !== "GET") chiamate.push(`${metodo} ${percorso}${metodo === "POST" ? ` ${(JSON.parse(String(init?.body)) as { hostname: string }).hostname}` : ""}`);
    if (metodo === "POST") return Response.json({ status: "ok", id: [900] });
    return Response.json({ status: "ok", devices: [] });
  }) as typeof fetch;
  setIntegrationConfig("librenms", { mode: "external", url: "http://192.0.2.200:8090", apiToken: "token-finto" });

  const d = getTenantDb(T);
  d.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '192.0.2.0/24', 'rete-a')").run();
  const cred = Number(d.prepare("INSERT INTO credentials (name, credential_type, encrypted_password) VALUES ('c', 'snmp', ?)").run(encrypt("comm-validata")).lastInsertRowid);
  const host = (ip: string, snmp: object | null, validata: boolean): void => {
    const id = Number(d.prepare("INSERT INTO hosts (network_id, ip, status, snmp_data) VALUES (1, ?, 'online', ?)").run(ip, snmp && JSON.stringify(snmp)).lastInsertRowid);
    if (validata) d.prepare("INSERT INTO host_credentials (host_id, credential_id, protocol_type, port, validated, validated_at) VALUES (?, ?, 'snmp', 161, 1, '2026-12-01 10:00:00')").run(id, cred);
  };
  host("192.0.2.10", { community: "comm-dati" }, false);
  host("192.0.2.11", null, true); // entrato con l'aggiunta singola: solo la credenziale validata
  host("192.0.2.12", null, false); // era in LibreNMS, oggi senza dati SNMP
  host("192.0.2.13", null, true); // SNMP validato ma mai aggiunto
  host("192.0.2.14", null, true); // «Non aggiungere a LibreNMS»
  d.prepare("INSERT INTO network_devices (name, host, device_type, vendor, protocol, port) VALUES ('sw', '192.0.2.15', 'switch', 'other', 'snmp_v2', 161)").run();
  const mappa = d.prepare("INSERT INTO librenms_host_map (network_id, host_ip, librenms_device_id, librenms_hostname, last_synced_at) VALUES (1, ?, ?, ?, datetime('now'))");
  for (const [ip, id] of [["192.0.2.10", 10], ["192.0.2.11", 11], ["192.0.2.12", 12], ["192.0.2.15", 15], ["192.0.2.66", 66]] as const) mappa.run(ip, id, ip);

  const esito = await withTenant(T, async () => {
    assert.equal(escludiDaLibrenms("192.0.2.14", {}), true);
    return syncNetworkToLibreNMS(1);
  });

  assert.deepEqual(esito.errors, []);
  assert.deepEqual(chiamate.filter((c) => c.startsWith("DELETE")), ["DELETE /devices/66"], "si toglie solo l'host sparito dall'inventario");
  assert.deepEqual(chiamate.filter((c) => c.startsWith("POST")), ["POST /devices 192.0.2.13"], "si aggiunge chi ha l'SNMP validato, non chi è escluso");
  const ip = (d.prepare("SELECT host_ip FROM librenms_host_map ORDER BY host_ip").all() as Array<{ host_ip: string }>).map((r) => r.host_ip.split(".")[3]);
  assert.deepEqual(ip, ["10", "11", "12", "13", "15"]);
});
