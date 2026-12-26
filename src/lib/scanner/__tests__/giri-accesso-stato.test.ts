// I giri `windows` e `ssh` provano solo gli host del loro tipo: non sanno chi è spento, e chi non ha risposto non è acceso
// (26/12/2026). Prima mettevano online ogni host con le porte salvate e offline tutti gli altri IP scelti, senza un ping.
// Gira il vero `discoverNetwork` su SQLite vero; finte sono solo le uscite verso le macchine.
//
// Run: node --import tsx --test src/lib/scanner/__tests__/giri-accesso-stato.test.ts
import { TEST_DATA_DIR } from "@/lib/__tests__/support/data-dir-isolata";
import fs from "node:fs";
import { after, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { encrypt } from "@/lib/crypto";
import { closeHubDb } from "@/lib/db-hub";
import { deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { WinrmError } from "@/lib/devices/winrm-run";
import { CHIAVE_PROVE_ACCESSO_WINDOWS, discoverNetwork, type DiscoveryScanType, type ProveAccessoWindows } from "@/lib/scanner/discovery";
import { creaEsecutoreFinto, installaEsecutoreFinto, togliEsecutoreFinto } from "./support/esecutore-finto";

const PRIMA = "2026-12-01 08:00:00";
const creati = new Set<string>();

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[CHIAVE_PROVE_ACCESSO_WINDOWS];
  togliEsecutoreFinto();
});
after(() => {
  for (const c of creati) deleteTenantDatabase(c);
  closeHubDb();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

/** Cinque host: entra il Windows .1, il Windows .2 rifiuta, .3 è una stampante accesa, .4 è spento, .5 un Windows già spento. */
async function giro(codice: string, tipo: DiscoveryScanType): Promise<Record<string, { status: string; visto: boolean }>> {
  deleteTenantDatabase(codice);
  creati.add(codice);
  const rete = withTenant(codice, () => {
    const d = getTenantDb(codice);
    const id = Number(d.prepare("INSERT INTO networks (cidr, name) VALUES ('10.78.0.0/24', 'Rete')").run().lastInsertRowid);
    const ins = d.prepare("INSERT INTO hosts (network_id, ip, status, open_ports, last_seen) VALUES (?, ?, ?, ?, ?)");
    const porte = (p: number): string => JSON.stringify([{ port: p, protocol: "tcp" }]);
    ins.run(id, "10.78.0.1", "online", porte(5985), PRIMA);
    ins.run(id, "10.78.0.2", "online", porte(5985), PRIMA);
    ins.run(id, "10.78.0.3", "online", porte(9100), PRIMA);
    ins.run(id, "10.78.0.4", "offline", null, PRIMA);
    ins.run(id, "10.78.0.5", "offline", porte(5985), PRIMA);
    const c = Number(d.prepare("INSERT INTO credentials (name, credential_type, encrypted_username, encrypted_password) VALUES ('v', 'windows', ?, ?)")
      .run(encrypt("CLIENTE\\scansioni"), encrypt("pw-di-prova")).lastInsertRowid);
    d.prepare("INSERT INTO network_credentials (network_id, credential_id, sort_order) VALUES (?, ?, 1)").run(id, c);
    return id;
  });
  const prove: ProveAccessoWindows = {
    async winrm(ip) {
      if (ip === "10.78.0.1") return "PC-1";
      throw new WinrmError({ code: "AUTH_REJECTED", message: "rifiuto", primaDelBridge: false });
    },
    async wmi() { throw new WinrmError({ code: "AUTH_REJECTED", message: "rifiuto", primaDelBridge: false }); },
    async ldap() { return "valida"; },
    async smb() { return "non_so"; },
    async porteAperte() { return []; },
  };
  (globalThis as Record<symbol, unknown>)[CHIAVE_PROVE_ACCESSO_WINDOWS] = prove;
  installaEsecutoreFinto(creaEsecutoreFinto({ vivi: ["10.78.0.1", "10.78.0.2", "10.78.0.3"] }).override);
  const ips = [1, 2, 3, 4, 5].map((n) => `10.78.0.${n}`);
  const avvio = await withTenant(codice, () => discoverNetwork(rete, tipo, undefined, null, { targetIps: ips }));
  assert.equal((await avvio.done).status, "completed", (avvio.progress.logs ?? []).join("\n"));
  const righe = getTenantDb(codice).prepare("SELECT ip, status, last_seen FROM hosts ORDER BY ip").all() as Array<{ ip: string; status: string; last_seen: string }>;
  return Object.fromEntries(righe.map((r) => [r.ip.split(".")[3], { status: r.status, visto: r.last_seen !== PRIMA }]));
}

const fermo = (status: string) => ({ status, visto: false });

test("windows: online solo chi è entrato; la stampante e chi rifiuta restano come prima, uno spento non si accende", async () => {
  assert.deepEqual(await giro("TESTGIROWIN", "windows"), {
    1: { status: "online", visto: true }, 2: fermo("online"), 3: fermo("online"), 4: fermo("offline"), 5: fermo("offline"),
  });
  const storia = getTenantDb("TESTGIROWIN").prepare("SELECT status FROM scan_history WHERE scan_type = 'windows' ORDER BY id DESC LIMIT 1").get() as { status: string };
  assert.match(storia.status, /^1 entrati/, "la storia non dichiara offline chi non è stato interrogato");
});

test("ssh senza nessun host SSH: non spegne i Windows appena entrati né gli altri", async () => {
  assert.deepEqual(await giro("TESTGIROSSH", "ssh"), {
    1: fermo("online"), 2: fermo("online"), 3: fermo("online"), 4: fermo("offline"), 5: fermo("offline"),
  });
});

test("ping resta quello di prima: chi risponde è online, chi non risponde offline", async () => {
  const r = await giro("TESTGIROPING", "ping");
  assert.deepEqual([r[1].status, r[3].status, r[4].status, r[5].status], ["online", "online", "offline", "offline"]);
});
