/**
 * Rotte aperte dal solo codice dell'invito (10/12/2026, ADR 0047): script, pacchetto, avanzamento, registrazione.
 * Sono rotte SENZA sessione: ogni codice che non vale dà lo stesso 404, il freno ferma chi insiste, i gettoni non escono.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/invito-rotte.test.ts
 */
import { TEST_DATA_DIR } from "@/lib/__tests__/support/data-dir-isolata";
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb, createTenant } from "@/lib/db-hub";
import { dbTraffico, elencoCollector, type Lettore } from "@/lib/traffico/lettura";
import { ImprontaCambiata } from "@/lib/traffico/collector-client";
import { annullaInvito, creaInvito, elencoInviti, type DatiInvito } from "@/lib/traffico/inviti";
import { conInvito } from "@/lib/traffico/invito-tenant";
import { CERT_DEL_PROXY, comandoInvito, improntaChiaveIpam, registraSonda } from "@/lib/traffico/invito-rotte";
import { GET as getScript } from "@/app/api/traffico/sonde/invito/[codice]/script/route";
import { GET as getPacchetto } from "@/app/api/traffico/sonde/invito/[codice]/pacchetto/route";
import { POST as postPasso } from "@/app/api/traffico/sonde/invito/[codice]/passo/route";
import { POST as postRegistra } from "@/app/api/traffico/sonde/invito/[codice]/registra/route";
import { GET as getInviti, POST as postInviti } from "@/app/api/traffico/sonde/inviti/route";
import { DELETE as deleteInvito } from "@/app/api/traffico/sonde/inviti/[id]/route";

const T = "INVROTTE1012";
const CERT = path.join(TEST_DATA_DIR, "ipam-cert.pem");
const IMPRONTA = "AB".repeat(32);
const GETTONE = "gettone-lettura-di-prova-0123456789";
const GETTONE_SCRITTURA = "gettone-scrittura-di-prova-0123456789";
let n = 10;
let ip = 0;

function dati(extra: Partial<DatiInvito> = {}): DatiInvito {
  n += 1;
  return { tipo: "proxmox", nome: "sonda di prova", indirizzo: `192.0.2.${n}/24`, gateway: "192.0.2.1", vlan_fuori: [16], esportatori: [], ...extra };
}
const nuovo = (extra: Partial<DatiInvito> = {}) => withTenant(T, () => creaInvito(dati(extra), "prova"));
/** Ogni prova chiede da un indirizzo suo: il freno conta per indirizzo. */
function richiesta(percorso: string, corpo?: unknown, indirizzo?: string): Request {
  ip += 1;
  return new Request(`https://ipam.example.test${percorso}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { "x-real-ip": indirizzo ?? `198.51.100.${ip}`, host: "ipam.example.test", "content-type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
}
const con = (codice: string) => ({ params: Promise.resolve({ codice }) });
const corpoRegistra = { impronta: IMPRONTA, gettone: GETTONE, gettone_scrittura: GETTONE_SCRITTURA };
const risponde: Lettore = (async () => ({ versione: "0.8.2", nome: "t", avviato: "", ultimo_seq: 0, pacchetti_visti: 0, pacchetti_persi: 0, copertura: 1, suricata: "attivo" })) as Lettore;
const nonRisponde: Lettore = (async () => { throw new Error("Collector non raggiungibile: connect ECONNREFUSED"); }) as Lettore;
const invitoNel = (id: number) => withTenant(T, () => elencoInviti().find((i) => i.id === id)!);

before(() => {
  createTenant({ codice_cliente: T, ragione_sociale: "Prova inviti", active: 1 } as Parameters<typeof createTenant>[0]);
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=ipam.example.test",
    "-keyout", path.join(TEST_DATA_DIR, "ipam-chiave.pem"), "-out", CERT], { stdio: "ignore" });
  process.env.TLS_CERT = CERT;
});
after(() => {
  closeTenantDb(T);
  deleteTenantDatabase(T);
  closeHubDb();
});

test("conInvito trova l'invito nel database del suo tenant e lavora lì dentro", () => {
  const { invito, codice } = nuovo();
  assert.equal(conInvito(codice, (i) => `${i.id}:${dbTraffico().prepare("SELECT COUNT(*) AS n FROM traffico_inviti WHERE id = ?").pluck().get(i.id)}`), `${invito.id}:1`);
  assert.equal(conInvito("AAAA-BBBB-CCCC", () => "trovato"), null);
});

test("l'impronta della chiave pubblica è quella che vuole curl --pinnedpubkey", () => {
  const der = execFileSync("openssl", ["pkey", "-pubin", "-outform", "der"], { input: execFileSync("openssl", ["x509", "-in", CERT, "-pubkey", "-noout"]) });
  const attesa = execFileSync("openssl", ["dgst", "-sha256", "-binary"], { input: der }).toString("base64");
  assert.equal(improntaChiaveIpam(), attesa);
  const comando = comandoInvito("ABCD-EFGH-JKLM", "ipam.example.test", attesa);
  assert.equal(comando, `curl -fsSk --pinnedpubkey 'sha256//${attesa}' https://ipam.example.test/api/traffico/sonde/invito/ABCD-EFGH-JKLM/script | bash`);
  assert.equal(comandoInvito("ABCD-EFGH-JKLM", "ipam.example.test'; rm -rf /", attesa), null, "un host strano non entra nel comando");
});

