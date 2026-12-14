/** «Falle del momento» (13/12/2026): dai servizi già visti alle falle che li riguardano, e l'ordine dell'elenco. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { eWindows2012, falleDelServizio, serverEsposti, type ServizioVisto } from "../falle-del-momento";

const s = (host_id: number, porta: number, http: object | null, prodotto: string | null = null): ServizioVisto => ({ host_id, porta, prodotto, versione: null, banner: null, http_json: http ? JSON.stringify(http) : null, ultimo_visto: "2026-12-13 10:00:00" });

test("IIS porta NemesIIS e le altre di IIS; OWA solo se si vede; PHP e Tomcat le loro", () => {
  assert.deepEqual(falleDelServizio(s(1, 80, { server: "Microsoft-IIS/10.0" }))?.falle, ["nemesiis", "iis2bleed", "iis-percorso"]);
  assert.ok(falleDelServizio(s(1, 443, { server: "Microsoft-IIS/10.0", headers: { "X-OWA-Version": "15.2" } }))?.falle.includes("owa"));
  assert.deepEqual(falleDelServizio(s(2, 80, { headers: { "X-Powered-By": "PHP/8.1.2" } }))?.falle, ["php2shell"]);
  assert.deepEqual(falleDelServizio(s(3, 8080, { server: "Apache-Coyote/1.1" }))?.falle, ["java4shell"]);
  assert.equal(falleDelServizio(s(4, 80, { server: "nginx" })), null);
});

test("un server per riga; i Windows 2012 in cima, anche senza servizio web, e sempre «senza patch»", () => {
  assert.equal(eWindows2012("Windows Server 2012 R2 Standard"), true);
  assert.equal(eWindows2012("Windows Server 2019"), false);
  const righe = serverEsposti(
    [s(1, 80, { server: "Microsoft-IIS/10.0" }), s(1, 443, { server: "Microsoft-IIS/10.0" }), s(2, 80, { headers: { "X-Powered-By": "PHP/8.1" } })],
    [{ id: 1, ip: "192.0.2.1", nome: "WEB", os_info: "Windows Server 2019" }, { id: 2, ip: "192.0.2.2", nome: "APP", os_info: "Ubuntu" }, { id: 3, ip: "192.0.2.3", nome: "OLD", os_info: "Windows Server 2012 R2" }],
  );
  assert.deepEqual(righe.map((r) => r.nome), ["OLD", "WEB", "APP"]);
  assert.equal(righe[0].stato, "senza_patch");
  assert.equal(righe[1].espone.length, 2);
  assert.equal(righe[1].stato, "da_verificare");
});

test("un Debian letto dall'interno non diventa Windows 2012 per l'impronta vecchia (14/12/2026)", async () => {
  const { sistemaDi, serverEsposti } = await import("../falle-del-momento");
  const h = { id: 1, ip: "10.0.0.3", nome: "srv", os_info: "Windows Server 2012 R2 Standard", attr_os_name: "Debian GNU/Linux 12 (bookworm)", attr_confidence_os: 100 };
  assert.equal(sistemaDi(h), "Debian GNU/Linux 12 (bookworm)");
  assert.equal(serverEsposti([], [h]).length, 0);
});
