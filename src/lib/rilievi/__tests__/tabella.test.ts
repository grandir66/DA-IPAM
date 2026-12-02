/**
 * La «Tabella completa» di Findings: una riga per rilievo su una macchina, con ricerca, filtri del tasto destro e ordine.
 * Run: node --import tsx --test src/lib/rilievi/__tests__/tabella.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { applicaTabella, csvTabella, leggiFiltriTabella, righeTabella } from "../tabella";
import type { OspiteRilievo, RilievoUnito } from "../tipi";

function r(p: Partial<RilievoUnito> & { id: string }): RilievoUnito {
  return {
    fonte: "wazuh", gravita: "High", titolo: p.id, prova: "", rimedio: "", ip: null, host_id: null,
    network_id: null, network_name: null, visto: null, cve_key: p.id, host_count: 1, chiaveTriage: p.id, ...p,
  };
}
const h = (id: number, rete: string, extra: Partial<OspiteRilievo> = {}): OspiteRilievo => ({ host_id: id, ip: `192.0.2.${id}`, nome: `pc${id}`, network_id: 1, network_name: rete, ...extra });

const RILIEVI = [
  r({ id: "CVE-1", pacchetto: "Google Chrome 122.0.6261.95", gravita: "Critical", exploit: { kev: true, edb: false }, fonti: ["wazuh", "eset"],
      ospiti: [h(1, "pc"), h(2, "server", { pacchetto: "Google Chrome 150.0.7871.125", gravita: "High" })] }),
  r({ id: "CVE-2", pacchetto: "rsync 3.4.1", gravita: "Critical", ospiti: [h(3, "server")] }),
  r({ id: "Certificato scaduto", cve_key: null, gravita: "Medium", fonte: "giro", host_id: 4, ip: "192.0.2.4", nome_host: "pc4", network_name: "pc" }),
];

test("una CVE su due macchine sono due righe, ognuna con la sua versione e la sua gravità", () => {
  const righe = righeTabella(RILIEVI);
  assert.equal(righe.length, 4);
  const [a, b] = righe.filter((x) => x.cve === "CVE-1");
  assert.deepEqual([a.macchina, a.versione, a.gravita], ["pc1", "122.0.6261.95", "Critical"]);
  assert.deepEqual([b.macchina, b.versione, b.gravita], ["pc2", "150.0.7871.125", "High"]);
  assert.deepEqual(a.fonti, ["Wazuh", "ESET"]);
  const cert = righe.find((x) => x.cve === "Certificato scaduto");
  assert.deepEqual([cert?.programma, cert?.macchina, cert?.rete], [null, "pc4", "pc"]);
});

test("di serie in cima le sfruttate attivamente, poi la gravità", () => {
  const ordinate = applicaTabella(righeTabella(RILIEVI), {});
  assert.deepEqual(ordinate.map((x) => `${x.cve}@${x.macchina}`), ["CVE-1@pc1", "CVE-1@pc2", "CVE-2@pc3", "Certificato scaduto@pc4"]);
});

test("tasto destro: «mostra solo» e «nascondi» su una colonna, anche insieme", () => {
  const righe = righeTabella(RILIEVI);
  assert.equal(applicaTabella(righe, { filtri: [{ colonna: "programma", valore: "Google Chrome", escludi: false }] }).length, 2);
  assert.equal(applicaTabella(righe, { filtri: [{ colonna: "programma", valore: "Google Chrome", escludi: true }] }).length, 2);
  assert.equal(applicaTabella(righe, { filtri: [{ colonna: "macchina", valore: "pc2", escludi: false }, { colonna: "gravita", valore: "High", escludi: false }] }).length, 1);
  assert.equal(applicaTabella(righe, { filtri: [{ colonna: "fonte", valore: "ESET", escludi: false }] }).length, 2);
  // Senza programma (un certificato): il valore è vuoto e si può filtrare anche quello.
  assert.equal(applicaTabella(righe, { filtri: [{ colonna: "programma", valore: "", escludi: false }] }).length, 1);
});

test("la ricerca guarda qualunque valore: macchina, indirizzo, rete, versione, gravità a parole", () => {
  const righe = righeTabella(RILIEVI);
  assert.equal(applicaTabella(righe, { q: "PC2" }).length, 1);
  assert.equal(applicaTabella(righe, { q: "192.0.2.3" }).length, 1);
  assert.equal(applicaTabella(righe, { q: "server" }).length, 2);
  assert.equal(applicaTabella(righe, { q: "150.0" }).length, 1);
  assert.equal(applicaTabella(righe, { q: "critica" }).length, 2);
  assert.equal(applicaTabella(righe, { q: "sfruttata" }).length, 2);
});

test("ordine per una colonna, nei due versi", () => {
  const righe = righeTabella(RILIEVI);
  assert.equal(applicaTabella(righe, { ordina: "macchina", verso: "desc" })[0].macchina, "pc4");
  assert.equal(applicaTabella(righe, { ordina: "programma" })[0].programma, "Google Chrome");
});

test("i filtri dall'indirizzo: solo colonne note, il valore può contenere la barra", () => {
  assert.deepEqual(leggiFiltriTabella(["programma|=|Google Chrome", "macchina|!|a|b", "inventata|=|x", "rete|?|x"]), [
    { colonna: "programma", valore: "Google Chrome", escludi: false },
    { colonna: "macchina", valore: "a|b", escludi: true },
  ]);
});

test("CSV: una riga per riga, e una cella che comincia con = non diventa una formula", () => {
  const csv = csvTabella(righeTabella([r({ id: "=CMD()", pacchetto: "rsync 3.4.1", ospiti: [h(1, "pc")] })]));
  const righe = csv.trim().split("\r\n");
  assert.equal(righe.length, 2);
  assert.ok(righe[1].includes(`"'=CMD()"`));
  assert.ok(righe[1].startsWith('"rsync";"3.4.1";"pc1";"192.0.2.1";"pc"'));
});