test("codice sbagliato, scaduto, usato, annullato: lo stesso 404 da tutte e quattro le rotte, e niente creato", async () => {
  const scaduto = withTenant(T, () => creaInvito(dati(), "prova", new Date(Date.now() - 61 * 60_000)));
  const annullato = nuovo();
  withTenant(T, () => annullaInvito(annullato.invito.id));
  const usato = nuovo();
  assert.equal((await registraSonda(usato.codice, richiesta("/x", corpoRegistra), { leggi: risponde, invia: async () => ({ collector_id: 0, esito: "senza_scelte" }) })).status, 201);
  const prima = withTenant(T, () => elencoCollector().length);
  const viste = new Set<string>();
  for (const codice of ["AAAA-BBBB-CCCC", "non-un-codice", scaduto.codice, annullato.codice, usato.codice]) {
    const risposte = [
      await getScript(richiesta("/s"), con(codice)),
      await getPacchetto(richiesta("/p"), con(codice)),
      await postPasso(richiesta("/a", { passo: 2 }), con(codice)),
      await postRegistra(richiesta("/r", corpoRegistra), con(codice)),
    ];
    for (const r of risposte) {
      assert.equal(r.status, 404, codice);
      viste.add(`${r.status}|${r.headers.get("content-type")}|${await r.text()}`);
    }
  }
  assert.equal(viste.size, 1, "le risposte sono identiche");
  assert.equal(withTenant(T, () => elencoCollector().length), prima);
});

test("script: i dati dell'invito in testa, il passo 1 segnato, niente senza certificato di IPAM", async () => {
  const { invito, codice } = nuovo({ nome: "Sonda Sede 2", esportatori: ["198.51.100.7"] });
  const r = await getScript(richiesta("/s"), con(codice));
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type") ?? "", /^text\/x-shellscript/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const testo = await r.text();
  assert.ok(testo.startsWith("#!/usr/bin/env bash"));
  assert.ok(testo.includes(`CODICE='${codice}'`));
  assert.ok(testo.includes("IPAM_URL='https://ipam.example.test'"));
  assert.ok(testo.includes(`IPAM_PIN='sha256//${improntaChiaveIpam()}'`));
  assert.ok(testo.includes("NOME='Sonda Sede 2'"));
  assert.ok(testo.includes(`INDIRIZZO='${invito.indirizzo}'`));
  assert.ok(testo.includes("ESPORTATORI='198.51.100.7'"));
  assert.ok(!testo.includes("@DATI_INVITO@"));
  execFileSync("bash", ["-n"], { input: testo });
  assert.equal(invitoNel(invito.id).passo, 1);

  // IPAM dietro un proxy: niente TLS_CERT, il certificato è quello del proxy
  delete process.env.TLS_CERT;
  try {
    assert.equal(fs.existsSync(CERT_DEL_PROXY), false, "la prova non gira su un'appliance");
    assert.equal((await getScript(richiesta("/s"), con(codice))).status, 404, "senza certificato niente script");
    process.env.IPAM_CERT_PUBBLICO = CERT;
    assert.equal((await getScript(richiesta("/s"), con(codice))).status, 200);
    process.env.IPAM_CERT_PUBBLICO = path.join(TEST_DATA_DIR, "non-un-certificato.pem");
    fs.writeFileSync(process.env.IPAM_CERT_PUBBLICO, "non è un certificato");
    assert.equal(improntaChiaveIpam(), null);
  } finally {
    delete process.env.IPAM_CERT_PUBBLICO;
    process.env.TLS_CERT = CERT;
  }
});

