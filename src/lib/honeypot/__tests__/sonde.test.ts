/**
 * Honeypot distribuiti (28/12/2026): un cambio vale solo se la sonda lo applica; la password provata si legge solo in IPAM;
 * «Prepara» dà un codice che non registra sonde.
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { closeHubDb } from "@/lib/db-hub";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { CollectorErrore } from "@/lib/traffico/collector-client";
import { creaCollector, eliminaCollector } from "@/lib/traffico/lettura";
import { chiudiPreparazione, creaPreparazione, elencoInviti, invitoDaCodice, passoInvito, preparazioniEsche } from "@/lib/traffico/inviti";
import { credenzialiDaSonda, tentativiDaSonda, type EscaSonda } from "@/lib/traffico/esche-sonda";
import { passwordInChiaro } from "@/lib/protezione/password-esche";
import { scriviTentativi } from "@/lib/protezione/tentativi";
import { indirizziPropri } from "@/lib/traffico/sonde";
import { creaRiga, cambiaRiga, doveColNome, elencoHoneypot, nomiHoneypot } from "../archivio";
import { apriSegreto, chiavePubblica } from "../chiave-password";
import type { DatiHoneypot, Honeypot } from "../forma";
import { contattiDi, quadroHoneypot, statoHoneypot } from "../quadro";
import { cambiaSullaSonda, guardaSonda, importaDaSonda, type Rete } from "../sonde";

const T = "HONEYPOT2812";
after(() => { closeTenantDb(T); deleteTenantDatabase(T); closeHubDb(); });
let n = 0;
const sonda = () => creaCollector({ nome: `sonda ${++n}`, sede: "", url: `https://198.51.100.${n}:8477`, gettone: "gettone-di-prova-lungo", impronta: "AA", gettone_scrittura: "gettone-scrittura-lungo" });
const dati = (extra: Partial<DatiHoneypot> = {}): DatiHoneypot => ({ nome: "SRV-ARCHIVIO", profilo: "server_windows", servizi: ["smb", "rdp"], vlan: 10, indirizzo: `192.0.2.${100 + ++n}/24`, ...extra });

/** Una sonda finta con la forma di quella vera: tiene la scelta e dice com'è andata. */
function finta(esito: "applicata" | "fallita" = "applicata", stato: Record<string, unknown> = {}) {
  const mandate: unknown[] = [];
  let il = "2026-12-28T10:00:00Z";
  const rete: Rete = {
    get: async <X,>(_c: unknown, p: string) => (p === "/v1/stato" ? { versione: "0.9.0" } : { installate: true, forma: 2, esche: [], indirizzi: [], servizio: true, conflitti: [], ricevuti: {}, esclusi: [], chiave: "", applicazione: { esito, il, errore: esito === "fallita" ? "192.0.2.9 è già usato" : null }, ...stato }) as X,
    put: async (_c, _p, corpo) => { mandate.push(corpo); il = `2026-12-28T10:00:0${mandate.length}Z`; return { stato: 202, corpo: null }; },
    attesa: async () => undefined,
  };
  return { rete, mandate };
}

test("aggiunto: la sonda riceve nome e servizi, e l'elenco lo tiene", async () => {
  await withTenant(T, async () => {
    const id = sonda();
    const { rete, mandate } = finta();
    const d = dati();
    const e = await cambiaSullaSonda(id, () => creaRiga(id, d, "prova"), rete);
    assert.deepEqual([e.ok, e.ok && e.applicato], [true, true]);
    assert.deepEqual(mandate, [{ esche: ["smb", "rdp"], indirizzi: [{ vlan: 10, indirizzo: d.indirizzo, nome: d.nome, servizi: d.servizi }] }]);
    assert.equal(elencoHoneypot(id).length, 1);
  });
});

test("la sonda torna indietro, è vecchia o non risponde: l'elenco resta com'era e si dice perché", async () => {
  await withTenant(T, async () => {
    const id = sonda();
    const muta: Rete = { ...finta().rete, get: async () => { throw new Error("tempo scaduto"); } };
    const senzaRuolo: Rete = { ...finta().rete, get: async <X,>(_c: unknown, p: string) => { if (p === "/v1/stato") return {} as X; throw new CollectorErrore("404", 404); } };
    for (const [rete, motivo] of [[finta("fallita").rete, /già usato/], [finta("applicata", { forma: undefined }).rete, /versione vecchia/], [muta, /non risponde/], [senzaRuolo, /Prepara/]] as const) {
      const e = await cambiaSullaSonda(id, () => creaRiga(id, dati(), "prova"), rete);
      assert.equal(e.ok, false);
      assert.match(e.ok ? "" : e.errore, motivo);
      assert.equal(elencoHoneypot(id).length, 0);
    }
  });
});

test("spento non si manda; ciò che la sonda aveva già si importa una volta sola", async () => {
  await withTenant(T, async () => {
    const id = sonda();
    const { rete } = finta("applicata", { esche: ["ssh", "iis"], indirizzi: [{ vlan: 4, indirizzo: "203.0.113.50/24" }] });
    const vista = await guardaSonda(id, rete);
    assert.equal(importaDaSonda(id, vista), 1);
    assert.equal(importaDaSonda(id, vista), 0);
    const [h] = elencoHoneypot(id);
    assert.deepEqual([h.nome, h.vlan, [...h.servizi].sort()], ["HONEYPOT-4-50", 4, ["iis", "ssh"]]);
    const f = finta();
    await cambiaSullaSonda(id, () => cambiaRiga(h.id, { ...h, acceso: false }), f.rete);
    assert.deepEqual(f.mandate, [{ esche: [], indirizzi: [] }]);
    assert.equal(eliminaCollector(id), true);
    assert.equal(elencoHoneypot(id).length, 0);
  });
});

