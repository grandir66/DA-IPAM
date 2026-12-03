/**
 * Dashboard senza accesso (tappa 3, zona rossa): la chiave e lo stato.
 * 3.1 chiave di 32 byte casuali in base64url, nel database solo lo SHA-256, confronto a tempo costante; nasce spenta
 *     e vuota. 3.2 il tenant si ricava dalla chiave; spenta, sbagliata e vecchia danno lo stesso esito (404 identico).
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/chiave.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import {
  CHIAVI_VETRINA, cambiaChiave, candidatoDa, chiaveCorrisponde, formaValida, generaChiave, hashChiave, impostaAccesa,
  leggiDisposizioneVetrina, leggiStatoVetrina, salvaDisposizioneVetrina, trovaTenant,
} from "../chiave";

function dbFinto(): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)");
  return db;
}

test("3.1 la chiave: 32 byte casuali in base64url, 43 caratteri, sempre diversa", () => {
  const a = generaChiave();
  const b = generaChiave();
  assert.match(a.chiave, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(a.chiave, "base64url").length, 32);
  assert.notEqual(a.chiave, b.chiave);
  assert.equal(a.hash, createHash("sha256").update(a.chiave).digest("hex"));
  assert.equal(hashChiave(a.chiave), a.hash);
  assert.ok(formaValida(a.chiave));
  for (const no of ["", "corta", `${a.chiave}x`, `${a.chiave.slice(0, 42)}/`, "../../etc/passwd-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]) assert.equal(formaValida(no), false, no);
});

test("3.1 il confronto: giusta sì, sbagliata o senza hash no", () => {
  const { chiave, hash } = generaChiave();
  assert.equal(chiaveCorrisponde(chiave, hash), true);
  assert.equal(chiaveCorrisponde(generaChiave().chiave, hash), false);
  assert.equal(chiaveCorrisponde(chiave, null), false);
  assert.equal(chiaveCorrisponde(chiave, "abc"), false);
});

test("3.1 nasce spenta, vuota e senza chiave", () => {
  const db = dbFinto();
  assert.deepEqual(leggiStatoVetrina(db), { accesa: false, haChiave: false, apertaIl: null });
  assert.deepEqual(leggiDisposizioneVetrina(db), []);
});

test("3.1 nel database sta solo l'hash, mai la chiave", () => {
  const db = dbFinto();
  const chiave = cambiaChiave(db);
  const valori = (db.prepare("SELECT value FROM tenant_settings").all() as Array<{ value: string }>).map((r) => r.value).join("\n");
  assert.ok(!valori.includes(chiave), "la chiave intera è finita nel database");
  const riga = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(CHIAVI_VETRINA.hash) as { value: string };
  assert.equal(riga.value, hashChiave(chiave));
  assert.equal(leggiStatoVetrina(db).haChiave, true);
});

test("3.1 accendere e spegnere; la disposizione tiene solo riquadri fatti di numeri", () => {
  const db = dbFinto();
  impostaAccesa(db, true);
  assert.equal(leggiStatoVetrina(db).accesa, true);
  impostaAccesa(db, false);
  assert.equal(leggiStatoVetrina(db).accesa, false);
  const salvata = salvaDisposizioneVetrina(db, [
    { id: "indicatori", l: 12, a: 1, visibile: true },
    { id: "transizioni", l: 6, a: 4, visibile: true },
    { id: "accessi-utenti", l: 3, a: 4, visibile: true },
    { id: "mod-esva", l: 3, a: 2, visibile: true },
  ]);
  assert.deepEqual(salvata.map((v) => v.id), ["indicatori", "mod-esva"]);
  assert.deepEqual(leggiDisposizioneVetrina(db).map((v) => v.id), ["indicatori", "mod-esva"]);
});

test("3.2 il tenant viene dalla chiave; spenta, sbagliata e vecchia danno lo stesso «non trovata»", () => {
  const a = dbFinto();
  const b = dbFinto();
  const vecchia = cambiaChiave(a);
  const giusta = cambiaChiave(a);
  const diB = cambiaChiave(b);
  impostaAccesa(a, true);
  // b resta spenta.
  const candidati = [candidatoDa(a, "11111"), candidatoDa(b, "22222")];
  assert.equal(trovaTenant(giusta, candidati), "11111");
  assert.equal(trovaTenant(vecchia, candidati), null);
  assert.equal(trovaTenant(generaChiave().chiave, candidati), null);
  assert.equal(trovaTenant(diB, candidati), null);
  assert.equal(trovaTenant("non-una-chiave", candidati), null);
});
