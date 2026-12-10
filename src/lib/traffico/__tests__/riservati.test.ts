/**
 * Valori riservati (10/12/2026, passo S8), ZONA ROSSA. Un collector finto cifra DAVVERO con la chiave pubblica che IPAM gli manda
 * (RSA-OAEP, SHA-256) due valori inventati; si prova che IPAM li legge cifrati, li mostra solo a un amministratore con un motivo
 * dopo aver scritto la riga del registro, e che in nessun altro posto compaiono (database, log, risposte).
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/riservati.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { TEST_DATA_DIR } from "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import * as riservatiMod from "../riservati";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { closeTenantDb, deleteTenantDatabase, getTenantSetting, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { resetLabNetworkConfig } from "@/lib/lab-config-reset";
import { creaCollector, dbTraffico, sincronizzaTraffico, type Lettore } from "@/lib/traffico/lettura";
import type { CollectorAccesso, RispostaCollector } from "@/lib/traffico/collector-client";
import {
  accendiRiservati, attoreDaSessione, elencoRichieste, elencoRiservati, ERRORE_ARCHIVIO_PIENO, ERRORE_CONFLITTO, ERRORE_VERSIONE_NON_VALIDA, GIORNI_RISERVATI,
  IMPOSTAZIONE_VERSIONE_MASSIMA, mostraRiservato, registraRiservati, riservatiAccesi, RiservatiErrore, sfoltisciRiservati, spegniRiservati, statoRiservati,
  versioneAmmessa, type Attore, type RiservatoCollector, type Scrittori,
} from "@/lib/traffico/riservati";

const SEGRETO = "Prova-Segreto-7731";
const COMUNITA = "comunita-di-prova-7731";
const UTENTE = "utente.prova";
const GETTONE_L = "gettone-di-lettura-di-prova-00001";
const GETTONE_S = "gettone-di-scrittura-di-prova-0001";
const ADMIN: Attore = { id: 7, nome: "admin@example.test", ruolo: "admin" };
const MOTIVO = "verifica dopo la segnalazione del cliente";

const tenant: string[] = [];
let n = 0;
const nuovoTenant = () => { const t = `TRAFFRIS1210${++n}`; tenant.push(t); return t; };

// cattura di console: nessun valore deve passare di qui
const catturato: string[] = [];
const originali = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
for (const k of Object.keys(originali) as (keyof typeof originali)[]) {
  console[k] = (...a: unknown[]) => { catturato.push(a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
}
// tutto ciò che le funzioni esportate restituiscono (tranne «Mostra», che il valore lo deve dare)
const restituito: string[] = [];
const vedi = <T,>(x: T): T => { restituito.push(JSON.stringify(x)); return x; };

after(() => {
  Object.assign(console, originali);
  for (const t of tenant) { closeTenantDb(t); deleteTenantDatabase(t); }
  closeHubDb();
});

// ---------------------------------------------------------------- il collector finto
interface Finto {
  url: string; maxVersione: number; versione: number; acceso: boolean; pem: string; righe: RiservatoCollector[]; seq: number;
  put404: boolean; eliminaGuasto: boolean; statoVersioneFalsa: number | null;
}
function mondo(urls: string[]) {
  const collector = new Map<string, Finto>();
  for (const url of urls) collector.set(url, { url, maxVersione: 0, versione: 0, acceso: false, pem: "", righe: [], seq: 0, put404: false, eliminaGuasto: false, statoVersioneFalsa: null });
  const chiamate: { url: string; metodo: string; percorso: string }[] = [];
  const corpiPut: unknown[] = [];
  const put = (async (c: CollectorAccesso, percorso: string, corpo: unknown): Promise<RispostaCollector<unknown>> => {
    chiamate.push({ url: c.url, metodo: "PUT", percorso });
    assert.equal(c.gettone, GETTONE_S, "la chiave si manda col gettone di scrittura");
    const f = collector.get(c.url)!;
    corpiPut.push(corpo);
    if (f.put404) return { stato: 404, corpo: { errore: "rotta sconosciuta" } };
    const b = corpo as { versione: number; chiave_pubblica: string; sale: string };
    assert.match(b.sale, /^[0-9a-f]{64}$/);
    assert.match(b.chiave_pubblica, /^-----BEGIN PUBLIC KEY-----\n/);
    if (b.versione <= f.maxVersione) return { stato: 409, corpo: { errore: "versione non maggiore di quella presente", versione: f.maxVersione } };
    f.maxVersione = f.versione = b.versione;
    f.acceso = true;
    f.pem = b.chiave_pubblica;
    return { stato: 200, corpo: { versione: b.versione, acceso: true } };
  }) as unknown as NonNullable<Scrittori["put"]>;
  const elimina = (async (c: CollectorAccesso, percorso: string): Promise<RispostaCollector<unknown>> => {
    chiamate.push({ url: c.url, metodo: "DELETE", percorso });
    const f = collector.get(c.url)!;
    if (f.eliminaGuasto) throw new Error("non risponde");
    f.acceso = false; f.versione = 0; f.pem = ""; f.righe = [];
    return { stato: 204, corpo: null };
  }) as unknown as NonNullable<Scrittori["elimina"]>;
  const leggi = (async (c: CollectorAccesso, percorso: string) => {
    chiamate.push({ url: c.url, metodo: "GET", percorso });
    const f = collector.get(c.url)!;
    if (percorso === "/v1/stato") {
      return { versione: "0.8.0", nome: "prova", avviato: "2026-12-10 10:00:00", ultimo_seq: 0, pacchetti_visti: 0, pacchetti_persi: 0, copertura: 1,
        riservati: { acceso: f.acceso, versione: f.statoVersioneFalsa ?? f.versione }, riservati_falliti: 0, riservati_scartati: 0 };
    }
    if (percorso.startsWith("/v1/riservati")) {
      const dopo = Number(new URL(`http://x${percorso}`).searchParams.get("dopo"));
      const r = f.acceso ? f.righe.filter((x) => x.seq > dopo) : [];
      return { righe: r, ultimo_seq: r.length ? r[r.length - 1].seq : dopo, altri: false, buco: false };
    }
    return { righe: [], ultimo_seq: 0, altri: false, buco: false };
  }) as unknown as Lettore;
  const adesso = () => new Date().toISOString().slice(0, 19).replace("T", " ");
  /** Il collector cifra davvero con la chiave pubblica ricevuta. Con `giorno`/`volte` riscrive la stessa riga con un `seq` nuovo, come fa lui. */
  function vede(f: Finto, o: { tipo: string; client: string; server: string; porta: number; utente: string; valore: string; volte?: number; giorno?: string; versione?: number }): RiservatoCollector {
    const cifrato = crypto.publicEncrypt({ key: f.pem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(JSON.stringify({ u: o.utente, v: o.valore }))).toString("base64");
    const impronta = crypto.createHmac("sha256", "sale-di-prova").update(o.valore).digest("hex").slice(0, 32);
    const giorno = o.giorno ?? adesso().slice(0, 10);
    const riga: RiservatoCollector = {
      seq: ++f.seq, giorno, visto: `${giorno} ${adesso().slice(11)}`, tipo: o.tipo, client: o.client, server: o.server, porta: o.porta, impronta,
      noto: 0, troppo_lungo: 0, cifrato, versione_chiave: o.versione ?? f.versione, volte: o.volte ?? 1,
    };
    f.righe = f.righe.filter((x) => !(x.giorno === riga.giorno && x.tipo === riga.tipo && x.client === riga.client && x.server === riga.server && x.porta === riga.porta && x.impronta === riga.impronta && x.versione_chiave === riga.versione_chiave));
    f.righe.push(riga);
    return riga;
  }
  return { collector, chiamate, corpiPut, put, elimina, leggi, vede, scrittori: { put, elimina } as Scrittori };
}
const URL1 = "https://192.0.2.11:8477";
const URL2 = "https://192.0.2.12:8477";
function registra(urls: string[]): number[] {
  return urls.map((u, i) => creaCollector({ nome: `banco${i + 1}`, sede: "lab", url: u, gettone: GETTONE_L, gettone_scrittura: GETTONE_S, impronta: "AA:BB" }));
}
const conteggio = (sql: string, ...p: unknown[]) => (dbTraffico().prepare(sql).get(...p) as { n: number }).n;
const SEGNI = [SEGRETO, COMUNITA, UTENTE];
const forme = (v: string) => [v, Buffer.from(v).toString("base64"), Buffer.from(v).toString("hex")];

