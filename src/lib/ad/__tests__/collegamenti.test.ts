// Account di AD sul computer e non sull'indirizzo (Riccardo, 16/12/2026): «né con l'IP neppure col MAC address».
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { assicuraRigheAd, ricollegaAccountAd } from "../collegamenti";
import { adDiHost } from "../computer-righe";

const fa = (g: number) => new Date(Date.now() - g * 86_400_000).toISOString().replace("T", " ").slice(0, 19);

function prova() {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.exec("ALTER TABLE network_devices ADD COLUMN host_id INTEGER"); // in esercizio la mette una migrazione
  db.prepare("INSERT INTO ad_integrations (id, name, dc_host, domain, base_dn, encrypted_username, encrypted_password) VALUES (1, 'AD', 'dc', 'rete.lan', 'DC=x', 'x', 'x')").run();
  db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
  const host = (id: number, hostname: string | null, x: { fonte?: string; nome?: string; mac?: string; ptr?: string; visto?: number; stato?: string; gruppo?: string } = {}) => {
    db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, hostname_source, custom_name, mac, dns_reverse, last_seen, status) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, `10.0.0.${id}`, hostname, x.fonte ?? "dhcp", x.nome ?? null, x.mac ?? null, x.ptr ?? null, fa(x.visto ?? 0), x.stato ?? "online");
    if (x.gruppo) db.prepare("INSERT INTO multihomed_links (group_id, host_id, match_type, match_value) VALUES (?, ?, 'hostname', 'x')").run(x.gruppo, id);
  };
  const account = (nome: string, x: { host?: number; letto?: number; accesso?: number; ip?: string } = {}) =>
    db.prepare(`INSERT INTO ad_computers (integration_id, object_guid, sam_account_name, dns_host_name, distinguished_name, operating_system, last_logon_at, enabled, host_id, ip_address, synced_at)
      VALUES (1, ?, ?, ?, 'x', 'Windows 11 Pro', ?, 1, ?, ?, ?)`).run(`${nome}-${x.letto ?? 0}`, `${nome}$`, `${nome}.rete.lan`, new Date(Date.now() - (x.accesso ?? 1) * 86_400_000).toISOString(), x.host ?? null, x.ip ?? null, fa(x.letto ?? 0));
  const capo = (nome: string) => (db.prepare("SELECT host_id FROM ad_computers WHERE sam_account_name = ? ORDER BY synced_at DESC").get(`${nome}$`) as { host_id: number | null }).host_id;
  const righe = (nome: string) => (db.prepare("SELECT r.host_id AS h FROM ad_computer_host r JOIN ad_computers c ON c.id = r.ad_computer_id WHERE c.sam_account_name = ? ORDER BY 1").all(`${nome}$`) as Array<{ h: number }>).map((r) => r.h);
  return { db, host, account, capo, righe };
}

test("indirizzo e MAC non collegano: l'host con l'IP dell'account, o col MAC del suo DHCP, resta fuori se non ne porta il nome", () => {
  const { db, host, account, righe } = prova();
  host(1, null); host(2, "workgroup", { mac: "02:00:00:00:00:02" }); host(3, "PORTATILE-ROSSI");
  account("PC-A", { ip: "10.0.0.1" }); account("PC-B"); account("PC-C", { ip: "10.0.0.3", host: 3 });
  db.prepare("INSERT INTO ad_dhcp_leases (integration_id, scope_id, ip_address, mac_address, hostname) VALUES (1, 's', '10.0.0.2', '02:00:00:00:00:02', 'PC-B')").run();
  ricollegaAccountAd(db);
  assert.deepEqual([righe("PC-A"), righe("PC-B"), righe("PC-C")], [[], [], []]);
});

