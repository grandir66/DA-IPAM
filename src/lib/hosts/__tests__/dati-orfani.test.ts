import { test } from "node:test";
import assert from "node:assert/strict";
import { trovaOrfani } from "../dati-orfani";
import type { RigaComputer } from "@/lib/agenti/aggancio";

const r = (id: number, nome: string | null, seriale: string | null, oggetto: string[] = []): RigaComputer => ({ id, mac: null, seriale, nomi: [nome], oggetto });

test("seriale di un agente su un altro PC con un altro nome: orfano", () => {
  const o = trovaOrfani([r(1, "SRV-LINUX", "ABC12345"), r(2, "PC-ANNA", "ABC12345")], [{ host: 2, seriale: "ABC12345", sistema: "Windows 11" }]);
  assert.deepEqual(o.map((x) => [x.host, x.padrone]), [[1, 2]]);
});

test("stesso computer, stesso nome o host senza nome: non si tocca", () => {
  const agenti = [{ host: 2, seriale: "ABC12345", sistema: null }];
  assert.equal(trovaOrfani([r(1, "PC-ANNA", "ABC12345"), r(2, "PC-ANNA", "ABC12345")], agenti).length, 0);
  assert.equal(trovaOrfani([r(1, "ROUTER", "ABC12345", ["g:7"]), r(2, "PC-ANNA", "ABC12345", ["g:7"])], agenti).length, 0);
  assert.equal(trovaOrfani([r(1, null, "ABC12345"), r(2, "PC-ANNA", "ABC12345")], agenti).length, 0);
});