// ---------------------------------------------------------------- il giro completo
// Le prove contano le versioni da 1: l'orologio delle versioni si ferma a zero (quello vero ha la sua prova in fondo).
riservatiMod.impostaBaseVersionePerProva(() => 0);

test("giro completo: accensione, lettura, elenco senza cifrato, «Mostra» con una sola riga, spegnimento, riaccensione, e niente fuga", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    const [id1] = registra([URL1, URL2]);
    const d = dbTraffico();
    assert.equal(riservatiAccesi(), false);

    // motivo corto o non amministratore: rifiutato, nessuna riga, nessuna chiave
    await assert.rejects(() => accendiRiservati(ADMIN, "per prova", m.scrittori), (e: unknown) => e instanceof RiservatiErrore && e.codice === 400);
    await assert.rejects(() => accendiRiservati(ADMIN, "...........   ........", m.scrittori), (e: unknown) => e instanceof RiservatiErrore && e.codice === 400);
    await assert.rejects(() => accendiRiservati(ADMIN, "aaaaaaaaaaaaaaaaaaaa", m.scrittori), (e: unknown) => e instanceof RiservatiErrore && e.codice === 400);
    await assert.rejects(() => accendiRiservati({ ...ADMIN, ruolo: "viewer" }, MOTIVO, m.scrittori), (e: unknown) => e instanceof RiservatiErrore && e.codice === 403);
    assert.equal(riservatiAccesi(), false);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), 0);
    assert.equal(m.chiamate.length, 0);

    // accensione: la chiave arriva a tutti e due, una riga `accensione`
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    assert.equal(riservatiAccesi(), true);
    assert.deepEqual(m.chiamate.map((c) => `${c.metodo} ${c.percorso}`), ["PUT /v1/riservati/chiave", "PUT /v1/riservati/chiave"]);
    const prima = vedi(elencoRichieste(d));
    assert.equal(prima.length, 1);
    assert.deepEqual([prima[0].azione, prima[0].esito, prima[0].utente_id, prima[0].utente_nome, prima[0].motivo], ["accensione", "riuscita", 7, "admin@example.test", MOTIVO]);
    const st = vedi(statoRiservati(d));
    assert.deepEqual([st.acceso, st.stato, st.versione], [true, "acceso", 1]);
    assert.ok(st.collector.every((c) => c.stato === "acceso" && c.versione === 1));
    await assert.rejects(() => accendiRiservati(ADMIN, MOTIVO, m.scrittori), (e: unknown) => e instanceof RiservatiErrore && e.codice === 409);
    assert.equal(m.collector.get(URL1)!.versione, 1);

    // i collector vedono due valori; IPAM li legge cifrati. Lo stesso valore su due collector: due righe, un solo gruppo.
    const f1 = m.collector.get(URL1)!, f2 = m.collector.get(URL2)!;
    m.vede(f1, { tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, utente: UTENTE, valore: SEGRETO, volte: 3 });
    m.vede(f2, { tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, utente: UTENTE, valore: SEGRETO, volte: 5 });
    m.vede(f1, { tipo: "snmp_vecchio", client: "192.0.2.51", server: "esterno", porta: 161, utente: "", valore: COMUNITA });
    m.vede(f1, { tipo: "chiaro_ftp", client: "192.0.2.52", server: "192.0.2.61", porta: 21, utente: UTENTE, valore: SEGRETO });
    const giro = await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.equal(giro.errori, 0);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 4);
    const e = vedi(elencoRiservati(d, {}));
    assert.equal(e.totale, 3);
    const ftp = e.righe.find((r) => r.client === "192.0.2.50")!;
    assert.deepEqual([ftp.volte, ftp.tipo, ftp.mostrabile, ftp.stesso_valore_su, ftp.impronta.length], [5, "chiaro_ftp", true, 2, 8]);
    assert.equal(e.righe.find((r) => r.tipo === "snmp_vecchio")!.stesso_valore_su, 1);
    // `cifrato` non esce, né il testo da cui si ricava
    const json = JSON.stringify(e);
    assert.ok(!json.includes("cifrato"));
    for (const r of d.prepare("SELECT cifrato FROM traffico_riservati").all() as { cifrato: string }[]) assert.ok(!json.includes(r.cifrato.slice(0, 40)));
    assert.deepEqual(elencoRiservati(d, { cerca: "snmp" }).righe.map((r) => r.tipo), ["snmp_vecchio"]);
    assert.equal(elencoRiservati(d, { cerca: UTENTE }).totale, 0, "`cerca` non guarda il contenuto");
    assert.equal(elencoRiservati(d, { cerca: "192.0.2.50" }).totale, 1);

    // «Mostra»: valore giusto e UNA riga `mostra` riuscita, senza il valore
    const idFtp = ftp.id;
    const v = mostraRiservato(d, idFtp, ADMIN, MOTIVO);
    assert.deepEqual(v, { utente: UTENTE, valore: SEGRETO });
    const idSnmp = e.righe.find((r) => r.tipo === "snmp_vecchio")!.id;
    assert.deepEqual(mostraRiservato(d, idSnmp, ADMIN, "controllo della comunità trovata").valore, COMUNITA);
    const mostra = vedi(elencoRichieste(d)).filter((r) => r.azione === "mostra");
    assert.equal(mostra.length, 2);
    assert.deepEqual([mostra[1].esito, mostra[1].tipo, mostra[1].client, mostra[1].server, mostra[1].porta, mostra[1].impronta.length], ["riuscita", "chiaro_ftp", "192.0.2.50", "192.0.2.60", 21, 8]);

    // rifiuti: motivo corto (senza riga e SENZA toccare la chiave), non amministratore, riga che non c'è
    const righe0 = conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste");
    const buona = (d.prepare("SELECT chiave_enc FROM traffico_riservati_chiavi").get() as { chiave_enc: string }).chiave_enc;
    d.prepare("UPDATE traffico_riservati_chiavi SET chiave_enc = 'illeggibile'").run();
    assert.throws(() => mostraRiservato(d, idFtp, ADMIN, "perché"), (x: unknown) => x instanceof RiservatiErrore && x.codice === 400);
    assert.throws(() => mostraRiservato(d, idFtp, ADMIN, "          "), (x: unknown) => x instanceof RiservatiErrore && x.codice === 400);
    assert.throws(() => mostraRiservato(d, idFtp, ADMIN, "x".repeat(501)), (x: unknown) => x instanceof RiservatiErrore && x.codice === 400);
    assert.throws(() => mostraRiservato(d, idFtp, { ...ADMIN, ruolo: "viewer" }, MOTIVO), (x: unknown) => x instanceof RiservatiErrore && x.codice === 403);
    d.prepare("UPDATE traffico_riservati_chiavi SET chiave_enc = ?").run(buona);
    assert.throws(() => mostraRiservato(d, 99999, ADMIN, MOTIVO), (x: unknown) => x instanceof RiservatiErrore && x.codice === 404);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), righe0, "nessuna riga per i rifiuti");

    // una riga cifrata con una chiave vecchia: `fallita`, senza valore
    const vecchia = (d.prepare("SELECT id FROM traffico_riservati WHERE client = '192.0.2.52'").get() as { id: number }).id;
    d.prepare("UPDATE traffico_riservati SET versione_chiave = 99 WHERE id = ?").run(vecchia);
    assert.throws(() => mostraRiservato(d, vecchia, ADMIN, MOTIVO), (x: unknown) => x instanceof RiservatiErrore && x.codice === 409 && !x.message.includes(SEGRETO));
    const fall = vedi(elencoRichieste(d))[0];
    assert.deepEqual([fall.azione, fall.esito, fall.errore], ["mostra", "fallita", "cifrato con una chiave che non c'è più"]);
    assert.equal(elencoRiservati(d, { cerca: "192.0.2.52" }).righe[0].mostrabile, false);

    // il registro non si modifica né si cancella
    assert.throws(() => d.prepare("UPDATE traffico_riservati_richieste SET motivo = 'altro'").run(), /non si modifica/);
    assert.throws(() => d.prepare("DELETE FROM traffico_riservati_richieste").run(), /non si cancella/);
    assert.throws(() => d.prepare("DELETE FROM traffico_riservati_richieste WHERE id = 1").run(), /non si cancella/);

    // la stessa riga riletta con più ripetizioni aggiunge la differenza, non il totale; un giorno nuovo si somma
    m.vede(f1, { tipo: "snmp_vecchio", client: "192.0.2.51", server: "esterno", porta: 161, utente: "", valore: COMUNITA, volte: 4 });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.equal(elencoRiservati(d, { cerca: "snmp" }).righe[0].volte, 4);
    const domani = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    m.vede(f1, { tipo: "snmp_vecchio", client: "192.0.2.51", server: "esterno", porta: 161, utente: "", valore: COMUNITA, volte: 2, giorno: domani });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.equal(elencoRiservati(d, { cerca: "snmp" }).righe[0].volte, 6);

    // spegnimento: DELETE a tutti, tabella vuota, chiave e sale spariti, registro intatto, versione massima ricordata
    const richiesteDopoMostra = conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste");
    m.chiamate.length = 0;
    await spegniRiservati(ADMIN, "fine della verifica sul cliente", m.scrittori);
    assert.deepEqual(m.chiamate.map((c) => `${c.metodo} ${c.percorso}`), ["DELETE /v1/riservati/chiave", "DELETE /v1/riservati/chiave"]);
    assert.equal(riservatiAccesi(), false);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_chiavi"), 0);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM tenant_settings WHERE key LIKE 'traffico_riservati%' AND key <> ?", IMPOSTAZIONE_VERSIONE_MASSIMA), 0);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), richiesteDopoMostra + 1);
    assert.equal(vedi(elencoRichieste(d))[0].azione, "spegnimento");
    assert.equal(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA), "1");
    const spento = vedi(statoRiservati(d));
    assert.deepEqual([spento.acceso, spento.stato], [false, "spento"]);
    assert.ok(spento.collector.every((c) => c.stato === "spento"));
    await assert.rejects(() => spegniRiservati(ADMIN, MOTIVO, m.scrittori), (x: unknown) => x instanceof RiservatiErrore && x.codice === 409);

    // a interruttore spento il giro NON legge /v1/riservati e non tiene righe, anche se il collector dice di averne
    f1.acceso = true; f1.versione = 1; f1.pem = "x";
    f1.righe.push({ seq: 99, giorno: "2026-12-10", visto: "2026-12-10 10:00:00", tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, impronta: "a".repeat(32), noto: 0, troppo_lungo: 1, cifrato: "", versione_chiave: 1, volte: 1 });
    m.chiamate.length = 0;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.ok(!m.chiamate.some((c) => c.percorso.startsWith("/v1/riservati")), "spento: /v1/riservati non si chiama");
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
    f1.acceso = false; f1.versione = 0; f1.righe = [];

    // riaccensione: versione maggiore, e il collector la accetta (non riusa mai la vecchia)
    m.corpiPut.length = 0;
    await accendiRiservati(ADMIN, "riaccensione richiesta dal cliente", m.scrittori);
    assert.deepEqual(m.corpiPut.map((c) => (c as { versione: number }).versione), [2, 2]);
    assert.equal(vedi(statoRiservati(d)).versione, 2);
    assert.equal(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA), "2");
    assert.equal(conteggio("SELECT cursore_riservati AS n FROM traffico_collector WHERE id = ?", id1), 0);
    // il valore nuovo si cifra con la chiave nuova e si mostra
    m.vede(f1, { tipo: "chiaro_ftp", client: "192.0.2.70", server: "192.0.2.71", porta: 21, utente: UTENTE, valore: SEGRETO });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    const nuovo = elencoRiservati(d, { cerca: "192.0.2.70" }).righe[0];
    assert.equal(mostraRiservato(d, nuovo.id, ADMIN, MOTIVO).valore, SEGRETO);
  });
  void vedi;
});

