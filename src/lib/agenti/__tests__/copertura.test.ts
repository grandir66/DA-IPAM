import { test } from "node:test";
import assert from "node:assert/strict";
import { componi, conti, filtra, nelPeriodo, ordina, statoTesto, type HostComputer, type Segnale } from "../copertura";

const adesso = Date.parse("2026-12-16T12:00:00Z");
const h = (id: number, nome: string | null, x: Partial<HostComputer> = {}): HostComputer =>
  ({ id, capo: id, ip: `10.0.0.${id}`, mac: null, nomi: [nome], classificazione: "workstation", sistema: "Windows 11 Pro", visto: "2026-12-16 11:00:00", ...x });
const s = (agente: Segnale["agente"], x: Partial<Segnale> = {}): Segnale =>
  ({ agente, hostId: null, nome: null, mac: [], sistema: null, visto: "2026-12-16T11:30:00Z", ...x });
const di = (c: ReturnType<typeof componi>, nome: string) => c.computer.find((x) => x.nome === nome)!;

test("l'agente si aggancia per host, per MAC scritto in altro modo, per nome col dominio", () => {
  const c = componi([h(1, "pc-a"), h(2, "pc-b", { mac: "AA-BB-CC-00-11-22" }), h(3, "pc-c.rete.lan")],
    [s("wazuh", { hostId: 1 }), s("wazuh", { mac: ["aa:bb:cc:00:11:22"], nome: "altro" }), s("wazuh", { nome: "PC-C" })], adesso);
  for (const n of ["pc-a", "pc-b", "pc-c"]) assert.equal(di(c, n).agenti.wazuh?.stato, "attivo", n);
  assert.equal(c.orfani.length, 0);
});

test("fermo, mai sentito e manca sono tre cose diverse; un agente senza computer va negli orfani", () => {
  const c = componi([h(1, "fermo"), h(2, "muto"), h(3, "senza")],
    [s("eset", { hostId: 1, visto: "2026-07-02T10:00:00Z" }), s("eset", { hostId: 2, visto: null }), s("eset", { nome: "sconosciuto" })], adesso);
  assert.deepEqual(di(c, "fermo").agenti.eset, { stato: "fermo", giorni: 167, visto: "2026-07-02T10:00:00Z" });
  assert.equal((di(c, "muto").agenti.eset as { giorni: number | null }).giorni, null);
  assert.equal(di(c, "senza").agenti.eset?.stato, "manca");
  assert.deepEqual(c.orfani.map((o) => o.nome), ["sconosciuto"]);
  assert.equal(conti(c.computer, "eset").manca, 1);
});

test("Chocolatey: riuscito c'è, risposto senza manca, non raggiunto non si sa; su Linux non si pretende", () => {
  const c = componi([h(1, "si"), h(2, "no"), h(3, "boh"), h(4, "mai"), h(5, "lin", { sistema: "Ubuntu 24.04", classificazione: "server" })],
    [s("choco", { hostId: 1 }), s("choco", { hostId: 2, esito: "assente" }), s("choco", { hostId: 3, esito: "non_letto", motivo: "WinRM non risponde" })], adesso);
  assert.deepEqual(["si", "no", "boh", "mai", "lin"].map((n) => di(c, n).agenti.choco?.stato), ["attivo", "manca", "ignoto", "ignoto", "non_atteso"]);
});

test("un agente di cui non arrivano dati non ha colonna, e non conta come mancanza", () => {
  const c = componi([h(1, "pc-a")], [s("wazuh", { hostId: 1 })], adesso);
  assert.deepEqual(c.letti, ["wazuh"]);
  assert.equal(di(c, "pc-a").mancanti, 0);
});

test("ESET su Linux si mostra se c'è e non si pretende se manca", () => {
  const lin = { sistema: "Debian 13", classificazione: "server" };
  const c = componi([h(1, "con", lin), h(2, "senza", lin)], [s("eset", { hostId: 1 })], adesso);
  assert.equal(di(c, "con").agenti.eset?.stato, "attivo");
  assert.equal(di(c, "senza").agenti.eset?.stato, "non_atteso");
});

