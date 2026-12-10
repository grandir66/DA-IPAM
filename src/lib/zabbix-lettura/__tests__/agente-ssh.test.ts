import { test } from "node:test";
import assert from "node:assert/strict";
import { COMANDO_REMOTO, installaViaSsh, leggiEsitoSsh, stdinPer } from "../agente-ssh";

const creds = { host: "192.0.2.5", port: 22, username: "domarc", password: "segreto" };

test("agente via SSH: la password va nello stdin, mai nel comando (07/12/2026)", async () => {
  let comando = "";
  let stdin = "";
  const r = await installaViaSsh(
    {
      credenziali: () => ({ ok: true, creds }),
      esegui: async (_c, c, s) => {
        comando = c;
        stdin = s;
        return { stdout: "AGENTE-ATTIVO zabbix_agent2 (Zabbix) 8.0.0\n", stderr: "", code: 0 };
      },
    },
    7,
    "set -e\necho ciao",
  );
  assert.equal(r.esito, "fatto");
  assert.match(r.messaggio, /8\.0\.0/);
  assert.equal(comando, COMANDO_REMOTO);
  assert.ok(!comando.includes("segreto"));
  assert.equal(stdin, stdinPer("segreto", "set -e\necho ciao"));
  assert.equal(stdin.split("\n")[0], "segreto");
});

test("agente via SSH: senza credenziale dice il perché e non entra", async () => {
  const r = await installaViaSsh({ credenziali: () => ({ ok: false, motivo: "nessuna riga SSH" }), esegui: async () => { throw new Error("no"); } }, 7, "x");
  assert.equal(r.esito, "errore");
  assert.equal(r.messaggio, "nessuna riga SSH");
});

test("agente via SSH: sudo rifiutato, agente non partito, connessione caduta, errore dello script", () => {
  assert.match(leggiEsitoSsh({ stdout: "", stderr: "Sorry, try again.\nsudo: 3 incorrect password attempts", code: 1 }).messaggio, /sudo/);
  assert.match(leggiEsitoSsh({ stdout: "AGENTE-NON-PARTITO\n", stderr: "", code: 1 }).messaggio, /non parte/);
  assert.equal(leggiEsitoSsh({ stdout: "Setting up zabbix-agent2", stderr: "", code: undefined }).esito, "non_so");
  assert.match(leggiEsitoSsh({ stdout: "", stderr: "E: Unable to locate package", code: 100 }).messaggio, /codice 100.*Unable/);
});
