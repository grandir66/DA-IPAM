// Prove contro l'artefatto REALE e committato `data/catalogo-porte.json.gz` (come kb.test.ts).
// I modelli e i nomi delle porte sono quelli letti il 30/11/2026 sull'IPAM 192.168.4.8,
// tenant 70791: marca, modello, part number e sysdescr come stanno in `network_devices`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { catalogoDisponibile, fonteCatalogo, trovaModello } from "../catalogo";
import { disponiPannello, numeroLetto, type PortaLetta } from "../disponi";
import { famigliaPorta, normalizza, velocitaNominaleMbps, wattPoe } from "../tipi";

const porte = (nomi: string[]): PortaLetta[] => nomi.map((port_name, i) => ({ port_index: i + 1, port_name }));
const serie = (n: number, f: (i: number) => string): string[] => Array.from({ length: n }, (_, i) => f(i + 1));

describe("catalogo delle porte", () => {
  it("l'artefatto c'è e dichiara la sua fonte", () => {
    assert.equal(catalogoDisponibile(), true);
    const f = fonteCatalogo();
    assert.equal(f?.licenza, "CC0-1.0");
    assert.match(f?.commit ?? "", /^[0-9a-f]{40}$/);
    assert.ok((f?.modelli ?? 0) > 3000);
  });

  it("funzioni sui tipi", () => {
    assert.equal(famigliaPorta("1000base-t"), "rame");
    assert.equal(famigliaPorta("10gbase-x-sfpp"), "sfp");
    assert.equal(famigliaPorta("iec-60320-c14"), "altro");
    assert.equal(velocitaNominaleMbps("2.5gbase-t"), 2500);
    assert.equal(wattPoe("type2-ieee802.3at"), 30);
    assert.equal(normalizza("CCR2004-1G-12S+2XS"), "CCR20041G12SPLUS2XS");
  });

  describe("trovaModello sui modelli misurati", () => {
    const casi: Array<[string, Parameters<typeof trovaModello>[0], string | null, string | null]> = [
      ["MikroTik, modello esatto", { vendor: "mikrotik", model: "CCR2004-1G-12S+2XS", part_number: "CCR2004-1G-12S+2XS" }, "CCR2004-1G-12S+2XS", "part_number"],
      ["UniFi, sigla dentro una descrizione", { vendor: "ubiquiti", model: "UBNT US48PRO - 48 GE POE + 4 XE", part_number: "UBNT-US48PRO-POE" }, "USW-PRO-48-POE", "sigla"],
      ["UniFi, sigla sola", { vendor: "ubiquiti", model: "USPM48P" }, "USW-Pro-Max-48-PoE", "sigla"],
      ["UniFi, sigla sola (Flex)", { vendor: "ubiquiti", model: "USF5P" }, "USW-Flex", "sigla"],
      ["UniFi, sigla sola (8 porte)", { vendor: "ubiquiti", model: "US8" }, "US-8", "part_number"],
      ["UniFi, sigla sola (Enterprise 8)", { vendor: "ubiquiti", model: "US68P", sysdescr: "USW-Enterprise-8-PoE, 7.6.11.17272" }, "USW-Enterprise-8-PoE", "sigla"],
      ["UniFi, sigla sola (16 XG)", { vendor: "ubiquiti", model: "USXG", part_number: "UBNT-ES16XG" }, "US-16-XG", "sigla"],
      ["UniFi, nome solo in sysdescr", { vendor: "ubiquiti", model: "UBNT USXGAGG - 32 XE", part_number: "UBNT-USXGAGG", sysdescr: "USW-Pro-Aggregation, 7.1.26.15869, Linux 4.4.153" }, "USW-Pro-Aggregation", "sysdescr"],
      ["QNAP non in catalogo", { vendor: "qnap", model: "QNAP Turbo NAS QGD-1602P", part_number: "QGD-1602P" }, null, null],
      ["PC Windows", { vendor: "windows", model: "HP EliteDesk 800 G5 Desktop Mini", part_number: "8594" }, null, null],
      ["VM", { vendor: "linux", model: "Standard PC (i440FX + PIIX, 1996)" }, null, null],
      ["niente", {}, null, null],
    ];
    for (const [nome, dati, atteso, via] of casi) {
      it(nome, () => {
        const r = trovaModello(dati);
        if (atteso === null) return assert.equal(r, null);
        assert.ok(r, "atteso un modello");
        assert.equal(normalizza(r.modello.partNumber ?? r.modello.modello), normalizza(atteso));
        if (via) assert.equal(r.via, via);
      });
    }
  });

  describe("disponiPannello", () => {
    it("USW-Pro-48-PoE coi nomi «Slot: 0 Port: N …»: 48 rame + 4 SFP+, fasce PoE+ 1-40 e PoE++ 41-48", () => {
      const m = trovaModello({ vendor: "ubiquiti", model: "UBNT US48PRO - 48 GE POE + 4 XE" })!.modello;
      const lette = porte([
        ...serie(48, (i) => `Slot: 0 Port: ${i} Gigabit - Level`),
        ...serie(4, (i) => `Slot: 0 Port: ${48 + i} 10G - Level`),
        ...serie(6, (i) => `Link Aggregate ${i}`),
        "CPU Interface for Slot: 5 Port: 1",
      ]);
      const p = disponiPannello(lette, m);
      assert.equal(p.approssimativa, false);
      assert.equal(p.riepilogo, "48 rame + 4 SFP+");
      assert.equal(p.nonLette, 0);
      assert.equal(p.fuoriPannello, 7);
      assert.deepEqual(p.gruppi.map((g) => [g.famiglia, g.etichetta, g.caselle.length]), [["rame", null, 48], ["sfp", "SFP+ 10G", 4]]);
      assert.equal(p.gruppi[0].caselle[16].porta?.port_name, "Slot: 0 Port: 17 Gigabit - Level");
      assert.equal(p.gruppi[1].caselle[0].numero, 49);
      assert.equal(p.gruppi[1].caselle[0].porta?.port_name, "Slot: 0 Port: 49 10G - Level");
      assert.deepEqual(p.fascePoe, [{ da: 0, a: 39, nome: "PoE+", watt: 30 }, { da: 40, a: 47, nome: "PoE++", watt: 60 }]);
    });

    it("una porta che lo switch non riporta resta sul pannello come non letta", () => {
      const m = trovaModello({ vendor: "ubiquiti", model: "USPM48P" })!.modello;
      const dati = m.porte.filter((c) => !c.gestione).length;
      const lette = porte(serie(dati, (i) => `Port ${i}`).filter((n) => n !== "Port 35" && n !== "Port 36"));
      const p = disponiPannello(lette, m);
      assert.equal(p.approssimativa, false);
      assert.equal(p.nonLette, 2);
      const tutte = p.gruppi.flatMap((g) => g.caselle);
      assert.equal(tutte.find((c) => c.numero === 35)?.porta, null);
      assert.equal(tutte.find((c) => c.numero === 34)?.porta?.port_name, "Port 34");
    });

    it("numerazione che riparte per famiglia («TenGigabitEthernet1») e interfacce logiche fuori", () => {
      const m = trovaModello({ vendor: "ubiquiti", model: "US68P" })!.modello;
      const rame = m.porte.filter((c) => famigliaPorta(c.tipo) === "rame").length;
      const sfp = m.porte.filter((c) => famigliaPorta(c.tipo) === "sfp").length;
      const lette = porte([
        ...serie(rame, (i) => `TwoPointFiveGigabitEthernet${i}`),
        ...serie(sfp, (i) => `TenGigabitEthernet${i}`),
        ...serie(8, (i) => `Port-Channel${i}`),
        "tunnel1", "loopback1", "User Defined Port 1", "Logical-int 1", "1", "2", "40",
      ]);
      const p = disponiPannello(lette, m);
      assert.equal(p.approssimativa, false);
      assert.equal(p.nonLette, 0);
      assert.equal(p.fuoriPannello, 15);
      assert.equal(p.gruppi.find((g) => g.famiglia === "sfp")?.caselle[0].porta?.port_name, "TenGigabitEthernet1");
      assert.equal(p.gruppi.find((g) => g.famiglia === "rame")?.caselle[1].porta?.port_name, "TwoPointFiveGigabitEthernet2");
    });

    it("MikroTik: i nomi combaciano col catalogo, VLAN e bridge restano fuori", () => {
      const m = trovaModello({ vendor: "mikrotik", model: "CCR2004-1G-12S+2XS" })!.modello;
      const lette = porte(["ether1", ...serie(12, (i) => `sfp-sfpplus${i}`), "sfp28-1", "sfp28-2", "BR_IN", "VL_15", "VL_40_MNGM", "bond1"]);
      const p = disponiPannello(lette, m);
      assert.equal(p.approssimativa, false);
      assert.equal(p.nonLette, 0);
      assert.equal(p.fuoriPannello, 4);
    });

    it("senza modello: disposizione generica, marcata approssimativa", () => {
      const lette = porte([...serie(16, (i) => `Port ${i}`), "SFP+ 1", "SFP+ 2", "Port-Channel1"]);
      const p = disponiPannello(lette, null);
      assert.equal(p.approssimativa, true);
      assert.equal(p.riepilogo, "16 rame + 2 SFP");
      assert.equal(p.fuoriPannello, 1);
      assert.deepEqual(p.fascePoe, []);
    });

    it("modello sbagliato (quasi niente combacia): si torna alla disposizione generica", () => {
      const m = trovaModello({ vendor: "ubiquiti", model: "USPM48P" })!.modello;
      const p = disponiPannello(porte(["uplink-a", "uplink-b", "lan-ufficio", "lan-magazzino"]), m);
      assert.equal(p.approssimativa, true);
    });

    it("numeroLetto", () => {
      assert.equal(numeroLetto("Slot: 0 Port: 49 10G - Level"), 49);
      assert.equal(numeroLetto("gi1/0/5"), 5);
      assert.equal(numeroLetto("uplink"), null);
    });
  });
});
