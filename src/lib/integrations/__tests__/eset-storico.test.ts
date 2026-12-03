/**
 * Lo storico ESET del cliente (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E3): una riga al giorno
 * solo coi giri riusciti, e per ogni vulnerabilità quando è comparsa e quando è sparita.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { assicuraSchemaEset, giroEset, impostaEsetDaDalink } from "../eset-dalink";
import { giornoItaliano } from "../eset-storico";

function banco(): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)");
  assicuraSchemaEset(db);
  impostaEsetDaDalink(db, true);
  return db;
}

const vuln = (cve: string, gravita = "SEVERITY_LEVEL_MEDIUM", prima: string | null = null) =>
  ({ cve, fonte: "eset", oggetto: "Firefox", versione: "120.0", gravita, prima_vista: prima });
const macchina = (uuid: string, vulnerabilita: unknown[], extra: Record<string, unknown> = {}) =>
  ({ uuid, nome: uuid, mac: [], software: [], vulnerabilita, ultimo_contatto: "2026-12-01T08:00:00Z", ...extra });

function corpo(macchine: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ versione: 2, codcli: "70001", giri: {}, vulnerability_patch_management: true, macchine,
    incidenti: [], rilevamenti: [], ...extra });
}

async function giroIl(db: Database.Database, quando: string, body: string | Error) {
  return giroEset({
    db, codcli: "70001", ora: () => new Date(quando),
    chiedi: async () => { if (body instanceof Error) throw body; return { status: 200, body }; },
  });
}
const righe = (db: Database.Database) =>
  db.prepare("SELECT giorno, macchine, vuln, vuln_alte, incidenti_aperti, siti_bloccati, vpm FROM eset_storico_giorno ORDER BY giorno").all();
const storia = (db: Database.Database) =>
  db.prepare("SELECT macchina_uuid AS m, cve, comparsa_il AS da, sparita_il AS a FROM eset_storico_vuln ORDER BY cve, comparsa_il").all();

test("tre giorni: tre righe, una vulnerabilità che entra e una che esce", async () => {
  const db = banco();
  await giroIl(db, "2026-12-01T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1", "SEVERITY_LEVEL_HIGH", "2026-11-20T10:00:00Z"), vuln("CVE-2")])], {
    incidenti: [{ uuid: "i1", nome: "x", stato: "INCIDENT_STATUS_OPEN", macchine: ["m1"] }],
    rilevamenti: [{ uuid: "r1", macchina_uuid: "m1", categoria: "DETECTION_CATEGORY_WEB_ACCESS", quando: "2026-12-01T08:30:00Z" }],
  }));
  await giroIl(db, "2026-12-02T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1", "SEVERITY_LEVEL_HIGH", "2026-11-20T10:00:00Z"), vuln("CVE-3")])]));
  await giroIl(db, "2026-12-03T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1", "SEVERITY_LEVEL_HIGH", "2026-11-20T10:00:00Z"), vuln("CVE-3")])]));
  assert.deepEqual(righe(db), [
    { giorno: "2026-12-01", macchine: 1, vuln: 2, vuln_alte: 1, incidenti_aperti: 1, siti_bloccati: 1, vpm: 1 },
    { giorno: "2026-12-02", macchine: 1, vuln: 2, vuln_alte: 1, incidenti_aperti: 0, siti_bloccati: 0, vpm: 1 },
    { giorno: "2026-12-03", macchine: 1, vuln: 2, vuln_alte: 1, incidenti_aperti: 0, siti_bloccati: 0, vpm: 1 },
  ]);
  assert.deepEqual(storia(db), [
    { m: "m1", cve: "CVE-1", da: "2026-11-20", a: null },          // la prima vista di ESET, non il giorno del giro
    { m: "m1", cve: "CVE-2", da: "2026-12-01", a: "2026-12-02" },
    { m: "m1", cve: "CVE-3", da: "2026-12-02", a: null },
  ]);
});

test("due giri nello stesso giorno: una riga sola, aggiornata", async () => {
  const db = banco();
  await giroIl(db, "2026-12-01T03:00:00Z", corpo([macchina("m1", [vuln("CVE-1")])]));
  await giroIl(db, "2026-12-01T15:00:00Z", corpo([macchina("m1", [vuln("CVE-1"), vuln("CVE-2")])]));
  assert.equal((righe(db) as unknown[]).length, 1);
  assert.equal((righe(db)[0] as { vuln: number }).vuln, 2);
});

test("giro fallito: nessuna riga e nessuna vulnerabilità chiusa", async () => {
  const db = banco();
  await giroIl(db, "2026-12-01T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1")])]));
  const esito = await giroIl(db, "2026-12-02T09:00:00Z", new Error("rete giù"));
  assert.equal(esito.esito, "errore");
  assert.deepEqual((righe(db) as Array<{ giorno: string }>).map((r) => r.giorno), ["2026-12-01"]);
  assert.deepEqual(storia(db), [{ m: "m1", cve: "CVE-1", da: "2026-12-01", a: null }]);
});

test("macchina ferma o sparita: le sue vulnerabilità restano aperte; una che torna riparte da oggi", async () => {
  const db = banco();
  await giroIl(db, "2026-12-01T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1")]), macchina("m2", [vuln("CVE-2", "SEVERITY_LEVEL_MEDIUM", "2026-11-01T00:00:00Z")])]));
  await giroIl(db, "2026-12-02T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1")], { ferma: true }), macchina("m2", [])]));
  await giroIl(db, "2026-12-05T09:00:00Z", corpo([macchina("m1", [vuln("CVE-1")]), macchina("m2", [vuln("CVE-2", "SEVERITY_LEVEL_MEDIUM", "2026-11-01T00:00:00Z")])]));
  assert.deepEqual(storia(db), [
    { m: "m1", cve: "CVE-1", da: "2026-12-01", a: null },           // ferma il 02: non chiusa
    { m: "m2", cve: "CVE-2", da: "2026-11-01", a: "2026-12-02" },   // sparita davvero il 02
    { m: "m2", cve: "CVE-2", da: "2026-12-05", a: null },           // tornata: riparte dal giorno del giro
  ]);
});

test("il giorno è quello italiano", () => {
  assert.equal(giornoItaliano(new Date("2026-12-01T23:30:00Z")), "2026-12-02");
  assert.equal(giornoItaliano(new Date("2026-07-01T21:30:00Z")), "2026-07-01");
});
