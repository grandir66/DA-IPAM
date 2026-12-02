/**
 * 3.4 Senza accesso solo numeri ed etichette fisse: niente nomi di macchine, utenti, indirizzi IP o MAC, anche se le
 * fonti li contengono. Solo i riquadri ammessi; gli altri non escono nemmeno se sono nella disposizione.
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/riquadri.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RIQUADRI_CASA } from "@/lib/cliente/casa";
import { AMMESSI_SENZA_ACCESSO, costruisciVetrina, type FontiVetrina } from "../riquadri";
import { RiquadriVetrina } from "@/components/vetrina/riquadri-vetrina";

const SEGRETI = ["host-finto-1", "host-finto-2", "192.0.2.77", "aa:bb:cc:dd:ee:ff", "utente.finto", "rete-segreta-finta", "PC-FINTO-UFFICIO"];

// Fonti con la forma vera e, accanto ai numeri, nomi e indirizzi riconoscibili.
const dash = {
  healthPct: 96,
  stats: { total_networks: 14, total_hosts: 364, online_hosts: 300, unknown_hosts: 3 },
  offlineSplit: { recenti: 41, assenti: 7 },
  monitorStats: { online: 20, total: 22, avg_latency: 3 },
  daSistemare: { critiche: 12, alte: 58, reti: 4 },
  accessi: { totale24h: 214, bersagliati: [{ utente: "utente.finto", da: "192.0.2.77" }] },
  sicurezza: { accessi: { bloccati30g: 3, daGestire: 5 }, cve: null, healthAd: null },
  networks: [{ id: 1, name: "rete-segreta-finta", cidr: "192.0.2.0/24" }],
  offlineKnown: [{ id: 1, ip: "192.0.2.77", hostname: "host-finto-1", mac: "aa:bb:cc:dd:ee:ff" }],
};
const fonti: FontiVetrina = {
  dash,
  moduli: {
    // Un valore che è un nome e un'etichetta che è un nome: non devono uscire.
    "mod-eset": { numeri: [{ etichetta: "host-finto-2", valore: 46 }, { etichetta: "incidenti aperti", valore: "PC-FINTO-UFFICIO" }, { etichetta: "vulnerabilità alte", valore: 9 }] },
    "mod-esva": { numeri: [{ etichetta: "messaggi 14 gg", valore: 8494 }, { etichetta: "fermati", valore: 1064 }, { etichetta: "in quarantena", valore: 188 }] },
    "mod-datiamon": { numeri: [{ etichetta: "anomalie aperte", valore: 2 }, { etichetta: "gravi", valore: 0 }], regolare: false },
  },
};

const tutti = RIQUADRI_CASA.map((r) => ({ id: r.id, l: r.l, a: r.a, visibile: true }));

test("3.4 la pagina resa non contiene nomi, indirizzi, MAC o utenti", () => {
  const html = renderToStaticMarkup(h(RiquadriVetrina, { riquadri: costruisciVetrina(tutti, fonti) }));
  assert.ok(html.includes("364"), "i numeri ci sono");
  assert.ok(html.includes("8"), "i numeri dei moduli ci sono");
  for (const s of SEGRETI) assert.ok(!html.includes(s), `è uscito «${s}»`);
  assert.ok(!html.includes("<a "), "nessun collegamento");
  assert.ok(!html.includes("<button"), "nessun pulsante");
});

test("3.4 escono solo i riquadri ammessi, e solo se sono nella disposizione", () => {
  const ids = costruisciVetrina(tutti, fonti).map((r) => r.id);
  for (const no of ["transizioni", "accessi-utenti", "accessi-origini", "nuovi", "importanti", "reti", "per-rete", "certificati", "sistemi", "disponibilita", "moduli", "indirizzi"]) {
    assert.ok(!ids.includes(no), no);
  }
  assert.ok(ids.includes("indicatori") && ids.includes("sicurezza") && ids.includes("mod-esva"));
  assert.deepEqual(costruisciVetrina([], fonti), []);
  assert.deepEqual(costruisciVetrina([{ id: "mod-esva", l: 3, a: 2, visibile: false }], fonti), []);
});

test("3.4 la libreria segna senzaAccesso solo l'elenco chiuso", () => {
  const segnati = RIQUADRI_CASA.filter((r) => r.senzaAccesso).map((r) => r.id).sort();
  assert.deepEqual(segnati, [...AMMESSI_SENZA_ACCESSO].sort());
  assert.ok(segnati.length > 0);
});