test("Wi-Fi, cavo e dock sono lo stesso computer: l'account sta su tutte le righe, la principale è quella viva", () => {
  const { db, host, account, capo, righe } = prova();
  host(1, "PC-A.rete.lan", { mac: "02:00:00:00:00:01", visto: 20, stato: "offline" });
  host(2, "pc-a", { mac: "02:00:00:00:00:02" });
  host(3, null, { nome: "PC-A", mac: "02:00:00:00:00:03", visto: 5, stato: "offline" });
  host(4, "PC-AB");
  account("PC-A");
  assert.deepEqual(ricollegaAccountAd(db), { linked: 3, enriched: 3, sciolti: 0 });
  assert.deepEqual([righe("PC-A"), capo("PC-A")], [[1, 2, 3], 2]);
  for (const h of [1, 2, 3]) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ad_computers WHERE id IN ${adDiHost()}`).pluck().get(h), 1);
  // Passa dal cavo al Wi-Fi: cambia la principale, il collegamento resta.
  db.prepare("UPDATE hosts SET status = CASE id WHEN 1 THEN 'online' ELSE 'offline' END").run();
  assert.deepEqual(ricollegaAccountAd(db), { linked: 0, enriched: 0, sciolti: 0 });
  assert.deepEqual([righe("PC-A"), capo("PC-A")], [[1, 2, 3], 1]);
});

test("l'indirizzo passa a un altro PC: il collegamento si scioglie da solo, con la sua evidenza", () => {
  const { db, host, account, righe } = prova();
  host(1, "PC-A"); account("PC-A");
  ricollegaAccountAd(db);
  const vive = () => db.prepare("SELECT COUNT(*) FROM attribution_evidence WHERE host_id = 1 AND source = 'ad' AND superseded_by IS NULL AND (expires_at IS NULL OR expires_at > ?)").pluck().get(new Date().toISOString()) as number;
  db.prepare("INSERT INTO attribution_evidence (host_id, source, phase, dimension, claim, confidence, weight, raw_value, observed_at) VALUES (1, 'ad', 'integration', 'os', 'windows', 0.95, 1, 'Windows 11 Pro', ?)").run(fa(0));
  assert.equal(vive(), 1);
  db.prepare("UPDATE hosts SET hostname = 'PORTATILE-ROSSI', dns_reverse = 'pc-a.rete.lan' WHERE id = 1").run();
  assert.equal(ricollegaAccountAd(db).sciolti, 1);
  assert.deepEqual([righe("PC-A"), vive()], [[], 0], "il DNS inverso dell'indirizzo non lo tiene");
});

test("un nome scritto da AD non si conferma da sé: serve un'altra fonte che lo dica", () => {
  const { db, host, account, righe } = prova();
  host(1, "PC-A.rete.lan", { fonte: "ad", nome: "PC-A.rete.lan" });
  host(2, "PC-B.rete.lan", { fonte: "ad", mac: "02:00:00:00:00:02" });
  account("PC-A", { host: 1 }); account("PC-B", { host: 2 });
  db.prepare("INSERT INTO ad_dhcp_leases (integration_id, scope_id, ip_address, mac_address, hostname) VALUES (1, 's', '10.0.0.9', '02-00-00-00-00-02', 'PC-B')").run();
  ricollegaAccountAd(db);
  assert.deepEqual([righe("PC-A"), righe("PC-B")], [[], [2]]);
});

test("un account che AD non elenca più lascia il computer; se AD non si legge da un mese nessuno si scollega", () => {
  const a = prova();
  a.host(1, "PC-VECCHIO"); a.host(2, "PC-VIVO"); a.account("PC-VECCHIO", { host: 1, letto: 200 }); a.account("PC-VIVO", { host: 2 });
  ricollegaAccountAd(a.db);
  assert.deepEqual([a.capo("PC-VECCHIO"), a.capo("PC-VIVO")], [null, 2]);
  const b = prova();
  b.host(1, "PC-A"); b.account("PC-A", { host: 1, letto: 30 }); b.account("PC-B", { letto: 30 });
  assert.equal(ricollegaAccountAd(b.db).sciolti, 0);
  assert.equal(b.capo("PC-A"), 1);
});

test("server rinominato con due account: resta quello in uso; un portatile col DNS vecchio tiene il suo nome", () => {
  const { db, host, account, righe } = prova();
  host(1, "SRV-VECCHIO", { ptr: "SRV-NUOVO.rete.lan" }); account("SRV-VECCHIO", { accesso: 300 }); account("SRV-NUOVO", { accesso: 2 });
  host(2, "PC-A", { ptr: "PC-B.rete.lan" }); account("PC-A", { accesso: 9 }); account("PC-B", { accesso: 1 });
  ricollegaAccountAd(db);
  assert.deepEqual([righe("SRV-VECCHIO"), righe("SRV-NUOVO"), righe("PC-A"), righe("PC-B")], [[], [1], [2], []]);
});

test("una riga senza nome dello stesso apparato segue il computer; se il gruppo porta due nomi, di nessuno", () => {
  const { db, host, account, righe } = prova();
  host(1, "PC-A", { gruppo: "g1" }); host(2, null, { gruppo: "g1" });
  host(3, "PC-B", { gruppo: "g2" }); host(4, "ALTRO", { gruppo: "g2" }); host(5, null, { gruppo: "g2" });
  account("PC-A"); account("PC-B");
  ricollegaAccountAd(db);
  assert.deepEqual([righe("PC-A"), righe("PC-B")], [[1, 2], [3]]);
});

test("tabella delle righe vuota dopo un aggiornamento: si riempie dagli account salvati, senza AD", () => {
  const { db, host, account, righe } = prova();
  host(1, "PC-A"); account("PC-A", { host: 1 });
  assicuraRigheAd(db);
  assert.deepEqual(righe("PC-A"), [1]);
  assert.doesNotThrow(() => assicuraRigheAd(new Database(":memory:")));
});
