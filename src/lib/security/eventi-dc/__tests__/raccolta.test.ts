/**
 * Un giro di lettura dei DC su un cliente vero (DB isolato) con WinRM finto: quali DC, che cosa si
 * chiede, coda della pagina, cursore, errori e scelta «auto/sempre/mai».
 *
 * Run: node --import tsx --test src/lib/security/eventi-dc/__tests__/raccolta.test.ts
 */
import { TEST_DATA_DIR } from "@/lib/__tests__/support/data-dir-isolata";
import { describe, it, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { encrypt } from "@/lib/crypto";
import { deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { ensureWazuhAlertSchema } from "@/lib/integrations/wazuh-alerts-db";
import { LIMITE_LETTURA_DC_MS, dcDaLeggere, dcDisponibili, giroEventiDc, lettureDcScelti, scriviDcScelti, scriviModoEventiDc, type EseguiWinrm } from "../raccolta";
import { ensureEventiDcSchema, letturaDc, scriviLetturaFallita } from "../db";

void TEST_DATA_DIR;
const T = "TESTEVENTIDC";
const dbt = () => getTenantDb(T);

function prepara(): void {
  const db = dbt();
  ensureEventiDcSchema(db);
  ensureWazuhAlertSchema(db);
  for (const t of ["dc_evento", "dc_lettura", "wazuh_alert_event", "ad_computers", "ad_integrations", "credentials"]) db.exec(`DELETE FROM ${t}`);
  db.prepare("DELETE FROM tenant_settings WHERE key LIKE 'eventi_dc.%'").run();
  const cred = Number(
    db.prepare("INSERT INTO credentials (name, credential_type, encrypted_username, encrypted_password) VALUES ('DC WinRM', 'windows', ?, ?)")
      .run(encrypt("CLIENTE\\svc-eventi"), encrypt("pw")).lastInsertRowid,
  );
  const integ = Number(
    db.prepare(
      `INSERT INTO ad_integrations (name, dc_host, domain, base_dn, encrypted_username, encrypted_password, enabled, winrm_credential_id)
       VALUES ('Dominio', '10.0.0.10', 'cliente.local', 'DC=cliente,DC=local', '', '', 1, ?)`,
    ).run(cred).lastInsertRowid,
  );
  const pc = db.prepare(
    "INSERT INTO ad_computers (integration_id, object_guid, sam_account_name, dns_host_name, distinguished_name, enabled) VALUES (?, ?, ?, ?, ?, 1)",
  );
  pc.run(integ, "g1", "DC01$", "dc01.cliente.local", "CN=DC01,OU=Domain Controllers,DC=cliente,DC=local");
  pc.run(integ, "g2", "DC02$", null, "CN=DC02,OU=Domain Controllers,DC=cliente,DC=local");
  pc.run(integ, "g3", "PC-07$", "pc-07.cliente.local", "CN=PC-07,OU=Computer,DC=cliente,DC=local");
}

const risposta = (eventi: unknown[], nuovo = 5000, vecchio = 1) => JSON.stringify({ nuovo, vecchio, errore: null, eventi });
// Eventi di un'ora fa: con una data fissa (29/10) la prova è diventata rossa il 29/11, quando la conservazione di
// 31 giorni (GIORNI_CONSERVAZIONE_DC) ha cominciato a buttarli (cancello del 03/12).
const RECENTE = new Date(Date.now() - 3_600_000).toISOString();
const fallito = (r: number, utente: string, t = RECENTE) => ({ r, t, id: 4625, d: { TargetUserName: utente, IpAddress: "10.0.0.7", SubStatus: "0xC000006A" } });

describe("giro di lettura dei DC", () => {
  beforeEach(prepara);
  after(() => deleteTenantDatabase(T));

  it("legge i DC dell'OU Domain Controllers per nome, non i PC né l'IP dell'integrazione", () => {
    assert.deepEqual(
      dcDaLeggere(dbt()).map((d) => [d.dc, d.realm]),
      [["DC02", "cliente.local"], ["dc01.cliente.local", "cliente.local"]],
    );
  });

  it("senza DC sincronizzati legge il DC dell'integrazione", () => {
    dbt().exec("DELETE FROM ad_computers");
    assert.deepEqual(dcDaLeggere(dbt()).map((d) => d.dc), ["10.0.0.10"]);
  });

  it("senza credenziale WinRM entra con l'account di AD dell'integrazione", async () => {
    const db = dbt();
    const ad = Number(
      db.prepare("INSERT INTO credentials (name, credential_type, encrypted_username, encrypted_password) VALUES ('AD · Dominio', 'ad', ?, ?)")
        .run(encrypt("svc-ldap@cliente.local"), encrypt("pw-ad")).lastInsertRowid,
    );
    db.prepare("UPDATE ad_integrations SET winrm_credential_id = NULL, credential_id = ?").run(ad);
    assert.deepEqual(dcDaLeggere(db).map((d) => [d.dc, d.fonte]), [["DC02", "ad"], ["dc01.cliente.local", "ad"]]);
    const utenti: string[] = [];
    const esegui: EseguiWinrm = async (_h, porta, user) => {
      utenti.push(`${user}:${porta}`);
      return risposta([]);
    };
    const e = await withTenant(T, () => giroEventiDc(db, { esegui, wazuh: false }));
    assert.equal(e.saltato, null);
    assert.deepEqual(utenti, ["svc-ldap@cliente.local:5985", "svc-ldap@cliente.local:5985"]);
  });

  it("senza credenziale WinRM né account di AD non legge e dice perché", async () => {
    dbt().prepare("UPDATE ad_integrations SET winrm_credential_id = NULL, credential_id = NULL").run();
    assert.equal(dcDaLeggere(dbt()).length, 0);
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui: async () => risposta([]), wazuh: false }));
    assert.match(e.saltato ?? "", /né WinRM né AD/);
  });

  it("con decine di DC legge solo quello dell'integrazione finché non si sceglie", () => {
    const db = dbt();
    const integ = (db.prepare("SELECT id FROM ad_integrations").get() as { id: number }).id;
    db.prepare("UPDATE ad_integrations SET dc_host = 'dc01.cliente.local'").run();
    const pc = db.prepare(
      "INSERT INTO ad_computers (integration_id, object_guid, sam_account_name, dns_host_name, distinguished_name, enabled) VALUES (?, ?, ?, ?, ?, 1)",
    );
    for (let n = 10; n < 40; n++) pc.run(integ, `gx${n}`, `DC${n}$`, `dc${n}.cliente.local`, `CN=DC${n},OU=Domain Controllers,DC=cliente,DC=local`);
    assert.equal(dcDisponibili(db).length, 32);
    assert.deepEqual(dcDaLeggere(db).map((d) => d.dc), ["dc01.cliente.local"]);

    scriviDcScelti(db, ["DC12.cliente.local", "dc20.cliente.local"]);
    assert.deepEqual(dcDaLeggere(db).map((d) => d.dc), ["dc12.cliente.local", "dc20.cliente.local"]);

    scriviDcScelti(db, null);
    assert.deepEqual(dcDaLeggere(db).map((d) => d.dc), ["dc01.cliente.local"], "torna la scelta automatica");
  });

  it("l'elenco delle letture mostra solo i DC scelti, anche con righe vecchie di altri DC (70151, 03/11)", () => {
    const db = dbt();
    scriviLetturaFallita(db, "dc01.cliente.local", "[TCP_TIMEOUT] vecchio");
    scriviLetturaFallita(db, "DC02", "[TCP_TIMEOUT] vecchio");
    scriviDcScelti(db, ["dc01.cliente.local"]);
    assert.deepEqual(lettureDcScelti(db).map((l) => l.dc), ["dc01.cliente.local"]);
    assert.ok(letturaDc(db, "DC02"), "la riga dell'altro DC resta nel DB");
  });

  it("una scelta che non tocca nessun DC presente non legge e dice perché", async () => {
    scriviDcScelti(dbt(), ["dc99.cliente.local"]);
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui: async () => risposta([]), wazuh: false }));
    assert.equal(e.saltato, "nessun DC scelto");
  });

  it("un nome di DC che il DNS non conosce dà un errore chiaro, non un timeout", async () => {
    let chiamato = false;
    const e = await withTenant(T, () =>
      giroEventiDc(dbt(), {
        esegui: async () => ((chiamato = true), risposta([])),
        risolvi: async (n) => {
          if (n !== "10.0.0.10") throw new Error("ENOTFOUND");
        },
        wazuh: false,
      }),
    );
    assert.equal(chiamato, false, "senza nome risolto WinRM non parte");
    assert.ok(e.dc.every((d) => !d.ok));
    assert.match(letturaDc(dbt(), "dc01.cliente.local")?.errore ?? "", /non si risolve dal DNS.*cliente\.local/);
  });

  it("la lettura di un DC ha più tempo dei 120 s di serie, dentro il giro di 5 minuti (GAMODCOP01 di 70151)", async () => {
    const limiti: Array<number | undefined> = [];
    const esegui: EseguiWinrm = async (_h, _p, _u, _pw, _s, _ps, _r, limite) => ((limiti.push(limite), risposta([])));
    await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.ok(limiti.length > 0);
    assert.ok(limiti.every((l) => l === LIMITE_LETTURA_DC_MS));
    assert.ok(LIMITE_LETTURA_DC_MS > 120_000 && LIMITE_LETTURA_DC_MS < 300_000);
  });

  it("eventi in archivio e in coda, un evento aperto per DC e tipo; il giro dopo riparte dal cursore", async () => {
    const chiamate: Array<{ host: string; user: string; realm?: string; script: string }> = [];
    const esegui: EseguiWinrm = async (host, _p, user, _pw, script, _ps, realm) => {
      chiamate.push({ host, user, realm, script });
      return host === "dc01.cliente.local" ? risposta([fallito(10, "mrossi"), fallito(11, "lbianchi")]) : risposta([]);
    };
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.equal(e.saltato, null);
    assert.equal(e.aperti, 1, "due fallimenti sullo stesso DC: un evento aperto con due occorrenze");
    assert.equal(chiamate.length, 2);
    assert.equal(chiamate[0]!.user, "CLIENTE\\svc-eventi");
    assert.equal(chiamate[0]!.realm, "cliente.local");
    assert.match(chiamate[0]!.script, /timediff/, "prima lettura: ultime 24 ore");
    const coda = dbt().prepare("SELECT agent_name, rule_id, occurrence_count, target_user FROM wazuh_alert_event").all();
    assert.deepEqual(coda, [{ agent_name: "dc01.cliente.local", rule_id: "dc-4625", occurrence_count: 2, target_user: "lbianchi" }]);
    assert.equal(letturaDc(dbt(), "dc01.cliente.local")?.ultimoRecord, 11);
    assert.equal(letturaDc(dbt(), "DC02")?.ultimoRecord, 5000, "nessun evento: avanti al più nuovo");

    chiamate.length = 0;
    await withTenant(T, () => giroEventiDc(dbt(), { esegui: async (h, ...r) => (await esegui(h, ...r), risposta([fallito(11, "lbianchi")])), wazuh: false }));
    assert.match(chiamate.find((c) => c.host === "dc01.cliente.local")!.script, /EventRecordID>11/);
    const n = dbt().prepare("SELECT occurrence_count FROM wazuh_alert_event WHERE agent_name = 'dc01.cliente.local'").get() as { occurrence_count: number };
    assert.equal(n.occurrence_count, 2, "un record riletto non conta due volte");
  });

  it("i login vanno nell'archivio del dominio ma non nella coda degli allarmi", async () => {
    const login = { r: 20, t: RECENTE, id: 4768, d: { TargetUserName: "mrossi", IpAddress: "::ffff:10.0.0.7", Status: "0x0" } };
    const esegui: EseguiWinrm = async (host) => (host === "dc01.cliente.local" ? risposta([login]) : risposta([]));
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.equal(e.aperti, 0);
    assert.equal((dbt().prepare("SELECT COUNT(*) AS n FROM wazuh_alert_event").get() as { n: number }).n, 0);
    assert.deepEqual(dbt().prepare("SELECT categoria, account, ip FROM dc_evento").all(), [{ categoria: "accesso", account: "mrossi", ip: "10.0.0.7" }]);
  });

  it("un DC che non risponde non ferma gli altri e tiene il suo cursore", async () => {
    dbt().prepare("INSERT INTO dc_lettura (dc, ultimo_record, esito) VALUES ('DC02', 77, 'ok')").run();
    const esegui: EseguiWinrm = async (host) => {
      if (host === "DC02") throw new Error("Porte WinRM 5985/5986 chiuse");
      return risposta([fallito(5, "mrossi")]);
    };
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.deepEqual(e.dc.map((d) => [d.dc, d.ok]), [["DC02", false], ["dc01.cliente.local", true]]);
    const l = letturaDc(dbt(), "DC02")!;
    assert.equal(l.esito, "errore");
    assert.equal(l.ultimoRecord, 77);
    assert.match(l.errore ?? "", /chiuse/);
  });

  it("registro girato prima della lettura: gli eventi persi si contano", async () => {
    dbt().prepare("INSERT INTO dc_lettura (dc, ultimo_record, esito) VALUES ('dc01.cliente.local', 100, 'ok')").run();
    const esegui: EseguiWinrm = async (host) => (host === "dc01.cliente.local" ? risposta([fallito(400, "x")], 900, 300) : risposta([]));
    await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.equal(letturaDc(dbt(), "dc01.cliente.local")?.persi, 199);
  });

  it("il DC rifiuta il registro (manca Event Log Readers): errore dichiarato", async () => {
    const esegui: EseguiWinrm = async () => JSON.stringify({ nuovo: null, vecchio: null, errore: "Attempted to perform an unauthorized operation.", eventi: [] });
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.ok(e.dc.every((d) => !d.ok && /registro Sicurezza/.test(d.errore ?? "")));
  });

  it("System e Defender: eventi con la loro chiave, cursori propri; Defender assente non ferma niente", async () => {
    const chiamate: string[] = [];
    const servizio = { r: 300, t: RECENTE, id: 7045, d: { ServiceName: "PSEXESVC", ImagePath: "C:\\Windows\\PSEXESVC.exe" } };
    const esegui: EseguiWinrm = async (host, _p, _u, _pw, script) => {
      chiamate.push(script);
      if (host !== "dc01.cliente.local") return risposta([]);
      return JSON.stringify({
        registri: [
          { registro: "Security", nuovo: 40, vecchio: 1, esaminato: null, errore: null, assente: false, eventi: [fallito(40, "mrossi")] },
          { registro: "System", nuovo: 310, vecchio: 1, esaminato: 300, errore: null, assente: false, eventi: [servizio] },
          { registro: "Defender", nuovo: null, vecchio: null, esaminato: null, errore: null, assente: true, eventi: [] },
        ],
      });
    };
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.equal(e.dc.find((d) => d.dc === "dc01.cliente.local")!.nuovi, 2);
    const l = letturaDc(dbt(), "dc01.cliente.local")!;
    assert.equal(l.ultimoRecord, 40);
    assert.deepEqual(l.cursoriAltri, { System: 300, Defender: null });
    const righe = dbt().prepare("SELECT record_id, event_id FROM dc_evento ORDER BY record_id").all();
    assert.deepEqual(righe, [{ record_id: 40, event_id: 4625 }, { record_id: 10_000_000_000_300, event_id: 7045 }]);
    assert.equal((dbt().prepare("SELECT COUNT(*) AS n FROM wazuh_alert_event WHERE rule_id = 'dc-7045'").get() as { n: number }).n, 1);

    chiamate.length = 0;
    await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    const s = chiamate.find((c) => c.includes("EventRecordID>40"))!;
    assert.match(s, /Leggi 'System' 'System' '.*EventRecordID>300/);
    assert.match(s, /Leggi 'Defender' .*timediff/, "Defender mai letto: prima lettura");
    assert.equal((dbt().prepare("SELECT COUNT(*) AS n FROM dc_evento").get() as { n: number }).n, 2, "riletti, non duplicati");
  });

  it("un errore su System non ferma il DC e lascia il cursore di System dov'è", async () => {
    dbt().prepare("INSERT INTO dc_lettura (dc, ultimo_record, esito, cursore_system) VALUES ('dc01.cliente.local', 5, 'ok', 123)").run();
    const esegui: EseguiWinrm = async () =>
      JSON.stringify({
        registri: [
          { registro: "Security", nuovo: 6, vecchio: 1, esaminato: null, errore: null, assente: false, eventi: [] },
          { registro: "System", nuovo: null, vecchio: null, esaminato: null, errore: "Attempted to perform an unauthorized operation.", assente: false, eventi: [] },
        ],
      });
    const e = await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }));
    assert.ok(e.dc.every((d) => d.ok));
    assert.equal(letturaDc(dbt(), "dc01.cliente.local")!.cursoriAltri.System, 123);
  });

  it("auto con Wazuh: non legge; sempre: legge; mai: non legge", async () => {
    let chiamate = 0;
    const esegui: EseguiWinrm = async () => (chiamate++, risposta([]));
    assert.equal((await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: true }))).saltato, "Wazuh legge già gli allarmi");
    scriviModoEventiDc(dbt(), "sempre");
    assert.equal((await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: true }))).saltato, null);
    scriviModoEventiDc(dbt(), "mai");
    assert.equal((await withTenant(T, () => giroEventiDc(dbt(), { esegui, wazuh: false }))).saltato, "spento per questo cliente");
    assert.equal(chiamate, 2);
  });
});
