// Testata della Mappa: fra gli isolati contano solo gli apparati di rete (Riccardo, 01/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { reteNellaMappa } from "../testata-mappa";
import type { MapNode } from "../model-types";

const nodo = (id: string, type: string, extra: Partial<MapNode> = {}): MapNode =>
  ({ id, kind: "device", refId: 1, name: id, type, mgmtIp: null, fusedHostIds: [], addresses: [], aliases: [], siteId: null, rackId: null, ...extra }) as MapNode;

test("PC, server e NAS isolati non entrano nel conto; switch e access point sì", () => {
  const nodes = [nodo("a", "router"), nodo("b", "switch"), nodo("c", "access_point"), nodo("d", "workstation"), nodo("e", "server"), nodo("f", "nas")];
  assert.deepEqual(reteNellaMappa({ nodes, isolated: ["b", "d", "e", "f"] }), { totale: 3, isolati: 1 });
});

test("un oggetto «da sistemare» o nascosto non è un apparato di rete collegabile", () => {
  const nodes = [nodo("a", "switch"), nodo("b", "switch"), nodo("c", "switch", { hidden: true } as Partial<MapNode>)];
  assert.deepEqual(reteNellaMappa({ nodes, isolated: ["b", "c"], classiMappa: { b: "da_sistemare" } }), { totale: 1, isolati: 0 });
});
