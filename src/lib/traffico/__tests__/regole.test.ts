/**
 * Regole di Suricata gestite da IPAM (09/12/2026): validazione identica a quella del collector, versione che cresce,
 * invio con collector finto (202, 422, 404, 409), stato riletto, gettone di scrittura che non esce.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/regole.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { creaCollector, aggiornaCollector, dbTraffico, elencoCollector, sincronizzaTraffico, type Lettore } from "@/lib/traffico/lettura";
import type { CollectorAccesso, RispostaCollector } from "@/lib/traffico/collector-client";
import { collectorPut, CollectorErrore } from "@/lib/traffico/collector-client";
import { aggiornaStatoRegole, documentoPerCollector, elencoFirme, inviaRegole, leggiScelte, salvaScelte, statoRegole, validaScelte, type Scelte } from "@/lib/traffico/regole";

import { SCELTE_DI_SERIE } from "@/lib/traffico/regole";

const T = "TRAFFREG0912";
after(() => { closeTenantDb(T); deleteTenantDatabase(T); closeHubDb(); });

const GETTONE_SCRITTURA = "gettone-di-scrittura-di-prova-0001";
const GETTONE_LETTURA = "gettone-di-lettura-di-prova-00001";
const buono = () => ({
  versione: 1, home_net: ["192.0.2.0/24"], fonti: ["et/open"], spente: ["2100498", "group:emerging-games.rules"], accese: [],
  soglie: [{ sid: 2100498, tipo: "limit", per: "by_src", volte: 1, secondi: 3600 }],
  soppressioni: [{ sid: 2100498, per: "by_src", ip: "192.0.2.10" }],
  nostre: ['alert tcp any any -> any 4444 (msg:"prova"; sid:1000001; rev:1;)'],
});
const scelteBuone = (): Scelte => { const { versione, ...s } = buono(); void versione; return s as Scelte; };

test("threatdefence/agentic (12/12/2026): fonte ammessa come le altre, ma spenta di serie", () => {
  assert.deepEqual(validaScelte({ ...buono(), fonti: ["et/open", "threatdefence/agentic"] }), []);
  assert.equal(SCELTE_DI_SERIE.fonti.includes("threatdefence/agentic"), false);
});

test("validaScelte: il documento buono passa, ogni motivo di rifiuto del collector si vede", () => {
  assert.deepEqual(validaScelte(buono()), []);
  const con = (campi: object) => validaScelte({ ...buono(), ...campi });
  assert.match(con({ spente: ["re:.*"] }).join("|"), /spente: voce non ammessa/);
  assert.match(con({ accese: ["re:x"] }).join("|"), /accese: voce non ammessa/);
  assert.match(con({ nostre: ['drop tcp any any -> any 1 (msg:"x"; sid:1000001; rev:1;)'] }).join("|"), /deve cominciare con «alert »/);
  assert.match(con({ nostre: ['alert tcp any any -> any 1 (msg:"x"; sid:2000000; rev:1;)'] }).join("|"), /sid deve stare fra/);
  assert.match(con({ nostre: ['alert tcp any any -> any 1 (msg:"x"; sid:999999; rev:1;)'] }).join("|"), /sid deve stare fra/);
  assert.match(con({ nostre: ['alert tcp any any -> any 1 (msg:"x"; lua:a.lua; sid:1000001; rev:1;)'] }).join("|"), /lua/);
  assert.match(con({ nostre: ['alert tcp any any -> any 1 (msg:"x"; sid:1000001;)'] }).join("|"), /manca rev/);
  assert.match(con({ nostre: ['alert a (sid:1000001; rev:1;)', 'alert b (sid:1000001; rev:1;)'] }).join("|"), /ripetuto/);
  assert.match(con({ nostre: ["alert a (sid:1000001; rev:1;)\nalert b (sid:1000002; rev:1;)"] }).join("|"), /più righe/);
  assert.match(con({ fonti: ["sconosciuta/fonte"] }).join("|"), /fonte non ammessa/);
  assert.match(con({ fonti: [] }).join("|"), /fonti: serve un elenco non vuoto/);
  assert.match(con({ home_net: [] }).join("|"), /home_net: serve un elenco non vuoto/);
  assert.match(con({ home_net: ["0.0.0.0/0"] }).join("|"), /home_net: rete non valida/);
  assert.match(con({ home_net: ["non-una-rete"] }).join("|"), /home_net: rete non valida/);
  assert.match(con({ versione: 0 }).join("|"), /versione/);
  assert.match(con({ spente: ["5"], accese: ["5"] }).join("|"), /la stessa voce/);
  assert.match(con({ soglie: [{ sid: 1, tipo: "boh", per: "by_src", volte: 1, secondi: 1 }] }).join("|"), /soglie: voce non valida/);
  assert.match(con({ soglie: [{ sid: 1, tipo: "limit", per: "by_src", volte: 1, secondi: 86401 }] }).join("|"), /soglie: voce non valida/);
  assert.match(con({ soppressioni: [{ sid: 1, per: "by_src", ip: "x" }] }).join("|"), /soppressioni: voce non valida/);
  assert.match(validaScelte({ ...buono(), altro: 1 }).join("|"), /chiave sconosciuta/);
  const { nostre, ...senza } = buono(); void nostre;
  assert.match(validaScelte(senza).join("|"), /manca la chiave nostre/);
  assert.deepEqual(validaScelte([]), ["il documento non è un oggetto"]);
  assert.equal(con({ spente: Array.from({ length: 5001 }, (_, i) => String(i)) }).length, 1);
});

/** Un collector finto: stato HTTP della scrittura a scelta, stato delle regole riletto, e cosa gli è arrivato. */
function finto(o: { put?: { stato: number; corpo?: object }; stato?: object } = {}) {
  const visti: { percorso: string; gettone: string; corpo: unknown }[] = [];
  const put = (async (c: CollectorAccesso, percorso: string, corpo: unknown): Promise<RispostaCollector<unknown>> => {
    visti.push({ percorso, gettone: c.gettone, corpo });
    return { stato: o.put?.stato ?? 202, corpo: o.put?.corpo ?? { versione: (corpo as { versione: number }).versione, stato: "in_applicazione" } };
  }) as Parameters<typeof inviaRegole>[1] extends { put?: infer P } | undefined ? NonNullable<P> : never;
  const leggi = (async (_c: CollectorAccesso, percorso: string) => {
    if (percorso === "/v1/regole/stato") return o.stato ?? { versione_chiesta: null, versione_applicata: null, applicata_il: null, caricate: null, fallite: null, errore: null, ultimo_scaricamento: null, in_applicazione: false };
    return { righe: [], ultimo_seq: 0, altri: false, buco: false };
  }) as Lettore;
  return { put, leggi, visti };
}

