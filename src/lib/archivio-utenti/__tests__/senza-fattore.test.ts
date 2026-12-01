/**
 * Archivio senza secondo fattore (Riccardo, 30/11/2026, per provare l'interfaccia). Spento di serie; vale solo il
 * valore esatto `1`; toglie solo il codice a sei cifre; accensione e spegnimento lasciano una riga nel registro.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "daipam-archivio-senza-"));
process.env.DA_INVENT_DATA_DIR = DIR;
delete process.env.DA_ARCHIVIO_SENZA_SECONDO_FATTORE;

import { leggiRegistroArchivio } from "../deposito";
import { apriArchivio, creaArchivio, daiAccesso, type Dipendenze, type Persona } from "../motore";
import { allineaSegnoSenzaFattore, forzatoDaAmbiente, impostaSecondoFattore, leggiImpostazione, senzaSecondoFattore, VARIABILE_SENZA_FATTORE } from "../senza-fattore";
import { chiudiTutte } from "../sessioni";
import { righeStato } from "../../protezione/stato";

after(() => {
  chiudiTutte();
  delete process.env[VARIABILE_SENZA_FATTORE];
  fs.rmSync(DIR, { recursive: true, force: true });
});

test("spento di serie; si accende solo col valore esatto 1", () => {
  assert.equal(senzaSecondoFattore(), false);
  for (const v of ["", "0", "true", "si", "yes", " 1", "1 ", "11"]) {
    process.env[VARIABILE_SENZA_FATTORE] = v;
    assert.equal(senzaSecondoFattore(), false, JSON.stringify(v));
  }
  process.env[VARIABILE_SENZA_FATTORE] = "1";
  assert.equal(senzaSecondoFattore(), true);
  delete process.env[VARIABILE_SENZA_FATTORE];
});

test("accensione e spegnimento vanno nel registro una volta sola ciascuno", () => {
  assert.equal(allineaSegnoSenzaFattore(), "invariato");
  process.env[VARIABILE_SENZA_FATTORE] = "1";
  assert.equal(allineaSegnoSenzaFattore(), "acceso");
  assert.equal(allineaSegnoSenzaFattore(), "invariato", "un secondo riavvio non riscrive");
  delete process.env[VARIABILE_SENZA_FATTORE];
  assert.equal(allineaSegnoSenzaFattore(), "spento");
  assert.equal(allineaSegnoSenzaFattore(), "invariato");
  assert.deepEqual(leggiRegistroArchivio().map((r) => r.azione).filter((a) => a.startsWith("secondo_fattore")).sort(), ["secondo_fattore_rimesso", "secondo_fattore_tolto"]);
});

test("toglie solo il codice a sei cifre: la password principale sbagliata non apre, e l'apertura resta scritta come «senza secondo fattore»", async () => {
  const ADMIN: Persona = { id: 1, nome: "admin", ruolo: "admin" };
  const ANNA: Persona = { id: 7, nome: "anna", ruolo: "viewer" };
  // Come la rotta quando l'opzione è accesa: il codice non si guarda, il resto sì.
  const dip: Dipendenze = { verificaCodice: (id) => id > 0, indirizzo: "192.0.2.40", senzaSecondoFattore: true };
  const r = await creaArchivio({ chi: ADMIN, codice: "" }, dip);
  assert.ok(r.ok);
  assert.equal((await daiAccesso({ chi: ADMIN, codiceAmministratore: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH", a: ANNA, passwordProvvisoria: "Provvisoria-Lunga-Abbastanza-9" }, dip)).ok, false, "il codice dell'amministratore serve ancora");
  assert.ok((await daiAccesso({ chi: ADMIN, codiceAmministratore: r.codiceAmministratore, a: ANNA, passwordProvvisoria: "Provvisoria-Lunga-Abbastanza-9" }, dip)).ok);
  assert.equal((await apriArchivio({ chi: ANNA, password: "Password-Sbagliata-Del-Tutto-00", codice: "", nuovaPassword: "Password-Nuova-Di-Anna-Lunga-1" }, dip)).ok, false);
  assert.ok((await apriArchivio({ chi: ANNA, password: "Provvisoria-Lunga-Abbastanza-9", codice: "", nuovaPassword: "Password-Nuova-Di-Anna-Lunga-1" }, dip)).ok);
  const aperto = leggiRegistroArchivio().find((x) => x.azione === "aperto");
  assert.equal(aperto?.dettaglio, "senza secondo fattore");
});

test("nello Stato della protezione compare come cosa da sistemare, e solo quando è acceso", () => {
  const base = { filtro: "acceso" as const, porteATutti: 0, interneEsposte: [], nonAttribuite: 0, conIpv6: 0, adminTotali: 1, adminSenzaSeconda: 0, sshConPassword: false, vaultLocale: true, permessiChiave: 0o600, credenzialiSnmpVecchio: 0, firma: "blocca" as const, root: false, containerPrivilegiati: [] };
  assert.equal(righeStato(base).some((x) => x.chiave === "archivio_fattore"), false);
  const riga = righeStato({ ...base, archivioSenzaSecondoFattore: true }).find((x) => x.chiave === "archivio_fattore");
  assert.deepEqual([riga?.esito, riga?.gravita], ["da_sistemare", "alta"]);
});

test("l'opzione della pagina (01/12/2026): di serie richiesto; tolto e rimesso col nome di chi; il file d'ambiente vince", () => {
  delete process.env[VARIABILE_SENZA_FATTORE];
  assert.deepEqual(leggiImpostazione().richiesto, true);
  const chi = { id: 1, nome: "admin" };
  impostaSecondoFattore({ richiesto: false, chi, indirizzo: "192.0.2.41" });
  assert.equal(senzaSecondoFattore(), true);
  assert.equal(forzatoDaAmbiente(), false);
  impostaSecondoFattore({ richiesto: false, chi });
  impostaSecondoFattore({ richiesto: true, chi });
  assert.equal(senzaSecondoFattore(), false);
  const righe = leggiRegistroArchivio().filter((r) => r.utente === "admin" && r.azione.startsWith("secondo_fattore")).map((r) => r.azione).sort();
  assert.deepEqual(righe, ["secondo_fattore_rimesso", "secondo_fattore_tolto"], "una riga per cambio vero, non per ogni salvataggio");
  process.env[VARIABILE_SENZA_FATTORE] = "1";
  assert.equal(senzaSecondoFattore(), true, "con la riga nel file d'ambiente resta tolto anche se la pagina dice richiesto");
  delete process.env[VARIABILE_SENZA_FATTORE];
  fs.writeFileSync(path.join(DIR, "archivio-utenti", "secondo-fattore.json"), "{rotto");
  assert.equal(senzaSecondoFattore(), false, "un file che non si legge lascia il secondo fattore richiesto");
});
