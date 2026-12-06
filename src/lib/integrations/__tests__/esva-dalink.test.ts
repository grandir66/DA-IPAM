/**
 * I dati dell'ESVA letti da DA-Link (02/12/2026, zona rossa): la risposta di un altro cliente non si scrive, un
 * guasto tiene la copia di prima, spento non chiama nessuno, lo storico dei giorni resta oltre la finestra di DA-Link.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {
  assicuraSchemaEsva, dominiEsva, fermatiEsva, giroEsva, impostaEsvaDaDalink, leggiRispostaEsva, panoramicaEsva, quarantenaEsva, testataEsva,
} from "../esva-dalink";

function banco(acceso = true): Database.Database {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE tenant_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)");
  assicuraSchemaEsva(db);
  if (acceso) impostaEsvaDaDalink(db, true);
  return db;
}

const ORA = new Date("2026-12-02T10:00:00Z");
// Forma vera: quella di `per_appliance` di DA-Link (dalink/esva_giro.py).
function risposta(cliente: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    versione: 1, cliente, generato_il: "2026-12-02 10:00:00", giro: { inizio: "x", fine: "2026-12-02 09:37:00", stato: "riuscito", messaggio: null },
    ultima_lettura_buona: "2026-12-02 09:37:00", giorni: 31,
    domini: [
      { dominio: "Alfa.Test", sull_esva: true, relay_a: "posta.alfa.test", antispoofing: true, rbl: false, account: 10, indirizzi: 14, alias: 3, funzionali: 1, messaggi: 40, fermati: 3, in_quarantena: 2 },
      { dominio: "alfa-due.test", sull_esva: false, relay_a: null, antispoofing: null, rbl: null, account: null, indirizzi: null, alias: null, funzionali: null, messaggi: 0, fermati: 0, in_quarantena: 0 },
    ],
    giornaliero: [
      { giorno: "2026-12-01", verso: "entrata", gruppo: "pulite", messaggi: 20 },
      { giorno: "2026-12-01", verso: "entrata", gruppo: "spam", messaggi: 4 },
      { giorno: "2026-12-02", verso: "entrata", gruppo: "virus", messaggi: 1 },
      { giorno: "2026-12-02", verso: "entrata", gruppo: "phishing", messaggi: 2 },
      { giorno: "2026-12-02", verso: "entrata", gruppo: "ripulite", messaggi: 3 },
      { giorno: "2026-12-02", verso: "uscita", gruppo: "pulite", messaggi: 15 },
      { giorno: "ieri", verso: "entrata", gruppo: "pulite", messaggi: 99 },
    ],
    fermati: [
      { id: "m2", ricevuto: "2026-12-02 09:55:00", esito: "High Spam", gruppo: "high_spam", in_quarantena: true, mittente: "spammer@fuori.test", verso: "entrata", domini: ["alfa.test"] },
      { id: "m3", ricevuto: "2026-12-02 09:50:00", esito: "Virus", gruppo: "virus", in_quarantena: false, mittente: "cattivo@fuori.test", verso: "entrata", domini: ["alfa.test"] },
    ],
    fermati_troncati: false,
    quarantena: [{ dominio: "alfa.test", in_quarantena: 2, mittenti: [{ mittente: "spammer@fuori.test", messaggi: 2 }] }],
    ...extra,
  });
}
const chiedi = (corpo: string, status = 200) => async () => ({ status, body: corpo });

test("spento non chiama nessuno", async () => {
  const db = banco(false);
  let chiamate = 0;
  const e = await giroEsva({ db, codcli: "70001", chiedi: async () => { chiamate++; return { status: 200, body: "{}" }; } });
  assert.equal(e.esito, "spento");
  assert.equal(chiamate, 0);
});

test("la copia si scrive e le viste la leggono", async () => {
  const db = banco();
  const e = await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001")), ora: () => ORA });
  assert.deepEqual(e, { esito: "ok", domini: 2, fermati: 2 });
  const p = panoramicaEsva(db, ORA, 14);
  assert.equal(p.passati, 45);
  assert.equal(p.entrata, 30);
  assert.equal(p.uscita, 15);
  assert.equal(p.fermati, 7); // spam 4, virus 1, phishing 2; le tre ripulite sono consegnate
  assert.deepEqual(p.perTipo, [{ gruppo: "spam", messaggi: 4 }, { gruppo: "phishing", messaggi: 2 }, { gruppo: "virus", messaggi: 1 }]);
  assert.equal(p.percentualeFermati, 23);
  assert.equal(p.virus, 1);
  assert.equal(p.inQuarantena, 2);
  assert.equal(p.caselle, 10);
  assert.equal(p.senzaProtezione, 1); // alfa.test senza RBL; il dominio non sull'ESVA non conta, l'antispoofing spento nemmeno
  assert.deepEqual(p.andamento.map(({ giorno, pulite, spam, gravi }) => ({ giorno, pulite, spam, gravi })), [{ giorno: "2026-12-01", pulite: 20, spam: 4, gravi: 0 }, { giorno: "2026-12-02", pulite: 18, spam: 0, gravi: 3 }]);
  assert.equal(dominiEsva(db)[0].dominio, "alfa.test");
  assert.equal(quarantenaEsva(db)[0].mittenti[0].messaggi, 2);
  assert.equal(fermatiEsva(db, {}).totale, 2);
  assert.deepEqual(fermatiEsva(db, { gruppo: "virus" }).righe.map((r) => r.id), ["m3"]);
  assert.deepEqual(fermatiEsva(db, { cerca: "SPAMMER" }).righe.map((r) => r.id), ["m2"]);
  // clic su un giorno dell'andamento (03/12): solo i fermati di quel giorno; un giorno malformato non filtra
  assert.equal(fermatiEsva(db, { giorno: "2026-12-02" }).totale, 2);
  assert.equal(fermatiEsva(db, { giorno: "2026-12-01" }).totale, 0);
  assert.equal(fermatiEsva(db, { giorno: "2026-12-01' OR 1=1 --" }).totale, 2);
  assert.equal(fermatiEsva(db, { dominio: "alfa.tes" }).totale, 0); // il dominio si confronta intero
  assert.equal(fermatiEsva(db, { cerca: "%" }).totale, 0); // il % cercato è un carattere, non «tutto»
  assert.equal(testataEsva(db, ORA).letturaEsva, "2026-12-02 09:37:00");
});

test("la risposta di un altro cliente non si scrive", async () => {
  const db = banco();
  const e = await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70002")), ora: () => ORA });
  assert.equal(e.esito, "errore");
  assert.equal(dominiEsva(db).length, 0);
  assert.equal(fermatiEsva(db, {}).totale, 0);
  assert.equal(leggiRispostaEsva(risposta("70001", { versione: 2 }), "70001").ok, false);
  assert.equal(leggiRispostaEsva("non json", "70001").ok, false);
});

test("un guasto, o zero domini dopo averne visti, tiene la copia di prima", async () => {
  const db = banco();
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001")), ora: () => ORA });
  for (const c of [chiedi("", 500), chiedi("", 503), async () => { throw new Error("rete"); }, chiedi(risposta("70001", { domini: [], fermati: [], giornaliero: [], quarantena: [] }))]) {
    const e = await giroEsva({ db, codcli: "70001", chiedi: c, ora: () => ORA });
    assert.equal(e.esito, "errore");
    assert.equal(dominiEsva(db).length, 2);
    assert.equal(fermatiEsva(db, {}).totale, 2);
  }
  assert.ok(testataEsva(db, ORA).ultimoErrore);
});

test("lo storico tiene i giorni che DA-Link non manda più e riscrive quelli che manda", async () => {
  const db = banco();
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001")), ora: () => ORA });
  const dopo = risposta("70001", { giornaliero: [{ giorno: "2026-12-02", verso: "entrata", gruppo: "pulite", messaggi: 7 }] });
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(dopo), ora: () => ORA });
  const p = panoramicaEsva(db, ORA, 0);
  // il 01/12 resta com'era; il 02/12 è riscritto intero (il virus e l'uscita di prima non restano)
  assert.deepEqual(p.andamento.map(({ giorno, pulite, spam, gravi }) => ({ giorno, pulite, spam, gravi })), [{ giorno: "2026-12-01", pulite: 20, spam: 4, gravi: 0 }, { giorno: "2026-12-02", pulite: 7, spam: 0, gravi: 0 }]);
});

test("le tre fasi e gli esiti uno per uno (06/12): rifiutate in ingresso, fermate dai motori, consegnate", async () => {
  const db = banco();
  const esiti = [
    { giorno: "2026-12-01", verso: "entrata", gruppo: "pulite", esito: "Clean", messaggi: 18 },
    { giorno: "2026-12-01", verso: "entrata", gruppo: "pulite", esito: "Welcomelisted", messaggi: 2 },
    { giorno: "2026-12-01", verso: "entrata", gruppo: "spam", esito: "Spam", messaggi: 4 },
    { giorno: "2026-12-02", verso: "entrata", gruppo: "bloccate", esito: "SPF Helo Fail", messaggi: 5 },
    { giorno: "2026-12-02", verso: "entrata", gruppo: "bloccate", esito: "Nuovo Esito", messaggi: 1 },
    { giorno: "2026-12-02", verso: "entrata", gruppo: "rbl_locale", esito: "Local RBL", messaggi: 2 },
  ];
  const giornaliero = [
    { giorno: "2026-12-01", verso: "entrata", gruppo: "pulite", messaggi: 20 },
    { giorno: "2026-12-01", verso: "entrata", gruppo: "spam", messaggi: 4 },
    { giorno: "2026-12-02", verso: "entrata", gruppo: "bloccate", messaggi: 6 },
    { giorno: "2026-12-02", verso: "entrata", gruppo: "rbl_locale", messaggi: 2 },
    { giorno: "2026-11-25", verso: "entrata", gruppo: "pulite", messaggi: 10 }, // giorno senza dettaglio per esito
  ];
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001", { giornaliero, giornaliero_esiti: esiti })), ora: () => ORA });
  const p = panoramicaEsva(db, ORA, 14);
  const [ingresso, motori, consegnati] = p.fasi;
  assert.deepEqual(p.fasi.map((f) => [f.fase, f.messaggi]), [["ingresso", 8], ["motori", 4], ["consegnati", 30]]);
  assert.deepEqual(ingresso.esiti.map((e) => [e.nome, e.messaggi]), [["SPF del server non valido", 5], ["Lista nera locale (RBL)", 2], ["Nuovo Esito", 1]]);
  assert.equal(ingresso.esiti[2].spiega, null); // un esito che non conosciamo resta col nome dell'ESVA
  assert.deepEqual(motori.esiti.map((e) => e.nome), ["Spam probabile"]);
  assert.equal(consegnati.senzaDettaglio, 10);
  assert.equal(ingresso.senzaDettaglio, 0);
  assert.deepEqual(p.andamento.find((g) => g.giorno === "2026-12-02"), { giorno: "2026-12-02", consegnati: 0, motori: 0, ingresso: 8, pulite: 0, spam: 0, gravi: 8 });
  // una risposta di un DA-Link di prima (senza esiti) non cancella il dettaglio già tenuto
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001", { giornaliero })), ora: () => ORA });
  assert.equal(panoramicaEsva(db, ORA, 14).fasi[0].esiti.length, 3);
});

test("filtro dei fermati per esito, senza badare alle maiuscole", async () => {
  const db = banco();
  await giroEsva({ db, codcli: "70001", chiedi: chiedi(risposta("70001")), ora: () => ORA });
  assert.deepEqual(fermatiEsva(db, { esito: "high spam" }).righe.map((r) => r.id), ["m2"]);
  assert.equal(fermatiEsva(db, { esito: "spam" }).totale, 0);
});
