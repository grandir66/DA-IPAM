/**
 * Cassette dell'archivio: password personali e condivise (Riccardo, 30/11/2026; piano §14). Il punto da non rompere:
 * chi non ha la busta non ha la chiave, e chi esce da una cassetta non la riapre con la busta di prima.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "daipam-archivio-cassette-"));
process.env.DA_INVENT_DATA_DIR = DIR;

import { COMUNE, apriBusta, bustaDi, chiaveDi, fileCassetta, leggiBuste, leggiCassette } from "../cassette";
import { cassetteVisibili, creaCondivisa, eliminaCondivisa, impostaMembro, togliMembro } from "../condivise";
import { apriArchivio, cartellaArchivio, daiAccesso, privataDalCodice, togliAccesso, type Dipendenze, type Persona } from "../motore";
import { creaSerratura } from "../serrature";
import { chiaveAperta, chiudiTutte } from "../sessioni";
import { condividiVoce, dettaglioVoce, elencoVoci, leggiCampo, scriviVoce } from "../voci";
import { ArchivioKdbx, ErroreKdbx, creaArchivioKdbx } from "../../vault/kdbx";

after(() => {
  chiudiTutte();
  fs.rmSync(DIR, { recursive: true, force: true });
});

const ADMIN: Persona = { id: 1, nome: "admin", ruolo: "admin" };
const ANNA: Persona = { id: 7, nome: "anna", ruolo: "viewer" };
const BRUNO: Persona = { id: 8, nome: "bruno", ruolo: "viewer" };
const PW = { anna: "Password-Di-Anna-Lunga-Abbastanza-1", bruno: "Password-Di-Bruno-Lunga-Abbastanza-2", provv: "Provvisoria-Lunga-Abbastanza-9" };
const CODICE = "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789";
const SEGRETO_VECCHIO = "Segreto-Scritto-Prima-Delle-Cassette-1";
const dip: Dipendenze = { verificaCodice: (_i, c) => c === "123456", indirizzo: "192.0.2.60" };
const privata = (p: Persona): string => new TextDecoder().decode(chiaveAperta(p.id)!.chiave);
const apri = (p: Persona, password: string, nuova?: string) => apriArchivio({ chi: p, password, codice: "123456", nuovaPassword: nuova }, dip);
let RETE = "";
let voceRete = "";

/** Un archivio nel formato di PRIMA delle cassette: un file, una chiave, serrature che chiudono quella chiave. */
before(async () => {
  const k = await creaArchivioKdbx(cartellaArchivio(), "utenti", { scriviKeyfile: false });
  const a = await ArchivioKdbx.apri(cartellaArchivio(), "utenti", k, { scrittura: true });
  a.scrivi("fornitori/portale-abc123", { titolo: "Portale", password: SEGRETO_VECCHIO }, { versioneAttesa: 0 });
  await a.salva();
  a.chiudi();
  const adm = await creaSerratura(k, CODICE, { utenteId: 0, utente: "amministratore dell'archivio", scrittaDa: 1, provvisoria: false });
  const anna = await creaSerratura(k, PW.anna, { utenteId: ANNA.id, utente: ANNA.nome, scrittaDa: 1, provvisoria: false });
  fs.writeFileSync(path.join(cartellaArchivio(), "amministratore.json"), JSON.stringify(adm), { mode: 0o600 });
  fs.writeFileSync(path.join(cartellaArchivio(), "serrature.json"), JSON.stringify([anna]), { mode: 0o600 });
  k.fill(0);
});

test("passaggio dal formato di prima: Anna apre con la sua password, legge le voci di prima e riceve chiavi, busta e cassetta personale", async () => {
  assert.equal(leggiCassette().map((c) => c.id).join(), COMUNE, "senza cassette.json la Comune c'è comunque");
  assert.ok((await apri(ANNA, PW.anna)).ok);
  const e = await elencoVoci(ANNA);
  assert.ok(e.ok);
  const vecchia = e.voci.find((v) => v.titolo === "Portale");
  assert.equal(vecchia?.percorso, "fornitori/portale-abc123", "le voci della Comune tengono il percorso di prima");
  assert.deepEqual(await leggiCampo(ANNA, { percorso: vecchia!.percorso, campo: "password", modo: "mostrato" }), { ok: true, valore: SEGRETO_VECCHIO });
  assert.ok(bustaDi(ANNA.id, COMUNE));
  assert.ok(leggiCassette().some((c) => c.id === "p-7" && c.genere === "personale"));
  const serratura = JSON.parse(fs.readFileSync(path.join(cartellaArchivio(), "serrature.json"), "utf8"))[0];
  assert.equal(serratura.contenuto, "identita");
  // Riaperta col formato nuovo, la stessa password vale ancora.
  chiudiTutte();
  assert.ok((await apri(ANNA, PW.anna)).ok);
});

