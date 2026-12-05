/**
 * Schermo in ufficio (tavola del 05/12/2026), zona rossa: pagina senza accesso. Regola di Riccardo del 02/12: solo
 * numeri e grafici, niente nomi di macchine, utenti, indirizzi; niente collegamenti. Qui le fonti sono avvelenate:
 * in ogni posto dove ci va un numero c'è un nome o un indirizzo, anche dentro le serie dei grafici. Non deve uscire
 * niente: nel risultato solo numeri, e nella pagina resa nessuno dei nomi.
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/schermo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { costruisciSchermo, ID_NUMERI, normalizzaNumeri, NUMERI_DI_SERIE, ORDINE_RISERVA, soloCifra, soloSerie, type FontiSchermo } from "../schermo";
import { SchermoUfficio } from "@/components/vetrina/schermo-ufficio";

const SEGRETI = ["host-finto-1", "host-finto-2", "192.0.2.77", "aa:bb:cc:dd:ee:ff", "utente.finto", "rete-segreta-finta", "PC-FINTO-UFFICIO"];
const [H1, H2, IP, MAC, UT, RETE, PC] = SEGRETI;

const ora = new Date("2026-12-05T13:32:00Z");
const ventiquattro = (fn: (i: number) => unknown) => Array.from({ length: 24 }, (_, i) => fn(i));

/** Nomi e indirizzi in ogni posto dei numeri, accanto a numeri veri (così si vede che i numeri passano). */
const avvelenate = (): FontiSchermo =>
  ({
  dash: {
    healthPct: 96,
    stats: { total_hosts: IP, online_hosts: 142 },
    offlineSplit: { recenti: H1 },
    monitorStats: { online: 20, total: 22 },
    daSistemare: { critiche: 1, alte: PC },
    accessi: { totale24h: 27, totale24hPrima: UT, ore: ventiquattro((i) => ({ falliti: i === 9 ? 41 : i === 3 ? UT : 4, utente: UT, da: IP })) },
    sicurezza: { accessi: { serie24h: ventiquattro((i) => ({ falliti: 0, bloccati: i === 9 ? MAC : 1, account: H2 })) } },
  },
  oreAccese: ventiquattro((i) => (i === 5 ? H2 : i === 6 ? "120" : 100 + i)),
  tipi: { computer: 64, server: RETE, rete: 24, altro: 32 },
  esva: { andamento: [...Array.from({ length: 13 }, () => ({ spam: 30, gravi: 4, dominio: RETE })), { spam: PC, gravi: 3, mittente: UT }], inQuarantena: MAC },
  eset: { macchine: 98, conProblemi: H1, incidentiAperti: 2, incidentiAlti: PC, serie30: [1, H2, 3, "12", 2] },
  settimane: { gravi: [5, H1, 3, 2, 2, 1, 1, 1], alti: [40, 38, RETE, 30, 28, 26, 25, 24] },
  ieri: { accesi: 142, salute: H2, gravi: "0" },
  riserva: {
    salute30: [90, H1, 92, "93"],
    nuovi8: [1, 2, IP, 0, 0, 3, 1, 2],
    gravita: { critiche: 3, alte: UT, medie: 10, basse: 4, rete: RETE },
    occupazione: { sotto50: 4, da50a80: RETE, da80a95: 1, oltre95: 0 },
    aggiornamenti: { computer: 10, senzaAccesso: PC, fallite7g: 1 },
    remoto: { collegati: MAC, installati: 5 },
  },
  scelti: ["accesi", "salute", "gravi", "falliti", "mail", "monitorati"],
  ora,
}) as unknown as FontiSchermo;

/** Ogni foglia del risultato: numero, null, vero/falso; testo solo per `id` (dell'elenco chiuso) e `segno`. */
function soloNumeri(v: unknown, dove: string): void {
  if (v == null || typeof v === "number" || typeof v === "boolean") {
    if (typeof v === "number") assert.ok(Number.isFinite(v), `${dove}: numero non finito`);
    return;
  }
  if (typeof v === "string") {
    if (dove.endsWith(".id")) return assert.ok((ID_NUMERI as string[]).includes(v), `${dove}: «${v}»`);
    if (dove.endsWith(".segno")) return assert.ok(["ok", "attenzione", "guasto"].includes(v), `${dove}: «${v}»`);
    if (dove.endsWith(".tipo")) return assert.ok((ORDINE_RISERVA as readonly string[]).includes(v), `${dove}: «${v}»`);
    assert.fail(`${dove}: è uscito un testo, «${v}»`);
  }
  if (Array.isArray(v)) return v.forEach((x, i) => soloNumeri(x, `${dove}[${i}]`));
  for (const [k, x] of Object.entries(v as object)) soloNumeri(x, `${dove}.${k}`);
}

const rendi = (f: FontiSchermo) => {
  const router = { refresh() {}, push() {}, replace() {}, back() {}, forward() {}, prefetch() {} };
  return renderToStaticMarkup(h(AppRouterContext.Provider, { value: router as never }, h(SchermoUfficio, { s: costruisciSchermo(f) })));
};

test("freni: un valore è un numero finito, mai un testo, nemmeno di sole cifre", () => {
  assert.equal(soloCifra(42), 42);
  for (const no of ["42", "28/11", "96%", H1, IP, NaN, Infinity, {}, [], true]) assert.equal(soloCifra(no), null, String(no));
});

test("freni: una serie è fatta di soli numeri e non è più lunga del dovuto", () => {
  assert.deepEqual(soloSerie([1, H1, "3", 4], 10), [1, null, null, 4]);
  assert.deepEqual(soloSerie([1, 2, 3, 4], 2), [3, 4]);
  assert.equal(soloSerie(IP, 3), null);
  assert.equal(soloSerie({ 0: 1, length: 1 }, 3), null);
});

