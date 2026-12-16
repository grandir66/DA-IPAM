// Un asset resta tale quando cambia IP (Riccardo, 16/12/2026). I casi sono quelli visti sull'hub, con nomi neutri: un Mac su
// sette righe, il suo seriale rimasto sull'indirizzo ereditato da un altro PC, un dock che passa di mano, i MAC privati.
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { recomputeMultihomedLinks } from "@/lib/db-tenant";
import { TENANT_SCHEMA_SQL } from "@/lib/db-tenant-schema";
import { componiIdentita, macOggetto, nomeProprio, trovaIdentita } from "../identita-computer";

function prova() {
  const db = new Database(":memory:");
  db.exec(TENANT_SCHEMA_SQL);
  db.exec("ALTER TABLE network_devices ADD COLUMN host_id INTEGER");
  for (const n of [1, 2, 3]) db.prepare("INSERT INTO networks (id, cidr, name) VALUES (?, ?, ?)").run(n, `10.0.${n}.0/24`, `rete ${n}`);
  const host = (id: number, rete: number, mac: string | null, nome: string | null, seriale: string | null = null, stato = "offline") =>
    db.prepare("INSERT INTO hosts (id, network_id, ip, mac, hostname, hostname_source, serial_number, status, last_seen) VALUES (?, ?, ?, ?, ?, 'dhcp', ?, ?, '2026-12-16 10:00:00')").run(id, rete, `10.0.${rete}.${id}`, mac, nome, seriale, stato);
  const gruppi = () => {
    recomputeMultihomedLinks(db);
    const g = new Map<string, number[]>();
    for (const r of db.prepare("SELECT group_id AS g, host_id AS h FROM multihomed_links ORDER BY host_id").all() as Array<{ g: string; h: number }>) g.set(r.g, [...(g.get(r.g) ?? []), r.h]);
    return [...g.values()].sort((a, b) => a[0] - b[0]);
  };
  return { db, host, gruppi };
}
const eset = (db: Database.Database, nome: string, mac: string[], seriale: string | null, sistema: string) => {
  const c = new Set((db.prepare("PRAGMA table_info(eset_macchina)").all() as Array<{ name: string }>).map((x) => x.name));
  if (c.size === 0) db.exec("CREATE TABLE eset_macchina (uuid TEXT, nome TEXT, hostname TEXT, mac TEXT, seriale TEXT, sistema TEXT, console TEXT, letto_il TEXT)");
  db.prepare("INSERT INTO eset_macchina (uuid, nome, hostname, mac, seriale, sistema, console, letto_il) VALUES (?, ?, ?, ?, ?, ?, 'x', 'x')").run(nome, nome, nome, JSON.stringify(mac), seriale, sistema);
};

test("un Mac che cambia rete e indirizzo resta uno; chi ha ereditato il suo indirizzo, col seriale, resta un altro", () => {
  const { db, host, gruppi } = prova();
  eset(db, "MacBook-Pro.local", ["4e:00:00:00:00:01"], "SERIALEMAC1", "macOS 26");
  eset(db, "PC-ROSSI.rete.lan", ["50:00:00:00:00:09"], "SERIALEPC01", "Windows 11");
  host(1, 1, "2e:00:00:00:00:01", "Mac", "SERIALEMAC1");
  host(2, 2, "8e:00:00:00:00:02", "Mac", "SERIALEMAC1", "online");
  host(3, 2, "8e:00:00:00:00:02", "Mac");
  host(4, 3, "2e:00:00:00:00:01", "Mac");
  host(5, 1, "50:00:00:00:00:09", "PC-ROSSI", "SERIALEMAC1");
  host(6, 1, "ae:00:00:00:00:06", "iPhone", "SERIALEMAC1");
  assert.deepEqual(gruppi(), [[1, 2, 3, 4]]);
  assert.equal(db.prepare("SELECT host_id FROM multihomed_links WHERE is_primary = 1").pluck().get(), 2, "la principale è la riga viva");
});

test("stesso MAC, anche privato e anche nella stessa rete: lo stesso oggetto; con due nomi diversi no", () => {
  const { host, gruppi } = prova();
  host(1, 1, "22:bd:b3:00:00:01", "iPhone"); host(2, 2, "22:bd:b3:00:00:01", "iPhone");
  host(3, 1, "98:fc:84:00:00:03", "Air-di-Anna"); host(4, 1, "98:fc:84:00:00:03", "MacBook-Air-di-Anna");
  host(5, 1, "00:e0:4c:00:00:05", "PC-UNO"); host(6, 1, "00:e0:4c:00:00:05", "PC-DUE");
  host(7, 1, "02:42:ac:11:00:02", null); host(8, 2, "02:42:ac:11:00:02", null);
  host(9, 1, "22:00:00:00:00:09", "iPhone"); host(10, 1, "22:00:00:00:00:10", "iPhone");
  assert.deepEqual(gruppi(), [[1, 2], [3, 4]]);
});

test("un router che risponde per altri nella stessa rete non li fa diventare uno", () => {
  const { host, gruppi } = prova();
  for (let i = 1; i <= 8; i++) host(i, 1, "48:a9:8a:00:00:01", null);
  assert.deepEqual(gruppi(), []);
});

test("identità: il dock di due PC non decide, il nome proprio vince sul MAC, un telefono non prende il seriale di un PC", () => {
  const t = componiIdentita([
    { nomi: ["PC-UNO"], seriali: ["SERIALE001"], mac: ["00:e0:4c:00:00:05", "50:00:00:00:00:01"], sistema: "Windows 11" },
    { nomi: ["PC-DUE"], seriali: ["SERIALE002"], mac: ["00:e0:4c:00:00:05"], sistema: "Windows 11" },
    { nomi: ["Mac"], seriali: ["SERIALE003"], mac: [], sistema: "macOS" },
    { nomi: ["Air-di-Anna"], seriali: ["SERIALE003"], mac: [], sistema: "macOS" },
  ]);
  assert.equal(t.length, 3);
  const trova = trovaIdentita(t);
  const di = (mac: string | null, nome: string | null, seriale: string | null = null) => trova({ mac, nomi: [nome], seriale })?.nome ?? null;
  assert.equal(di("00:e0:4c:00:00:05", null), null);
  assert.equal(di("50:00:00:00:00:01", null), "PC-UNO");
  assert.equal(di("50:00:00:00:00:01", "PC-DUE"), "PC-DUE");
  assert.equal(di("50:00:00:00:00:01", "PORTATILE-OSPITE"), null);
  assert.equal(di(null, "iPhone", "SERIALE001"), null);
  assert.equal(di(null, "Mac", "SERIALE003"), "Air-di-Anna");
  assert.equal(nomeProprio("MB-Air-di-Anna.local"), "air-di-anna");
  assert.equal(macOggetto("00:50:56:c0:00:08"), null);
});
