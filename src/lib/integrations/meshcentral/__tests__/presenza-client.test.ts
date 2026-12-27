// Revisione di fine anno 2026, IPAM-37: in Discovery dal 1001° host in poi l'agente risultava assente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leggiPresenzaMesh } from "@/lib/integrations/meshcentral/presenza-client";
import { parseHostIdsCapped } from "@/app/api/integrations/meshcentral/host-status/route";

const conAgente = (cadeAl?: number) => {
  const blocchi: number[] = [];
  const chiedi = async (_: string, init: RequestInit) => {
    const ids = parseHostIdsCapped((JSON.parse(String(init.body)) as { host_ids: unknown }).host_ids); // il tetto vero della rotta
    blocchi.push(ids.length);
    if (blocchi.length === cadeAl) return new Response("no", { status: 500 });
    return Response.json({ statuses: Object.fromEntries(ids.map((id) => [id, { mesh: { present: true } }])), senzaAgente: true });
  };
  return { blocchi, chiedi };
};
const ids = Array.from({ length: 2300 }, (_, i) => i + 1);

test("tutti gli host della vista, a blocchi di 1000", async () => {
  const { blocchi, chiedi } = conAgente();
  const { mappa, senzaAgente } = await leggiPresenzaMesh(ids, chiedi);
  assert.deepEqual(blocchi, [1000, 1000, 300]);
  assert.equal([...mappa.values()].filter((m) => m?.present).length, 2300);
  assert.equal(senzaAgente, true);
});

test("un blocco che non risponde solleva: niente «senza agente» inventati", async () => {
  await assert.rejects(leggiPresenzaMesh(ids, conAgente(2).chiedi), /HTTP 500/);
});
