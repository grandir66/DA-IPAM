/**
 * Findings a gruppi: gli stessi rilievi letti per software, per host e per rete.
 * Run: node --import tsx --test src/lib/rilievi/__tests__/gruppi.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { indicatori, nomeSoftware, raggruppa, versioneSoftware } from "../gruppi";
import type { OspiteRilievo, RilievoUnito } from "../tipi";

function r(p: Partial<RilievoUnito> & { id: string }): RilievoUnito {
  return {
    fonte: "wazuh", gravita: "High", titolo: p.id, prova: "", rimedio: "", ip: null, host_id: null,
    network_id: null, network_name: null, visto: null, cve_key: p.id, host_count: 1, chiaveTriage: p.id, ...p,
  };
}
const h = (id: number, rete: number): OspiteRilievo => ({ host_id: id, ip: `10.0.${rete}.${id}`, nome: `pc${id}`, network_id: rete, network_name: `lan${rete}` });

test("nomeSoftware toglie le versioni in coda e solo quelle", () => {
  assert.equal(nomeSoftware("Google Chrome 120.0.6099.71"), "Google Chrome");
  assert.equal(nomeSoftware("openssl 3.0.2-0ubuntu1.15"), "openssl");
  assert.equal(nomeSoftware("Microsoft Edge"), "Microsoft Edge");
  assert.equal(nomeSoftware("7-Zip 23.01"), "7-Zip");
  assert.equal(nomeSoftware("Mozilla Firefox 67.0.2 (x64 it)"), "Mozilla Firefox");
  assert.equal(nomeSoftware("Microsoft Windows Server 2019 Standard 10.0.17763.8880 10.0.17763.8880"), "Microsoft Windows Server 2019 Standard");
  assert.equal(nomeSoftware("Windows Server 2019"), "Windows Server 2019");
  assert.equal(nomeSoftware("linux-image-6.8.0-147-generic 6.8.0-147.153"), "Kernel Linux");
  assert.equal(nomeSoftware("linux-image-cloud-amd64"), "Kernel Linux");
  assert.equal(nomeSoftware("libavutil56 7:4.4.2-0ubuntu0.22.04.1"), "libavutil56");
  assert.equal(nomeSoftware("zlib1g 1:1.3.dfsg+really1.3.1-1+b1"), "zlib1g");
  assert.equal(nomeSoftware("Microsoft Windows Desktop Runtime - 8.0.20 (x64)"), "Microsoft Windows Desktop Runtime");
  assert.equal(nomeSoftware("  "), null);
  assert.equal(nomeSoftware(null), null);
});

test("per software: un software = un gruppo, host distinti, stato per rilievo", () => {
  const g = raggruppa(
    [
      r({ id: "CVE-1", pacchetto: "Google Chrome 120.0", gravita: "Critical", ospiti: [h(1, 5), h(2, 5)] }),
      r({ id: "CVE-2", pacchetto: "google chrome 119.9", ospiti: [h(2, 5), h(3, 4)], triage: { stato: "in_corso", nota: "", aggiornato_il: "", aggiornato_da: null } }),
      r({ id: "CVE-3", pacchetto: "openssl 3.0.2", gravita: "Medium" }),
    ],
    "software",
  );
  const chrome = g.find((x) => x.chiave === "sw:google chrome");
  assert.ok(chrome);
  assert.equal(chrome.rilievi, 2);
  assert.equal(chrome.host, 3);
  assert.deepEqual(chrome.gravita, { Critical: 1, High: 1, Medium: 0, Low: 0 });
  assert.deepEqual(chrome.chiaviDaFare, ["CVE-1"]);
  assert.equal(chrome.triage.in_corso, 1);
  assert.equal(chrome.anteprima[0], "CVE-1");
});

test("per software: sfruttati attivamente in cima, contenitori in fondo, i nomi di test non sono software", () => {
  const g = raggruppa(
    [
      r({ id: "trunk:1", fonte: "trunk", cve_key: null }),
      r({ id: "nvt:9", fonte: "edge", pacchetto: null }),
      r({ id: "CVE-T", pacchetto: "Apache Tomcat RCE Vulnerability (Mar 2025) - Windows" }),
      r({ id: "CVE-D", pacchetto: "Debian: Security Advisory" }),
      r({ id: "CVE-A", pacchetto: "grande 1.0", gravita: "Critical", host_count: 50 }),
      r({ id: "CVE-B", pacchetto: "piccolo 1.0", gravita: "Low", exploit: { kev: true, edb: false } }),
    ],
    "software",
  );
  assert.deepEqual(g.map((x) => x.chiave), ["sw:piccolo", "sw:grande", "edge", "senza"]);
  assert.equal(g[2].rilievi, 3);
  assert.equal(g[1].host, 50);
});

test("per host e per rete: una CVE entra nel gruppo di ognuno dei suoi host e delle loro reti", () => {
  const righe = [
    r({ id: "CVE-1", gravita: "Critical", ospiti: [h(1, 5), h(2, 4)] }),
    r({ id: "CVE-2", ospiti: [h(1, 5)] }),
    r({ id: "giro:x", fonte: "giro", cve_key: null, host_id: 2, ip: "10.0.4.2", network_id: 4, network_name: "lan4" }),
  ];
  const perHost = raggruppa(righe, "host");
  assert.deepEqual(perHost.map((x) => [x.chiave, x.rilievi]), [["host:1", 2], ["host:2", 2]]);
  assert.equal(perHost[0].nome, "pc1");
  assert.deepEqual(perHost[0].filtro, { ospite: 1 });
  const perRete = raggruppa(righe, "rete");
  const lan5 = perRete.find((x) => x.chiave === "rete:5");
  assert.ok(lan5);
  assert.equal(lan5.rilievi, 2);
  assert.equal(lan5.host, 1);
  assert.deepEqual(lan5.filtro, { rete: 5 });
});

test("indicatori: sfruttate, aggiornamenti che chiudono metà dei critici, host più esposto", () => {
  const i = indicatori([
    r({ id: "CVE-1", pacchetto: "a 1.0", gravita: "Critical", ospiti: [h(1, 5)], exploit: { kev: true, edb: false } }),
    r({ id: "CVE-2", pacchetto: "a 1.0", gravita: "Critical", ospiti: [h(1, 5)] }),
    r({ id: "CVE-3", pacchetto: "a 1.0", gravita: "Critical", ospiti: [h(1, 5)] }),
    r({ id: "CVE-4", pacchetto: "b 1.0", gravita: "Critical", ospiti: [h(2, 5)] }),
  ]);
  assert.equal(i.kev, 1);
  assert.equal(i.kevHost, 1);
  assert.equal(i.criticiConSoftware, 4);
  assert.equal(i.aggiornamentiPerMeta, 1);
  assert.deepEqual(i.hostPiuEsposto, { nome: "pc1", critici: 3, ospite: 1 });
});

test("barrePerRete: una tacca per host toccato, e solo l'host scelto se l'elenco è filtrato su di lui", async () => {
  const { barrePerRete } = await import("../gruppi");
  const righe = [
    r({ id: "CVE-1", gravita: "Critical", ospiti: [h(1, 5), h(2, 5), h(3, 4)] }),
    r({ id: "CVE-2", gravita: "Medium", ospiti: [h(1, 5)] }),
  ];
  assert.deepEqual(barrePerRete(righe).map((b) => [b.network_id, b.critical, b.medium, b.total]), [[5, 2, 1, 3], [4, 1, 0, 1]]);
  assert.deepEqual(barrePerRete(righe, 3).map((b) => [b.network_id, b.total]), [[4, 1]]);
});

// Riccardo, 02/12/2026: «a parte quelle che hanno degli exploit noti… le altre verranno condensate».
test("un prodotto in più versioni è una riga: da guardare solo sfruttate e con exploit, il resto è un numero", () => {
  const righe = [
    r({ id: "CVE-1", pacchetto: "Google Chrome 122.0.6261.95", gravita: "Critical", exploit: { kev: true, edb: false }, ospiti: [h(1, 1)] }),
    r({ id: "CVE-2", pacchetto: "Google Chrome 150.0.7871.125", gravita: "High", exploit: { kev: false, edb: true }, ospiti: [h(2, 1)] }),
    r({ id: "CVE-3", pacchetto: "Google Chrome 122.0.6261.95", gravita: "Critical", ospiti: [h(1, 1)] }),
    r({ id: "CVE-4", pacchetto: "Google Chrome 154.0.8037.98", gravita: "Medium", ospiti: [h(3, 1)] }),
  ];
  const [chrome, ...altri] = raggruppa(righe, "software");
  assert.equal(altri.length, 0);
  assert.equal(chrome.rilievi, 4);
  assert.equal(chrome.daGuardare, 2);
  assert.deepEqual(chrome.titoliDaGuardare, ["CVE-1", "CVE-2"]);
  assert.equal(chrome.criticiCondensati, 1);
  assert.equal(chrome.numeroVersioni, 3);
});

test("le versioni installate contano tutte le etichette della CVE, non solo quella della riga", () => {
  const righe = [
    r({ id: "CVE-1", pacchetto: "Google Chrome 122.0.6261.95", pacchetti: ["Google Chrome 122.0.6261.95", "Google Chrome 150.0.7871.125"], ospiti: [h(1, 1), h(2, 1)] }),
    r({ id: "CVE-2", pacchetto: "Google Chrome 122.0.6261.95", ospiti: [h(1, 1)] }),
  ];
  assert.equal(raggruppa(righe, "software")[0].numeroVersioni, 2);
});

// Riccardo, 02/12/2026: i kernel non attivi «vengono visualizzati come se fossero un disastro».
test("i kernel non avviati stanno in una riga loro, dopo il software, e fuori da «cose da aggiornare»", () => {
  const righe = [
    r({ id: "CVE-K1", pacchetto: "linux-image-6.8.0-117-generic 6.8.0-117.117", gravita: "Critical", kernelNonAvviato: true, ospiti: [h(1, 1)] }),
    r({ id: "CVE-K2", pacchetto: "linux-image-6.8.0-147-generic 6.8.0-147.153", gravita: "High", ospiti: [h(1, 1)] }),
    r({ id: "CVE-C", pacchetto: "curl 8.5.0", gravita: "Medium", ospiti: [h(2, 1)] }),
  ];
  const gruppi = raggruppa(righe, "software");
  assert.deepEqual(gruppi.map((g) => g.tipo), ["software", "software", "kernel_vecchio"]);
  assert.equal(gruppi.find((g) => g.nome === "Kernel Linux")?.rilievi, 1);
  assert.equal(gruppi[2].rilievi, 1);
  assert.equal(indicatori(righe).cose, 2);
});

test("versioneSoftware: la versione una volta sola", () => {
  assert.equal(versioneSoftware("Microsoft Windows Server 2019 Standard 10.0.17763.8880 10.0.17763.8880"), "10.0.17763.8880");
  assert.equal(versioneSoftware("rsync 3.4.1+ds1-5+deb13u3"), "3.4.1+ds1-5+deb13u3");
  assert.equal(versioneSoftware("Microsoft Edge"), null);
  assert.equal(versioneSoftware(null), null);
});

// IPAM di Domarc, 02/12/2026: 7.752 righe su kernel non avviati e nessuna riga «Togli i kernel vecchi», perché la
// regola chiedeva che la CVE non toccasse un kernel avviato su NESSUNA macchina. Ora si decide macchina per macchina.
test("una CVE su un kernel avviato qui e fermo là sta in due righe, ognuna con le sue macchine", () => {
  const gruppi = raggruppa([
    r({
      id: "CVE-KM",
      pacchetto: "linux-image-6.8.0-147-generic 6.8.0-147.147",
      pacchetti: ["linux-image-6.8.0-147-generic 6.8.0-147.147"],
      pacchettiFermi: ["linux-image-6.8.0-117-generic 6.8.0-117.117"],
      ospiti: [h(1, 1), { ...h(2, 1), kernelFermo: true }],
      host_count: 2,
    }),
  ], "software");
  assert.deepEqual(gruppi.map((g) => g.tipo), ["software", "kernel_vecchio"]);
  assert.deepEqual(gruppi.map((g) => g.host), [1, 1]);
  assert.deepEqual(gruppi.map((g) => g.macchine?.map((m) => m.host_id)), [[1], [2]]);
});
