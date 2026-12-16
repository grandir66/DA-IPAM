// Agenti sul computer, non sull'indirizzo (Riccardo, 16/12/2026). Supera l'ordine MAC → seriale → nome del 17/11.
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { nomeDaUname, ricollegaAgentiWazuh } from "@/lib/integrations/wazuh-aggancio";
import { aggancia, indiceComputer, nomeCorto, serialeUtile, type RigaComputer } from "../aggancio";

const r = (id: number, nome: string | null, x: Partial<RigaComputer> = {}): RigaComputer => ({ id, nomi: [nome], mac: null, seriale: null, ...x });

test("il nome vince; il MAC di un PC (dock) non aggancia mai", () => {
  const i = indiceComputer([r(1, "PC-UNO.dominio.lan", { mac: "AA:BB:CC:00:00:01", seriale: "SER-0001" }), r(2, "pc-due")]);
  assert.deepEqual(aggancia({ nomi: ["pc-due"], mac: ["aa:bb:cc:00:00:01"] }, i), { host_id: 2, per: "nome" });
  assert.deepEqual(aggancia({ nomi: ["x", "pc-uno.altro.dominio"] }, i), { host_id: 1, per: "nome" });
  assert.deepEqual(aggancia({ nomi: ["pc-tre"], mac: ["aa:bb:cc:00:00:01"] }, i), { host_id: null, per: "nessuno" });
});

test("il seriale vale dove l'host non porta il nome di un altro; segnaposto, IP e nomi generici no", () => {
  const i = indiceComputer([r(1, "Mac", { seriale: "SER-0001" }), r(2, "PC-DUE", { seriale: "SER-0002" }), r(3, null, { seriale: "To be filled by O.E.M." })]);
  assert.deepEqual(aggancia({ nomi: ["Mac-di-Uno"], seriale: "ser-0001" }, i), { host_id: 1, per: "seriale" });
  assert.deepEqual(aggancia({ nomi: ["pc-tre"], seriale: "SER-0002" }, i), { host_id: null, per: "nessuno" });
  assert.deepEqual(aggancia({ nomi: ["Mac", "10.0.0.1"], seriale: "To be filled by O.E.M." }, i), { host_id: null, per: "nessuno" });
  assert.equal(serialeUtile("0000"), null);
  assert.equal(nomeCorto("10.0.0.1"), null);
});

test("server che in IPAM ha il nome del servizio: si aggancia con la scheda virtuale della VM", () => {
  const i = indiceComputer([r(1, null, { dns: ["servizio.rete.lan"], mac: "BC:24:11:00:00:01" })]);
  assert.deepEqual(aggancia({ nomi: ["SRV-A"], mac: ["bc-24-11-00-00-01"] }, i), { host_id: 1, per: "mac" });
});

test("più righe dello stesso computer: la principale, poi la viva; due computer omonimi non si scelgono a caso", () => {
  const stesso = [r(1, "pc-a", { oggetto: ["ad:7"], visto: "2026-12-01 10:00:00" }), r(2, "PC-A", { oggetto: ["ad:7", "g:x"], online: true }), r(3, "pc-a", { oggetto: ["g:x"] })];
  assert.deepEqual(aggancia({ nomi: ["pc-a"] }, indiceComputer(stesso)), { host_id: 2, per: "nome" });
  assert.deepEqual(aggancia({ nomi: ["pc-a"] }, indiceComputer([...stesso, r(4, "pc-a")])), { host_id: null, per: "ambiguo" });
});

test("il DNS inverso vale solo se la macchina non dice come si chiama", () => {
  const i = indiceComputer([r(1, "pc-a", { dns: ["pc-b.rete.lan"] }), r(2, null, { dns: ["pc-c.rete.lan"] })]);
  assert.deepEqual([aggancia({ nomi: ["pc-b"] }, i).host_id, aggancia({ nomi: ["pc-c"] }, i).host_id], [null, 2]);
});

test("Wazuh: l'agente sull'indirizzo di un altro si sgancia e si porta via ciò che aveva scritto", () => {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
  const h = db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, mac, os_info, serial_number, model) VALUES (?, 1, ?, ?, ?, ?, ?, ?)");
  h.run(1, "10.0.0.1", "Portatile-di-Uno", "02:00:00:00:00:01", "Microsoft Windows 11 Pro 10.0.1 (x86_64)", "SER-0009", "Modello scelto");
  h.run(2, "10.0.0.2", "srv-a", "BC:24:11:00:00:02", null, null, null);
  const a = db.prepare("INSERT INTO wazuh_agent (agent_id, host_id, name, ip, mac, hostname, os_name, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')");
  a.run("1", 1, "PC-DUE", "10.0.0.1", "02:00:00:00:00:01", null, "Microsoft Windows 11 Pro");
  a.run("2", null, "nome-a-caso", "10.0.0.1", null, "Linux |srv-a |6.1 |x86_64", "Debian");
  a.run("3", 2, "SRV-VECCHIO", "10.0.0.2", "BC:24:11:00:00:02", null, "Debian");
  db.prepare("INSERT INTO wazuh_hw (agent_id, board_serial, board_product) VALUES ('1', 'SER-0009', 'Altro')").run();
  db.prepare("INSERT INTO attribution_evidence (host_id, source, phase, dimension, claim, confidence, weight, raw_value, observed_at) VALUES (1, 'wazuh', 'integration', 'os', 'windows', 0.95, 1, 'x', '2026-12-16 10:00:00')").run();
  assert.equal(nomeDaUname("Microsoft Windows 11 Pro"), null);
  // Il seriale sull'host l'aveva scritto l'agente stesso: non lo tiene, l'host porta il nome di un altro.
  assert.deepEqual(ricollegaAgentiWazuh(db), { agganciati: 1, cambiati: 3 });
  assert.deepEqual(db.prepare("SELECT agent_id, host_id FROM wazuh_agent ORDER BY 1").raw().all(), [["1", null], ["2", 2], ["3", null]]);
  assert.deepEqual(db.prepare("SELECT os_info, serial_number, model FROM hosts WHERE id = 1").raw().get(), [null, null, "Modello scelto"]);
  assert.ok(db.prepare("SELECT expires_at FROM attribution_evidence").pluck().get());
  assert.equal(ricollegaAgentiWazuh(db).cambiati, 0);
});

test("Wazuh: di più registrazioni dello stesso computer resta quella viva; se cambia rete, i dati restano anche sulla riga di prima", () => {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
  const h = db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, serial_number, os_info, status, last_seen) VALUES (?, 1, ?, 'Mac', 'SER-0001', 'macOS 27', ?, ?)");
  h.run(1, "10.0.0.1", "offline", "2026-12-01 10:00:00");
  h.run(2, "10.0.0.2", "online", "2026-12-16 10:00:00");
  const a = db.prepare("INSERT INTO wazuh_agent (agent_id, host_id, name, os_name, status, last_keep_alive) VALUES (?, ?, ?, 'macOS', ?, ?)");
  const w = db.prepare("INSERT INTO wazuh_hw (agent_id, board_serial) VALUES (?, 'SER-0001')");
  a.run("1", null, "Mac-vecchio", "disconnected", "2026-10-16"); w.run("1");
  a.run("2", 1, "Mac-di-Uno", "active", "2026-12-16"); w.run("2");
  ricollegaAgentiWazuh(db);
  assert.deepEqual(db.prepare("SELECT agent_id, host_id FROM wazuh_agent ORDER BY 1").raw().all(), [["1", null], ["2", 2]]);
  assert.equal(db.prepare("SELECT os_info FROM hosts WHERE id = 1").pluck().get(), "macOS 27");
});
