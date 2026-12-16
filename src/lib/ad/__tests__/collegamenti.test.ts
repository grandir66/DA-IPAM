// Account di AD sull'host sbagliato (Riccardo, 16/12/2026): quelli cancellati da AD restavano sull'indirizzo di allora.
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { collegabile, indiceAd, sciogliCollegamentiAd } from "../collegamenti";

const fa = (g: number) => new Date(Date.now() - g * 86_400_000).toISOString().replace("T", " ").slice(0, 19);

function prova() {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.prepare("INSERT INTO ad_integrations (id, name, dc_host, domain, base_dn, encrypted_username, encrypted_password) VALUES (1, 'AD', 'dc', 'rete.lan', 'DC=x', 'x', 'x')").run();
  db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
  const host = (id: number, hostname: string | null, x: { fonte?: string; nome?: string } = {}) =>
    db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, hostname_source, custom_name) VALUES (?, 1, ?, ?, ?, ?)").run(id, `10.0.0.${id}`, hostname, x.fonte ?? "dhcp", x.nome ?? null);
  const account = (nome: string, hostId: number | null, letto: number, accesso = 1) =>
    db.prepare(`INSERT INTO ad_computers (integration_id, object_guid, sam_account_name, dns_host_name, distinguished_name, operating_system, last_logon_at, enabled, host_id, synced_at)
      VALUES (1, ?, ?, ?, 'x', 'Windows 11 Pro', ?, 1, ?, ?)`).run(nome, `${nome}$`, `${nome}.rete.lan`, new Date(Date.now() - accesso * 86_400_000).toISOString(), hostId, fa(letto));
  const di = (nome: string) => (db.prepare("SELECT host_id FROM ad_computers WHERE sam_account_name = ?").get(`${nome}$`) as { host_id: number | null }).host_id;
  return { db, host, account, di };
}

test("un account che AD non elenca più lascia l'host, e con lui la sua evidenza; chi c'è ancora resta", () => {
  const { db, host, account, di } = prova();
  host(1, "PC-NUOVO"); host(2, "PC-VIVO");
  account("PC-VECCHIO", 1, 200); account("PC-VIVO", 2, 0);
  const ev = db.prepare("INSERT INTO attribution_evidence (host_id, source, phase, dimension, claim, confidence, weight, raw_value, observed_at) VALUES (?, 'ad', 'integration', 'os', 'windows', 0.95, 1, 'Windows 11 Pro', ?)");
  ev.run(1, fa(0)); ev.run(2, fa(0));
  assert.deepEqual(sciogliCollegamentiAd(db), [1]);
  assert.equal(di("PC-VECCHIO"), null);
  assert.equal(di("PC-VIVO"), 2);
  const vive = (h: number) => (db.prepare("SELECT COUNT(*) AS n FROM attribution_evidence WHERE host_id = ? AND source = 'ad' AND superseded_by IS NULL AND (expires_at IS NULL OR expires_at > ?)").get(h, new Date().toISOString()) as { n: number }).n;
  assert.equal(vive(1), 0);
  assert.ok(vive(2) > 0);
  assert.deepEqual(sciogliCollegamentiAd(db), []);
});

test("se AD non si legge da un mese nessuno si scollega: il confronto è con l'ultima lettura", () => {
  const { db, host, account, di } = prova();
  host(1, "PC-A"); account("PC-A", 1, 30); account("PC-B", null, 30);
  assert.deepEqual(sciogliCollegamentiAd(db), []);
  assert.equal(di("PC-A"), 1);
});

test("server rinominato con due account: resta quello entrato per ultimo, anche se il DHCP dice il nome vecchio", () => {
  const { db, host, account, di } = prova();
  host(1, "SRV-VECCHIO", { nome: "SRV-NUOVO.rete.lan" });
  account("SRV-VECCHIO", 1, 0, 300); account("SRV-NUOVO", 1, 0, 2);
  sciogliCollegamentiAd(db);
  assert.equal(di("SRV-VECCHIO"), null);
  assert.equal(di("SRV-NUOVO"), 1);
});

test("per indirizzo si collega un host senza nome o con un nome generico, non uno che si chiama in un altro modo", () => {
  const { db, account } = prova();
  account("PC-A", null, 0);
  const i = indiceAd(db);
  const c = { sam_account_name: "PC-A$", dns_host_name: "pc-a.rete.lan" };
  const h = (hostname: string | null, hostname_source = "dhcp") => ({ hostname, hostname_source, custom_name: null, dns_forward: null, dns_reverse: null });
  assert.equal(collegabile(c, h(null), i), true);
  assert.equal(collegabile(c, h("workgroup"), i), true);
  assert.equal(collegabile(c, h("PC-A"), i), true);
  assert.equal(collegabile(c, h("PORTATILE-ROSSI"), i), false);
  // Un nome scritto da AD per un account che non c'è più non difende l'host.
  assert.equal(collegabile(c, h("PC-SPARITO", "ad"), i), true);
});
