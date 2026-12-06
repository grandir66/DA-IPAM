import Database from "better-sqlite3";
import { it } from "node:test";
import assert from "node:assert/strict";
import { corpoOccorrenzePeriodo, leggiOccorrenzePeriodo, occorrenzeDcPeriodo, type RigaPeriodo } from "../wazuh-alerts-periodo";

// 06/12/2026: con «Ultime 24 ore» la colonna mostrava 22.703 per una riga aperta dal 26/07.
const righe: RigaPeriodo[] = [
  { id: 1, category: "auth_failure", agent_id: "003", agent_name: "DA-SEVEN", rule_id: "60122", first_seen_at: "2026-07-26T22:01:00.000Z", occurrence_count: 22703 },
  { id: 2, category: "auth_failure", agent_id: "dc:da-dc01.domarc.it", agent_name: "DA-DC01.domarc.it", rule_id: "dc-4771", first_seen_at: "2026-12-06T10:00:00.000Z", occurrence_count: 2 },
  { id: 3, category: "eset", agent_id: "001", agent_name: "PC-1", rule_id: "100", first_seen_at: "2026-11-01T00:00:00.000Z", occurrence_count: 9 },
];
const dalle = "2026-12-05T15:00:00.000Z";

it("indexer: un filtro per riga degli agenti, da max(periodo, prima volta); DC ed ESET fuori", () => {
  const c = corpoOccorrenzePeriodo(righe, dalle) as { aggs: { righe: { filters: { filters: Record<string, unknown> } } } };
  assert.deepEqual(Object.keys(c.aggs.righe.filters.filters), ["1"]);
  assert.match(JSON.stringify(c.aggs.righe.filters.filters["1"]), /2026-12-05T15:00/);
  assert.equal(corpoOccorrenzePeriodo([righe[1]!, righe[2]!], dalle), null);
});

it("lettura: mai oltre il totale della riga", () => {
  const r = leggiOccorrenzePeriodo({ aggregations: { righe: { buckets: { "1": { doc_count: 467 }, "2": { doc_count: 99 }, "9": { doc_count: 5 } } } } }, righe);
  assert.deepEqual(r, { 1: 467, 2: 2 });
});

it("DC: si contano su dc_evento dalla prima volta della riga", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE dc_evento (dc TEXT, event_id INTEGER, quando TEXT)");
  const ins = db.prepare("INSERT INTO dc_evento VALUES (?,?,?)");
  ins.run("DA-DC01.domarc.it", 4771, "2026-12-06T09:00:00.000Z"); // prima della riga: non conta
  ins.run("DA-DC01.domarc.it", 4771, "2026-12-06T11:00:00.000Z");
  ins.run("da-dc01.domarc.it", 4771, "2026-12-06T12:00:00.000Z");
  ins.run("DA-DC01.domarc.it", 4625, "2026-12-06T12:00:00.000Z");
  assert.deepEqual(occorrenzeDcPeriodo(db, righe, dalle), { 2: 2 });
  assert.deepEqual(occorrenzeDcPeriodo(new Database(":memory:"), righe, dalle), {});
});
