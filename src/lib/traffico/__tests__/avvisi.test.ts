/**
 * Avvisi di Suricata (09/12/2026): sonda nota esclusa, massimo fra collector e somma fra finestre, riga storta
 * scartata, errore a metà pagina senza spostare il cursore, collector senza la rotta (404), gruppi.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/avvisi.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { creaCollector, dbTraffico, elencoCollector, sincronizzaTraffico, type Lettore } from "@/lib/traffico/lettura";
import { CollectorErrore } from "@/lib/traffico/collector-client";
import { avvisoValido, elencoAvvisi, gruppoAvviso, registraAvvisi, registraFirme, segnaAvviso, sfoltisciAvvisi, tipologiaAvviso, type AvvisoCollector } from "@/lib/traffico/avvisi";

const T = "TRAFFAVV0912";
after(() => { closeTenantDb(T); deleteTenantDatabase(T); closeHubDb(); });

const oggi = new Date().toISOString().slice(0, 10);
const avv = (extra: Partial<AvvisoCollector> = {}): AvvisoCollector => ({
  seq: 1, inizio: `${oggi} 10:00:00`, durata_s: 300, sid: 9000001, gid: 1, rev: 2, gravita: 1,
  client: "192.0.2.10", server: "198.51.100.20", proto: 6, porta: 80, verso: "to_server", app_proto: "http", volte: 4, ...extra,
});
const conta = (d: ReturnType<typeof dbTraffico>) => (d.prepare("SELECT COUNT(*) AS n FROM traffico_avvisi").get() as { n: number }).n;
const volte = (d: ReturnType<typeof dbTraffico>) => (d.prepare("SELECT volte FROM traffico_avvisi").get() as { volte: number }).volte;

test("una riga storta si scarta: IP, proto, porta, gravità, verso, volte, data", () => {
  assert.equal(avvisoValido(avv()), true);
  assert.equal(avvisoValido(avv({ client: "non-un-ip" })), false);
  assert.equal(avvisoValido(avv({ proto: 256 })), false);
  assert.equal(avvisoValido(avv({ porta: 70000 })), false);
  assert.equal(avvisoValido(avv({ gravita: 0 })), false);
  assert.equal(avvisoValido(avv({ verso: "boh" })), false);
  assert.equal(avvisoValido(avv({ volte: 0 })), false);
  assert.equal(avvisoValido(avv({ inizio: "ieri" })), false);
  withTenant(T, () => {
    const d = dbTraffico();
    registraAvvisi(d, 1, [avv({ client: "x" }), avv({ sid: 0 }), avv({ sid: 9000002 })]);
    assert.equal(conta(d), 1);
    d.exec("DELETE FROM traffico_avvisi; DELETE FROM traffico_avvisi_finestre");
  });
});

test("sonda nota scartata all'ingresso, anche una macchina messa a mano", () => {
  withTenant(T, () => {
    const d = dbTraffico();
    registraAvvisi(d, 1, [avv(), avv({ client: "10.0.0.5" })], new Set(["192.0.2.10"]));
    assert.deepEqual((d.prepare("SELECT client FROM traffico_avvisi").all() as { client: string }[]).map((r) => r.client), ["10.0.0.5"]);
    d.exec("DELETE FROM traffico_avvisi; DELETE FROM traffico_avvisi_finestre");
  });
});

test("due collector nella stessa finestra: il massimo; finestre diverse: la somma; una pagina ripetuta non somma", () => {
  withTenant(T, () => {
    const d = dbTraffico();
    registraAvvisi(d, 1, [avv({ volte: 4 })]);
    registraAvvisi(d, 2, [avv({ volte: 7 })]);   // stessa finestra, altro collector: sale a 7, non 11
    assert.equal(volte(d), 7);
    registraAvvisi(d, 1, [avv({ volte: 5 })]);   // ancora sotto il massimo
    registraAvvisi(d, 2, [avv({ volte: 7 })]);   // pagina riletta
    assert.equal(volte(d), 7);
    registraAvvisi(d, 1, [avv({ inizio: `${oggi} 10:05:00`, volte: 3 })]);
    registraAvvisi(d, 2, [avv({ inizio: `${oggi} 10:05:00`, volte: 2 })]);
    assert.equal(volte(d), 10);                  // 7 + 3
    const r = d.prepare("SELECT prima_vista, ultima_vista FROM traffico_avvisi").get() as { prima_vista: string; ultima_vista: string };
    assert.deepEqual([r.prima_vista, r.ultima_vista], [`${oggi} 10:00:00`, `${oggi} 10:05:00`]);
    d.exec("DELETE FROM traffico_avvisi; DELETE FROM traffico_avvisi_finestre");
  });
});

test("elenco con testo della firma, gruppo, filtri, stato e sfoltimento a 90 giorni", () => {
  withTenant(T, () => {
    const d = dbTraffico();
    registraFirme(d, [
      { seq: 1, sid: 9000001, rev: 2, testo: "ET MALWARE Prova", categoria: "malware", gravita: 1, fonte: "et-open", accesa: true },
      { seq: 2, sid: 9000002, rev: 1, testo: "ET INFO Prova", categoria: "info", gravita: 2, fonte: "et-open", accesa: 1 },
    ]);
    registraAvvisi(d, 1, [avv(), avv({ sid: 9000002 }), avv({ sid: 9000003, gravita: 3 })]);
    assert.equal(elencoAvvisi(d, { giorni: 7 }).totale, 3);
    const a = elencoAvvisi(d, { giorni: 7, gruppo: "avviso" });
    assert.deepEqual(a.righe.map((r) => r.sid).sort(), [9000001]);
    assert.equal(a.righe[0].testo, "ET MALWARE Prova");
    assert.equal(elencoAvvisi(d, { giorni: 7, gruppo: "informativa" }).totale, 2);
    assert.equal(elencoAvvisi(d, { giorni: 7, gravita: 3 }).totale, 1);
    assert.equal(elencoAvvisi(d, { giorni: 7, cerca: "MALWARE" }).totale, 1);
    const id = a.righe[0].id;
    assert.equal(segnaAvviso(d, id, "visto"), true);
    assert.equal(segnaAvviso(d, 99999, "chiuso"), false);
    assert.equal(elencoAvvisi(d, { giorni: 7, gruppo: "avviso" }).righe[0].stato, "visto");
    d.prepare("UPDATE traffico_avvisi SET ultima_vista = '2020-01-01 00:00:00' WHERE sid = 9000003").run();
    sfoltisciAvvisi(d);
    assert.equal(conta(d), 2);
    d.exec("DELETE FROM traffico_avvisi; DELETE FROM traffico_avvisi_finestre; DELETE FROM traffico_firme");
  });
});

test("gruppoAvviso: ogni ramo della regola", () => {
  const g = (gravita: number, testo: string | undefined, clientInterno = false, sid?: number) => gruppoAvviso({ sid, gravita, testo, clientInterno });
  assert.equal(g(3, "ET MALWARE x"), "informativa");                 // gravità 3
  assert.equal(g(1, "ET INFO Qualcosa"), "informativa");
  for (const f of ["ET DNS", "ET DYN_DNS", "ET FILE_SHARING", "ET HUNTING", "ET POLICY", "ET REMOTE_ACCESS", "ET GAMES", "ET CHAT", "ET P2P"]) {
    assert.equal(g(2, `${f} prova`), "informativa", f);
  }
  assert.equal(g(1, "ET INFO Basic", false, 2006380), "avviso");     // eccezioni
  assert.equal(g(1, "ET INFO NTLMv1", false, 2067086), "avviso");
  assert.equal(g(3, "ET INFO NTLMv1", false, 2067086), "avviso");
  for (const f of ["ET DROP", "ET CINS", "ET TOR", "ET COMPROMISED", "ET 3CORESec"]) {
    assert.equal(g(2, `${f} Prova`, true), "avviso", `${f} interno`);
    assert.equal(g(2, `${f} Prova`, false), "informativa", `${f} esterno`);
  }
  assert.equal(g(1, "ET EXPLOIT log4j"), "avviso");
  assert.equal(g(2, "ET SCAN prova"), "avviso");
  assert.equal(g(1, undefined), "avviso");                           // firme non lette
  assert.equal(g(2, null as unknown as undefined), "avviso");
  assert.equal(g(3, undefined), "informativa");
  assert.equal(g(1, "ET INFORMAZIONE"), "avviso");                   // non è la famiglia «ET INFO»
});

/** Un collector finto con Suricata: /v1/avvisi a pagine, /v1/firme, e guasti a richiesta. */
function finto(o: { suricata?: string; righe?: AvvisoCollector[]; senzaRotte?: boolean; rottoDopo?: number } = {}): { leggi: Lettore; chiamate: string[] } {
  const chiamate: string[] = [];
  let avvisiLetti = 0;
  const leggi = (async (_c: unknown, percorso: string) => {
    chiamate.push(percorso.split("?")[0]);
    const u = new URL(percorso, "https://x");
    if (u.pathname === "/v1/stato") {
      return { versione: "t", nome: "t", avviato: "", ultimo_seq: 0, pacchetti_visti: 1, pacchetti_persi: 0, copertura: 1, ...(o.suricata ? { suricata: o.suricata, versione_suricata: "8.0.8", suricata_visti: 10, suricata_persi: 1 } : {}) };
    }
    const dopo = Number(u.searchParams.get("dopo"));
    const vuota = { righe: [], ultimo_seq: dopo, altri: false, buco: false };
    if (u.pathname === "/v1/avvisi" || u.pathname === "/v1/firme") {
      if (o.senzaRotte) throw new CollectorErrore("Il collector risponde 404", 404);
      if (u.pathname === "/v1/firme") return vuota;
      const limite = Number(u.searchParams.get("limite"));
      const restanti = (o.righe ?? []).filter((r) => r.seq > dopo);
      avvisiLetti++;
      if (o.rottoDopo !== undefined && avvisiLetti > o.rottoDopo) throw new Error("Collector non raggiungibile");
      const pagina = restanti.slice(0, 2);
      void limite;
      return { righe: pagina, ultimo_seq: pagina.at(-1)?.seq ?? dopo, altri: restanti.length > 2, buco: false };
    }
    return vuota;
  }) as Lettore;
  return { leggi, chiamate };
}

