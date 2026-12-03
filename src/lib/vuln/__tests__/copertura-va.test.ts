import test from "node:test";
import assert from "node:assert/strict";
import { copertura, ultimoPrevisto, prossimoPrevisto } from "../copertura-va";

const mensile = { frequency: "monthly" as const, at: "02:00", dayOfMonth: 1 };

test("mensile: ultimo e prossimo giro previsto, in ora italiana", () => {
  const adesso = new Date("2026-12-03T10:00:00Z");
  assert.equal(ultimoPrevisto(mensile, adesso)?.toISOString(), "2026-12-01T01:00:00.000Z");
  assert.equal(prossimoPrevisto(mensile, adesso)?.toISOString(), "2027-01-01T01:00:00.000Z");
});

test("settimanale: domenica è 0, come nel cron", () => {
  const c = { frequency: "weekly" as const, at: "22:30", daysOfWeek: [0] };
  // 03/12/2026 è giovedì: la domenica prima è il 29/11.
  assert.equal(ultimoPrevisto(c, new Date("2026-12-03T10:00:00Z"))?.toISOString(), "2026-11-29T21:30:00.000Z");
});

test("una rete bloccata è bloccata anche se l'ultima buona è recente", () => {
  const r = copertura({ cadenza: mensile, ultimaBuona: "2026-12-02 03:00:00", bloccata: true, ultimaStato: "done", adesso: new Date("2026-12-03T10:00:00Z") });
  assert.equal(r.stato, "bloccata");
});

test("scaduta: l'ultima buona è prima del giro previsto e la tolleranza è passata", () => {
  const dati = { cadenza: mensile, ultimaBuona: "2026-10-21 08:00:00", bloccata: false, ultimaStato: "done" };
  // Il giro del 01/12 non c'è stato: entro 7 giorni non è ancora scaduta, dopo sì.
  assert.equal(copertura({ ...dati, adesso: new Date("2026-12-05T10:00:00Z") }).stato, "ok");
  assert.equal(copertura({ ...dati, adesso: new Date("2026-12-09T10:00:00Z") }).stato, "scaduta");
});

test("fallita, mai, senza cadenza", () => {
  const adesso = new Date("2026-12-03T10:00:00Z");
  assert.equal(copertura({ cadenza: null, ultimaBuona: "2026-01-01 00:00:00", bloccata: false, ultimaStato: "error", adesso }).stato, "fallita");
  assert.equal(copertura({ cadenza: mensile, ultimaBuona: null, bloccata: false, ultimaStato: null, adesso }).stato, "mai");
  // Senza cadenza non è stato promesso niente: una scansione vecchia non scade.
  assert.equal(copertura({ cadenza: null, ultimaBuona: "2026-01-01 00:00:00", bloccata: false, ultimaStato: "done", adesso }).stato, "ok");
});

test("avviso: si segnala solo ciò che è nuovo, e una rete tornata a posto si dimentica", async () => {
  const { daSegnalare } = await import("../copertura-avviso");
  const rete = (id: number, stato: string) => ({ id, nome: `r${id}`, copertura: { stato } }) as never;
  const primo = daSegnalare([rete(1, "bloccata"), rete(2, "ok")], []);
  assert.deepEqual(primo.nuove.map((r: { id: number }) => r.id), [1]);
  assert.equal(daSegnalare([rete(1, "bloccata")], primo.ricorda).nuove.length, 0);
  // Da bloccata a scaduta è un fatto nuovo; a posto svuota la memoria.
  assert.equal(daSegnalare([rete(1, "scaduta")], primo.ricorda).nuove.length, 1);
  assert.deepEqual(daSegnalare([rete(1, "ok")], primo.ricorda).ricorda, []);
});
