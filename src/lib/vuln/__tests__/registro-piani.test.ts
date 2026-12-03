import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { azioneDelCambio, conRegistro, descriviPiano, leggiRegistroPiani } from "../registro-piani";
import { conAutore } from "../../autore-richiesta";

function banco() {
  const d = new Database(":memory:");
  d.exec(`CREATE TABLE networks (id INTEGER PRIMARY KEY, name TEXT, cidr TEXT);
    INSERT INTO networks VALUES (1, 'Uffici', '10.0.0.0/24');
    CREATE TABLE edge_scan_schedules (network_id INTEGER PRIMARY KEY, frequency TEXT, at_time TEXT, days_of_week TEXT,
      day_of_month INTEGER, cron_expr TEXT, profile TEXT, enabled INTEGER, modo TEXT DEFAULT 'orario',
      fascia_dalle TEXT, fascia_alle TEXT, fascia_giorni TEXT, fascia_attiva INTEGER, ripeti TEXT);`);
  return d;
}

test("descriviPiano: spenta è niente, accesa si legge", () => {
  assert.equal(descriviPiano(undefined), null);
  assert.equal(descriviPiano({ modo: "orario", enabled: 0, frequency: "daily", at_time: "02:00" }), null);
  assert.match(descriviPiano({ modo: "orario", enabled: 1, frequency: "monthly", at_time: "02:00", day_of_month: 1, profile: "balanced" }) ?? "", /^A orario: .*02:00.*profilo balanced$/);
});

test("azioneDelCambio", () => {
  assert.equal(azioneDelCambio("a", "a", true), null);
  assert.equal(azioneDelCambio(null, "a", false), "creata");
  assert.equal(azioneDelCambio(null, "a", true), "riaccesa");
  assert.equal(azioneDelCambio("a", "b", true), "cambiata");
  assert.equal(azioneDelCambio("a", null, true), "sospesa");
  assert.equal(azioneDelCambio("a", null, false), "tolta");
});

test("il cambio di cadenza lascia chi, prima e dopo; un salvataggio uguale non lascia niente", () => {
  const d = banco();
  const salva = (f: string, acceso = 1) => conRegistro(d, 1, () => void d.prepare(
    "INSERT INTO edge_scan_schedules (network_id, frequency, at_time, day_of_month, enabled) VALUES (1, ?, '02:00', 1, ?) " +
    "ON CONFLICT(network_id) DO UPDATE SET frequency = excluded.frequency, enabled = excluded.enabled").run(f, acceso));
  conAutore("anna", () => salva("daily"));
  conAutore("anna", () => salva("daily"));
  conAutore("bruno", () => salva("monthly"));
  conAutore("bruno", () => salva("monthly", 0));
  conRegistro(d, 1, () => void d.prepare("DELETE FROM edge_scan_schedules WHERE network_id = 1").run());
  const righe = leggiRegistroPiani(d).reverse();
  assert.deepEqual(righe.map((r) => [r.azione, r.chi]), [["creata", "anna"], ["cambiata", "bruno"], ["sospesa", "bruno"]]);
  assert.equal(righe[0].rete, "Uffici (10.0.0.0/24)");
  assert.match(righe[1].prima ?? "", /giorno/i);
  assert.equal(righe[2].dopo, null);
});