test("salvataggio: valida, la versione cresce, chi lo ha fatto resta; documento non valido non si salva", () => {
  withTenant(T, () => {
    dbTraffico();
    assert.equal(leggiScelte().versione, 0);
    const a = salvaScelte(scelteBuone(), "admin@example.test");
    assert.deepEqual(a, { ok: true, versione: 1 });
    const b = salvaScelte({ ...scelteBuone(), spente: [] }, "altro@example.test");
    assert.deepEqual(b, { ok: true, versione: 2 });
    const s = leggiScelte();
    assert.equal(s.versione, 2);
    assert.equal(s.aggiornato_da, "altro@example.test");
    assert.deepEqual(s.scelte.spente, []);
    const rotto = salvaScelte({ ...scelteBuone(), spente: ["re:.*"] }, "x");
    assert.equal(rotto.ok, false);
    assert.equal(leggiScelte().versione, 2);
    assert.equal(salvaScelte({ ...scelteBuone(), cosa: 1 }, "x").ok, false);
    // home_net vuoto nelle scelte = si calcola (qui nessuna rete censita: le tre private)
    const { home_net, ...senzaRete } = scelteBuone(); void home_net;
    assert.equal(salvaScelte(senzaRete, "x").ok, true);
    const id = creaCollector({ nome: "banco", sede: "lab", url: "https://192.0.2.1:8477", gettone: GETTONE_LETTURA, impronta: "AA:BB" });
    assert.deepEqual(documentoPerCollector(id)?.home_net, ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]);
    assert.equal(documentoPerCollector(9999), null);
    // con un elenco scritto a mano si usa quello
    salvaScelte(scelteBuone(), "x");
    assert.deepEqual(documentoPerCollector(id)?.home_net, ["192.0.2.0/24"]);
    assert.equal(documentoPerCollector(id)?.versione, leggiScelte().versione);
    d_pulisci();
  });
});
function d_pulisci() { dbTraffico().exec("DELETE FROM traffico_regole_scelte; DELETE FROM traffico_collector"); }

