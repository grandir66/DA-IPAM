/**
 * «Attività dei computer» (Riccardo, 17/12/2026): gli eventi nella forma in cui li scrive Wazuh (barre raddoppiate,
 * virgolette con la barra), letta dall'indice vero.
 * Run: node --import tsx --test src/lib/siem/__tests__/sysmon.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoAttivita, daGuardare, leggiAttivita, leggiUltimi, modello } from "../sysmon";

const doc = (n: string, e: Record<string, string>) => ({ _id: "x", _source: { timestamp: "2026-12-17T00:00:00.000+0000", agent: { id: "999", name: "PC-PROVA" }, data: { win: { system: { eventID: n }, eventdata: e } } } });
const PS = "C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe";
const WORD = "C:\\\\Program Files\\\\Microsoft Office\\\\root\\\\Office16\\\\WINWORD.EXE";

test("un programma: barre e virgolette tornano normali, e un documento che apre PowerShell è da guardare", () => {
  const a = leggiAttivita(doc("1", { image: PS, commandLine: '\\"powershell.exe\\" -File a.ps1', parentImage: WORD, user: "UFFICIO\\\\prova" }))!;
  assert.deepEqual([a.tipo, a.programma, a.cosa, a.avviatoDa, a.utente], ["programmi", "powershell.exe", '"powershell.exe" -File a.ps1', "WINWORD.EXE", "UFFICIO\\prova"]);
  assert.match(a.daGuardare!, /documento/);
});

test("connessione, nome cercato e avvio automatico", () => {
  assert.equal(leggiAttivita(doc("3", { image: PS, destinationIp: "192.0.2.80", destinationPort: "443" }))!.cosa, "192.0.2.80:443");
  assert.equal(leggiAttivita(doc("22", { image: PS, queryName: "esempio.invalid" }))!.cosa, "esempio.invalid");
  assert.equal(leggiAttivita(doc("13", { image: PS, targetObject: "HKU\\\\Run\\\\Prova", details: "C:\\\\a.exe" }))!.cosa, "HKU\\Run\\Prova → C:\\a.exe");
  assert.equal(leggiAttivita(doc("5", {})), null, "un evento che non mostriamo");
});

test("da guardare: i comandi sospetti sì, quelli di tutti i giorni no", () => {
  const p = (cosa: string) => daGuardare({ tipo: "programmi", percorso: "C:\\x.exe", cosa, padre: "C:\\Windows\\explorer.exe" });
  for (const c of ["powershell.exe -w hidden -enc SQBFAFgAIAAo", "vssadmin delete shadows /all", "certutil -urlcache -f http://a b", "bcdedit /set {default} recoveryenabled No"]) assert.ok(p(c), c);
  for (const c of ["notepad.exe", "powershell.exe -ExecutionPolicy Bypass -File C:\\a.ps1", "powershell.exe -NoProfile -EncodingX", "cmd /c dir", "vssadmin list shadows"]) assert.equal(p(c), null, c);
});

test("la domanda: conta tutti i tipi, mostra quello scelto, i jolly di chi cerca non contano", () => {
  const c = corpoAttivita({ dalle: "2026-12-16T00:00:00Z", tipo: "nomi", agenti: ["001"], cerca: "a*\\b", pagina: 1e9 }) as { from: number; post_filter: unknown; query: { bool: { filter: unknown[] } } };
  assert.deepEqual(c.post_filter, { terms: { "data.win.system.eventID": ["22"] } });
  assert.equal(c.from, 9900);
  assert.equal(c.query.bool.filter.length, 3);
  assert.equal(modello("a*\\b"), "*a*b*");
  assert.deepEqual(leggiUltimi({ aggregations: { agenti: { buckets: [{ key: "001", ultimo: { value: 0 } }, { key: "002", ultimo: { value: 1e12 }, ieri: { doc_count: 3 } }] } } }), [{ agente: "002", ultimo: "2001-09-09T01:46:40.000Z", in24h: 3 }]);
});
