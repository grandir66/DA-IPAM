/**
 * Scheda Log di sicurezza: frasi e avvisi degli ultimi 7 giorni, per tipo.
 * Gli «aperti» e i «chiusi» non ci sono più: una riga presa in carico conta come le altre.
 *
 * Run: node --import tsx --test src/lib/cliente/__tests__/log-sicurezza.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { fraseAvviso } from "../frasi-avvisi";
import { corpoPerGiorno, leggiPerGiorno } from "../schede/log-occorrenze";
import { logSicurezza, schedaLogSicurezza } from "../schede/log-sicurezza";
import { SCHEDE_CLIENTE } from "../registro";

const ORA = new Date("2026-11-11T12:00:00.000Z");

function dbDiProva(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE wazuh_alert_event (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL DEFAULT 'auth_failure',
      agent_id TEXT,
      rule_id TEXT,
      first_seen_at TEXT NOT NULL DEFAULT '2026-07-01T00:00:00.000Z',
      diagnostic INTEGER,
      rule_level INTEGER,
      rule_description TEXT,
      agent_name TEXT,
      target_user TEXT,
      occurrence_count INTEGER,
      last_seen_at TEXT,
      acknowledged INTEGER,
      acknowledged_at TEXT
    );
    CREATE TABLE wazuh_agent (
      agent_id TEXT PRIMARY KEY,
      status TEXT
    );
  `);
  return db;
}

test("fraseAvviso traduce i titoli misurati e lascia gli altri", () => {
  assert.equal(fraseAvviso("PAM: User login failed."), "Accesso non riuscito");
  assert.equal(fraseAvviso("Una regola mai vista"), "Una regola mai vista");
});

test("gli ultimi 7 giorni si raggruppano per tipo, anche se già presi in carico", () => {
  const db = dbDiProva();
  const avviso = db.prepare(`
    INSERT INTO wazuh_alert_event
      (id, diagnostic, rule_level, rule_description, agent_name, target_user, occurrence_count, last_seen_at, acknowledged, acknowledged_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  avviso.run(1, 0, 12, "PAM: User login failed.", "PC-1", "mario", 3, "2026-11-09T10:00:00.000Z", 0, null);
  avviso.run(2, 0, 5, "PAM: User login failed.", "PC-2", null, 1, "2026-11-10T08:00:00.000Z", 1, "2026-11-10 09:00:00");
  avviso.run(3, 1, 15, "PAM: User login failed.", "PC-9", null, 1, "2026-11-09T11:00:00.000Z", 0, null);
  avviso.run(4, 0, 8, "New user added to the system.", "PC-4", null, 1, "2026-11-03T10:00:00.000Z", 0, null);
  db.prepare("INSERT INTO wazuh_agent (agent_id, status) VALUES ('1', 'active')").run();
  db.prepare("INSERT INTO wazuh_agent (agent_id, status) VALUES ('2', 'active')").run();
  db.prepare("INSERT INTO wazuh_agent (agent_id, status) VALUES ('3', 'disconnected')").run();

  const log = logSicurezza(db, ORA);
  assert.equal(log.perGiorno.length, 7);
  assert.equal(log.perGiorno[0]?.giorno, "2026-11-05");
  assert.equal(log.perGiorno[6]?.giorno, "2026-11-11");
  assert.equal(log.perGiorno.find((g) => g.giorno === "2026-11-09")?.avvisi, 1);
  assert.equal(log.perGiorno.find((g) => g.giorno === "2026-11-10")?.avvisi, 1);
  assert.equal(log.totaleSettimana, 2);
  assert.equal(log.tipi.length, 1);
  assert.equal(log.tipi[0]?.gravita, "grave");
  assert.equal(log.tipi[0]?.testo, "Accesso non riuscito");
  assert.equal(log.tipi[0]?.avvisi, 2);
  assert.equal(log.tipi[0]?.computer, 2);
  assert.equal(log.tipi[0]?.ultima, "2026-11-10T08:00:00.000Z");
  assert.equal(log.sottoControllo, 2);
  assert.equal(log.totaleComputer, 3);
  db.close();
});

// Riccardo, 06/12/2026: le occorrenze nella finestra, non le righe («4 avvisi» accanto a 821 accessi falliti).
test("con le occorrenze: si contano quelle dei 7 giorni, giorno per giorno; senza conteggio la riga vale 1", () => {
  const db = dbDiProva();
  const avviso = db.prepare(`INSERT INTO wazuh_alert_event (id, diagnostic, rule_level, rule_description, agent_name, occurrence_count, last_seen_at) VALUES (?, 0, ?, ?, ?, ?, ?)`);
  avviso.run(1, 12, "PAM: User login failed.", "PC-1", 900, "2026-11-10T08:00:00.000Z");
  avviso.run(2, 8, "New user added to the system.", "PC-4", 1, "2026-11-09T10:00:00.000Z");
  const occ = new Map([[1, new Map([["2026-11-01", 800], ["2026-11-08", 30], ["2026-11-10", 70]])]]);
  const log = logSicurezza(db, ORA, occ);
  assert.equal(log.perGiorno.find((g) => g.giorno === "2026-11-08")?.avvisi, 30);
  assert.equal(log.perGiorno.find((g) => g.giorno === "2026-11-10")?.avvisi, 70);
  assert.equal(log.perGiorno.find((g) => g.giorno === "2026-11-09")?.avvisi, 1);
  assert.equal(log.totaleSettimana, 101);
  assert.equal(log.tipi[0]?.avvisi, 100);
  assert.equal(log.tipi[1]?.avvisi, 1);
  db.close();
});

test("corpo e lettura dell'indexer: un istogramma per giorno italiano dentro ogni riga", () => {
  const righe = [{ id: 7, category: "auth_failure", agent_id: "004", agent_name: "PC", rule_id: "60122", first_seen_at: "2026-07-01T00:00:00.000Z", occurrence_count: 5 }];
  const corpo = corpoPerGiorno(righe, "2026-11-04T23:00:00.000Z") as { aggs: { righe: { aggs: { giorni: { date_histogram: { time_zone: string } } } } } };
  assert.equal(corpo.aggs.righe.aggs.giorni.date_histogram.time_zone, "Europe/Rome");
  const occ = leggiPerGiorno({ aggregations: { righe: { buckets: { "7": { giorni: { buckets: [{ key_as_string: "2026-11-10", doc_count: 4 }, { key_as_string: "2026-11-11", doc_count: 0 }] } } } } } });
  assert.deepEqual([...(occ.get(7) ?? [])], [["2026-11-10", 4]]);
});

test("la scheda Log di sicurezza è nel registro", () => {
  assert.equal(schedaLogSicurezza.id, "log-sicurezza");
  assert.equal(schedaLogSicurezza.titolo, "Log di sicurezza");
  assert.equal(schedaLogSicurezza.ordine, 50);
  assert.equal(schedaLogSicurezza.icona, "FileText");
  assert.equal(SCHEDE_CLIENTE.some((s) => s.id === "log-sicurezza"), true);
});
