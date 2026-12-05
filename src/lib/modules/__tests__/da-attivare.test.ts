/**
 * Moduli non attivi in grigio (Riccardo, 05/12/2026). Il catalogo copre gli otto prodotti della tavola, ogni chiave è
 * un modulo vero (o il pannello Zabbix), i riquadri spenti della Dashboard trovano la loro pagina una volta sola.
 *
 * Run: node --import tsx --test src/lib/modules/__tests__/da-attivare.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { OFFERTA_MODULO } from "../offerta";
import { PRODOTTI_DA_ATTIVARE, daAttivareDaiRiquadri, hrefDaAttivare, mailInformazioni, prodottoDaAttivare } from "../da-attivare";
import { RIQUADRI_CASA } from "../../cliente/casa";

test("gli otto prodotti della tavola, ognuno un modulo vero con quattro numeri d'esempio", () => {
  const nomi = Object.values(PRODOTTI_DA_ATTIVARE).map((p) => p.nome).sort();
  assert.deepEqual(nomi, ["Aggiornamenti", "DatIA Mon", "Edge", "Endpoint Security", "Mail Security", "Network Services", "Password manager", "SIEM"]);
  for (const p of Object.values(PRODOTTI_DA_ATTIVARE)) {
    assert.ok(p.chiave === "zabbix" || p.chiave in OFFERTA_MODULO, p.chiave);
    assert.equal(p.esempio.length, 4, p.chiave);
  }
});

test("una chiave sconosciuta non ha pagina, anche se è una proprietà di Object", () => {
  assert.equal(prodottoDaAttivare("toString"), null);
  assert.equal(prodottoDaAttivare("niente"), null);
  assert.equal(prodottoDaAttivare("esva")?.nome, "Mail Security");
  assert.equal(hrefDaAttivare("esva"), "/moduli/esva");
});

test("riquadri spenti della Dashboard → pagine da attivare, senza doppioni e senza i moduli fuori catalogo", () => {
  const tutti = RIQUADRI_CASA.map((r) => r.modulo);
  const chiavi = daAttivareDaiRiquadri([...tutti, "esva"]).map((p) => p.chiave);
  assert.deepEqual(chiavi, ["eset", "esva", "patch_management", "edge", "network_services", "zabbix"]);
});

test("la mail porta modulo e cliente nell'oggetto, codificati", () => {
  const m = mailInformazioni(PRODOTTI_DA_ATTIVARE.esva, "71734");
  assert.ok(m.startsWith("mailto:support@domarc.it?subject="));
  assert.equal(decodeURIComponent(m.split("subject=")[1]), "Informazioni sul modulo Mail Security — cliente 71734");
});