test("pacchetto: il collector senza prove né banco", async () => {
  const { codice } = nuovo();
  const r = await getPacchetto(richiesta("/p"), con(codice));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/gzip");
  const file = execFileSync("tar", ["-tzf", "-"], { input: Buffer.from(await r.arrayBuffer()) }).toString().split("\n");
  assert.ok(file.includes("collector-traffico/installa.sh"));
  assert.ok(file.includes("collector-traffico/proxmox/collector-mirror.sh"));
  assert.ok(file.some((f) => f.startsWith("collector-traffico/collector/")));
  assert.ok(!file.some((f) => f.includes("/tests/") || f.includes("/banco/") || f.includes("__pycache__")));
});

test("passo: avanza, tiene l'errore, rifiuta ciò che non è un passo", async () => {
  const { invito, codice } = nuovo();
  assert.equal((await postPasso(richiesta("/a", { passo: 2 }), con(codice))).status, 200);
  assert.equal((await postPasso(richiesta("/a", { passo: 3, errore: "apt-get: rete non raggiungibile" }), con(codice))).status, 200);
  assert.deepEqual([invitoNel(invito.id).passo, invitoNel(invito.id).errore, invitoNel(invito.id).errore_passo], [2, "apt-get: rete non raggiungibile", 3]);
  for (const corpo of [{ passo: 5 }, { passo: 0 }, { passo: "2" }, { passo: 2, errore: "x".repeat(301) }, "testo", null]) {
    assert.equal((await postPasso(richiesta("/a", corpo), con(codice))).status, 400);
  }
  assert.equal(invitoNel(invito.id).passo, 2);
});

test("registrazione: la sonda entra col gettone di scrittura, l'invito è usato, i gettoni non escono", async () => {
  const { invito, codice } = nuovo({ nome: "Sonda registrata" });
  const chiamate: string[] = [];
  const leggi = (async (c: { url: string; gettone: string; impronta: string }, percorso: string) => {
    chiamate.push(`${c.url}${percorso}|${c.impronta}|${c.gettone === GETTONE}`);
    return risponde(c, percorso);
  }) as Lettore;
  let inviate = 0;
  const r = await registraSonda(codice, richiesta("/r", { ...corpoRegistra, impronta: "ab:".repeat(31) + "ab" }), {
    leggi, invia: async (id) => { inviate += 1; return { collector_id: id, esito: "in_applicazione" }; },
  });
  assert.equal(r.status, 201);
  const testo = await r.text();
  assert.ok(!testo.includes(GETTONE) && !testo.includes(GETTONE_SCRITTURA));
  // la sonda è stata richiamata all'indirizzo DELL'INVITO, sull'impronta dichiarata, prima di essere salvata
  assert.deepEqual(chiamate, [`https://${invito.indirizzo.split("/")[0]}:8477/v1/stato|${IMPRONTA}|true`]);
  const visto = invitoNel(invito.id);
  assert.deepEqual([visto.stato, visto.passo, visto.errore], ["usato", 5, null]);
  const c = withTenant(T, () => elencoCollector().find((x) => x.id === visto.collector_id));
  assert.equal(c?.nome, "Sonda registrata");
  assert.equal(c?.ha_scrittura, true);
  assert.equal(c?.suricata, "attivo");
  assert.equal(inviate, 1);
  const riga = JSON.stringify(withTenant(T, () => dbTraffico().prepare("SELECT * FROM traffico_collector WHERE id = ?").get(visto.collector_id)));
  assert.ok(!riga.includes(GETTONE) && !riga.includes(GETTONE_SCRITTURA), "i gettoni sono cifrati");

  // seconda registrazione con lo stesso codice: 404, un collector solo
  const quanti = withTenant(T, () => elencoCollector().length);
  assert.equal((await registraSonda(codice, richiesta("/r", corpoRegistra), { leggi: risponde })).status, 404);
  assert.equal(withTenant(T, () => elencoCollector().length), quanti);
});

test("due registrazioni insieme con lo stesso codice: ne passa una", async () => {
  const { codice } = nuovo();
  const prima = withTenant(T, () => elencoCollector().length);
  const lento = (async (c: never, p: string) => { await new Promise((ok) => setTimeout(ok, 30)); return risponde(c, p); }) as Lettore;
  const invia = async (id: number) => ({ collector_id: id, esito: "senza_scelte" as const });
  const esiti = await Promise.all([1, 2, 3].map(() => registraSonda(codice, richiesta("/r", corpoRegistra), { leggi: lento, invia })));
  assert.deepEqual(esiti.map((r) => r.status).sort(), [201, 404, 404]);
  assert.equal(withTenant(T, () => elencoCollector().length), prima + 1);
});

