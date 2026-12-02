/**
 * I dati ESET letti da DA-Link (17/11/2026, zona rossa): la copia si sostituisce intera, la
 * risposta di un altro cliente non si scrive, un guasto tiene la copia di prima, spento non
 * chiama nessuno.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {
  assicuraSchemaEset,
  giroEset,
  impostaEsetDaDalink,
  leggiRispostaEset,
  type DipendenzeGiroEset,
} from "../eset-dalink";

function banco(acceso = true): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)");
  assicuraSchemaEset(db);
  if (acceso) impostaEsetDaDalink(db, true);
  return db;
}

// Forma vera: quella di `per_appliance` di DA-Link (dalink/eset_viste.py), versione 1.
function risposta(codcli: string, macchine: unknown[]): string {
  return JSON.stringify({ versione: 1, codcli, giri: {}, macchine });
}
const M1 = {
  uuid: "m1", nome: "pc-a", hostname: "pc-a.dominio.lan", mac: ["AA-BB-CC-00-11-22", "non-un-mac"], seriale: "SN1",
  ip_locale: "10.0.0.5", sistema: "Windows 11", console: "mdr", protezione: "piena", ultimo_contatto: "2026-11-16T10:00:00Z",
  vulnerabilita: [
    { cve: "CVE-2026-0001", gravita: "SEVERITY_LEVEL_HIGH", oggetto: "Firefox", versione: "120.0", patch: true, fonte: "eset", kev: true, exploit_pubblico: false, cvss: 8.1 },
    { cve: "CVE-2026-0002", gravita: null, oggetto: "Chrome", versione: "120", patch: null, fonte: "software", kev: false, exploit_pubblico: true, cvss: null },
    { cve: "CVE-2026-0003", fonte: "inventata" },
  ],
  software: [{ nome: "Chrome", editore: "Google", versione: "120" }, { editore: "senza nome" }],
};
const M2 = { uuid: "m2", nome: "pc-b", mac: [], vulnerabilita: [], software: [] };

function giro(db: Database.Database, corpo: string | Error, extra: Partial<DipendenzeGiroEset> = {}) {
  let chiamate = 0;
  const p = giroEset({
    db,
    codcli: "70001",
    chiedi: async () => {
      chiamate++;
      if (corpo instanceof Error) throw corpo;
      return { status: 200, body: corpo };
    },
    ...extra,
  });
  return p.then((esito) => ({ esito, chiamate }));
}
const conta = (db: Database.Database, t: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

test("la risposta si normalizza al confine: MAC, fonti note, righe senza nome scartate", () => {
  const r = leggiRispostaEset(risposta("70001", [M1, { nome: "senza uuid" }, M1]), "70001");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.dati.macchine.length, 1);
  const m = r.dati.macchine[0];
  assert.deepEqual(m.mac, ["aa:bb:cc:00:11:22"]);
  assert.deepEqual(m.vulnerabilita.map((v) => [v.cve, v.fonte, v.kev, v.exploit]), [
    ["CVE-2026-0001", "eset", true, false],
    ["CVE-2026-0002", "software", false, true],
  ]);
  assert.deepEqual(m.software, [{ nome: "Chrome", editore: "Google", versione: "120" }]);
});

test("la risposta di un altro cliente, di un'altra versione o storta non passa", () => {
  assert.deepEqual(leggiRispostaEset(risposta("70002", [M1]), "70001"), { ok: false, motivo: "la risposta è di un altro cliente: non scritta" });
  // dal 02/12/2026 la 2 è accettata (contratto del pannello ESET): «un'altra versione» è la 3
  assert.equal(leggiRispostaEset(JSON.stringify({ versione: 3, codcli: "70001", macchine: [] }), "70001").ok, false);
  assert.equal(leggiRispostaEset("<html>", "70001").ok, false);
  assert.equal(leggiRispostaEset(JSON.stringify({ versione: 1, codcli: "70001" }), "70001").ok, false);
});

test("il giro sostituisce la copia intera e tiene gli agganci delle macchine rimaste", async () => {
  const db = banco();
  let { esito } = await giro(db, risposta("70001", [M1, M2]));
  assert.deepEqual(esito, { esito: "ok", macchine: 2, vulnerabilita: 2, software: 1 });
  db.prepare("INSERT INTO eset_abbinamento (macchina_uuid, host_id, per, a_mano, quando) VALUES ('m1', 7, 'mac', 0, 'x'), ('m2', 8, 'nome', 1, 'x')").run();
  ({ esito } = await giro(db, risposta("70001", [M1])));
  assert.deepEqual(esito, { esito: "ok", macchine: 1, vulnerabilita: 2, software: 1 });
  assert.equal(conta(db, "eset_macchina"), 1);
  assert.equal(conta(db, "eset_vuln"), 2);
  assert.deepEqual(db.prepare("SELECT macchina_uuid FROM eset_abbinamento").all(), [{ macchina_uuid: "m1" }]);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM eset_giro WHERE esito = 'ok'").get() as { n: number }).n, 2);
});

test("la risposta di un altro cliente non si scrive e la copia di prima resta", async () => {
  const db = banco();
  await giro(db, risposta("70001", [M1]));
  const { esito } = await giro(db, risposta("70002", [M2]));
  assert.equal(esito.esito, "errore");
  assert.deepEqual(db.prepare("SELECT uuid FROM eset_macchina").all(), [{ uuid: "m1" }]);
  assert.equal(conta(db, "eset_vuln"), 2);
});

test("guasto di rete, risposta non 200 e zero macchine dopo un giro pieno tengono la copia", async () => {
  const db = banco();
  await giro(db, risposta("70001", [M1]));
  for (const cattiva of [new Error("rete"), risposta("70001", [])]) {
    const { esito } = await giro(db, cattiva);
    assert.equal(esito.esito, "errore");
    assert.equal(conta(db, "eset_macchina"), 1);
  }
  const e = await giroEset({ db, codcli: "70001", chiedi: async () => ({ status: 503, body: "{}" }) });
  assert.equal(e.esito, "errore");
  assert.equal(conta(db, "eset_software"), 1);
  const ultimo = db.prepare("SELECT esito, dettaglio FROM eset_giro ORDER BY id DESC LIMIT 1").get() as { esito: string; dettaglio: string };
  assert.equal(ultimo.esito, "errore");
  assert.match(ultimo.dettaglio, /503/);
});

test("un cliente senza macchine ESET al primo giro è una copia vuota, non un errore", async () => {
  const db = banco();
  const { esito } = await giro(db, risposta("70001", []));
  assert.deepEqual(esito, { esito: "ok", macchine: 0, vulnerabilita: 0, software: 0 });
});

test("spento non chiama nessuno e non scrive niente", async () => {
  const db = banco(false);
  const { esito, chiamate } = await giro(db, risposta("70001", [M1]));
  assert.equal(esito.esito, "spento");
  assert.equal(chiamate, 0);
  assert.equal(conta(db, "eset_macchina"), 0);
  assert.equal(conta(db, "eset_giro"), 0);
});

test("un guasto dopo la copia non la annulla", async () => {
  const db = banco();
  const { esito } = await giro(db, risposta("70001", [M1]), { dopo: () => { throw new Error("aggancio rotto"); } });
  assert.equal(esito.esito, "ok");
  assert.equal(conta(db, "eset_macchina"), 1);
});

// ── versione 2 del contratto (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E2) ──
// Forma vera: `_appliance_v2` di DA-Link (dalink/eset_viste.py, rilascio 9a5099c).
function risposta2(codcli: string, macchine: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ versione: 2, codcli, giri: {}, raccolta: {}, vulnerability_patch_management: true, macchine,
    incidenti: [], rilevamenti: [], ...extra });
}
const V2 = {
  ...M1,
  tipo: "DEVICE_TYPE_DESKTOP", produttore: "LENOVO", modello: "ThinkCentre", stato_eset: "DEVICE_FUNCTIONALITY_STATUS_ATTENTION_REQUIRED",
  problemi: 2, isolata: false, ferma: false, componenti: [{ nome: "ESET Endpoint Security", versione: "11.1" }],
  vulnerabilita: [{ ...M1.vulnerabilita[0], rischio: 80, prima_vista: "2026-10-01T00:00:00Z", ultima_vista: "2026-12-01T00:00:00Z", patch_uuid: ["p-1"], editore: "Mozilla" }],
  patch: [{ uuid: "p-1", ambito: "applicazione", oggetto: "Mozilla", porta_a: "121.0", categoria: "PATCH_CATEGORY_SECURITY_UPDATE",
    gravita: "SEVERITY_LEVEL_HIGH", cve: ["CVE-2026-0001"], uscita_il: "2026-11-20", riavvio: false, note_url: null }],
  patch_fallite: [{ ambito: "applicazione", oggetto: "7-Zip", da_versione: "23.01", a_versione: null, iniziata: "2026-11-29T22:00:00Z", esito: "APPLICATION_PATCHING_STATUS_FAILED_DOWNLOAD_ERROR" }],
  scansione: { iniziata: "2026-12-01T22:00:00Z", finita: "2026-12-01T22:05:00Z", riuscita: true, avviata_da: "SCAN_TRIGGER_SCHEDULER", trovate: 12 },
};
const FERMA = { uuid: "m9", nome: "pc-vecchio", mac: ["AA-BB-CC-00-11-99"], ferma: true, ultimo_contatto: "2026-09-01T00:00:00Z",
  vulnerabilita: [{ cve: "CVE-2026-0009", fonte: "eset", oggetto: "X", versione: "1" }], software: [{ nome: "X", editore: "", versione: "1" }],
  patch: [{ uuid: "p-9", oggetto: "X", cve: [] }] };

test("versione 2: macchine, patch, fallite, scansione, incidenti e rilevamenti nella copia", async () => {
  const db = banco();
  const corpo = risposta2("70001", [V2, FERMA], {
    incidenti: [{ uuid: "i1", nome: "PowerShell codificato", gravita: "INCIDENT_SEVERITY_LEVEL_HIGH", stato: "INCIDENT_STATUS_OPEN",
      creato: "2026-12-01T09:00:00Z", versione: "v3", mitre: ["T1059"], macchine: ["m1", "di-un-altro"] }],
    rilevamenti: [{ uuid: "r1", macchina_uuid: "m1", nome: "Blocked by Anti-Phishing blacklist", categoria: "DETECTION_CATEGORY_WEB_ACCESS",
      gravita: "SEVERITY_LEVEL_MEDIUM", oggetto: "https://esempio.invalid/x", processo: "browser.exe", utente: "utente", quando: "2026-12-01T10:00:00Z" }],
  });
  const { esito } = await giro(db, corpo);
  assert.equal(esito.esito, "ok");
  const m = db.prepare("SELECT tipo, produttore, stato_eset, problemi, isolata, ferma, componenti FROM eset_macchina WHERE uuid = 'm1'").get() as Record<string, unknown>;
  assert.deepEqual({ ...m, componenti: JSON.parse(String(m.componenti)) }, {
    tipo: "DEVICE_TYPE_DESKTOP", produttore: "LENOVO", stato_eset: "DEVICE_FUNCTIONALITY_STATUS_ATTENTION_REQUIRED", problemi: 2, isolata: 0, ferma: 0,
    componenti: [{ nome: "ESET Endpoint Security", versione: "11.1" }] });
  const v = db.prepare("SELECT rischio, prima_vista, patch_uuid, editore FROM eset_vuln WHERE macchina_uuid = 'm1'").get() as Record<string, unknown>;
  assert.deepEqual(v, { rischio: 80, prima_vista: "2026-10-01T00:00:00Z", patch_uuid: '["p-1"]', editore: "Mozilla" });
  assert.equal((db.prepare("SELECT cve FROM eset_patch WHERE uuid = 'p-1'").get() as { cve: string }).cve, '["CVE-2026-0001"]');
  assert.equal(conta(db, "eset_patch_fallita"), 1);
  assert.equal((db.prepare("SELECT trovate FROM eset_scansione WHERE macchina_uuid = 'm1'").get() as { trovate: number }).trovate, 12);
  assert.equal((db.prepare("SELECT mitre FROM eset_incidente WHERE uuid = 'i1'").get() as { mitre: string }).mitre, '["T1059"]');
  // l'incidente si aggancia solo alle macchine di questo cliente
  assert.deepEqual(db.prepare("SELECT macchina_uuid FROM eset_incidente_macchina").all(), [{ macchina_uuid: "m1" }]);
  assert.equal((db.prepare("SELECT oggetto FROM eset_rilevamento WHERE uuid = 'r1'").get() as { oggetto: string }).oggetto, "https://esempio.invalid/x");
  assert.deepEqual(db.prepare("SELECT chiave, valore FROM eset_stato ORDER BY chiave").all(), [{ chiave: "versione", valore: "2" }, { chiave: "vpm", valore: "1" }]);
  // la macchina ferma c'è, ma senza rilievi: Findings, Software e agganci restano come con la versione 1
  assert.equal((db.prepare("SELECT ferma FROM eset_macchina WHERE uuid = 'm9'").get() as { ferma: number }).ferma, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM eset_vuln WHERE macchina_uuid = 'm9'").get() as { n: number }).n, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM eset_software WHERE macchina_uuid = 'm9'").get() as { n: number }).n, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM eset_patch WHERE macchina_uuid = 'm9'").get() as { n: number }).n, 0);
});

test("versione 1 ancora accettata, e i campi nuovi restano vuoti; versione 3 rifiutata", async () => {
  const db = banco();
  const { esito } = await giro(db, risposta("70001", [M1]));
  assert.equal(esito.esito, "ok");
  assert.equal(conta(db, "eset_patch"), 0);
  assert.deepEqual(db.prepare("SELECT valore FROM eset_stato WHERE chiave = 'vpm'").get(), { valore: null });
  const r = leggiRispostaEset(JSON.stringify({ versione: 3, codcli: "70001", macchine: [] }), "70001");
  assert.equal(r.ok, false);
});

test("versione 2 di un altro cliente: non scritta, copia di prima intatta", async () => {
  const db = banco();
  await giro(db, risposta2("70001", [V2]));
  const { esito } = await giro(db, risposta2("70002", [M2], { incidenti: [{ uuid: "i9", nome: "altrui", macchine: ["m2"] }] }));
  assert.equal(esito.esito, "errore");
  assert.equal(conta(db, "eset_incidente"), 0);
  assert.equal(conta(db, "eset_patch"), 1);
});

test("database di un'appliance di prima: lo schema prende le colonne nuove senza perdere righe", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)");
  db.exec(`CREATE TABLE eset_macchina (uuid TEXT PRIMARY KEY, nome TEXT NOT NULL, hostname TEXT, mac TEXT NOT NULL DEFAULT '[]', seriale TEXT,
    ip_locale TEXT, sistema TEXT, console TEXT, protezione TEXT, ultimo_contatto TEXT, letto_il TEXT NOT NULL);
    CREATE TABLE eset_vuln (macchina_uuid TEXT NOT NULL, cve TEXT NOT NULL, fonte TEXT NOT NULL, oggetto TEXT NOT NULL DEFAULT '',
    versione TEXT NOT NULL DEFAULT '', gravita TEXT, patch INTEGER, kev INTEGER NOT NULL DEFAULT 0, exploit INTEGER NOT NULL DEFAULT 0, cvss REAL);
    INSERT INTO eset_macchina (uuid, nome, letto_il) VALUES ('v1', 'pc', 'x');`);
  assicuraSchemaEset(db);
  assicuraSchemaEset(db); // due volte: idempotente
  assert.deepEqual(db.prepare("SELECT nome, ferma, componenti FROM eset_macchina").get(), { nome: "pc", ferma: 0, componenti: "[]" });
});
