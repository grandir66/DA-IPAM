// Sezioni del menu: l'indirizzo più lungo vince, e nel menu si accende la prima pagina della sezione.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SEZIONI, nomeSezione, sezioneDelPercorso, voceAccesaDallaSezione } from "../sezioni";

test("«Reti dal trunk» è della sezione «Rete rilevata»; «Indirizzi e MAC» e «Porte degli switch» sono voci loro (dal 01/12/2026)", () => {
  assert.equal(sezioneDelPercorso("/arp-table/trunk")?.sezione.nome, "Rete rilevata");
  assert.equal(sezioneDelPercorso("/arp-table"), null);
  assert.equal(sezioneDelPercorso("/port-map"), null);
  assert.deepEqual(SEZIONI.find((s) => s.nome === "Topologia")?.schede.map((s) => s.etichetta), ["Mappa", "Tavola di cablaggio", "Dati della mappa"]);
});

test("«Sorgenti» e «VA dall'Edge» non si confondono con la pagina che le contiene", () => {
  assert.equal(sezioneDelPercorso("/dhcp/sources")?.scheda.etichetta, "Sorgenti");
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni/rapporto")?.sezione.nome, "VA");
  // Dal 02/12/2026 le schede di VA sono voci del menu: ogni pagina ha la sua sezione, in fila restano solo i due modi di lanciare.
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni")?.sezione.nome, "Nuova scansione VA");
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni", null, "piano")?.sezione.schede.length, 1);
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni", null, "registro")?.sezione.nome, "Registro impianti VA");
  assert.equal(sezioneDelPercorso("/vulnerabilities"), null);
});

test("nel menu si accende la prima pagina della sezione, non le altre voci", () => {
  assert.equal(voceAccesaDallaSezione("/topology/tavola", "/topology"), true);
  // Dal 01/12/2026 (Riccardo: le pagine nascoste nelle schede salgono a menu) «Classificazione» e «Cambiamenti» sono
  // voci loro: Apparati non ha più schede. La pagina di disponibilità e latenza resta sotto Cambiamenti.
  assert.equal(sezioneDelPercorso("/controllo-classificazione"), null);
  assert.equal(sezioneDelPercorso("/discovery"), null);
  assert.equal(voceAccesaDallaSezione("/analytics", "/network-changes"), true);
  assert.equal(nomeSezione("/excluded-ips"), "Config");
  assert.equal(voceAccesaDallaSezione("/vulnerabilities/scansioni", "/vulnerabilities"), false);
  assert.equal(voceAccesaDallaSezione("/vulnerabilities/scansioni", "/scans"), false);
  assert.equal(voceAccesaDallaSezione("/vulnerabilities/scansioni", "/vulnerabilities/scansioni/rapporto"), false);
  assert.equal(voceAccesaDallaSezione("/vulnerabilities/scansioni/rapporto", "/vulnerabilities/scansioni/rapporto"), true);
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni", null, "profilo")?.scheda.etichetta, "Un profilo su più reti");
  assert.equal(sezioneDelPercorso("/vulnerabilities/scansioni")?.scheda.etichetta, "Per tipo di apparato");
  assert.equal(voceAccesaDallaSezione("/networks/3", "/networks"), null);
});

test("un indirizzo sta in una sezione sola e nessuna scheda è doppia", () => {
  const tutte = SEZIONI.flatMap((s) => s.schede.map((x) => `${x.href}#${x.ancora ?? ""}?${x.tab ?? ""}`));
  assert.equal(new Set(tutte).size, tutte.length);
  assert.equal(sezioneDelPercorso("/discoveryx"), null);
});

