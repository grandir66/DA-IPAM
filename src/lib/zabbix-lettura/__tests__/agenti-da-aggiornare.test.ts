// «Aggiorna l'agente» (07/12/2026, Riccardo: «deve esserci un pulsante per poter fare l'upgrade dell'agent dopo
// averne rilevato la presenza»): chi conta, e quando si rimettono i componenti per i database (DA-SEVEN).
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentiDaAggiornare, haModelloDatabase, type ApparatoElenco } from "../apparati";

const a = (chiave: string, extra: Partial<ApparatoElenco>): ApparatoElenco =>
  ({ chiave, hostid: "1", sistema: "windows", modelli: [], agenteVersione: "7.0.30", ...extra }) as ApparatoElenco;

test("conta solo Windows e Linux in Zabbix con un agente più vecchio del centro", () => {
  const lista = [
    a("vecchio", {}),
    a("nuovo", { agenteVersione: "8.0.0" }),
    a("senza-versione", { agenteVersione: null }),
    a("non-in-zabbix", { hostid: null }),
    a("switch", { sistema: null }),
    a("linux", { sistema: "linux", agenteVersione: "7.0.22" }),
  ];
  assert.deepEqual(agentiDaAggiornare(lista, "8.0.0").map((x) => x.chiave), ["vecchio", "linux"]);
  assert.deepEqual(agentiDaAggiornare(lista, null), []);
});

test("i componenti per i database si rimettono se c'è un modello di database dell'agente 2", () => {
  assert.equal(haModelloDatabase(a("x", { modelli: ["Windows by Zabbix agent active", "DATIA MSSQL by Zabbix agent 2 active"] })), true);
  assert.equal(haModelloDatabase(a("x", { modelli: ["PostgreSQL by Zabbix agent 2"] })), true);
  assert.equal(haModelloDatabase(a("x", { modelli: ["MSSQL by ODBC"] })), false);
  assert.equal(haModelloDatabase(a("x", { modelli: ["Windows by Zabbix agent active"] })), false);
});
