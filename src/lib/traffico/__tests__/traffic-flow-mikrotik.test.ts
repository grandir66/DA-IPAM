/**
 * Traffic Flow dei MikroTik letto dalla copia della configurazione, e i comandi che IPAM propone (2026-12-01).
 * Il testo è l'export vero del router di core del 01/12, con gli indirizzi sostituiti (192.0.2.0/24).
 *
 * Incidente: il 01/12 un `target disable` seguito da `enable` ha raddoppiato l'invio (30% di record doppi) e nemmeno
 * `target remove` l'ha fermato. IPAM non deve mai proporre di disattivare o riattivare una destinazione.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/traffic-flow-mikrotik.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { giudizio, leggiTrafficFlow, proposta, secondi } from "@/lib/traffico/traffic-flow-mikrotik";

const CORE = `# 2026-12-01 02:34:40 by RouterOS 7.24.5
/ip address
add address=192.0.2.1/24 interface=VL_4 network=192.0.2.0
/ip traffic-flow
set active-flow-timeout=1m cache-entries=64k enabled=yes
/ip traffic-flow target
add dst-address=192.0.2.117 v9-template-refresh=5 v9-template-timeout=1m \\
    version=ipfix
add dst-address=192.0.2.10 src-address=192.0.2.1 v9-template-refresh=5 \\
    v9-template-timeout=1m version=ipfix
/system identity
set name=router
`;
const SPENTO = "/ip address\nadd address=192.0.2.1/24 interface=ether1\n";
const LENTO = "/ip traffic-flow\nset enabled=yes\n/ip traffic-flow target\nadd dst-address=192.0.2.10 version=9\n";
const DISATTIVATA = "/ip traffic-flow\nset active-flow-timeout=1m enabled=yes\n/ip traffic-flow target\nadd disabled=yes dst-address=192.0.2.10 version=ipfix\n";

test("legge lo stato dall'export vero, righe spezzate comprese", () => {
  const s = leggiTrafficFlow(CORE);
  assert.equal(s.acceso, true);
  assert.equal(s.interfacce, "all");
  assert.equal(s.timeoutAttivoS, 60);
  assert.deepEqual(s.destinazioni, [
    { indirizzo: "192.0.2.117", porta: 2055, versione: "ipfix", sorgente: null, disattivata: false },
    { indirizzo: "192.0.2.10", porta: 2055, versione: "ipfix", sorgente: "192.0.2.1", disattivata: false },
  ]);
});

test("i valori non scritti sono quelli di fabbrica", () => {
  const s = leggiTrafficFlow(SPENTO);
  assert.deepEqual([s.acceso, s.timeoutAttivoS, s.destinazioni.length], [false, 1800, 0]);
  assert.equal(leggiTrafficFlow(LENTO).destinazioni[0].versione, "9");
  assert.deepEqual([secondi("15s"), secondi("1m"), secondi("1h30m"), secondi("boh")], [15, 60, 5400, null]);
});

test("il giudizio dice dove siamo rispetto a questo collector", () => {
  assert.equal(giudizio(leggiTrafficFlow(SPENTO), "192.0.2.10"), "spento");
  assert.equal(giudizio(leggiTrafficFlow(CORE), "192.0.2.10"), "verso_collector");
  assert.equal(giudizio(leggiTrafficFlow(CORE), "192.0.2.99"), "verso_altri");
  assert.equal(giudizio(leggiTrafficFlow(LENTO), "192.0.2.10"), "timeout_lungo");
  assert.equal(giudizio(leggiTrafficFlow(DISATTIVATA), "192.0.2.10"), "destinazione_disattivata");
});

test("da spento: destinazione prima, accensione dopo, e la riga per il collector", () => {
  const p = proposta(leggiTrafficFlow(SPENTO), { collector: "192.0.2.10", router: "192.0.2.1" });
  assert.deepEqual(p.accendi, [
    "/ip traffic-flow target add dst-address=192.0.2.10 port=2055 version=ipfix src-address=192.0.2.1 v9-template-timeout=1m",
    "/ip traffic-flow set interfaces=all cache-entries=16k active-flow-timeout=1m inactive-flow-timeout=15s enabled=yes",
  ]);
  assert.equal(p.esportatori, "ESPORTATORI=192.0.2.1");
});

test("già acceso verso altri: si aggiunge solo la destinazione, i valori generali non si toccano", () => {
  const p = proposta(leggiTrafficFlow(CORE), { collector: "192.0.2.99", router: "192.0.2.1" });
  assert.deepEqual(p.accendi, ["/ip traffic-flow target add dst-address=192.0.2.99 port=2055 version=ipfix src-address=192.0.2.1 v9-template-timeout=1m"]);
});

test("già verso questo collector: niente da accendere", () => {
  assert.deepEqual(proposta(leggiTrafficFlow(CORE), { collector: "192.0.2.10", router: "192.0.2.1" }).accendi, []);
});

test("mai disattivare o riattivare una destinazione: né per accendere né per togliere", () => {
  for (const testo of [SPENTO, CORE, LENTO, DISATTIVATA]) {
    const p = proposta(leggiTrafficFlow(testo), { collector: "192.0.2.10", router: "192.0.2.1" });
    for (const riga of [...p.accendi, ...p.togli]) assert.doesNotMatch(riga, /target (disable|enable)|disabled=/);
  }
  const p = proposta(leggiTrafficFlow(CORE), { collector: "192.0.2.10", router: "192.0.2.1" });
  assert.deepEqual(p.togli, [
    "/ip traffic-flow target remove [find dst-address=192.0.2.10]",
    "/ip traffic-flow set enabled=no",
    "/ip traffic-flow set enabled=yes",
  ]);
  assert.ok(p.avvertenze.some((a) => a.includes("192.0.2.117")), "dice che il buco tocca anche l'altra destinazione");
});

test("una destinazione disattivata verso il collector è un avviso: l'invio può non essere fermo", () => {
  const p = proposta(leggiTrafficFlow(DISATTIVATA), { collector: "192.0.2.10", router: "192.0.2.1" });
  assert.deepEqual(p.accendi, []);
  assert.ok(p.avvertenze.some((a) => a.includes("disattivata")));
});

test("indirizzi storti non entrano in un comando", () => {
  assert.throws(() => proposta(leggiTrafficFlow(SPENTO), { collector: "192.0.2.10; /system reset", router: "192.0.2.1" }));
});
