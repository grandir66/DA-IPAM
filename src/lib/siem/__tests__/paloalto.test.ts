/**
 * Palo Alto nel SIEM (10/12/2026): sul primo cliente con Panorama 785 eventi su 785 dicevano solo «Palo Alto SYSTEM:
 * critical event.», stavano in «Altri firewall» e non si aprivano. Le righe dei documenti hanno la forma del decoder
 * di serie (`data.type`, `data.description`, `data.module`…), con nomi generici.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { areaPerId } from "../aree";
import { FAMIGLIE_PALOALTO } from "../paloalto";
import { dettaglioEvento, eventoDaDocumento } from "../indexer";

describe("Palo Alto nel SIEM", () => {
  it("ogni famiglia è una voce del Firewall con la sua tessera, e Palo Alto esce da «Altri firewall»", () => {
    const fw = areaPerId("firewall")!;
    for (const f of FAMIGLIE_PALOALTO) {
      const v = fw.voci.find((x) => x.id === f.id);
      assert.ok(v?.tessera && v.tessera.marca === "Palo Alto" && v.filtro, f.id);
    }
    const altri = fw.voci.find((v) => v.id === "altri")!;
    assert.ok(!altri.gruppi.includes("paloalto") && altri.escludi?.includes("paloalto"));
    assert.match(JSON.stringify(fw.importanti?.filtro), /THREAT/);
  });

  it("l'evento mostra il testo del firewall, non solo la descrizione della regola", () => {
    const sys = eventoDaDocumento({ rule: { level: 11, description: "Palo Alto SYSTEM: critical event." }, data: { type: "SYSTEM", module: "general", event_id: "edl-unavailable", description: "\"EDL lista-esempio: Unable to fetch\"", device_name: "fw-01" } }, "abc");
    assert.equal(sys.messaggio, "edl-unavailable: EDL lista-esempio: Unable to fetch");
    assert.equal(sys.oggetto, "fw-01");
    assert.equal(sys.id, "abc");
    const cfg = eventoDaDocumento({ rule: { description: "Palo Alto CONFIG" }, data: { type: "CONFIG", command: "commit", configuration_path: "device-group dg-1", result: "Succeeded", admin: "admin-esempio" } });
    assert.equal(cfg.messaggio, "commit device-group dg-1 → Succeeded");
    assert.equal(cfg.utente, "admin-esempio");
    assert.equal(eventoDaDocumento({ rule: { description: "UniFi" } }).messaggio, null);
  });

  it("il dettaglio mette in piano i campi di data e porta il testo ricevuto", () => {
    const d = dettaglioEvento({ full_log: "1,2026/12/10 01:08:00,0001,SYSTEM,general", decoder: { name: "paloalto" }, rule: { groups: ["paloalto"] }, data: { type: "SYSTEM", vuoto: "", lista: ["a", "b"], sotto: { x: 1 } } });
    assert.equal(d.testo, "1,2026/12/10 01:08:00,0001,SYSTEM,general");
    assert.deepEqual(d.campi, [["type", "SYSTEM"], ["lista", "a, b"], ["sotto.x", "1"]]);
    assert.equal(d.decoder, "paloalto");
  });
});