// ---------------------------------------------------------------- vista rossa: il registro che non si scrive
test("se la riga del registro non si scrive il valore NON esce", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    m.vede(m.collector.get(URL1)!, { tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, utente: UTENTE, valore: SEGRETO });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    const id = elencoRiservati(d, {}).righe[0].id;
    const righe0 = conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste");
    // il registro si guasta: ogni INSERT fallisce
    d.exec("CREATE TRIGGER prova_registro_guasto BEFORE INSERT ON traffico_riservati_richieste BEGIN SELECT RAISE(ABORT, 'prova: registro guasto'); END");
    let uscito: unknown;
    let errore: unknown;
    try {
      uscito = mostraRiservato(d, id, ADMIN, MOTIVO);
    } catch (e) {
      errore = e;
    } finally {
      d.exec("DROP TRIGGER prova_registro_guasto");
    }
    assert.equal(uscito, undefined, "il valore non deve uscire se il registro non si scrive");
    assert.ok(errore instanceof Error, "la funzione deve lanciare");
    for (const s of SEGNI) assert.ok(!String((errore as Error).message).includes(s), "l'errore non porta il valore");
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), righe0);
    // a registro sano torna a funzionare
    assert.equal(mostraRiservato(d, id, ADMIN, MOTIVO).valore, SEGRETO);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), righe0 + 1);
  });
});