test("la sonda non risponde: 502, niente creato, l'invito resta aperto con l'errore al passo 4", async () => {
  const { invito, codice } = nuovo();
  const prima = withTenant(T, () => elencoCollector().length);
  const r = await registraSonda(codice, richiesta("/r", corpoRegistra), { leggi: nonRisponde });
  assert.equal(r.status, 502);
  assert.equal(withTenant(T, () => elencoCollector().length), prima);
  const visto = invitoNel(invito.id);
  assert.deepEqual([visto.stato, visto.errore_passo], ["aperto", 4]);
  // certificato diverso dall'impronta dichiarata: 409, e ancora niente
  const altro = (async () => { throw new ImprontaCambiata(); }) as Lettore;
  assert.equal((await registraSonda(codice, richiesta("/r", corpoRegistra), { leggi: altro })).status, 409);
  assert.equal(withTenant(T, () => elencoCollector().length), prima);
  // poi risponde: la stessa sonda si registra
  assert.equal((await registraSonda(codice, richiesta("/r", corpoRegistra), { leggi: risponde, invia: async (id) => ({ collector_id: id, esito: "errore", errore: "la sonda risponde 500" }) })).status, 201);
  const dopo = invitoNel(invito.id);
  assert.deepEqual([dopo.stato, dopo.passo, dopo.errore_passo], ["usato", 4, 5], "le regole non mandate non fanno fallire la registrazione");
});

test("la sonda dichiara un indirizzo diverso da quello dell'invito: rifiutata", async () => {
  const { invito, codice } = nuovo();
  let chiamata = false;
  const leggi = (async (c: never, p: string) => { chiamata = true; return risponde(c, p); }) as Lettore;
  const r = await registraSonda(codice, richiesta("/r", { ...corpoRegistra, indirizzo: "192.0.2.250" }), { leggi });
  assert.equal(r.status, 400);
  assert.equal(chiamata, false, "nessuna chiamata a un indirizzo che l'invito non dice");
  assert.equal(invitoNel(invito.id).stato, "aperto");
  // dati che non sono quelli attesi
  for (const corpo of [{}, { ...corpoRegistra, gettone: "corto" }, { impronta: IMPRONTA, gettone: GETTONE }, { ...corpoRegistra, impronta: "zz" }]) {
    assert.equal((await registraSonda(codice, richiesta("/r", corpo), { leggi })).status, 400);
  }
  assert.equal(chiamata, false);
});

test("freno: dallo stesso indirizzo 10 richieste al minuto, poi 429 anche col codice buono", async () => {
  const { codice } = nuovo();
  const da = "203.0.113.77";
  for (let i = 0; i < 10; i++) assert.equal((await postPasso(richiesta("/a", { passo: 1 }, da), con("AAAA-BBBB-CCCC"))).status, 404);
  for (const r of [
    await getScript(richiesta("/s", undefined, da), con(codice)),
    await getPacchetto(richiesta("/p", undefined, da), con(codice)),
    await postPasso(richiesta("/a", { passo: 1 }, da), con(codice)),
    await postRegistra(richiesta("/r", corpoRegistra, da), con(codice)),
  ]) {
    assert.equal(r.status, 429);
    assert.ok(r.headers.get("retry-after"));
  }
  // un altro indirizzo passa
  assert.equal((await postPasso(richiesta("/a", { passo: 1 }), con(codice))).status, 200);
});

test("le rotte con sessione non rispondono a chi non è entrato", async () => {
  const stato = async (f: () => Promise<Response>) => { try { return (await f()).status; } catch { return 401; } };
  const prima = withTenant(T, () => elencoInviti().length);
  for (const s of [
    await stato(() => getInviti()),
    await stato(() => postInviti(richiesta("/api/traffico/sonde/inviti", dati()))),
    await stato(() => deleteInvito(richiesta("/x"), { params: Promise.resolve({ id: "1" }) })),
  ]) assert.ok(s === 401 || s === 403, `atteso un rifiuto, visto ${s}`);
  assert.equal(withTenant(T, () => elencoInviti().length), prima);
});