async function conCollector<R>(suricata: string | null, scrittura: boolean, f: (id: number) => Promise<R>): Promise<R> {
  return withTenant(T, async () => {
    d_pulisci();
    const id = creaCollector({ nome: "banco", sede: "lab", url: "https://192.0.2.1:8477", gettone: GETTONE_LETTURA, gettone_scrittura: scrittura ? GETTONE_SCRITTURA : undefined, impronta: "AA:BB" });
    if (suricata) dbTraffico().prepare("UPDATE traffico_collector SET suricata = ? WHERE id = ?").run(suricata, id);
    return f(id);
  });
}

test("invio 202: stato «in applicazione», col gettone di scrittura e il documento giusto; poi stato riletto → allineato", async () => {
  await conCollector("attivo", true, async (id) => {
    assert.equal(salvaScelte(scelteBuone(), "u").ok, true);
    assert.equal(statoRegole().collector[0].stato, "da_allineare");
    const c = finto();
    const r = await inviaRegole(id, { put: c.put, leggi: c.leggi });
    assert.deepEqual(r, { collector_id: id, esito: "in_applicazione", versione: 1 });
    assert.equal(c.visti[0].percorso, "/v1/regole/scelte");
    assert.equal(c.visti[0].gettone, GETTONE_SCRITTURA);
    assert.deepEqual(validaScelte(c.visti[0].corpo), []);
    let st = statoRegole().collector[0];
    assert.equal(st.stato, "in_applicazione");
    assert.equal(st.versione_inviata, 1);
    // il collector ha finito
    const fine = finto({ stato: { versione_chiesta: 1, versione_applicata: 1, applicata_il: "2026-12-09 10:00:00", caricate: 40000, fallite: 3, errore: null, ultimo_scaricamento: null, in_applicazione: false } });
    await aggiornaStatoRegole(id, fine.leggi);
    st = statoRegole().collector[0];
    assert.equal(st.stato, "allineato");
    assert.deepEqual([st.versione_applicata, st.caricate, st.fallite], [1, 40000, 3]);
    // nuove scelte: da allineare, e NON si manda da solo
    salvaScelte({ ...scelteBuone(), spente: [] }, "u");
    assert.equal(statoRegole().collector[0].stato, "da_allineare");
    assert.equal(c.visti.length, 1);
  });
});

test("invio 422: i motivi si salvano e si vedono; l'errore resta finché non si applica una versione pari", async () => {
  await conCollector("attivo", true, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const c = finto({ put: { stato: 422, corpo: { errore: "documento rifiutato", motivi: ["nostre: manca rev", "home_net: serve un elenco non vuoto"] } } });
    const r = await inviaRegole(id, { put: c.put, leggi: c.leggi });
    assert.equal(r.esito, "rifiutato");
    assert.deepEqual(r.motivi, ["nostre: manca rev", "home_net: serve un elenco non vuoto"]);
    const st = statoRegole().collector[0];
    assert.equal(st.stato, "errore");
    assert.match(st.errore ?? "", /manca rev/);
    await aggiornaStatoRegole(id, c.leggi);   // il collector non ha applicato niente: l'errore resta
    assert.equal(statoRegole().collector[0].stato, "errore");
  });
});