test("il codice dell'amministratore si converte al primo uso e dà l'accesso a Bruno: Comune e personale", async () => {
  assert.ok((await daiAccesso({ chi: ADMIN, codiceAmministratore: CODICE, a: BRUNO, passwordProvvisoria: PW.provv }, dip)).ok);
  assert.equal(JSON.parse(fs.readFileSync(path.join(cartellaArchivio(), "amministratore.json"), "utf8")).contenuto, "identita");
  assert.ok(bustaDi(0, COMUNE) && bustaDi(BRUNO.id, COMUNE));
  assert.ok((await apri(BRUNO, PW.provv, PW.bruno)).ok);
  assert.deepEqual(cassetteVisibili(BRUNO).map((c) => [c.id, c.genere]), [["p-8", "personale"], [COMUNE, "comune"]]);
  // La personale di Anna, nata prima che il codice avesse una chiave, riceve la busta del codice alla sua apertura.
  chiudiTutte();
  assert.ok((await apri(ANNA, PW.anna)).ok);
  assert.ok(bustaDi(0, "p-7"), "il recupero vale anche per la personale di Anna");
});

test("chi non è membro non ha la chiave: Bruno non vede né apre la cassetta Rete di Anna, nemmeno con la busta di Anna", async () => {
  assert.ok((await apri(BRUNO, PW.bruno)).ok);
  const c = await creaCondivisa(ANNA, { nome: "Rete" });
  assert.ok(c.ok);
  RETE = c.id;
  const v = await scriviVoce(ANNA, { cassetta: RETE, gruppo: "switch", titolo: "Core", segreti: { password: "Password-Dello-Switch-42" } });
  assert.ok(v.ok);
  voceRete = v.percorso;
  assert.match(voceRete, /^@c-[0-9a-f]{12}\/switch\//);
  const e = await elencoVoci(BRUNO);
  assert.equal(e.ok && e.voci.some((x) => x.cassetta === RETE), false);
  const d = await dettaglioVoce(BRUNO, voceRete);
  assert.equal(d.ok === false && d.stato, 403);
  assert.equal(await apriBusta(bustaDi(ANNA.id, RETE)!.busta, privata(BRUNO)), null, "la privata di Bruno non apre la busta di Anna");
  assert.equal(cassetteVisibili(BRUNO).some((x) => x.id === RETE), false);
});

test("lettura e scrittura: Bruno in lettura legge ma non scrive; non decide i membri; in scrittura scrive", async () => {
  assert.ok((await impostaMembro(ANNA, { cassetta: RETE, a: BRUNO.id, livello: "lettura" })).ok);
  assert.deepEqual(await leggiCampo(BRUNO, { percorso: voceRete, campo: "password", modo: "mostrato" }), { ok: true, valore: "Password-Dello-Switch-42" });
  const w = await scriviVoce(BRUNO, { percorso: voceRete, gruppo: "", titolo: "Core cambiato", versioneAttesa: 1 });
  assert.equal(w.ok === false && w.stato, 403);
  assert.equal((await impostaMembro(BRUNO, { cassetta: RETE, a: BRUNO.id, livello: "scrittura" })).ok, false, "chi non è responsabile non cambia i membri, nemmeno per sé");
  assert.ok((await impostaMembro(ANNA, { cassetta: RETE, a: BRUNO.id, livello: "scrittura" })).ok);
  assert.ok((await scriviVoce(BRUNO, { percorso: voceRete, gruppo: "", titolo: "Core", versioneAttesa: 1 })).ok);
  assert.equal((await impostaMembro(ANNA, { cassetta: "p-7", a: BRUNO.id, livello: "lettura" })).ok, false, "la personale non ha membri");
  assert.equal((await impostaMembro(ANNA, { cassetta: COMUNE, a: BRUNO.id, livello: "lettura" })).ok, false, "la Comune la gestisce il codice");
});

test("condividere = spostare: la voce lascia la personale di Anna e arriva nella Rete, coi suoi segreti", async () => {
  const p = await scriviVoce(ANNA, { cassetta: "p-7", gruppo: "privati", titolo: "Firewall", segreti: { password: "Password-Del-Firewall-77" } });
  assert.ok(p.ok);
  assert.equal((await dettaglioVoce(BRUNO, p.percorso)).ok, false, "prima Bruno non la vede");
  const c = await condividiVoce(ANNA, { percorso: p.percorso, cassetta: RETE });
  assert.ok(c.ok);
  assert.deepEqual(await leggiCampo(BRUNO, { percorso: c.percorso, campo: "password", modo: "mostrato" }), { ok: true, valore: "Password-Del-Firewall-77" });
  assert.equal((await dettaglioVoce(ANNA, p.percorso)).ok, false, "nella personale non c'è più");
});

test("togliere un membro rifà la chiave: la busta di prima di Bruno non apre più il file", async () => {
  const vecchiaBusta = bustaDi(BRUNO.id, RETE)!;
  const chiaveVecchia = await apriBusta(vecchiaBusta.busta, privata(BRUNO));
  assert.ok(chiaveVecchia);
  assert.ok((await togliMembro(ANNA, { cassetta: RETE, a: BRUNO.id })).ok);
  assert.equal(bustaDi(BRUNO.id, RETE), null);
  const { cartella, nome } = fileCassetta(RETE);
  await assert.rejects(() => ArchivioKdbx.apri(cartella, nome, chiaveVecchia), (e: unknown) => e instanceof ErroreKdbx && e.codice === "chiave");
  assert.equal((await dettaglioVoce(BRUNO, voceRete)).ok, false);
  // Anna e il codice dell'amministratore la aprono con la chiave nuova.
  assert.ok((await dettaglioVoce(ANNA, voceRete)).ok);
  const adm = await privataDalCodice(ADMIN, CODICE);
  assert.ok(adm.ok && (await chiaveDi(0, adm.privata, RETE)));
  assert.equal((await togliMembro(ANNA, { cassetta: RETE, a: ANNA.id })).ok, false, "l'ultimo membro non si toglie: si elimina la cassetta");
});

test("il codice dell'amministratore apre anche le personali (scelta 1) e gestisce i membri della Comune", async () => {
  const adm = await privataDalCodice(ADMIN, CODICE);
  assert.ok(adm.ok);
  assert.ok(await chiaveDi(0, adm.privata, "p-7"));
  assert.ok((await impostaMembro(ADMIN, { cassetta: COMUNE, a: BRUNO.id, livello: "lettura", privataAmministratore: adm.privata })).ok);
  assert.equal(bustaDi(BRUNO.id, COMUNE)?.livello, "lettura");
});

test("ridare l'accesso a Bruno gli cambia le chiavi e tiene le sue cassette e i livelli; la sua privata di prima non vale più", async () => {
  assert.ok((await impostaMembro(ANNA, { cassetta: RETE, a: BRUNO.id, livello: "lettura" })).ok);
  const vecchia = privata(BRUNO);
  assert.ok((await daiAccesso({ chi: ADMIN, codiceAmministratore: CODICE, a: BRUNO, passwordProvvisoria: PW.provv }, dip)).ok);
  assert.equal(chiaveAperta(BRUNO.id), null, "la sessione di prima si chiude");
  assert.deepEqual(leggiBuste().filter((b) => b.utenteId === BRUNO.id).map((b) => [b.cassetta, b.livello]).sort(), [[RETE, "lettura"], [COMUNE, "lettura"], ["p-8", "scrittura"]].sort());
  assert.equal(await apriBusta(bustaDi(BRUNO.id, RETE)!.busta, vecchia), null);
  assert.ok((await apri(BRUNO, PW.provv, "Password-Nuova-Di-Bruno-Lunga-3")).ok);
  assert.ok((await dettaglioVoce(BRUNO, voceRete)).ok);
});

test("togliere l'accesso a Bruno lo toglie da tutte le cassette condivise, con la chiave rifatta; la sua personale resta al codice", async () => {
  const chiaveVecchia = await apriBusta(bustaDi(BRUNO.id, RETE)!.busta, privata(BRUNO));
  assert.ok((await togliAccesso({ chi: ADMIN, codiceAmministratore: CODICE, a: BRUNO }, dip)).ok);
  assert.equal(leggiBuste().some((b) => b.utenteId === BRUNO.id), false);
  const { cartella, nome } = fileCassetta(RETE);
  await assert.rejects(() => ArchivioKdbx.apri(cartella, nome, chiaveVecchia!), (e: unknown) => e instanceof ErroreKdbx && e.codice === "chiave");
  assert.ok(bustaDi(0, "p-8"));
});

test("una cassetta si elimina solo vuota e solo dal responsabile", async () => {
  const c = await creaCondivisa(ANNA, { nome: "Da eliminare" });
  assert.ok(c.ok);
  assert.equal((await creaCondivisa(ANNA, { nome: "da ELIMINARE" })).ok, false, "due cassette con lo stesso nome no");
  assert.equal((await eliminaCondivisa(ANNA, { cassetta: c.id, voci: 1 })).ok, false);
  assert.equal((await eliminaCondivisa(ANNA, { cassetta: COMUNE, voci: 0 })).ok, false);
  assert.ok((await eliminaCondivisa(ANNA, { cassetta: c.id, voci: 0 })).ok);
  assert.equal(fs.existsSync(path.join(fileCassetta(c.id).cartella, `${c.id}.kdbx`)), false);
  assert.equal(leggiBuste().some((b) => b.cassetta === c.id), false);
});
