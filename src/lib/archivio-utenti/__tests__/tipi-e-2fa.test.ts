/**
 * Tipi di accesso e 2FA dei servizi nell'archivio (Riccardo, 30/11/2026: «memorizzare anche le 2fa di un servizio»,
 * «il link per aprire i servizi», «il canale di collegamento, web, ssh, api, token, secretkey, nota… ssh key»).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as kdbxweb from "kdbxweb";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "daipam-archivio-tipi-"));
process.env.DA_INVENT_DATA_DIR = DIR;

import { leggiRegistroArchivio } from "../deposito";
import { importaKdbx } from "../importa";
import { apriArchivio, creaArchivio, daiAccesso, type Dipendenze, type Persona } from "../motore";
import { codiceOtp, leggiOtp, linkOtp, otpDaKeePass } from "../otp";
import { chiudiTutte } from "../sessioni";
import { linkDellaVoce, tipoDi } from "../tipi";
import { codice2fa, dettaglioVoce, elencoVoci, leggiCampo, scriviVoce } from "../voci";
import { ArchivioKdbx, creaArchivioKdbx } from "../../vault/kdbx";
import { collegaArgon2 } from "../../vault/keepass";
import { base32Codifica } from "../../accesso/totp";

after(() => {
  chiudiTutte();
  fs.rmSync(DIR, { recursive: true, force: true });
});

const ADMIN: Persona = { id: 1, nome: "admin", ruolo: "admin" };
const ANNA: Persona = { id: 7, nome: "anna", ruolo: "viewer" };
const dip: Dipendenze = { verificaCodice: (_i, c) => c === "123456", indirizzo: "192.0.2.50" };
const SEGRETO = base32Codifica(Buffer.from("12345678901234567890"));

before(async () => {
  const r = await creaArchivio({ chi: ADMIN, codice: "123456" }, dip);
  assert.ok(r.ok);
  assert.ok((await daiAccesso({ chi: ADMIN, codiceAmministratore: r.codiceAmministratore, a: ANNA, passwordProvvisoria: "Provvisoria-Lunga-Abbastanza-9" }, dip)).ok);
  assert.ok((await apriArchivio({ chi: ANNA, password: "Provvisoria-Lunga-Abbastanza-9", codice: "123456", nuovaPassword: "Password-Di-Anna-Lunga-Abbastanza-1" }, dip)).ok);
});

test("il codice 2FA segue l'RFC 6238 (vettori di prova SHA1, SHA256, SHA512 a 8 cifre)", () => {
  const p = (seme: string, algoritmo: "SHA1" | "SHA256" | "SHA512") => ({ segreto: base32Codifica(Buffer.from(seme)), cifre: 8, periodo: 30, algoritmo, emittente: "", nome: "" });
  assert.equal(codiceOtp(p("12345678901234567890", "SHA1"), 59_000).codice, "94287082");
  assert.equal(codiceOtp(p("12345678901234567890123456789012", "SHA256"), 59_000).codice, "46119246");
  assert.equal(codiceOtp(p("1234567890123456789012345678901234567890123456789012345678901234", "SHA512"), 59_000).codice, "90693936");
  assert.equal(codiceOtp(p("12345678901234567890", "SHA1"), 1_111_111_109_000).codice, "07081804");
  assert.equal(codiceOtp(p("12345678901234567890", "SHA1"), 59_000).restano, 1);
});

test("si legge un link otpauth o un segreto nudo; HOTP, cifre e algoritmi strani no", () => {
  assert.equal(leggiOtp(SEGRETO.toLowerCase().replace(/(.{4})/g, "$1 "))?.segreto, SEGRETO);
  const p = leggiOtp(`otpauth://totp/Fornitore:mario%40example.com?secret=${SEGRETO}&issuer=Fornitore&digits=8&period=60&algorithm=SHA256`);
  assert.deepEqual(p && [p.emittente, p.nome, p.cifre, p.periodo, p.algoritmo], ["Fornitore", "mario@example.com", 8, 60, "SHA256"]);
  for (const male of [`otpauth://hotp/x?secret=${SEGRETO}&counter=1`, `otpauth://totp/x?secret=${SEGRETO}&digits=4`, `otpauth://totp/x?secret=${SEGRETO}&algorithm=MD5`, `otpauth://totp/x?secret=ABC`, "javascript:alert(1)", "non è un segreto", ""]) assert.equal(leggiOtp(male), null, male);
  assert.equal(leggiOtp(linkOtp(p!, "x"))?.segreto, SEGRETO, "il link scritto si rilegge uguale");
});

test("il campo otp nel file vuole un link otpauth://totp/", async () => {
  const dir = fs.mkdtempSync(path.join(DIR, "kdbx-"));
  const k = await creaArchivioKdbx(dir, "prova");
  const a = await ArchivioKdbx.apri(dir, "prova", k, { scrittura: true });
  assert.throws(() => a.scrivi("g/x", { titolo: "x", otp: SEGRETO }, { versioneAttesa: 0 }), /otpauth/);
  a.scrivi("g/y", { titolo: "y", otp: `otpauth://totp/y?secret=${SEGRETO}` }, { versioneAttesa: 0 });
  a.chiudi();
});

test("una voce Web con 2FA: si salva come link completo, il codice lo dà il server e va nel registro, il segreto non esce", async () => {
  const s = await scriviVoce(ANNA, { gruppo: "servizi", titolo: "Portale fornitore", tipo: "web", utente: "anna", url: "portale.example", segreti: { password: "Password-Del-Portale-77", otp: SEGRETO } });
  assert.ok(s.ok);
  const d = await dettaglioVoce(ANNA, s.percorso);
  assert.ok(d.ok);
  assert.deepEqual([d.voce.tipo, d.voce.segreti], ["web", ["otp", "password"]]);
  assert.equal(JSON.stringify(d).includes(SEGRETO), false, "il dettaglio non porta il segreto della 2FA");
  const salvato = await leggiCampo(ANNA, { percorso: s.percorso, campo: "otp", modo: "copiato" });
  assert.ok(salvato.ok && salvato.valore.startsWith("otpauth://totp/Portale%20fornitore?secret="));
  const ora = Date.now();
  const c = await codice2fa(ANNA, { percorso: s.percorso, ora });
  assert.deepEqual(c.ok && [c.codice, c.restano], [codiceOtp(leggiOtp(SEGRETO)!, ora).codice, codiceOtp(leggiOtp(SEGRETO)!, ora).restano]);
  assert.ok(leggiRegistroArchivio().some((r) => r.azione === "voce_letta" && r.dettaglio === "otp · codice" && r.su === s.percorso));
  assert.equal((await scriviVoce(ANNA, { gruppo: "servizi", titolo: "Rotta", segreti: { otp: "non è una 2FA" } })).ok, false);
  const senza = await scriviVoce(ANNA, { gruppo: "servizi", titolo: "Senza 2FA", segreti: { password: "Un-Altra-Password-Lunga-1" } });
  assert.ok(senza.ok);
  const nessuno = await codice2fa(ANNA, { percorso: senza.percorso });
  assert.equal(nessuno.ok === false && nessuno.stato, 404);
});

test("una voce SSH: host e porta in vista, link ssh://; porte e campi non ammessi rifiutati; cambiare tipo lascia i segreti", async () => {
  const s = await scriviVoce(ANNA, { gruppo: "server", titolo: "Proxmox", tipo: "ssh", utente: "root", campi: { host: "pve.example", porta: "2222" }, segreti: { "chiave-privata": "-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----", passphrase: "frase-della-chiave" } });
  assert.ok(s.ok);
  const e = await elencoVoci(ANNA);
  const v = e.ok ? e.voci.find((x) => x.percorso === s.percorso) : undefined;
  assert.deepEqual(v && [v.tipo, v.host, v.porta], ["ssh", "pve.example", "2222"]);
  assert.equal(v && linkDellaVoce(v), "ssh://root@pve.example:2222");
  const d = await dettaglioVoce(ANNA, s.percorso);
  assert.deepEqual(d.ok && d.voce.segreti, ["chiave-privata", "passphrase"]);
  assert.equal((await scriviVoce(ANNA, { gruppo: "server", titolo: "x", tipo: "ssh", campi: { porta: "70000" } })).ok, false);
  assert.equal((await scriviVoce(ANNA, { gruppo: "server", titolo: "x", campi: { password: "in vista no" } })).ok, false);
  assert.equal((await scriviVoce(ANNA, { gruppo: "server", titolo: "x", tipo: "boh" as never })).ok, false);
  // Modifica senza `campi`: host e porta restano; con il tipo cambiato i segreti di prima restano.
  assert.ok((await scriviVoce(ANNA, { percorso: s.percorso, gruppo: "", titolo: "Proxmox", tipo: "chiave-ssh", campi: { "chiave-pubblica": "ssh-ed25519 AAAA prova" }, versioneAttesa: 1 })).ok);
  const dopo = await dettaglioVoce(ANNA, s.percorso);
  assert.deepEqual(dopo.ok && [dopo.voce.tipo, dopo.voce.campi["chiave-pubblica"], dopo.voce.host, dopo.voce.segreti], ["chiave-ssh", "ssh-ed25519 AAAA prova", "", ["chiave-privata", "passphrase"]]);
});

test("il link si apre solo per http, https e ssh con host pulito", () => {
  const v = (x: Partial<Parameters<typeof linkDellaVoce>[0]>) => linkDellaVoce({ tipo: "web", url: "", ...x });
  assert.equal(v({ url: "portale.example/login" }), "https://portale.example/login");
  assert.equal(v({ url: "javascript:alert(1)" }), null);
  assert.equal(v({ url: "file:///etc/passwd" }), null);
  assert.equal(v({ tipo: "ssh", host: "pve.example", porta: "22", utente: "root" }), "ssh://root@pve.example");
  assert.equal(v({ tipo: "ssh", host: "pve.example -oProxyCommand=x" }), null);
  assert.equal(v({ tipo: "ssh", host: "pve.example", utente: "root;rm" }), "ssh://pve.example");
  assert.equal(tipoDi(undefined), "web");
  assert.equal(tipoDi("nota"), "nota");
});

test("importazione: la 2FA di KeePassXC (otp) e di KeePass 2.47 (TimeOtp-*) arrivano; un HOTP si lascia fuori senza fermare il resto", async () => {
  collegaArgon2();
  const db = kdbxweb.Kdbx.create(new kdbxweb.Credentials(kdbxweb.ProtectedValue.fromString("Password-Del-File-Da-Importare")), "Prova");
  const g = db.getDefaultGroup();
  const a = db.createEntry(g);
  a.fields.set("Title", "Da KeePassXC");
  a.fields.set("otp", kdbxweb.ProtectedValue.fromString(`otpauth://totp/Da%20KeePassXC?secret=${SEGRETO}&period=30&digits=6`));
  const b = db.createEntry(g);
  b.fields.set("Title", "Da KeePass");
  b.fields.set("TimeOtp-Secret-Base32", kdbxweb.ProtectedValue.fromString(SEGRETO));
  b.fields.set("TimeOtp-Length", "8");
  const c = db.createEntry(g);
  c.fields.set("Title", "Con HOTP");
  c.fields.set("Password", kdbxweb.ProtectedValue.fromString("Resta-Anche-Senza-2FA-1"));
  c.fields.set("otp", kdbxweb.ProtectedValue.fromString(`otpauth://hotp/x?secret=${SEGRETO}&counter=3`));
  const r = await importaKdbx(ANNA, { dati: new Uint8Array(await db.save()), password: "Password-Del-File-Da-Importare" });
  assert.deepEqual(r, { ok: true, scritte: 3, troncato: false });
  const e = await elencoVoci(ANNA);
  assert.ok(e.ok);
  const per = (t: string) => e.voci.find((x) => x.titolo === t)!.percorso;
  const d1 = await dettaglioVoce(ANNA, per("Da KeePassXC"));
  const d2 = await dettaglioVoce(ANNA, per("Da KeePass"));
  const d3 = await dettaglioVoce(ANNA, per("Con HOTP"));
  assert.deepEqual([d1.ok && d1.voce.segreti, d2.ok && d2.voce.segreti, d3.ok && d3.voce.segreti], [["otp"], ["otp"], ["password"]]);
  const c2 = await codice2fa(ANNA, { percorso: per("Da KeePass"), ora: 59_000 });
  assert.equal(c2.ok && c2.codice, "94287082", "le 8 cifre di KeePass restano 8");
  assert.equal(otpDaKeePass({}, "x"), null);
});