test("invio 404: «non accetta modifiche», nessuna eccezione; senza gettone o senza Suricata non si chiama", async () => {
  await conCollector("attivo", true, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const c = finto({ put: { stato: 404, corpo: { errore: "rotta sconosciuta" } } });
    assert.equal((await inviaRegole(id, { put: c.put })).esito, "non_accetta");
    const st = statoRegole().collector[0];
    assert.equal(st.stato, "non_accetta");
    assert.equal(st.accetta_scritture, false);
    assert.equal(st.etichetta, "Non accetta modifiche");
  });
  await conCollector("attivo", false, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const c = finto();
    assert.equal((await inviaRegole(id, { put: c.put })).esito, "senza_gettone");
    assert.equal(c.visti.length, 0);
  });
  await conCollector(null, true, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const c = finto();
    assert.equal((await inviaRegole(id, { put: c.put })).esito, "senza_suricata");
    assert.equal(statoRegole().collector[0].stato, "senza_suricata");
    assert.equal(c.visti.length, 0);
  });
  await conCollector("attivo", true, async (id) => {
    const c = finto();
    assert.equal((await inviaRegole(id, { put: c.put })).esito, "senza_scelte");   // mai salvato niente
    assert.equal((await inviaRegole(999, { put: c.put })).esito, "non_trovato");
  });
});

test("invio 409: «in corso» = riprova dopo; «versione» = si rilegge lo stato; Suricata spento", async () => {
  await conCollector("attivo", true, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const corso = finto({ put: { stato: 409, corpo: { errore: "un'applicazione è già in corso", versione_chiesta: 1 } } });
    assert.equal((await inviaRegole(id, { put: corso.put })).esito, "riprova_dopo");
    const ver = finto({
      put: { stato: 409, corpo: { errore: "versione non maggiore di quella applicata", versione_applicata: 5 } },
      stato: { versione_chiesta: 5, versione_applicata: 5, applicata_il: "2026-12-09 09:00:00", caricate: 10, fallite: 0, errore: null, ultimo_scaricamento: null, in_applicazione: false },
    });
    assert.equal((await inviaRegole(id, { put: ver.put, leggi: ver.leggi })).esito, "versione_non_maggiore");
    assert.equal(statoRegole().collector[0].versione_applicata, 5);
    const spento = finto({ put: { stato: 409, corpo: { errore: "suricata spento su questo collector" } } });
    assert.equal((await inviaRegole(id, { put: spento.put })).esito, "senza_suricata");
  });
});

test("il gettone di scrittura non compare in errori, stato né elenco; un guasto di rete dice «errore»", async () => {
  await conCollector("attivo", true, async (id) => {
    salvaScelte(scelteBuone(), "u");
    const rotto = (async () => { throw new CollectorErrore(`Collector non raggiungibile: Bearer ${GETTONE_SCRITTURA} 192.0.2.1:8477`); }) as never;
    const r = await inviaRegole(id, { put: rotto });
    assert.equal(r.esito, "errore");
    assert.doesNotMatch(JSON.stringify(r), new RegExp(GETTONE_SCRITTURA));
    assert.doesNotMatch(JSON.stringify(r), /192\.0\.2\.1/);
    assert.doesNotMatch(JSON.stringify(statoRegole()), new RegExp(GETTONE_SCRITTURA));
    assert.doesNotMatch(JSON.stringify(elencoCollector()), new RegExp(GETTONE_SCRITTURA));
    assert.doesNotMatch(JSON.stringify(dbTraffico().prepare("SELECT regole_errore, gettone_scrittura_enc FROM traffico_collector").all()), new RegExp(GETTONE_SCRITTURA));
    assert.equal(statoRegole().collector[0].gettone_scrittura, true);
    // toglierlo
    aggiornaCollector(id, { gettone_scrittura: null });
    assert.equal(statoRegole().collector[0].gettone_scrittura, false);
  });
});