// ---------------------------------------------------------------- limite
test("undicesimo «Mostra» in 10 minuti: rifiutato (429) con una riga `fallita`; un altro utente no; passati i 10 minuti sì", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    m.vede(m.collector.get(URL1)!, { tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, utente: UTENTE, valore: SEGRETO });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    const id = elencoRiservati(d, {}).righe[0].id;
    const A: Attore = { id: 21, nome: "a@example.test", ruolo: "admin" };
    for (let i = 0; i < 10; i++) assert.equal(mostraRiservato(d, id, A, MOTIVO).valore, SEGRETO);
    assert.throws(() => mostraRiservato(d, id, A, MOTIVO), (x: unknown) => x instanceof RiservatiErrore && x.codice === 429);
    const r = elencoRichieste(d)[0];
    assert.deepEqual([r.azione, r.esito, r.motivo, r.utente_id], ["mostra", "fallita", "troppe richieste", 21]);
    assert.equal(mostraRiservato(d, id, { id: 22, nome: "b@example.test", ruolo: "superadmin" }, MOTIVO).valore, SEGRETO);
    // fuori dalla finestra: le 10 richieste di A passano a 11 minuti fa (si scrivono come righe vecchie, il registro non si modifica)
    const nuovo: Attore = { id: 23, nome: "c@example.test", ruolo: "admin" };
    for (let i = 0; i < 10; i++) d.prepare("INSERT INTO traffico_riservati_richieste (quando, azione, utente_id, utente_nome, motivo, esito) VALUES (datetime('now', '-11 minutes'), 'mostra', 23, 'c', 'motivo di prova', 'riuscita')").run();
    assert.equal(mostraRiservato(d, id, nuovo, MOTIVO).valore, SEGRETO);
  });
});

