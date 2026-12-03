/**
 * I dati delle pagine «ESET» (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4): numeri dei riquadri, caso
 * senza Vulnerability & Patch Management (mai uno zero che non è uno zero), elenco unico incidenti e rilevamenti,
 * vulnerabilità per programma con la patch che le chiude, host senza ESET.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { assicuraSchemaEset, giroEset, impostaEsetDaDalink } from "../eset-dalink";
import { riabbinaEset } from "../eset-abbina";
import { andamentoEset, giornoEset, incidentiERilevamenti, macchineEset, panoramicaEset, patchEset, vulnPerProgramma } from "../eset-pannello";

function banco(): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)");
  db.exec(`CREATE TABLE hosts (id INTEGER PRIMARY KEY, ip TEXT, mac TEXT, hostname TEXT, custom_name TEXT, serial_number TEXT,
    classification TEXT, status TEXT, last_seen TEXT)`);
  db.prepare("INSERT INTO hosts (id, ip, hostname, classification, status) VALUES (1, '10.0.0.1', 'pc-1', 'workstation', 'online')").run();
  db.prepare("INSERT INTO hosts (id, ip, hostname, classification, status) VALUES (2, '10.0.0.2', 'pc-2', 'workstation', 'online')").run();
  db.prepare("INSERT INTO hosts (id, ip, hostname, classification, status) VALUES (3, '10.0.0.3', 'stampa', 'stampante', 'online')").run();
  assicuraSchemaEset(db);
  impostaEsetDaDalink(db, true);
  return db;
}

const ORA = new Date("2026-12-02T09:00:00Z");

async function giro(db: Database.Database, dati: Record<string, unknown>, quando = ORA) {
  const body = JSON.stringify({ versione: 2, codcli: "70001", giri: {}, vulnerability_patch_management: true, incidenti: [], rilevamenti: [], ...dati });
  const esito = await giroEset({ db, codcli: "70001", ora: () => quando, chiedi: async () => ({ status: 200, body }) });
  assert.equal(esito.esito, "ok", JSON.stringify(esito));
  riabbinaEset(db, quando); // come il giro vero (`eset-dalink-job.ts`): l'aggancio agli host viene dopo la copia
}

const vuln = (cve: string, extra: Record<string, unknown> = {}) =>
  ({ cve, fonte: "eset", oggetto: "7-Zip", versione: "23.01", gravita: "SEVERITY_LEVEL_HIGH", ...extra });

const DUE_MACCHINE = {
  macchine: [
    { uuid: "m1", nome: "PC-1", hostname: "pc-1", mac: [], software: [], ultimo_contatto: "2026-12-02T08:00:00Z",
      stato_eset: "DEVICE_FUNCTIONALITY_STATUS_OK",
      vulnerabilita: [vuln("CVE-A", { kev: true, patch: true, patch_uuid: ["p1"] }), vuln("CVE-B", { gravita: "SEVERITY_LEVEL_LOW" })],
      patch: [{ uuid: "p1", ambito: "applicazione", oggetto: "Igor Pavlov", porta_a: "24.08", categoria: "PATCH_CATEGORY_SECURITY_UPDATE", cve: ["CVE-A"], riavvio: false }] },
    { uuid: "m2", nome: "PC-9", mac: [], software: [], ultimo_contatto: "2026-11-01T08:00:00Z",
      stato_eset: "DEVICE_FUNCTIONALITY_STATUS_WARNING",
      vulnerabilita: [vuln("CVE-A", { kev: true, patch: true, patch_uuid: ["p1"] })],
      patch: [{ uuid: "p1", ambito: "applicazione", oggetto: "Igor Pavlov", porta_a: "24.08", categoria: "PATCH_CATEGORY_SECURITY_UPDATE", cve: ["CVE-A"], riavvio: true }],
      patch_fallite: [{ oggetto: "Chrome", da_versione: "130", a_versione: "131", iniziata: "2026-12-01T10:00:00Z", esito: "errore" }] },
  ],
  incidenti: [{ uuid: "i1", nome: "PowerShell codificato", gravita: "INCIDENT_SEVERITY_LEVEL_HIGH", stato: "INCIDENT_STATUS_OPEN",
    creato: "2026-12-02T07:00:00Z", macchine: ["m1"] }],
  rilevamenti: [
    { uuid: "r1", macchina_uuid: "m2", nome: "Phishing", categoria: "DETECTION_CATEGORY_WEB_ACCESS", quando: "2026-12-01T16:40:00Z", oggetto: "http://x" },
    { uuid: "r2", macchina_uuid: "m1", nome: "Trojan", categoria: "DETECTION_CATEGORY_ANTIVIRUS", quando: "2026-12-02T08:00:00Z" },
  ],
};

test("panoramica: i numeri dei cinque riquadri", async () => {
  const db = banco();
  await giro(db, DUE_MACCHINE);
  const p = panoramicaEset(db, ORA);
  assert.equal(p.testata.macchine, 2);
  assert.equal(p.testata.vpm, true);
  assert.deepEqual(p.copertura, { macchine: 2, agganciate: 1, hostSenzaEset: 1 }); // pc-1 agganciato; pc-2 senza; la stampante non conta
  assert.deepEqual(p.protezione, { conProblemi: 1, mute: 1, isolate: 0 });
  assert.deepEqual(p.vulnerabilita, { totale: 3, alte: 2, entrate7: 3, chiuse7: 0 });
  assert.deepEqual(p.patch, { mancanti: 2, macchine: 2, sicurezza: 2, riavvio: 1, fallite: 1 });
  assert.deepEqual(p.incidenti, { aperti: 1, alti: 1, sitiBloccati30: 1 });
  assert.deepEqual(p.recenti.map((r) => r.cosa), ["Trojan", "PowerShell codificato", "Phishing"]);
});

test("senza Vulnerability & Patch Management: vulnerabilità e patch non si sanno, non sono zero", async () => {
  const db = banco();
  await giro(db, { ...DUE_MACCHINE, vulnerability_patch_management: false });
  const p = panoramicaEset(db, ORA);
  assert.equal(p.vulnerabilita, null);
  assert.equal(p.patch, null);
  assert.deepEqual(p.diffuse, []);
});

test("vulnerabilità per programma: macchine, KEV e la patch che le chiude", async () => {
  const db = banco();
  await giro(db, DUE_MACCHINE);
  const [g] = vulnPerProgramma(db);
  assert.equal(g.oggetto, "7-Zip");
  assert.deepEqual(g.cve, ["CVE-A", "CVE-B"]);
  assert.equal(g.macchine, 2);
  assert.equal(g.kev, 1);
  assert.equal(g.gravita, "SEVERITY_LEVEL_HIGH");
  assert.equal(g.patch, true);
  assert.equal(g.porta_a, "24.08");
  assert.equal(g.aperta_dal, "2026-12-02");
});

test("patch: raggruppate per programma e versione; le fallite a parte", async () => {
  const db = banco();
  await giro(db, DUE_MACCHINE);
  const p = patchEset(db);
  assert.equal(p.mancanti.length, 1);
  assert.equal(p.mancanti[0].oggetto, "7-Zip"); // dalle vulnerabilità che la patch chiude, non dall'editore
  assert.deepEqual(p.mancanti[0].macchine, ["PC-1", "PC-9"]);
  assert.equal(p.mancanti[0].riavvio, true);
  assert.equal(p.mancanti[0].cve, 1);
  assert.equal(p.fallite[0].macchina, "PC-9");
});

test("macchine e host senza ESET; incidente col nome della macchina; clic sul giorno", async () => {
  const db = banco();
  await giro(db, DUE_MACCHINE);
  const m = macchineEset(db, ORA);
  assert.deepEqual(m.macchine.map((x) => x.muta), [false, true]);
  const pc1 = m.macchine.find((x) => x.uuid === "m1")!;
  assert.equal(pc1.host_id, 1);
  assert.equal(pc1.vuln, 2);
  assert.equal(pc1.incidenti_aperti, 1);
  assert.deepEqual(m.hostSenzaEset.map((h) => h.ip), ["10.0.0.2"]);
  const inc = incidentiERilevamenti(db).find((r) => r.incidente)!;
  assert.equal(inc.macchina, "PC-1");
  assert.equal(inc.host_id, 1);
  assert.equal(andamentoEset(db, ORA, 30).length, 1);
  assert.equal(giornoEset(db, "2026-12-02").entrate.length, 3);
});
