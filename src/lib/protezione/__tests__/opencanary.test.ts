/**
 * OpenCanary come motore delle esche (Riccardo, 08/12/2026). Il punto che non può sbagliare: OpenCanary scrive in
 * chiaro utente e PASSWORD provati (visto sul banco, contenitore 118 su DA-PX-04, l'08/12) e gli argomenti di
 * `AUTH` di Redis; il gestore nostro deve tenerne solo lunghezza e impronta (ADR 0041, punto 7).
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ESCHE, SERVE_OPENCANARY, divisioneEsche, leggiConfEsche, scriviConfEsche } from "../esche-elenco";
import { leggiEventiEsche, PREFISSO_OPENCANARY } from "../tentativi-job";
import { tentativoDaEvento } from "../tentativi";

const MODULO = path.join(process.cwd(), "scripts/esche/opencanary");
const SCRIPT = path.join(process.cwd(), "scripts/accessi/da-ipam-accessi.sh");
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "daipam-opencanary-"));
after(() => fs.rmSync(DIR, { recursive: true, force: true }));

function python(codice: string, env: Record<string, string> = {}) {
  const r = spawnSync("python3", ["-I", "-B", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(MODULO)})\n${codice}`], { encoding: "utf8", env: { NODE_ENV: "test", PATH: process.env.PATH ?? "/usr/bin:/bin", PYTHONDONTWRITEBYTECODE: "1", ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test("il motore si scrive e si rilegge, e divide le esche fra OpenCanary e il servizio nostro", () => {
  const c = leggiConfEsche(scriviConfEsche({ accese: ["smb", "ftp", "web"], lente: false, motore: "opencanary" }));
  assert.equal(c.motore, "opencanary");
  assert.deepEqual(divisioneEsche(c), { nostro: ["smb"], opencanary: ["ftp", "web"] });
  assert.deepEqual(divisioneEsche({ ...c, motore: "nostro" }), { nostro: ["ftp", "smb", "web"], opencanary: [] });
  // Senza riga o con un valore strano: il motore nostro, come prima dell'08/12.
  assert.equal(leggiConfEsche("ESCHE=ftp\n").motore, "nostro");
  assert.equal(leggiConfEsche("ESCHE=ftp\nESCHE_MOTORE=altro\n").motore, "nostro");
});

test("le porte e l'elenco di OpenCanary sono gli stessi in applicazione, servizio nostro, esecutore e modulo Python", async () => {
  const servizio = (await import(path.join(process.cwd(), "scripts/esche/da-ipam-esche.mjs"))) as { SERVE_OPENCANARY: string[]; leggiConf: (t: string) => { accese: string[] } };
  assert.deepEqual(servizio.SERVE_OPENCANARY, [...SERVE_OPENCANARY]);
  const testo = fs.readFileSync(SCRIPT, "utf8");
  assert.deepEqual(/^ESCHE_OPENCANARY="([^"]+)"/m.exec(testo)?.[1].split(" "), [...SERVE_OPENCANARY]);
  const py = JSON.parse(python("import json, daipam_opencanary as d; print(json.dumps(d.ESCHE))")) as Record<string, { porta: number; ascolta: number }>;
  assert.deepEqual(Object.keys(py), [...SERVE_OPENCANARY]);
  for (const n of SERVE_OPENCANARY) assert.deepEqual({ porta: py[n].porta, ascolta: py[n].ascolta }, { porta: ESCHE[n].porta, ascolta: ESCHE[n].ascolta });
  // Con OpenCanary il servizio nostro tiene solo ciò che OpenCanary non fa.
  assert.deepEqual(servizio.leggiConf("ESCHE=ftp,smb,ssh\nESCHE_MOTORE=opencanary\n").accese, ["smb"]);
  assert.deepEqual(servizio.leggiConf("ESCHE=ftp,smb,ssh\n").accese, ["ftp", "smb", "ssh"]);
});

test("la configurazione di OpenCanary accende solo le esche scelte, sulle porte alte, con il solo registro nostro", () => {
  const conf = path.join(DIR, "esche.conf");
  fs.writeFileSync(conf, "ESCHE=ftp,web,smb\nESCHE_MOTORE=opencanary\n");
  const c = JSON.parse(python(`import daipam_opencanary as d; d.main(["x", "conf", ${JSON.stringify(conf)}])`)) as Record<string, unknown>;
  assert.equal(c["ftp.enabled"], true);
  assert.equal(c["ftp.port"], 20021);
  assert.equal(c["http.enabled"], true);
  assert.equal(c["http.port"], 28081);
  for (const m of ["ssh", "telnet", "mysql", "rdp", "portscan", "smb", "redis", "snmp"]) assert.equal(c[`${m}.enabled`], false, m);
  // OpenCanary non avvia MySQL se il banner non comincia per 3-6 (stessa espressione del suo modulo; visto sul 118).
  assert.match(String(c["mysql.banner"]), /^[3456]\.[-_~.+\w]+$/);
  assert.deepEqual((c.logger as { kwargs: { handlers: unknown } }).kwargs.handlers, { daipam: { class: "daipam_opencanary.Gestore" } });
  // Col motore nostro OpenCanary non accende niente, anche se il file elenca esche.
  fs.writeFileSync(conf, "ESCHE=ftp,web\n");
  const n = JSON.parse(python(`import daipam_opencanary as d; d.main(["x", "conf", ${JSON.stringify(conf)}])`)) as Record<string, unknown>;
  assert.equal(n["ftp.enabled"], false);
  assert.equal(n["http.enabled"], false);
});

test("il gestore del registro non scrive mai la password né gli argomenti, e la riga si legge come un tentativo", () => {
  const stato = path.join(DIR, "stato");
  const righe = [
    { logtype: 1001, src_host: "", dst_port: -1, logdata: { msg: "avvio" } },
    { logtype: 2000, src_host: "192.0.2.7", dst_port: 20021, logdata: { USERNAME: "admin", PASSWORD: "Segreta-Ftp-1" } },
    { logtype: 3001, src_host: "::ffff:192.0.2.8", dst_port: 28081, logdata: { USERNAME: "root\u0007", PASSWORD: "Segreta-Web-2", USERAGENT: "x" } },
    { logtype: 4001, src_host: "192.0.2.7", dst_port: 22222, logdata: { REMOTEVERSION: "SSH-2.0-x" } },
    { logtype: 17001, src_host: "192.0.2.9", dst_port: 6379, logdata: { CMD: "AUTH", ARGS: "Segreta-Redis-3" } },
  ];
  python(
    `import json, logging, daipam_opencanary as d
g = d.Gestore()
for r in json.loads(sys.stdin.read() if False else ${JSON.stringify(JSON.stringify(righe))}):
    g.emit(logging.makeLogRecord({"msg": json.dumps(r), "levelno": 30}))
g.emit(logging.makeLogRecord({"msg": "[ERR] 'non json'", "levelno": 30}))`,
    { DAIPAM_OPENCANARY_STATO: stato },
  );
  const file = fs.readdirSync(stato).filter((f) => f.startsWith("eventi-"));
  assert.equal(file.length, 1);
  const testo = fs.readFileSync(path.join(stato, file[0]), "utf8");
  for (const segreto of ["Segreta-Ftp-1", "Segreta-Web-2", "Segreta-Redis-3", "USERAGENT", "REMOTEVERSION"]) assert.ok(!testo.includes(segreto), segreto);
  const eventi = testo.trim().split("\n").map((r) => JSON.parse(r) as Record<string, unknown>);
  // Avvio, versione SSH (rumore), Redis (non è un'esca nostra) e la riga d'errore non diventano eventi.
  assert.deepEqual(eventi.map((e) => e.esca), ["ftp", "web"]);
  assert.deepEqual(eventi.map((e) => e.porta), [21, 8081]);
  assert.equal(eventi[1].indirizzo, "192.0.2.8");
  assert.equal(eventi[1].utente, "root");
  assert.deepEqual(Object.keys(eventi[0].password as object).sort(), ["impronta", "lunga"]);
  assert.equal((eventi[0].password as { lunga: number }).lunga, 13);
  const t = tentativoDaEvento(testo.split("\n")[0]);
  assert.equal(t?.fonte, "esca");
  assert.equal(t?.indirizzo, "192.0.2.7");
  assert.equal(t?.utente, "admin");
  assert.equal(t?.porta, 21);
  // Il job li legge con il loro prefisso, senza confonderli con i file uguali del servizio nostro.
  const letti: Record<string, number> = { "eventi-2026-01-01.jsonl": 10 };
  const lette = leggiEventiEsche(letti, stato, PREFISSO_OPENCANARY);
  assert.deepEqual([...lette.keys()], [PREFISSO_OPENCANARY + file[0]]);
  assert.equal(lette.get(PREFISSO_OPENCANARY + file[0])?.length, 2);
  assert.equal(letti["eventi-2026-01-01.jsonl"], 10);
});

test("esecutore: con OpenCanary le porte portate sono le stesse; un motore sconosciuto si rifiuta", () => {
  const e = path.join(DIR, "esecutore.conf");
  const lancia = (testo: string) => {
    fs.writeFileSync(e, testo);
    return spawnSync("bash", [SCRIPT, "esche-anteprima"], { env: { NODE_ENV: "test", PATH: process.env.PATH ?? "/usr/bin:/bin", DAIPAM_ESCHE_CONF: e, DAIPAM_ACCESSI_CONF: path.join(DIR, "non-esiste.conf") }, encoding: "utf8" });
  };
  const nostro = lancia("ESCHE=ftp,smb\n");
  const oc = lancia("ESCHE=ftp,smb\nESCHE_MOTORE=opencanary\n");
  assert.equal(oc.status, 0, oc.stderr);
  assert.equal(oc.stdout, nostro.stdout);
  assert.match(oc.stdout, /21 : 20021/);
  const no = lancia("ESCHE=ftp\nESCHE_MOTORE=altro\n");
  assert.notEqual(no.status, 0);
  assert.match(no.stderr, /motore delle esche sconosciuto/);
});