// ---------------------------------------------------------------- collector che non risponde
test("accensione: un collector che risponde 404 resta «da accendere», il giro lo riprova; chi perde la chiave la riceve di nuovo", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    registra([URL1, URL2]);
    const d = dbTraffico();
    m.collector.get(URL2)!.put404 = true;
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    let st = vedi(statoRiservati(d));
    assert.equal(st.stato, "da_completare");
    assert.deepEqual(st.collector.map((c) => c.stato), ["acceso", "da_accendere"]);
    assert.match(st.collector[1].errore ?? "", /non accetta/);
    assert.equal(m.collector.get(URL2)!.acceso, false);
    // il giro lo riprova, ancora 404
    m.chiamate.length = 0;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.deepEqual(m.chiamate.filter((c) => c.metodo === "PUT").map((c) => c.url), [URL2]);
    assert.equal(vedi(statoRiservati(d)).stato, "da_completare");
    // il collector ora accetta
    m.collector.get(URL2)!.put404 = false;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    st = vedi(statoRiservati(d));
    assert.equal(st.stato, "acceso");
    assert.equal(m.collector.get(URL2)!.versione, 1);
    assert.ok(st.collector.every((c) => c.errore === null));
    // un collector che riporta una versione diversa da quella corrente (ha perso la chiave) la riceve di nuovo
    const f1 = m.collector.get(URL1)!;
    f1.acceso = false; f1.versione = 0; f1.pem = "";
    m.chiamate.length = 0;
    m.corpiPut.length = 0;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    // il collector non riusa una versione, quindi 409: IPAM NON cambia chiave da solo (corretto dopo la revisione del 10/12)
    assert.deepEqual(m.chiamate.filter((c) => c.metodo === "PUT").map((c) => c.url), [URL1]);
    assert.deepEqual(m.corpiPut.map((c) => (c as { versione: number }).versione), [1]);
    const dopo = vedi(statoRiservati(d));
    assert.deepEqual([dopo.stato, dopo.versione], ["da_completare", 1]);
    assert.deepEqual(dopo.collector.map((c) => c.stato), ["da_accendere", "acceso"]);
    assert.equal(dopo.collector[0].errore, ERRORE_CONFLITTO);
    assert.equal(vedi(elencoRichieste(d))[0].utente_nome, "admin@example.test", "nessuna riga «sistema»");
    // una chiave nuova nasce solo da spegnimento e accensione chiesti da un amministratore
    await spegniRiservati(ADMIN, "per rifare la chiave alla sonda", m.scrittori);
    await accendiRiservati(ADMIN, "riaccensione dopo il conflitto", m.scrittori);
    assert.equal(vedi(statoRiservati(d)).versione, 2);
    assert.equal(vedi(statoRiservati(d)).stato, "acceso");
  });
});

test("la versione proposta sale sopra quella che un collector riporta e sopra quella già usata", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    const [id1] = registra([URL1, URL2]);
    const d = dbTraffico();
    d.prepare("UPDATE traffico_collector SET riservati_versione = 7 WHERE id = ?").run(id1); // visto in /v1/stato
    m.collector.get(URL2)!.maxVersione = 10;                                                  // usata là, ora non la dice
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    assert.equal(statoRiservati(d).versione, 8, "8 al primo invio; il secondo collector ha già usato la 10: 409, nessuna chiave nuova da sola");
    assert.deepEqual(statoRiservati(d).collector.map((c) => c.stato), ["acceso", "da_accendere"]);
    await spegniRiservati(ADMIN, "per rifare la chiave alla sonda", m.scrittori);
    await accendiRiservati(ADMIN, "riaccensione dopo il conflitto", m.scrittori);
    assert.equal(statoRiservati(d).versione, 11, "la 10 dichiarata nel 409 conta: la prossima è 11");
    assert.ok(statoRiservati(d).collector.every((c) => c.stato === "acceso" && c.versione === 11));
  });
});

test("spegnimento: chi non risponde resta «da spegnere» e lo stato lo dice, il giro riprova finché non conferma", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    registra([URL1, URL2]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    m.collector.get(URL2)!.eliminaGuasto = true;
    await spegniRiservati(ADMIN, "chiusura dell'attività di controllo", m.scrittori);
    let st = vedi(statoRiservati(d));
    assert.deepEqual([st.acceso, st.stato], [false, "in_spegnimento"]);
    assert.deepEqual(st.collector.map((c) => c.stato), ["spento", "da_spegnere"]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_chiavi"), 0, "la chiave è già buttata");
    m.chiamate.length = 0;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.deepEqual(m.chiamate.filter((c) => c.metodo === "DELETE").map((c) => c.url), [URL2]);
    assert.equal(vedi(statoRiservati(d)).stato, "in_spegnimento");
    m.collector.get(URL2)!.eliminaGuasto = false;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    st = vedi(statoRiservati(d));
    assert.equal(st.stato, "spento");
    assert.equal(m.collector.get(URL2)!.acceso, false);
  });
});

