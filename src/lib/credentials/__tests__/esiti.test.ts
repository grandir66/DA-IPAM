// Esiti delle credenziali: su chi entrano e chi è rimasto senza un accesso che funziona (testata, 02/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { esitiCredenzialiDb } from "../esiti";

function banco(): Database.Database {
  const d = new Database(":memory:");
  d.exec(`
    CREATE TABLE hosts (id INTEGER PRIMARY KEY, ip TEXT, hostname TEXT, custom_name TEXT);
    CREATE TABLE network_devices (id INTEGER PRIMARY KEY, name TEXT, host TEXT);
    CREATE TABLE host_credentials (host_id INTEGER, credential_id INTEGER, validated INTEGER DEFAULT 0, fail_count INTEGER DEFAULT 0, last_error TEXT, last_attempt_at TEXT);
    CREATE TABLE device_credential_bindings (device_id INTEGER, credential_id INTEGER, test_status TEXT DEFAULT 'untested', test_message TEXT, tested_at TEXT);
    INSERT INTO hosts VALUES (1, '192.0.2.1', 'pc-uno', NULL), (2, '192.0.2.2', NULL, 'Stampante'), (3, '192.0.2.3', 'pc-tre', NULL);
    INSERT INTO network_devices VALUES (10, 'sw-a', '192.0.2.10'), (11, 'sw-b', '192.0.2.11');
    -- host 1: la voce 5 entra. host 2: la 5 fallisce e la 6 entra (ha un accesso). host 3: solo fallimenti.
    INSERT INTO host_credentials VALUES (1, 5, 1, 0, NULL, NULL), (2, 5, 0, 2, 'rifiutata', '2026-12-01T10:00:00Z'), (2, 6, 1, 0, NULL, NULL),
      (3, 5, 0, 1, 'timeout', '2026-12-01T09:00:00Z'), (3, 6, 0, 0, NULL, NULL);
    -- apparato 10: fallita. apparato 11: una fallita e una riuscita.
    INSERT INTO device_credential_bindings VALUES (10, 6, 'failed', 'porta chiusa', '2026-12-01 08:00:00'), (11, 5, 'failed', 'no', NULL), (11, 6, 'success', NULL, NULL), (11, NULL, 'failed', 'a mano', NULL);
  `);
  return d;
}

test("per voce: su quanti oggetti entra e su quanti l'ultima prova è fallita", () => {
  const e = esitiCredenzialiDb(banco());
  assert.deepEqual(e.perVoce[5], { funziona: 1, fallita: 3 });
  assert.deepEqual(e.perVoce[6], { funziona: 2, fallita: 1 });
});

test("senza accesso è solo chi non ha nessuna credenziale che entra, con l'ultimo errore", () => {
  const e = esitiCredenzialiDb(banco());
  assert.deepEqual(e.senzaAccesso.map((o) => `${o.tipo}:${o.nome}:${o.errore}`), ["apparato:sw-a:porta chiusa", "host:pc-tre:timeout"]);
  assert.equal(e.senzaAccessoTotale, 2);
});
