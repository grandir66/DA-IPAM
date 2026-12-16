import { test } from "node:test";
import assert from "node:assert/strict";
import { nomeSistema, notaSistema, sistemaDi, testoSistema, type SistemaHost } from "../sistema";

const h = (x: Partial<SistemaHost> = {}): SistemaHost => ({ info: null, attribuito: null, certezza: null, nomi: [], ...x });

test("lo stesso sistema si scrive in un modo solo", () => {
  for (const [da, a] of [
    ["Microsoft Windows 11 Pro 10.0.26200.8457 (x86_64)", "Windows 11 Pro"],
    ["Microsoft Windows Server 2022 Standard - 21H2/20348", "Windows Server 2022 Standard"],
    ["Debian GNU/Linux 13 (trixie) (x86_64)", "Debian 13"], ["Debian GNU/Linux 13", "Debian 13"],
    ["Ubuntu 24.04.4 LTS (Noble Numbat)", "Ubuntu 24.04.4 LTS"], ["macOS 26.5.1 (25F80)", "macOS 26.5.1"],
    ["Linux (Debian)", "Debian"], ["Linux/Unix/embedded", "Linux"],
    ["Hardware: AMD64 Family 15 Model 107", null], ["Windows 7 / Server 2008 R2", null],
  ] as const) assert.equal(nomeSistema(da), a, da);
});

test("un agente recente vince sulla scansione rimasta vecchia; fra due agenti vale chi dice la versione", () => {
  const r = sistemaDi([{ testo: "Ubuntu", recente: true }, { testo: "Ubuntu 24.04.4 LTS", recente: true }], [h({ info: "Windows Server 2022 Standard" })]);
  assert.equal(r.nome, "Ubuntu 24.04.4 LTS");
  assert.equal(r.famiglia, "linux");
});

test("ciò che IPAM ha accertato vince su un agente fermo e sulla scansione", () => {
  const r = sistemaDi([{ testo: "Microsoft Windows 10 Pro", recente: false }], [h({ info: "macOS 26.4.1 (arm64)", attribuito: "Windows 11 Pro", certezza: 95 })]);
  assert.equal(r.nome, "Windows 11 Pro");
});

test("la risposta di Samba non fa un Windows; il nome di fabbrica sì, e si dice che è dedotto", () => {
  const samba = "Windows 7 / Server 2008 R2";
  assert.equal(sistemaDi([], [h({ info: samba, attribuito: samba, certezza: 60, nomi: ["nas"] })]).famiglia, null);
  const mac = sistemaDi([], [h({ info: samba, nomi: ["MacBook-Pro"] })]);
  assert.deepEqual([mac.nome, mac.dedotto], ["macOS", true]);
  assert.equal(sistemaDi([], [h({ nomi: ["DESKTOP-AB12CD3"] })]).nome, "Windows");
  assert.equal(sistemaDi([], [h({ nomi: ["Macchina-uno"] })]).nome, null);
});

test("la deduzione di rete è segnata, e la distribuzione vale più del solo Linux", () => {
  const r = sistemaDi([], [h({ info: "Linux/Unix/embedded", attribuito: "Linux/Unix/embedded", certezza: 100 }), h({ info: "Linux (Debian)" })]);
  assert.deepEqual([r.nome, r.dedotto], ["Debian", true]);
  assert.equal(sistemaDi([], [h({ info: "FreeBSD" })]).nome, "FreeBSD");
});

test("a schermo: il sistema scelto al posto di quello della scansione, col segno se dedotto", () => {
  const os_info = "Windows Server 2022 Standard";
  assert.equal(testoSistema({ os_info }), os_info);
  assert.equal(testoSistema({ os_info, sistema: { nome: "Ubuntu 24.04.4 LTS", dedotto: false, fonte: "dall'agente" } }), "Ubuntu 24.04.4 LTS");
  assert.equal(testoSistema({ os_info: null, sistema: { nome: "Linux", dedotto: true, fonte: "dedotto dalla rete" } }), "≈ Linux");
  assert.equal(testoSistema({ os_info: "Windows 7 / Server 2008 R2", sistema: { nome: null, dedotto: false, fonte: null } }), null);
  assert.match(notaSistema({ os_info, sistema: { nome: "Ubuntu", dedotto: false, fonte: "dall'agente" } }), /dall'agente · la scansione ha scritto: Windows Server/);
});

test("un nome di fabbrica smentisce la scansione rimasta sulla macchina di prima", () => {
  const r = sistemaDi([], [h({ info: "macOS 26.4.1 (arm64)", nomi: ["DESKTOP-AB12CD3"] })]);
  assert.deepEqual([r.nome, r.dedotto], ["Windows", true]);
  assert.equal(sistemaDi([], [h({ info: "Windows 11 Pro", nomi: ["DESKTOP-AB12CD3"] })]).nome, "Windows 11 Pro");
});
