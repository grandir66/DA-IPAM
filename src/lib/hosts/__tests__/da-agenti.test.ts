import { test } from "node:test";
import assert from "node:assert/strict";
import { pianoDaAgenti, reteDiIp, type Candidato } from "../da-agenti";

const ora = Date.parse("2026-12-18T12:00:00Z");
const c = (x: Partial<Candidato>): Candidato => ({ fonte: "wazuh", nome: "PC-1", ip: "10.0.5.7", mac: null, seriale: null, sentito: "2026-12-18T08:00:00Z", sistema: null, ...x });
const reti = [{ id: 1, cidr: "10.0.0.0/16" }, { id: 2, cidr: "10.0.5.0/24" }];

test("la rete più stretta, e fuori dalle reti nessuna", () => {
  assert.equal(reteDiIp("10.0.5.7", reti), 2);
  assert.equal(reteDiIp("192.168.99.1", reti), null);
});

test("nasce solo un agente recente, in una rete nota, su un indirizzo libero", () => {
  const p = pianoDaAgenti([
    c({}),
    c({ nome: "PC-1", fonte: "eset", sentito: "2026-12-17T08:00:00Z" }),
    c({ nome: "VECCHIO", sentito: "2026-10-01T08:00:00Z" }),
    c({ nome: "CASA", ip: "192.168.99.1" }),
    c({ nome: "OCCUPATO", ip: "10.0.5.8" }),
    c({ nome: "ARCHIVIATO", ip: "10.0.5.9", mac: "aa:bb:cc:dd:ee:01" }),
  ], reti, new Set(["2|10.0.5.8"]), new Set(["2|10.0.5.9|AABBCCDDEE01"]), ora);
  const per = Object.fromEntries(p.map((x) => [`${x.candidato.nome}:${x.candidato.fonte}`, x.crea ? "nasce" : x.perche]));
  assert.deepEqual(per, { "PC-1:wazuh": "nasce", "PC-1:eset": "doppio", "VECCHIO:wazuh": "fermo", "CASA:wazuh": "fuori dalle reti", "OCCUPATO:wazuh": "indirizzo occupato", "ARCHIVIATO:wazuh": "appena archiviato" });
});