test("lettura: pagine, stato di Suricata, errore a metà che non sposta il cursore, 404 senza errore, collector senza Suricata", async () => {
  await withTenant(T, async () => {
    const id = creaCollector({ nome: "banco", sede: "lab", url: "https://192.0.2.1:8477", gettone: "g", impronta: "AA:BB" });
    const d = dbTraffico();
    const righe = [1, 2, 3, 4, 5].map((n) => avv({ seq: n, sid: 9100000 + n }));
    // senza Suricata: non si interroga /v1/avvisi
    const senza = finto({ righe });
    assert.equal((await sincronizzaTraffico(senza.leggi)).errori, 0);
    assert.ok(!senza.chiamate.includes("/v1/avvisi"));
    assert.equal(elencoCollector()[0].suricata, null);
    // a metà: la seconda pagina fallisce, la prima (committata) resta, il cursore sta lì
    const rotto = finto({ suricata: "attivo", righe, rottoDopo: 1 });
    assert.equal((await sincronizzaTraffico(rotto.leggi)).errori, 1);
    const c1 = d.prepare("SELECT cursore_avvisi FROM traffico_collector WHERE id = ?").get(id) as { cursore_avvisi: number };
    assert.equal(c1.cursore_avvisi, 2);
    assert.equal(conta(d), 2);
    assert.match(elencoCollector()[0].ultimo_errore ?? "", /non raggiungibile/);
    // giro sano: riparte da 2, nessun doppione
    assert.equal((await sincronizzaTraffico(finto({ suricata: "attivo", righe }).leggi)).errori, 0);
    assert.equal(conta(d), 5);
    const c = elencoCollector()[0];
    assert.deepEqual([c.suricata, c.versione_suricata, c.suricata_visti, c.suricata_persi], ["attivo", "8.0.8", 10, 1]);
    assert.equal((d.prepare("SELECT cursore_avvisi FROM traffico_collector WHERE id = ?").get(id) as { cursore_avvisi: number }).cursore_avvisi, 5);
    // collector senza le rotte: 404 saltato, nessun errore
    d.exec("DELETE FROM traffico_avvisi");
    const vecchio = finto({ suricata: "attivo", senzaRotte: true });
    assert.equal((await sincronizzaTraffico(vecchio.leggi)).errori, 0);
    assert.equal(elencoCollector()[0].ultimo_errore, null);
  });
});

