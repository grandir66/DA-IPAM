/**
 * 07/12/2026: la chiave derivata da ENCRYPTION_KEY si calcola una volta sola (scrypt costava 22 ms a decifratura
 * e fermava il processo: 22% del processore sull'hub 533). Deve restare quella di prima, e cambiare con la variabile.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { chiaveInstallazione, cifraAccesso, decifraAccesso } from "../crypto";

const attesa = (k: string) => crypto.scryptSync(k, "da-ipam-salt", 32);

test("la chiave è quella di scrypt, e cento decifrature non la ricalcolano", () => {
  process.env.ENCRYPTION_KEY = "chiave-di-prova-uno";
  assert.ok(chiaveInstallazione().equals(attesa("chiave-di-prova-uno")));
  const cifrato = cifraAccesso("segreto");
  const inizio = process.hrtime.bigint();
  for (let i = 0; i < 100; i++) assert.equal(decifraAccesso(cifrato), "segreto");
  const ms = Number(process.hrtime.bigint() - inizio) / 1e6;
  // Con scrypt a ogni giro erano almeno 2 s; tenuta, pochi millisecondi.
  assert.ok(ms < 500, `100 decifrature in ${ms} ms`);
});

test("se ENCRYPTION_KEY cambia la chiave cambia, e il valore vecchio non si legge più", () => {
  process.env.ENCRYPTION_KEY = "chiave-di-prova-uno";
  const cifrato = cifraAccesso("segreto");
  process.env.ENCRYPTION_KEY = "chiave-di-prova-due";
  assert.ok(chiaveInstallazione().equals(attesa("chiave-di-prova-due")));
  assert.throws(() => decifraAccesso(cifrato));
  process.env.ENCRYPTION_KEY = "chiave-di-prova-uno";
  assert.equal(decifraAccesso(cifrato), "segreto");
});

test("chi riceve la chiave non può rovinare quella tenuta", () => {
  process.env.ENCRYPTION_KEY = "chiave-di-prova-uno";
  chiaveInstallazione().fill(0);
  assert.ok(chiaveInstallazione().equals(attesa("chiave-di-prova-uno")));
});