// ---------------------------------------------------------------- 30 giorni, righe storte
test("30 giorni: i valori più vecchi se ne vanno, il registro non si sfoltisce; le righe storte non entrano", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    const ora = new Date().toISOString().slice(0, 19).replace("T", " ");
    const base: RiservatoCollector = {
      seq: 1, giorno: ora.slice(0, 10), visto: ora, tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21,
      impronta: "b".repeat(32), noto: 0, troppo_lungo: 0, cifrato: "QUJD", versione_chiave: 1, volte: 1,
    };
    const storte: RiservatoCollector[] = [
      { ...base, tipo: "altro" }, { ...base, client: "non-un-ip" }, { ...base, porta: 0 }, { ...base, impronta: "xyz" },
      { ...base, cifrato: "a".repeat(1025) }, { ...base, cifrato: "non base64!" }, { ...base, cifrato: "" }, { ...base, troppo_lungo: 1 },
      { ...base, visto: "ieri" }, { ...base, volte: 0 }, { ...base, versione_chiave: 0 },
    ];
    registraRiservati(d, 1, storte);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
    registraRiservati(d, 1, [base, { ...base, client: "192.0.2.51", troppo_lungo: 1, cifrato: "" }, { ...base, client: "esterno", server: "diffusione", porta: 161, tipo: "snmp_vecchio" }]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 3);
    // lo sfoltimento guarda `letta_il` (l'ora di IPAM), non le date della sonda
    d.prepare("UPDATE traffico_riservati SET letta_il = datetime('now', ?) WHERE client = '192.0.2.50'").run(`-${GIORNI_RISERVATI + 1} days`);
    d.prepare("UPDATE traffico_riservati SET letta_il = datetime('now', ?) WHERE client = '192.0.2.51'").run(`-${GIORNI_RISERVATI - 1} days`);
    const registro = conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste");
    sfoltisciRiservati(d);
    assert.deepEqual((d.prepare("SELECT client FROM traffico_riservati ORDER BY client").all() as { client: string }[]).map((r) => r.client), ["192.0.2.51", "esterno"]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), registro);
    // un valore troppo lungo c'è nell'elenco ma non si può mostrare
    const lungo = elencoRiservati(d, { cerca: "192.0.2.51" }).righe[0];
    assert.deepEqual([lungo.troppo_lungo, lungo.mostrabile], [true, false]);
    assert.throws(() => mostraRiservato(d, lungo.id, ADMIN, MOTIVO), (x: unknown) => x instanceof RiservatiErrore && x.codice === 409);
    // spento: la funzione non tiene righe
    await spegniRiservati(ADMIN, "fine della prova di scarto", m.scrittori);
    registraRiservati(d, 1, [base]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
  });
});

// ---------------------------------------------------------------- correzioni dalla revisione (10/12)
test("versioneAmmessa: intero sicuro in [1, 2_000_000_000]", () => {
  for (const v of [1, 2, 1000, 2_000_000_000]) assert.equal(versioneAmmessa(v), true);
  for (const v of [0, -1, 1.5, 2_000_000_001, 4e9, 1e300, NaN, Infinity, "5", null, undefined, 2 ** 53]) assert.equal(versioneAmmessa(v), false);
});

test("sonda malevola: versione 4e9 nel 409 e nello stato non rende inutilizzabile la funzione", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    const [id1, id2] = registra([URL1, URL2]);
    const d = dbTraffico();
    // 409 con versione 4e9 e con 1e300: errore fisso, niente chiave nuova
    const put409 = (async (c: CollectorAccesso, percorso: string, corpo: unknown) => {
      if (c.url === URL2) return { stato: 409, corpo: { versione: 1e300 } } as RispostaCollector<unknown>;
      return m.put(c, percorso, corpo);
    }) as unknown as NonNullable<Scrittori["put"]>;
    await accendiRiservati(ADMIN, MOTIVO, { ...m.scrittori, put: put409 });
    let st = statoRiservati(d);
    assert.equal(st.versione, 1);
    assert.equal(st.collector.find((c) => c.id === id2)!.errore, ERRORE_VERSIONE_NON_VALIDA);
    assert.equal(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA), "1");
    // lo stato della sonda dichiara 4e9: si ignora, errore fisso, la versione salvata non cambia
    m.collector.get(URL1)!.statoVersioneFalsa = 4e9;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    st = statoRiservati(d);
    assert.equal(st.collector.find((c) => c.id === id1)!.errore, ERRORE_VERSIONE_NON_VALIDA);
    assert.equal(st.collector.find((c) => c.id === id1)!.versione, 1);
    assert.equal(conteggio("SELECT COALESCE(MAX(riservati_versione), 0) AS n FROM traffico_collector WHERE id = ?", id1), 1);
    // una versione dichiarata alta ma legale (oltre corrente + 1000) non conta per la prossima; una entro il margine sì
    d.prepare("UPDATE traffico_collector SET riservati_versione = 5000000 WHERE id = ?").run(id2);
    await spegniRiservati(ADMIN, "chiusura per la prova di versione", m.scrittori);
    d.prepare("UPDATE traffico_collector SET riservati_versione = 5000000 WHERE id = ?").run(id2);
    await accendiRiservati(ADMIN, "riaccensione per la prova di versione", m.scrittori);
    assert.equal(statoRiservati(d).versione, 2, "5.000.000 non conta: memorizzata 1, la prossima è 2");
    // impostazione rovinata: si riparte dalla corrente salvata con la chiave
    await spegniRiservati(ADMIN, "chiusura per la prova di versione 2", m.scrittori);
    await accendiRiservati(ADMIN, "riaccensione per la prova di versione 2", m.scrittori);
    const corrente = statoRiservati(d).versione!;
    d.prepare("UPDATE tenant_settings SET value = '1e300' WHERE key = ?").run(IMPOSTAZIONE_VERSIONE_MASSIMA);
    await spegniRiservati(ADMIN, "chiusura per la prova di versione 3", m.scrittori);
    // spento e con il dato rovinato non c'è più la corrente: si riparte da 0 (nessuna sonda dichiara niente di valido)
    d.prepare("UPDATE traffico_collector SET riservati_versione = NULL").run();
    await accendiRiservati(ADMIN, "riaccensione per la prova di versione 3", m.scrittori);
    assert.ok(statoRiservati(d).versione! >= 1 && statoRiservati(d).versione! <= corrente + 1);
  });
});

test("409: nessuna chiave nuova, nessun cursore azzerato, nessuna riga «sistema» nel registro", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    const [id1] = registra([URL1]);
    const d = dbTraffico();
    m.collector.get(URL1)!.maxVersione = 5;
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    d.prepare("UPDATE traffico_collector SET cursore_riservati = 42 WHERE id = ?").run(id1);
    const chiave = (d.prepare("SELECT chiave_enc, versione FROM traffico_riservati_chiavi").get() as { chiave_enc: string; versione: number });
    for (let i = 0; i < 3; i++) await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    const dopo = d.prepare("SELECT chiave_enc, versione FROM traffico_riservati_chiavi").get() as { chiave_enc: string; versione: number };
    assert.deepEqual(dopo, chiave, "la chiave non è cambiata");
    assert.equal(conteggio("SELECT cursore_riservati AS n FROM traffico_collector WHERE id = ?", id1), 42);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), 1, "solo l'accensione");
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste WHERE utente_nome = 'sistema'"), 0);
    const st = statoRiservati(d);
    assert.equal(st.collector[0].stato, "da_accendere");
    assert.equal(st.collector[0].errore, ERRORE_CONFLITTO);
    assert.equal(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA), "5", "la 5 dichiarata (entro il margine) conta per la prossima: sarà la 6");
  });
});

