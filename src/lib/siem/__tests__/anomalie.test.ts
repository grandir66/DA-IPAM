import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { corpoAnomalie, finestre, leggiAnomalie, mediana, valuta } from "../anomalie";

const ORA = new Date("2026-12-06T17:00:00.000Z");

describe("anomalie del SIEM", () => {
  it("15 finestre di 24 ore chiuse alla stessa ora, la 0 sono le ultime 24 ore", () => {
    const f = finestre(ORA);
    assert.equal(f.length, 15);
    assert.deepEqual(f[0], { key: "0", from: "2026-12-05T17:00:00.000Z", to: "2026-12-06T17:00:00.000Z" });
    assert.equal(f[14].from, "2026-11-21T17:00:00.000Z");
    const c = corpoAnomalie(ORA) as { query: { bool: { filter: Array<{ range: { timestamp: { gte: string } } }> } } };
    assert.equal(c.query.bool.filter[0].range.timestamp.gte, "2026-11-21T17:00:00.000Z");
  });

  it("anomala solo se è il triplo del solito E cresce di almeno il minimo", () => {
    assert.equal(mediana([600, 500, 9226, 700]), 650);
    assert.equal(valuta(9226, 650, 100), true);
    assert.equal(valuta(1500, 650, 100), false); // più del doppio, non il triplo
    assert.equal(valuta(3, 1, 10), false); // triplo ma tre eventi
    assert.equal(valuta(40, 0, 20), true); // mai visto prima, e tanti
  });

  it("legge finestre, agenti e sorgenti nuove (una sorgente vecchia non è nuova)", () => {
    const fin = Array.from({ length: 15 }, (_, i) => ({ key: String(i), doc_count: i === 0 ? 9226 : 600 }));
    const ieri = ORA.getTime() - 3_600_000;
    const r = leggiAnomalie({
      aggregations: {
        "logon-falliti": { finestre: { buckets: fin }, dove: { agenti: { buckets: [{ key: "DA-DC01", doc_count: 9000 }] } } },
        sorgenti: {
          "ip|data.win.eventdata.ipAddress": { buckets: [
            { key: "10.9.9.9", doc_count: 50, primo: { value: ieri }, agenti: { buckets: [{ key: "DA-DC01", doc_count: 50 }] } },
            { key: "192.168.4.4", doc_count: 5000, primo: { value: ORA.getTime() - 10 * 86_400_000 }, agenti: { buckets: [] } },
          ] },
          "account|data.dstuser": { buckets: [{ key: "Mario", doc_count: 7, primo: { value: ieri }, agenti: { buckets: [] } }] },
          "account|data.win.eventdata.targetUserName": { buckets: [{ key: "mario", doc_count: 9, primo: { value: ieri }, agenti: { buckets: [] } }] },
        },
      },
    }, ORA);
    const m = r.misure.find((x) => x.id === "logon-falliti")!;
    assert.equal(m.ora, 9226);
    assert.equal(m.solito, 600);
    assert.equal(m.giorni.length, 15);
    assert.equal(m.giorni[14], 9226);
    assert.equal(m.anomala, true);
    assert.equal(m.volte, 15.4);
    assert.deepEqual(m.dove, [{ nome: "DA-DC01", n: 9000 }]);
    assert.deepEqual(r.sorgentiNuove.map((s) => `${s.tipo}:${s.valore}:${s.eventi}`), ["ip:10.9.9.9:50", "account:Mario:9"]);
    const vuota = r.misure.find((x) => x.id === "netbird")!;
    assert.equal(vuota.ora, 0);
    assert.equal(vuota.anomala, false);
  });
});