test("3.4 schermo: dalle fonti avvelenate escono solo numeri, anche nelle serie dei grafici", () => {
  const s = costruisciSchermo(avvelenate());
  soloNumeri(s, "schermo");
  // I numeri veri passano.
  assert.equal(s.accessi?.falliti[9], 41);
  assert.equal(s.accessi?.falliti[3], null);
  assert.equal(s.accesi24h?.accesi[6], null, "«120» è un testo: non passa");
  assert.equal(s.tipi?.server, null);
  assert.equal(s.endpoint?.protette, null, "senza le macchine con problemi non si sa");
});

test("3.4 schermo: la pagina resa non contiene nomi, indirizzi, MAC o utenti, né collegamenti o pulsanti", () => {
  const html = rendi(avvelenate());
  assert.ok(html.includes("142"), "i numeri ci sono");
  assert.ok(html.includes("picco alle"), "il grafico degli accessi c'è");
  for (const s of SEGRETI) assert.ok(!html.includes(s), `è uscito «${s}»`);
  assert.ok(!html.includes("<a "), "nessun collegamento");
  assert.ok(!html.includes("<button"), "nessun pulsante");
  assert.ok(!html.includes("<form"), "nessun modulo");
});

test("numeri grandi: elenco chiuso, al massimo cinque; quelli che oggi non si sanno spariscono", () => {
  assert.deepEqual(normalizzaNumeri(["accesi", H1, "accesi", "toString", "salute"]), ["accesi", "salute"]);
  assert.deepEqual(normalizzaNumeri(null), [...NUMERI_DI_SERIE]);
  assert.deepEqual(normalizzaNumeri([H1]), [...NUMERI_DI_SERIE]);
  assert.equal(normalizzaNumeri(ID_NUMERI).length, 5);
  const s = costruisciSchermo({ ...avvelenate(), esva: null });
  assert.deepEqual(s.numeri.map((n) => n.id), ["accesi", "salute", "gravi", "falliti", "bloccati"], "senza Mail Security il posto va al primo candidato con un valore");
  assert.equal(s.numeri.find((n) => n.id === "accesi")?.differenza, 0);
  assert.equal(s.numeri.find((n) => n.id === "salute")?.differenza, null, "ieri non è un numero: confronto da domani");
});

const spenti = (f: FontiSchermo): FontiSchermo => ({ ...f, esva: null, eset: null, dash: f.dash && { ...f.dash, accessi: null } });

test("Riccardo 05/12, «se una sezione manca dovremmo riempirla con un altra»: i posti vuoti prendono le riserve in ordine", () => {
  const html = rendi(spenti(avvelenate()));
  assert.ok(!html.includes("Mail Security") && !html.includes("Endpoint Security") && !html.includes("Accessi falliti · per ora"));
  // Tre posti vuoti in alto: le prime tre riserve con dati.
  assert.ok(html.includes("Salute della rete · 30 giorni"), "salute nel tempo");
  assert.ok(html.includes("Apparati nuovi · 8 settimane"), "apparati nuovi");
  assert.ok(html.includes("Rilievi aperti per gravità"), "rilievi per gravità");
  assert.ok(!html.includes("Reti per indirizzi occupati"), "la quarta riserva resta fuori: non c'è posto");
  assert.ok(html.includes("Apparati per tipo") && html.includes("Problemi da sistemare"));
  for (const x of SEGRETI) assert.ok(!html.includes(x), `è uscito «${x}»`);
});

test("riserve: solo quelle con dati; senza riserve il posto sparisce e gli altri si allargano", () => {
  const f = avvelenate();
  const s = costruisciSchermo(f);
  soloNumeri(s.riserva, "riserva");
  assert.deepEqual(s.riserva.map((r) => r.tipo), [...ORDINE_RISERVA]);
  const senza = costruisciSchermo({ ...f, riserva: { salute30: [90], remoto: { collegati: 0, installati: 0 } } });
  assert.deepEqual(senza.riserva, [], "un punto solo di salute e nessun agente installato non sono dati");
  const html = rendi({ ...spenti(f), riserva: {} });
  assert.ok(!html.includes("Salute della rete · 30 giorni") && html.includes("Problemi da sistemare"));
});

test("fascia: ✕ con un monitorato fermo, ▲ con cose da guardare, ✓ altrimenti", () => {
  const f = avvelenate();
  assert.equal(costruisciSchermo(f).stato.segno, "guasto");
  const tutti = { ...f, dash: f.dash && { ...f.dash, monitorStats: { online: 22, total: 22 } } };
  assert.equal(costruisciSchermo(tutti).stato.segno, "attenzione");
  const pulito: FontiSchermo = { ...tutti, eset: null, dash: tutti.dash && { ...tutti.dash, daSistemare: { critiche: 0, alte: 3 }, sicurezza: { accessi: null } } };
  assert.equal(costruisciSchermo(pulito).stato.segno, "ok");
});

test("problemi per settimana: «storico in raccolta» finché ci sono meno di due settimane", () => {
  const f = avvelenate();
  const poche = costruisciSchermo({ ...f, settimane: { gravi: [2], alti: [9] } });
  assert.equal(poche.problemi.inRaccolta, true);
  assert.equal(poche.problemi.gravi.length, 8);
  assert.ok(rendi({ ...f, settimane: { gravi: [2], alti: [9] } }).includes("storico in raccolta"));
  const piene = costruisciSchermo({ ...f, settimane: { gravi: [10, 5], alti: [40, 25] } });
  assert.equal(piene.problemi.inRaccolta, false);
  assert.equal(piene.problemi.tendenza, -40);
});