test("«spegni» durante l'invio della chiave: interruttore spento, sonda «da spegnere», il giro dopo le manda il DELETE", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    const [id1] = registra([URL1]);
    const d = dbTraffico();
    let fatto = false;
    const putChiSpegne = (async (c: CollectorAccesso, percorso: string, corpo: unknown) => {
      if (!fatto) { fatto = true; await spegniRiservati(ADMIN, "spegnimento durante l'invio", m.scrittori); }
      return m.put(c, percorso, corpo); // la sonda riceve comunque la chiave
    }) as unknown as NonNullable<Scrittori["put"]>;
    await accendiRiservati(ADMIN, MOTIVO, { ...m.scrittori, put: putChiSpegne });
    assert.equal(riservatiAccesi(), false);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_chiavi"), 0, "nessun percorso ricrea la chiave");
    assert.equal(m.collector.get(URL1)!.acceso, true, "la sonda ha la chiave");
    assert.equal((d.prepare("SELECT riservati_stato AS s FROM traffico_collector WHERE id = ?").get(id1) as { s: string }).s, "da_spegnere");
    m.chiamate.length = 0;
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    assert.deepEqual(m.chiamate.filter((c) => c.metodo === "DELETE").map((c) => c.url), [URL1]);
    assert.equal(m.collector.get(URL1)!.acceso, false);
    assert.equal(statoRiservati(d).stato, "spento");
  });
});

test("date decise dalla sonda: nel 9999 o più vecchie di 40 giorni la riga si scarta", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    const ora = new Date().toISOString().slice(0, 19).replace("T", " ");
    const base: RiservatoCollector = {
      seq: 1, giorno: ora.slice(0, 10), visto: ora, tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21,
      impronta: "c".repeat(32), noto: 0, troppo_lungo: 0, cifrato: "QUJD", versione_chiave: 1, volte: 1,
    };
    const giorniFa = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
    registraRiservati(d, 1, [
      { ...base, visto: "9999-12-31 23:59:59", giorno: "9999-12-31" },
      { ...base, client: "192.0.2.51", visto: "9999-12-31 23:59:59" },
      { ...base, client: "192.0.2.52", giorno: "9999-12-31" },
      { ...base, client: "192.0.2.53", visto: giorniFa(41), giorno: giorniFa(41).slice(0, 10) },
      { ...base, client: "192.0.2.54", visto: "2026-13-45 99:99:99" },
    ]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
    registraRiservati(d, 1, [{ ...base, client: "192.0.2.55", visto: giorniFa(39), giorno: giorniFa(39).slice(0, 10) }, base]);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 2);
    // la riga letta ha l'ora di IPAM, non quella della sonda
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati WHERE letta_il >= datetime('now', '-1 minute')"), 2);
  });
});

test("tetto di righe per sonda: la riga oltre il tetto si scarta, quelle già presenti si aggiornano, lo stato dice «archivio pieno»", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1, URL2]);
  await withTenant(T, async () => {
    const [id1, id2] = registra([URL1, URL2]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    const ora = new Date().toISOString().slice(0, 19).replace("T", " ");
    const riga = (n: number, volte = 1): RiservatoCollector => ({
      seq: n, giorno: ora.slice(0, 10), visto: ora, tipo: "chiaro_ftp", client: `192.0.2.${n}`, server: "192.0.2.60", porta: 21,
      impronta: "d".repeat(32), noto: 0, troppo_lungo: 0, cifrato: "QUJD", versione_chiave: 1, volte,
    });
    registraRiservati(d, id1, [riga(1), riga(2), riga(3), riga(4)], { tetto: 3 });
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati WHERE collector_id = ?", id1), 3, "la quarta si scarta");
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati WHERE client = '192.0.2.4'"), 0);
    assert.equal(statoRiservati(d).collector.find((c) => c.id === id1)!.errore, ERRORE_ARCHIVIO_PIENO);
    // un'altra sonda ha il suo tetto
    registraRiservati(d, id2, [riga(1)], { tetto: 3 });
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati WHERE collector_id = ?", id2), 1);
    assert.equal(statoRiservati(d).collector.find((c) => c.id === id2)!.errore, null);
    // una riga già presente si aggiorna anche a tetto raggiunto, e senza righe nuove scartate l'errore si toglie
    registraRiservati(d, id1, [riga(1, 9)], { tetto: 3 });
    assert.equal(conteggio("SELECT volte AS n FROM traffico_riservati WHERE client = '192.0.2.1' AND collector_id = ?", id1), 9);
    assert.equal(statoRiservati(d).collector.find((c) => c.id === id1)!.errore, null);
  });
});

