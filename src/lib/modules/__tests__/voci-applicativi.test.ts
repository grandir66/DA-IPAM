/**
 * Gruppo «Applicativi» del menu (Riccardo, 19/10): il Launchpad a tessere e le voci
 * sparse dei moduli erano un doppione. Ogni prodotto ha la sua sezione con le pagine
 * interne di DA-IPAM e la sua console; le pagine interne restano anche a prodotto
 * spento (da «Controller di rete» si aggiunge il primo controller), le console e le
 * sezioni dei moduli opzionali solo coi moduli accesi.
 *
 * Run: node --import tsx --test src/lib/modules/__tests__/voci-applicativi.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { vociApplicativi, vociDatiaMon, type ModuloPerMenu } from "../voci-applicativi";

const m = (key: string, x: Partial<ModuloPerMenu> = {}): ModuloPerMenu => ({
  key, label: key, enabled: true, uiUrl: null, uiIsInternal: true, externalUiUrl: null, ...x,
});

test("tutto spento: nessuna voce (le pagine interne stanno in Sicurezza e in Network)", () => {
  assert.deepEqual(vociApplicativi([], false), []);
});

test("moduli accesi: una voce per prodotto, poi tutte le console esterne", () => {
  const v = vociApplicativi([
    m("edge", { externalUiUrl: "https://edge:6443" }),
    m("wazuh", { uiUrl: "https://wazuh", uiIsInternal: false }),
    m("unifi", { externalUiUrl: "https://unifi" }),
    m("patch_management", { uiUrl: "/patch-management" }),
    m("meshcentral", { uiUrl: "/rmm", externalUiUrl: "https://mesh" }),
    m("librenms", { uiUrl: "https://lnms", uiIsInternal: false }),
    m("graylog", { uiUrl: "https://gl", uiIsInternal: false }),
    m("mdm", { uiUrl: "https://mdm", uiIsInternal: false }),
  ], true);
  // 13/11/2026: una voce per prodotto (CVE e Storico sono schede della pagina), la console di MeshCentral con le altre.
  // 02/12/2026 (Riccardo: «portiamolo fuori da applicazioni»): «Aggiornamenti» è una voce di primo livello, non sta qui.
  // 05/12/2026 (Riccardo: «il controllo remoto è una opzione e va promossa a menù»): «/rmm» è di primo livello, qui
  // restano le sole console esterne, senza separatore (il gruppo si chiama «Console esterne»).
  assert.deepEqual(v.map((x) => x.href), [
    "https://mesh", "https://edge:6443", "https://wazuh", "https://unifi", "https://lnms", "https://gl", "https://mdm",
  ]);
  assert.deepEqual(v.filter((x) => !x.esterno), []);
  assert.deepEqual(v.filter((x) => x.divider), []);
  assert.ok(v.filter((x) => x.href.startsWith("https://")).every((x) => x.esterno));
});

test("un modulo spento non porta la sua console anche se l'indirizzo c'è", () => {
  const v = vociApplicativi([m("librenms", { enabled: false, uiUrl: "https://lnms", uiIsInternal: false }), m("edge", { enabled: false, externalUiUrl: "https://edge" })], false);
  assert.deepEqual(v, []);
});

test("DATIA MON (13/11/2026): il monitoraggio ha il suo gruppo, e Zabbix non sta più in Applicativi", () => {
  assert.ok(!vociApplicativi([], true).some((v) => v.href === "/zabbix"));
  assert.deepEqual(vociDatiaMon(true, true).map((v) => [v.label, v.href]), [
    ["Cruscotto", "/cliente/monitoring"], ["Apparati", "/zabbix/apparati"],
  ]);
  assert.deepEqual(vociDatiaMon(true, false).map((v) => v.href), ["/cliente/monitoring", "/zabbix"]);
  // Spento o non configurato: all'amministratore resta la voce che dice dove si accende, agli altri niente.
  assert.deepEqual(vociDatiaMon(false, true).map((v) => v.label), ["Attiva nei moduli"]);
  assert.deepEqual(vociDatiaMon(false, false), []);
});