test("un portatile fuori ufficio è visto dall'agente; cavo e wifi sono un computer solo", () => {
  const c = componi([h(1, "nb", { visto: "2026-10-01 08:00:00" }), h(2, "NB.rete.lan", { visto: "2026-09-01 08:00:00" })], [s("eset", { hostId: 1 })], adesso);
  assert.equal(c.computer.length, 1);
  assert.equal(c.computer[0].vistoDa, "ESET");
  assert.equal(nelPeriodo(c.computer, false, adesso).length, 1);
});

test("due nomi generici uguali restano due computer; una stampante senza agenti non entra", () => {
  const c = componi([h(1, "localhost"), h(2, "localhost"), h(3, "stampa", { classificazione: "stampante" })], [s("wazuh", { hostId: 1 })], adesso);
  assert.deepEqual(c.computer.map((x) => x.hostId).sort(), [1, 2]);
});

test("il filtro sull'agente prende chi non ce l'ha e chi ce l'ha fermo", () => {
  const c = componi([h(1, "ok"), h(2, "fermo"), h(3, "senza")], [s("wazuh", { hostId: 1 }), s("wazuh", { hostId: 2, visto: "2026-11-01T00:00:00Z" })], adesso);
  const r = filtra(c.computer, { tipo: "", os: "", manca: "wazuh", q: "", tutti: false });
  assert.deepEqual(r.map((x) => x.nome).sort(), ["fermo", "senza"]);
});

test("ordine per colonna: i numeri nei nomi contano, chi non ha il valore resta in fondo nei due versi", () => {
  const c = componi([h(1, "pc-10"), h(2, "pc-9"), h(3, "pc-1")], [s("wazuh", { hostId: 1 })], adesso).computer;
  const nomi = (ord: string, giu: boolean) => ordina(c, ord, giu, (x) => (x.nome === "pc-1" ? null : x.nome)).map((x) => x.nome);
  assert.deepEqual(nomi("nome", false), ["pc-1", "pc-9", "pc-10"]);
  assert.deepEqual(nomi("utente", false), ["pc-9", "pc-10", "pc-1"]);
  assert.deepEqual(nomi("utente", true), ["pc-10", "pc-9", "pc-1"]);
  assert.equal(nomi("wazuh", true)[0], "pc-10");
});

test("Active Directory: si vede chi è dentro, chi no e chi è fermo, ma non conta fra le parti mancanti", () => {
  const ad = (nome: string, visto: string, x: Partial<Segnale> = {}) => s("ad", { nome, visto, ...x });
  const c = componi([h(1, "pc-a"), h(2, "pc-b"), h(3, "pc-c"), h(4, "pc-d"), h(5, "nas", { classificazione: "storage", sistema: null }), h(6, "lin", { sistema: "Debian 13", classificazione: "server" })],
    [ad("PC-A.rete.lan", "2026-12-01T00:00:00Z"), ad("pc-b", "2026-10-01T00:00:00Z"), ad("pc-c", "2026-12-15T00:00:00Z", { disattivato: true }), ad("nas", "2026-12-15T00:00:00Z"), ad("pc-vecchio", "2025-01-01T00:00:00Z")], adesso);
  assert.deepEqual(["pc-a", "pc-b", "pc-c", "pc-d", "lin"].map((n) => statoTesto(di(c, n).agenti.ad, "ad")), ["nel dominio", "fermo da 76 giorni", "disattivato", "no", "non richiesto"]);
  assert.ok(c.computer.every((x) => x.mancanti === 0 && x.vistoDa === "rete"));
  assert.equal(c.computer.some((x) => x.nome === "nas"), false);
  assert.equal(c.orfani.length, 0);
});