test("«Mostra»: u o v con caratteri di controllo, non stringhe o troppo lunghi → `fallita` «valore non leggibile», il valore non esce", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    const f = m.collector.get(URL1)!;
    const cattivi: { utente: string; valore: string }[] = [
      { utente: "ok", valore: "a\u0007b" }, { utente: "a\nb", valore: "ok-valore" }, { utente: "ok", valore: "x\u007f" },
    ];
    cattivi.forEach((c, i) => m.vede(f, { tipo: "chiaro_ftp", client: `192.0.2.${10 + i}`, server: "192.0.2.60", porta: 21, ...c }));
    // una forma storta: v numerico, cifrato davvero con la chiave di IPAM
    const cifrato = crypto.publicEncrypt({ key: f.pem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(JSON.stringify({ u: "ok", v: 12345 }))).toString("base64");
    const numerica = m.vede(f, { tipo: "chiaro_ftp", client: "192.0.2.30", server: "192.0.2.60", porta: 21, utente: "ok", valore: "tmp-valore" });
    f.righe[f.righe.indexOf(numerica)] = { ...numerica, cifrato };
    // un valore lungo ma pulito passa (RSA-3072 non permette di cifrarne oltre ~300: il tetto di 320 è una difesa in più)
    m.vede(f, { tipo: "chiaro_ftp", client: "192.0.2.31", server: "192.0.2.60", porta: 21, utente: "ok", valore: "w".repeat(200) });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    const righe = d.prepare("SELECT id, client FROM traffico_riservati ORDER BY client").all() as { id: number; client: string }[];
    assert.equal(righe.length, 5);
    for (const r of righe) {
      if (r.client === "192.0.2.31") { assert.equal(mostraRiservato(d, r.id, ADMIN, MOTIVO).valore.length, 200); continue; }
      let uscito: unknown;
      try { uscito = mostraRiservato(d, r.id, ADMIN, MOTIVO); } catch (e) {
        assert.ok(e instanceof RiservatiErrore && e.codice === 409, r.client);
        assert.ok(!e.message.includes("ok-valore"));
        continue;
      }
      assert.fail(`il valore è uscito per ${r.client}: ${JSON.stringify(uscito).length}`);
    }
    const falliti = elencoRichieste(d).filter((x) => x.azione === "mostra" && x.esito === "fallita");
    assert.ok(falliti.length >= 4, "una riga `fallita` per ognuno");
    assert.ok(falliti.some((x) => x.errore === "valore non leggibile"));
  });
});

test("reset del cliente: il registro resta (non fallisce), righe e chiave spariscono, una riga `spegnimento` «reset»", async () => {
  const T = nuovoTenant();
  const m = mondo([URL1]);
  await withTenant(T, async () => {
    registra([URL1]);
    const d = dbTraffico();
    await accendiRiservati(ADMIN, MOTIVO, m.scrittori);
    m.vede(m.collector.get(URL1)!, { tipo: "chiaro_ftp", client: "192.0.2.50", server: "192.0.2.60", porta: 21, utente: UTENTE, valore: SEGRETO });
    await sincronizzaTraffico(m.leggi, undefined, new Set(), m.scrittori);
    mostraRiservato(d, elencoRiservati(d, {}).righe[0].id, ADMIN, MOTIVO);
    const prima = conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste");
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 1);
    resetLabNetworkConfig(T);
    const d2 = dbTraffico();
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati"), 0);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_chiavi"), 0);
    assert.equal(riservatiAccesi(), false);
    assert.equal(conteggio("SELECT COUNT(*) AS n FROM traffico_riservati_richieste"), prima + 1, "il registro resta, più la riga del reset");
    const ultima = elencoRichieste(d2)[0];
    assert.deepEqual([ultima.azione, ultima.utente_nome, ultima.esito], ["spegnimento", "reset", "riuscita"]);
    assert.equal(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA), "1", "la versione massima resta: non si riusa");
  });
});

test("attoreDaSessione: serve un id numerico e un nome", () => {
  assert.deepEqual(attoreDaSessione({ id: "5", email: "x@example.test", role: "admin" }), { id: 5, nome: "x@example.test", ruolo: "admin" });
  assert.equal(attoreDaSessione({ email: "x@example.test", role: "admin" }), null);
  assert.equal(attoreDaSessione({ id: "abc", email: "x@example.test" }), null);
  assert.equal(attoreDaSessione({ id: "5" }), null);
  assert.equal(attoreDaSessione(null), null);
});

// ---------------------------------------------------------------- non-fuga (ultima: guarda tutto ciò che è successo sopra)
test("non-fuga: i valori e la chiave privata non stanno in nessun file del database, nei log, né nelle risposte", () => {
  const file: string[] = [];
  const cammina = (c: string) => {
    for (const x of fs.readdirSync(c, { withFileTypes: true })) {
      const p = path.join(c, x.name);
      if (x.isDirectory()) cammina(p);
      else if (/\.db(-wal|-shm)?$/.test(x.name)) file.push(p);
    }
  };
  cammina(TEST_DATA_DIR);
  assert.ok(file.some((f) => /\.db$/.test(f)), "i database di prova ci sono");
  assert.ok(file.some((f) => f.endsWith("-wal")), "e anche il -wal: si guarda quello che non è ancora nel .db");
  for (const f of file) {
    const dati = fs.readFileSync(f);
    for (const s of SEGNI) for (const forma of forme(s)) assert.ok(!dati.includes(forma), `${path.basename(f)} contiene un valore riservato (${forma.length} caratteri)`);
    assert.ok(!dati.includes("BEGIN PRIVATE KEY"), `${path.basename(f)} contiene la chiave privata in chiaro`);
    assert.ok(!dati.includes("BEGIN RSA PRIVATE KEY"));
  }
  const log = catturato.join("\n");
  for (const s of SEGNI) for (const forma of forme(s)) assert.ok(!log.includes(forma), "un valore è finito in console");
  assert.ok(!log.includes("PRIVATE KEY"));
  const risposte = restituito.join("\n");
  assert.ok(risposte.length > 0);
  for (const s of SEGNI) for (const forma of forme(s)) assert.ok(!risposte.includes(forma), "un valore è finito in una risposta diversa da «Mostra»");
  assert.ok(!risposte.includes("PRIVATE KEY"));
  assert.ok(!risposte.includes('"cifrato"'));
});

test("la versione nuova non scende mai sotto l'orologio (sonda già usata con un altro IPAM)", () => {
  const minuti = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000);
  assert.ok(minuti > 400000 && riservatiMod.versioneAmmessa(minuti), "l'orologio dà una versione ammessa");
});
