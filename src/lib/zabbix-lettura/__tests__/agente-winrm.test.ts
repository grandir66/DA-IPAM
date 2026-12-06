import { test } from "node:test";
import assert from "node:assert/strict";
import { avvolgi, installaViaWinrm, leggiEsito, SEGNO_OK } from "../agente-winrm";

const CRED = { host: "192.0.2.10", port: 5985, username: "u", password: "p", realm: null };

test("lo script si avvolge col segno dell'esito, e senza segno l'esito è «non so», mai «fatto»", () => {
  assert.match(avvolgi("Restart-Service x"), /^try \{ Restart-Service x; 'ESITO-AGENTE=OK' \} catch/);
  assert.equal(leggiEsito(`Status Name\nRunning Zabbix Agent 2\r\n${SEGNO_OK}\r\n`).esito, "fatto");
  const e = leggiEsito("ESITO-AGENTE=ERRORE msiexec ha risposto 1603");
  assert.deepEqual([e.esito, e.messaggio], ["errore", "msiexec ha risposto 1603"]);
  assert.equal(leggiEsito("Running Zabbix Agent 2").esito, "non_so");
});

test("installazione: senza credenziale non si chiama la macchina; un errore WinRM torna come errore", async () => {
  const chiamate: string[] = [];
  const senza = await installaViaWinrm({ credenziali: () => null, esegui: async (_c, s) => { chiamate.push(s); return ""; } }, 7, "x");
  assert.equal(senza.esito, "errore");
  assert.equal(chiamate.length, 0);
  const ok = await installaViaWinrm({ credenziali: () => CRED, esegui: async (_c, s) => { chiamate.push(s); return SEGNO_OK; } }, 7, "Get-Service z");
  assert.equal(ok.esito, "fatto");
  assert.match(chiamate[0] ?? "", /Get-Service z/);
  const ko = await installaViaWinrm({ credenziali: () => CRED, esegui: async () => { throw new Error("Accesso negato"); } }, 7, "x");
  assert.deepEqual([ko.esito, ko.messaggio], ["errore", "Accesso negato"]);
});
