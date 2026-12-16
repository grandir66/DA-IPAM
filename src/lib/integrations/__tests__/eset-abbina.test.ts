/** Aggancio delle macchine ESET agli host. La regola (nome, seriale, mai IP o MAC di un PC; 16/12/2026) è provata in agenti/aggancio. */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { assicuraSchemaEset } from "../eset-dalink";
import { abbinaAMano, riabbinaEset, togliAbbinamentoAMano } from "../eset-abbina";

const HOSTS = [
  { id: 1, mac: "AA:BB:CC:00:00:01", nome: "PC-UNO.dominio.lan", nome2: null, seriale: "SER-0001" },
  { id: 2, mac: "aa:bb:cc:00:00:02", nome: "pc-due", nome2: null, seriale: "To be filled by O.E.M." },
  { id: 3, mac: null, nome: "doppio", nome2: null, seriale: null },
  { id: 4, mac: null, nome: "192.168.1.9", nome2: "DOPPIO", seriale: "To be filled by O.E.M." },
];

function banco(): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE hosts (id INTEGER PRIMARY KEY, mac TEXT, hostname TEXT, custom_name TEXT, serial_number TEXT, last_seen TEXT)");
  assicuraSchemaEset(db);
  const h = db.prepare("INSERT INTO hosts (id, mac, hostname, custom_name, serial_number) VALUES (?,?,?,?,?)");
  for (const x of HOSTS) h.run(x.id, x.mac, x.nome, x.nome2, x.seriale);
  const e = db.prepare("INSERT INTO eset_macchina (uuid, nome, mac, seriale, letto_il) VALUES (?,?,?,?, 'x')");
  e.run("e1", "altro-nome", JSON.stringify(["aa:bb:cc:00:00:02"]), null); // il MAC di un altro PC non conta
  e.run("e2", "pc-due", "[]", null);
  e.run("e3", "doppio", "[]", null);
  e.run("e4", "fantasma", "non json", null);
  return db;
}
const agganci = (db: Database.Database) =>
  Object.fromEntries((db.prepare("SELECT macchina_uuid, host_id, per, a_mano FROM eset_abbinamento").all() as Array<{ macchina_uuid: string; host_id: number | null; per: string; a_mano: number }>).map((r) => [r.macchina_uuid, [r.host_id, r.per, r.a_mano]]));

test("il ricalcolo scrive gli agganci e non tocca quelli fatti a mano", () => {
  const db = banco();
  const c = riabbinaEset(db);
  assert.deepEqual(agganci(db), { e1: [null, "nessuno", 0], e2: [2, "nome", 0], e3: [null, "ambiguo", 0], e4: [null, "nessuno", 0] });
  assert.equal(c.agganciate, 1);
  assert.equal(c.da_abbinare, 3);
  assert.ok(abbinaAMano(db, "e3", 4));
  assert.ok(abbinaAMano(db, "e2", null)); // «non è fra gli host», anche se il nome coincide
  assert.equal(abbinaAMano(db, "e1", 999), false);
  assert.equal(abbinaAMano(db, "non-esiste", 1), false);
  riabbinaEset(db);
  assert.deepEqual(agganci(db), { e1: [null, "nessuno", 0], e2: [null, "mano", 1], e3: [4, "mano", 1], e4: [null, "nessuno", 0] });
  // host dell'aggancio a mano cancellato: la macchina torna all'automatico
  db.prepare("DELETE FROM hosts WHERE id = 4").run();
  riabbinaEset(db);
  assert.deepEqual(agganci(db).e3, [3, "nome", 0]);
  togliAbbinamentoAMano(db, "e2");
  assert.deepEqual(agganci(db).e2, [2, "nome", 0]);
});

test("una macchina ferma non si aggancia da nuova, ma l'aggancio che aveva si ricontrolla", () => {
  const db = banco();
  db.exec("UPDATE eset_macchina SET ferma = 1");
  const lega = db.prepare("INSERT INTO eset_abbinamento (macchina_uuid, host_id, per, a_mano, quando) VALUES (?, ?, 'mac', 0, 'x')");
  lega.run("e1", 2); lega.run("e2", 1);
  assert.deepEqual([riabbinaEset(db).agganciate, agganci(db)], [0, { e2: [2, "nome", 0] }]);
});