test("lo stato di un honeypot si legge dalla sonda", async () => {
  await withTenant(T, async () => {
    const h: Honeypot = { ...dati({ indirizzo: "192.0.2.50/24" }), id: 1, collector_id: 1, acceso: true, creato_il: "2026-12-28T08:00:00Z", creato_da: "" };
    const adesso = new Date("2026-12-28T10:00:00Z");
    const id = sonda();
    const suo = { indirizzi: [{ vlan: 10, indirizzo: h.indirizzo }], ricevuti: { "192.0.2.50": 12 } };
    const stato = async (s: Record<string, unknown>) => statoHoneypot(h, await guardaSonda(id, finta("applicata", s).rete), adesso);
    assert.equal(await stato(suo), "acceso");
    assert.equal(await stato({ ...suo, ricevuti: { "192.0.2.50": 0 } }), "vlan_muta");
    assert.equal(await stato({ ...suo, servizio: false }), "servizio_fermo");
    assert.equal(await stato({ ...suo, conflitti: ["192.0.2.50"] }), "occupato");
    assert.equal(await stato({}), "non_applicato");
    assert.equal(statoHoneypot(h, undefined, adesso), "non_risponde");
    assert.equal(statoHoneypot({ ...h, acceso: false }, undefined, adesso), "spento");
  });
});

test("la password cifrata dal servizio della sonda si legge solo qui, e finisce cifrata nel registro", async () => {
  const { segretoPassword } = (await import(path.join(process.cwd(), "collector-traffico/esche/da-ipam-esche.mjs"))) as { segretoPassword: (f: string, p: string) => string | null };
  const fs = await import("node:fs");
  const os = await import("node:os");
  const cartella = fs.mkdtempSync(path.join(os.tmpdir(), "honeypot-"));
  try {
    withTenant(T, () => {
      const file = path.join(cartella, "password.pem");
      fs.writeFileSync(file, chiavePubblica());
      const segreto = segretoPassword(file, "Prova-28!");
      assert.ok(segreto && !segreto.includes("Prova"));
      const riga: EscaSonda = { seq: 1, il: "2026-12-28T10:00:00.000Z", esca: "ftp", porta: 20021, indirizzo: "192.0.2.9", locale: "192.0.2.50", utente: "admin", password: "ab12", tentativi: 1, segno: "", cliente: "", nota: "", lunga: 9, segreto };
      const [c] = credenzialiDaSonda([riga], apriSegreto);
      assert.deepEqual([c.utente, c.porta, c.dove, c.lunga], ["admin", 21, "192.0.2.50", 9]);
      assert.ok(!JSON.stringify(c).includes("Prova-28!"));
      assert.equal(passwordInChiaro(c), "Prova-28!");
      assert.ok(!JSON.stringify(tentativiDaSonda([riga], "x")).includes(segreto!));
      assert.equal(apriSegreto("A".repeat(512)), null);
      assert.deepEqual(credenzialiDaSonda([{ ...riga, lunga: null, segreto: "" }], apriSegreto), []);
    });
  } finally {
    fs.rmSync(cartella, { recursive: true, force: true });
  }
});

test("le scansioni di questa macchina non si contano, nemmeno quelle già nel registro", async () => {
  await withTenant(T, async () => {
    const riga = creaRiga(sonda(), dati(), "prova");
    const h = elencoHoneypot().find((x) => x.id === riga);
    assert.ok(h);
    const da = (indirizzo: string) => ({ il: new Date().toISOString(), fonte: "esca" as const, indirizzo, porta: 445, cosa: "esca smb", dove: `sonda prova · ${h.indirizzo.split("/")[0]}` });
    const nostri = indirizziPropri();
    scriviTentativi([da("198.51.100.77"), ...nostri.map(da), da("198.51.100.77")]);
    const q = await quadroHoneypot(finta().rete);
    assert.equal(q.honeypot.find((x) => x.id === h.id)?.contatti, 2);
    assert.deepEqual([...new Set(contattiDi(h).map((c) => c.indirizzo))], ["198.51.100.77"]);
  });
});

test("«Dove» col nome dell'honeypot; un indirizzo che non è in elenco resta com'è", () => {
  withTenant(T, () => {
    const id = sonda();
    const d = dati({ nome: "NAS-BACKUP" });
    creaRiga(id, d, "prova");
    const ip = d.indirizzo.split("/")[0];
    assert.equal(doveColNome(`PX01 · ${ip}`, nomiHoneypot()), `NAS-BACKUP · ${ip}`);
    assert.equal(doveColNome("questa appliance", nomiHoneypot()), "questa appliance");
  });
});

test("«Prepara»: un codice aperto per sonda, fuori dall'elenco degli inviti, chiuso alla fine", () => {
  withTenant(T, () => {
    const id = sonda();
    const primo = creaPreparazione(id, "prova")!;
    const codice = creaPreparazione(id, "prova")!;
    assert.equal(invitoDaCodice(primo), null, "vale solo l'ultimo");
    const i = invitoDaCodice(codice)!;
    assert.deepEqual([i.tipo, i.collector_id], ["esche", id]);
    assert.ok(!elencoInviti().some((x) => x.id === i.id));
    passoInvito(i.id, 2, "manca una scheda di rete libera");
    assert.equal(preparazioniEsche().get(id)?.errore, "manca una scheda di rete libera");
    chiudiPreparazione(i.id);
    assert.equal(invitoDaCodice(codice), null);
    assert.equal(preparazioniEsche().has(id), false);
    assert.equal(creaPreparazione(9999, "prova"), null);
  });
});