test("riquadri e filtri (10/12): tipologia dalla famiglia, origine, sonda che ha visto, periodo a ore", () => {
  assert.equal(tipologiaAvviso("ET SCAN Nmap"), "scansioni");
  assert.equal(tipologiaAvviso("ET DROP Spamhaus"), "fama");
  assert.equal(tipologiaAvviso("SSLBL: Malicious JA3"), "malware");
  assert.equal(tipologiaAvviso("ET SCANNER finto"), "altro");
  assert.equal(tipologiaAvviso(null), "altro");
  withTenant(T, () => {
    const d = dbTraffico();
    d.exec("DELETE FROM traffico_avvisi; DELETE FROM traffico_avvisi_finestre; DELETE FROM traffico_avvisi_sonde; DELETE FROM traffico_firme");
    const ora = new Date().toISOString().slice(0, 16).replace("T", " ") + ":00";
    const vecchio = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ") + ":00";
    registraFirme(d, [
      { seq: 1, sid: 9100001, rev: 1, testo: "ET SCAN Prova", categoria: "attempted-recon", gravita: 2, fonte: "et/open", accesa: 1 },
      { seq: 2, sid: 9100002, rev: 1, testo: "ET EXPLOIT Prova", categoria: "attempted-admin", gravita: 1, fonte: "et/open", accesa: 1 },
    ]);
    registraAvvisi(d, 11, [avv({ sid: 9100001, inizio: ora, client: "192.0.2.10" }), avv({ sid: 9100002, inizio: vecchio, client: "192.0.2.11" })]);
    registraAvvisi(d, 12, [avv({ sid: 9100001, inizio: ora, client: "192.0.2.10" })]);
    const tutto = elencoAvvisi(d, { giorni: 1, vista: "da_guardare" });
    assert.equal(tutto.totale, 2);
    assert.deepEqual(tutto.riquadri.tipologie.map((x) => [x.chiave, x.n]).sort(), [["attacchi", 1], ["scansioni", 1]]);
    assert.deepEqual(tutto.riquadri.sonde.map((x) => [x.chiave, x.n]), [[11, 2], [12, 1]]);
    assert.deepEqual(tutto.righe.find((r) => r.sid === 9100001)?.sonde, [11, 12]);
    assert.equal(elencoAvvisi(d, { giorni: 1, ore: 1, vista: "da_guardare" }).totale, 1, "ultima ora: resta solo quello di adesso");
    const filtro = elencoAvvisi(d, { giorni: 1, vista: "da_guardare", tipologia: "attacchi" });
    assert.equal(filtro.totale, 1);
    assert.equal(filtro.riquadri.tipologie.length, 2, "i riquadri non si restringono col proprio filtro");
    assert.equal(elencoAvvisi(d, { giorni: 1, vista: "da_guardare", sonda: 12 }).totale, 1);
    assert.equal(elencoAvvisi(d, { giorni: 1, vista: "da_guardare", origine: "192.0.2.11" }).righe[0].sid, 9100002);
  });
});
