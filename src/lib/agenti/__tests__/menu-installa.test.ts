import { test } from "node:test";
import assert from "node:assert/strict";
import { vocePer } from "../menu-installa";

const tutto = { winrm: true, ssh: true };

test("Windows: WinRM solo con accesso verificato", () => {
  const v = vocePer("wazuh", "windows", 7, tutto);
  assert.deepEqual(v, { si: true, via: "winrm", url: "/api/patch/install-wazuh", corpo: { hostId: 7 }, coda: undefined });
  const chiede = vocePer("wazuh", "windows", 7, { winrm: false, ssh: true });
  assert.ok(chiede.si && chiede.serveAccesso === "windows");
  assert.equal(vocePer("sysmon", "windows", 7, { winrm: false, ssh: true }).si, false);
});

test("Sysmon passa dalla coda con l'elenco", () => {
  const v = vocePer("sysmon", "windows", 7, tutto);
  assert.ok(v.si && v.coda && JSON.stringify(v.corpo) === '{"hostIds":[7]}');
});

test("Linux e macOS: SSH, e Sysmon o Chocolatey no", () => {
  const v = vocePer("glpi", "macos", 3, tutto);
  assert.ok(v.si && v.via === "ssh" && (v.corpo as { platform: string }).platform === "macos");
  assert.equal(vocePer("choco", "linux", 3, tutto).si, false);
  const l = vocePer("wazuh", "linux", 3, { winrm: true, ssh: false });
  assert.ok(l.si && l.serveAccesso === "ssh");
});

test("ESET, AD e sistema ignoto non si installano da qui", () => {
  for (const a of ["eset", "ad"] as const) assert.equal(vocePer(a, "windows", 1, tutto).si, false);
  assert.equal(vocePer("wazuh", null, 1, tutto).si, false);
});