test("le tre parti passive stanno nella fila in alto e si scelgono con l'àncora", () => {
  assert.equal(sezioneDelPercorso("/arp-table/trunk")?.scheda.etichetta, "Allarmi di rete");
  assert.equal(sezioneDelPercorso("/arp-table/trunk", "reti")?.scheda.etichetta, "VLAN e indirizzi");
  assert.equal(sezioneDelPercorso("/arp-table/trunk", "annunci")?.scheda.etichetta, "Apparati annunciati");
  assert.equal(sezioneDelPercorso("/arp-table/trunk", "boh")?.scheda.etichetta, "Allarmi di rete");
  // Dal 01/12/2026 (Riccardo: tre voci di Network, una per fonte) la voce del menu è la sonda sul trunk stessa, e la
  // matrice «Chi raggiunge cosa» sta con lei; «Porte e servizi» e «Traffico» sono pagine a sé, senza fila di schede.
  assert.equal(voceAccesaDallaSezione("/arp-table/trunk", "/arp-table/trunk"), true);
  assert.equal(voceAccesaDallaSezione("/segmentazione", "/arp-table/trunk"), true);
  assert.equal(sezioneDelPercorso("/servizi-rete"), null);
  assert.equal(sezioneDelPercorso("/traffico"), null);
});

test("Impostazioni e Config: due sezioni sulla stessa pagina, scelte dal tab", () => {
  const nomi = (n: string) => SEZIONI.find((s) => s.nome === n)?.schede.map((x) => x.etichetta);
  assert.deepEqual(nomi("Impostazioni"), ["Utenti", "Aggiornamenti", "Moduli", "Istanza", "Opzioni", "Schedulazioni", "Notifiche"]);
  assert.deepEqual(nomi("Config"), ["Scansione", "IP esclusi", "Identificazione", "Alert sicurezza", "HTTPS", "Sistema", "Cosa esce"]);
  assert.equal(nomeSezione("/settings"), "Impostazioni");
  assert.equal(sezioneDelPercorso("/settings")?.scheda.etichetta, "Utenti");
  assert.equal(nomeSezione("/settings", "moduli"), "Impostazioni");
  assert.equal(nomeSezione("/settings", "sistema"), "Config");
  assert.equal(sezioneDelPercorso("/settings", null, "sistema")?.scheda.etichetta, "Sistema");
  assert.equal(nomeSezione("/settings/opzioni", "sistema"), "Impostazioni");
  assert.equal(nomeSezione("/settings/cosa-esce"), "Config");
  // Solo gli amministratori vedono Config: ogni sua scheda è riservata.
  assert.ok(SEZIONI.find((s) => s.nome === "Config")?.schede.every((x) => x.per === "admin"));
});

test("le pagine sotto Impostazioni senza una scheda loro accendono quella da cui ci si arriva", () => {
  assert.equal(sezioneDelPercorso("/settings/mdm")?.scheda.etichetta, "Moduli");
  assert.equal(sezioneDelPercorso("/settings/moduli/wazuh", null, "sistema")?.scheda.etichetta, "Moduli");
  assert.equal(sezioneDelPercorso("/settings/snmp-profiles")?.scheda.etichetta, "Identificazione");
  assert.equal(sezioneDelPercorso("/settings/vault")?.sezione.nome, "Config");
  assert.equal(sezioneDelPercorso("/settings/updates")?.sezione.nome, "Impostazioni");
});

test("Protezione sta con le Impostazioni; le esche restano sotto Sicurezza, col nome «Honeypot» (Riccardo, 01/12/2026)", () => {
  const nomi = (n: string) => SEZIONI.find((s) => s.nome === n)?.schede.map((x) => x.etichetta);
  assert.deepEqual(nomi("Protezione"), ["Stato della protezione", "Porte presentate", "Chi può collegarsi", "Utenti", "Sistemi remoti", "Moduli e container"]);
  assert.deepEqual(nomi("Honeypot"), ["Esche", "Tentativi e blocchi"]);
  assert.equal(nomeSezione("/protezione"), "Protezione");
  assert.equal(nomeSezione("/protezione/accessi"), "Protezione");
  assert.equal(nomeSezione("/protezione/esche"), "Honeypot");
  assert.equal(nomeSezione("/protezione/tentativi"), "Honeypot");
  assert.equal(voceAccesaDallaSezione("/protezione/tentativi", "/protezione/esche"), true);
  assert.equal(voceAccesaDallaSezione("/protezione/tentativi", "/protezione"), false);
});