test("collectorPut: l'impronta si controlla prima del gettone e nessun errore lo contiene", async () => {
  // Nessuno in ascolto su questa porta: l'errore è di trasporto e non deve portare il gettone.
  await assert.rejects(
    collectorPut({ url: "https://127.0.0.1:9", gettone: GETTONE_SCRITTURA, impronta: "AA" }, "/v1/regole/scelte", { a: 1 }),
    (e: Error) => !e.message.includes(GETTONE_SCRITTURA),
  );
  await assert.rejects(collectorPut({ url: "http://127.0.0.1:9", gettone: GETTONE_SCRITTURA, impronta: "AA" }, "/x", {}), /Indirizzo del collector non valido/);
  await assert.rejects(collectorPut({ url: "https://127.0.0.1:9", gettone: GETTONE_SCRITTURA, impronta: "AA" }, "/x", { grande: "x".repeat(1024 * 1024 + 1) }), /supera 1 MB/);
});

test("il giro di sincronizzazione aggiorna lo stato delle regole senza fermarsi se la rotta manca", async () => {
  await conCollector(null, true, async (id) => {
    const senzaRotta = (async (_c: unknown, percorso: string) => {
      if (percorso === "/v1/stato") return { versione: "t", nome: "t", avviato: "", ultimo_seq: 0, pacchetti_visti: 1, pacchetti_persi: 0, copertura: 1, suricata: "attivo" };
      if (percorso === "/v1/regole/stato") throw new CollectorErrore("Il collector risponde 500", 500);
      return { righe: [], ultimo_seq: 0, altri: false, buco: false };
    }) as Lettore;
    assert.equal((await sincronizzaTraffico(senzaRotta)).errori, 0);
    const buono = finto({ stato: { versione_chiesta: 2, versione_applicata: 2, applicata_il: "2026-12-09 08:00:00", caricate: 7, fallite: 0, errore: null, ultimo_scaricamento: null, in_applicazione: false } });
    const comeBuono = (async (c: CollectorAccesso, percorso: string) => {
      if (percorso === "/v1/stato") return { versione: "t", nome: "t", avviato: "", ultimo_seq: 0, pacchetti_visti: 1, pacchetti_persi: 0, copertura: 1, suricata: "attivo" };
      return buono.leggi(c, percorso);
    }) as Lettore;
    assert.equal((await sincronizzaTraffico(comeBuono)).errori, 0);
    assert.equal(statoRegole().collector.find((x) => x.id === id)?.versione_applicata, 2);
  });
});

test("firme: ricerca, filtri e «spenta da noi»", () => {
  withTenant(T, () => {
    const d = dbTraffico();
    d.exec("DELETE FROM traffico_firme; DELETE FROM traffico_regole_scelte");
    const ins = d.prepare("INSERT INTO traffico_firme (sid, rev, testo, categoria, gravita, fonte, accesa, aggiornata) VALUES (?, 1, ?, ?, ?, '', ?, datetime('now'))");
    ins.run(2100498, "GPL ATTACK_RESPONSE id check returned root", "GPL ATTACK_RESPONSE", 1, 1);
    ins.run(2200001, "SURICATA zero length padb", "SURICATA", 3, 0);
    salvaScelte({ ...scelteBuone(), spente: ["2100498"], accese: ["2200001"] }, "u");
    const tutte = elencoFirme({});
    assert.equal(tutte.totale, 2);
    assert.deepEqual(tutte.righe.map((r) => [r.sid, r.spenta_da_noi, r.accesa_da_noi]), [[2100498, true, false], [2200001, false, true]]);
    assert.equal(elencoFirme({ cerca: "padb" }).righe[0].sid, 2200001);
    assert.equal(elencoFirme({ cerca: "2100498" }).totale, 1);
    assert.equal(elencoFirme({ gravita: 3 }).totale, 1);
    assert.equal(elencoFirme({ accesa: false }).righe[0].sid, 2200001);
    assert.equal(elencoFirme({ cerca: "100%" }).totale, 0);
    d.exec("DELETE FROM traffico_firme; DELETE FROM traffico_regole_scelte");
  });
});
