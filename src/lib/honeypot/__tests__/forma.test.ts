/** Honeypot distribuiti (28/12/2026): regole, indirizzo proposto, stato, porte uguali a quelle della sonda. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ESCHE_SONDA } from "@/lib/protezione/esche-sonde-forma";
import { erroriHoneypot, NOME_HONEYPOT, ORDINE_SERVIZI, PROFILI, proponiIndirizzo, proponiNome, SERVIZI_FINTI, type DatiHoneypot } from "../forma";

const buono: DatiHoneypot = { nome: "SRV-ARCHIVIO", profilo: "server_windows", servizi: ["smb", "rdp"], vlan: 10, indirizzo: "192.0.2.50/24" };

test("i finti servizi sono quelli della sonda, con la porta che la sonda presenta davvero", () => {
  assert.deepEqual([...ORDINE_SERVIZI].sort(), [...ESCHE_SONDA].sort());
  const sh = fs.readFileSync(path.join(process.cwd(), "collector-traffico/esche/esche-rete.sh"), "utf8");
  const corpo = /porta_vera\(\)[\s\S]*?esac/.exec(sh)?.[0] ?? "";
  for (const s of ORDINE_SERVIZI) assert.match(corpo, new RegExp(`\\b${s}\\)[^;]*\\b${SERVIZI_FINTI[s].porta}\\b`), s);
});

test("nomi proposti accettati dalla sonda, profili con servizi veri", () => {
  for (const p of Object.values(PROFILI)) assert.match(p.proposta, NOME_HONEYPOT);
  assert.equal(proponiNome("nas", ["NAS-BACKUP"]), "NAS-BACKUP2");
});

test("un honeypot buono passa, ogni errore si dice a parole", () => {
  assert.deepEqual(erroriHoneypot(buono), []);
  assert.deepEqual(erroriHoneypot({ ...buono, vlan: null }), []);
  for (const storto of [{ nome: "con spazio" }, { servizi: [] }, { vlan: 5000 }, { indirizzo: "192.0.2.50" }, { indirizzo: "192.0.2.0/24" }, { indirizzo: "192.0.2.255/24" }]) {
    assert.equal(erroriHoneypot({ ...buono, ...storto }).length, 1, JSON.stringify(storto));
  }
});

test("indirizzo proposto: dall'alto, saltando gli occupati; niente se la rete è piena", () => {
  assert.equal(proponiIndirizzo("192.0.2.0/24", new Set()), "192.0.2.250/24");
  assert.equal(proponiIndirizzo("192.0.2.0/24", new Set(["192.0.2.250", "192.0.2.249"])), "192.0.2.248/24");
  assert.equal(proponiIndirizzo("192.0.2.8/30", new Set(["192.0.2.9", "192.0.2.10"])), null);
});
