import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { daInternet, nomeProgramma, raccogliFatti } from "../fatti";
import { causaDi, costruisci } from "../modello";
import { interpreta } from "../wazuh";

const nome = (ip: string) => ip;

test("tipo di accesso 4 = operazione pianificata: dice dove rimettere la password", () => {
  const c = causaDi({ account: "mario", n: 100, modi: [
    { macchina: "SRV-A", tipo: "4", motivo: "0xc000006a", ip: [], n: 60 },
    { macchina: "SRV-DC", tipo: "-", motivo: "-", ip: ["10.0.0.4"], n: 40 },
  ] }, nome);
  assert.match(c.come, /operazioni pianificate su SRV-A: password errata/);
  assert.match(c.fare, /Utilità di pianificazione su SRV-A/);
  assert.deepEqual(c.salvata, ["SRV-A"]);
});

test("un indirizzo di Internet si riconosce, uno interno o locale no", () => {
  assert.ok(daInternet("8.8.8.8"));
  for (const ip of ["192.168.1.1", "10.1.1.1", "::1", "127.0.0.1", "fe80::1", "PC-01", "-"]) assert.ok(!daInternet(ip), ip);
});

test("le versioni dello stesso programma sono un programma solo", () => {
  assert.equal(nomeProgramma("7-Zip 24.08 (x64)"), "7-Zip");
  assert.equal(nomeProgramma("Microsoft Windows 10 Pro"), "Windows 10 Pro");
});

/** 15/12/2026: il contatore accumulato da mesi passava per il numero della settimana (venti volte il vero). */
test("senza l'indice di Wazuh gli accessi sono «non controllati», mai il contatore accumulato", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE wazuh_alert_event (event_id TEXT, source_ip TEXT, target_user TEXT, occurrence_count INTEGER, last_seen_at TEXT, acknowledged INTEGER)");
  db.exec("INSERT INTO wazuh_alert_event VALUES ('4625','10.0.0.1','mario',26000,datetime('now'),0)");
  const f = raccogliFatti(db, new Date(), { errore: "timeout" });
  assert.equal(f.fatti.find((x) => x.id === "accessi_falliti"), undefined);
  assert.ok(f.assenti.some((a) => a.perche.includes("non ha risposto")));
});

test("firma di malware sulla porta di TeamViewer: in tabella col dubbio, non un allarme", () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE hosts (id INTEGER, ip TEXT, hostname TEXT, custom_name TEXT, os_info TEXT, last_seen TEXT, first_seen TEXT);
    CREATE TABLE tenant_settings (key TEXT, value TEXT);
    CREATE TABLE traffico_collector (id INTEGER); INSERT INTO traffico_collector VALUES (1);
    CREATE TABLE traffico_firme (sid INTEGER, testo TEXT); INSERT INTO traffico_firme VALUES (1,'ET MALWARE Finto RAT CnC Checkin');
    CREATE TABLE traffico_avvisi (sid INTEGER, client TEXT, server TEXT, porta INTEGER, proto INTEGER, volte INTEGER, gravita INTEGER, stato TEXT, ultima_vista TEXT);
    INSERT INTO traffico_avvisi VALUES (1,'10.0.0.5','203.0.113.9',5938,6,1,1,'nuovo',datetime('now'));`);
  const d = raccogliFatti(db);
  assert.match(d.dettagli.origini[0].dubbio, /TeamViewer/);
  assert.ok(d.fatti.find((x) => x.id === "traffico_avvisi")!.peso < 70);
  db.exec("UPDATE traffico_avvisi SET porta = 4444");
  assert.equal(raccogliFatti(db).fatti.find((x) => x.id === "traffico_avvisi")!.peso, 92);
});

test("cosa è cambiato confronta i nomi e non ripete le voci uguali", () => {
  const db = new Database(":memory:");
  const d = raccogliFatti(db);
  d.fatti.push({ id: "eset_mute", area: "agenti", titolo: "2 PC", numero: 2, peso: 50, azione: "x.", righe: [], nomi: ["pc-a", "pc-b"], pagina: "/eset" });
  d.fatti.push({ id: "ad_amministratori", area: "ad", titolo: "1", numero: 1, peso: 30, azione: "x.", righe: [], nomi: ["anna"], pagina: "/" });
  const m = costruisci(db, d, [{ il: "", numeri: { eset_mute: 2 }, nomi: { eset_mute: ["pc-a", "pc-c"], ad_amministratori: ["anna"] }, aree: {} }]);
  assert.deepEqual(m.cambi.map((c) => c.tipo), ["Peggiorato", "Migliorato"]);
  assert.match(m.cambi[0].fatto, /pc-b/);
  assert.match(m.cambi[1].fatto, /pc-c/);
});

test("la risposta dell'indice si legge per data, con gli indirizzi ripuliti", () => {
  const r = interpreta({ aggregations: {
    giorni: { buckets: [{ key: 1, key_as_string: "2026-12-14T00:00:00.000+01:00", doc_count: 5 }] }, prima: { doc_count: 9 },
    sett: { doc_count: 5, ip: { buckets: [{ key: "::ffff:10.0.0.4", doc_count: 5 }, { key: "-", doc_count: 1 }] }, chi: { buckets: [] } },
  } }, {});
  assert.deepEqual([r.falliti, r.fallitiPrima, r.giorni[0].giorno, r.indirizzi], [5, 9, "2026-12-14", ["10.0.0.4"]]);
});
