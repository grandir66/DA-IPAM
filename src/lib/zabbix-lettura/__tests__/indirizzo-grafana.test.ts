/**
 * «Apri in Grafana» (07/12/2026, tappa T5 di DA-Zabbix): il centro dà l'indirizzo della dashboard del
 * cliente in `/api/lettura/v1/cliente`. Si accetta solo https: un valore storto non diventa un link.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { RispostaCliente } from "../api";

const TESTA = { codcli: "12345", cliente: "Acme", letto_alle: null, eta_s: 0, vecchio: false };

test("l'indirizzo https passa", () => {
  const r = RispostaCliente.parse({ ...TESTA, grafana: "https://grafana.domarc.it/d/cliente-acme" });
  assert.equal(r.grafana, "https://grafana.domarc.it/d/cliente-acme");
});

test("assente, http o javascript: niente link, e la risposta resta buona", () => {
  assert.equal(RispostaCliente.parse(TESTA).grafana, null);
  assert.equal(RispostaCliente.parse({ ...TESTA, grafana: "http://grafana.domarc.it/d/x" }).grafana, null);
  assert.equal(RispostaCliente.parse({ ...TESTA, grafana: "javascript:alert(1)" }).grafana, null);
  assert.equal(RispostaCliente.parse({ ...TESTA, grafana: 42 }).grafana, null);
});
