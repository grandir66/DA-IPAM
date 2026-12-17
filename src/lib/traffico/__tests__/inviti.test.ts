/**
 * Inviti per installare una sonda (10/12/2026): codice a uso singolo, a scadenza, mai in chiaro nel database.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/inviti.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { creaCollector, dbTraffico, eliminaCollector } from "@/lib/traffico/lettura";
import {
  annullaInvito, chiudiInvito, creaInvito, elencoInviti, invitoDaCodice, InvitoNonValido, passoInvito, situazioneInvito,
  PASSI_INVITO, type DatiInvito,
} from "@/lib/traffico/inviti";

const T = "INVITI1012";
const ADESSO = new Date("2026-12-10T10:00:00Z");
// Ogni chiamata prende ADESSO: `elencoInviti()` con l'ora vera cancella gli inviti scaduti da 7 giorni, e dal 17/12/2026
// quello creato qui spariva (prova rossa in CI senza cambi al codice).
const dopo = (minuti: number) => new Date(ADESSO.getTime() + minuti * 60_000);
let n = 10;
/** Dati buoni, ogni volta con un indirizzo diverso (un indirizzo ha un solo invito aperto). */
function dati(extra: Partial<DatiInvito> = {}): DatiInvito {
  n += 1;
  return { tipo: "proxmox", nome: "sonda di prova", indirizzo: `192.0.2.${n}/24`, gateway: "192.0.2.1", vlan_fuori: [16], esportatori: ["198.51.100.7"], ...extra };
}
const collectorFinto = () => creaCollector({ nome: "x", sede: "", url: `https://192.0.2.${200 + (n % 50)}:8477`, gettone: "gettone-di-prova-lungo", impronta: "AA" });

after(() => {
  closeTenantDb(T);
  deleteTenantDatabase(T);
  closeHubDb();
});

test("il codice ha la forma XXXX-XXXX-XXXX, si ritrova, e nel database c'è solo il suo hash", () => {
  withTenant(T, () => {
    const { invito, codice } = creaInvito(dati(), "riccardo", ADESSO);
    assert.match(codice, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){2}$/);
    assert.equal(invito.stato, "aperto");
    assert.equal(invito.passo, 0);
    assert.equal(invito.scade, dopo(60).toISOString());
    const trovato = invitoDaCodice(codice, dopo(59));
    assert.equal(trovato?.id, invito.id);
    assert.deepEqual(trovato?.vlan_fuori, [16]);
    assert.deepEqual(trovato?.esportatori, ["198.51.100.7"]);
    // scritto in minuscolo e senza trattini è lo stesso codice
    assert.equal(invitoDaCodice(codice.toLowerCase().replaceAll("-", ""), ADESSO)?.id, invito.id);
    const riga = JSON.stringify(dbTraffico().prepare("SELECT * FROM traffico_inviti WHERE id = ?").get(invito.id));
    assert.ok(!riga.includes(codice) && !riga.includes(codice.replaceAll("-", "")));
    assert.ok(!JSON.stringify(elencoInviti(ADESSO)).includes(codice));
    assert.ok(!("codice_hash" in elencoInviti(ADESSO)[0]));
  });
});

test("scaduto, annullato, usato, sbagliato: null", () => {
  withTenant(T, () => {
    const a = creaInvito(dati(), "r", ADESSO);
    assert.equal(invitoDaCodice(a.codice, dopo(60)), null, "scaduto");
    assert.equal(elencoInviti(dopo(61)).find((i) => i.id === a.invito.id)?.stato, "scaduto");

    const b = creaInvito(dati(), "r", ADESSO);
    assert.equal(annullaInvito(b.invito.id), true);
    assert.equal(invitoDaCodice(b.codice, ADESSO), null, "annullato");
    assert.equal(annullaInvito(b.invito.id), false, "non si annulla due volte");

    const c = creaInvito(dati(), "r", ADESSO);
    assert.equal(chiudiInvito(dbTraffico(), c.invito.id, collectorFinto(), ADESSO), true);
    assert.equal(invitoDaCodice(c.codice, ADESSO), null, "usato");
    assert.equal(annullaInvito(c.invito.id), false, "un invito usato non si annulla");

    assert.equal(invitoDaCodice("AAAA-BBBB-CCCC", ADESSO), null);
    assert.equal(invitoDaCodice("", ADESSO), null);
    assert.equal(invitoDaCodice("' OR 1=1 --", ADESSO), null);
  });
});

test("chiudiInvito due volte: la seconda è false", () => {
  withTenant(T, () => {
    const { invito } = creaInvito(dati(), "r", ADESSO);
    const id = collectorFinto();
    assert.equal(chiudiInvito(dbTraffico(), invito.id, id, ADESSO), true);
    assert.equal(chiudiInvito(dbTraffico(), invito.id, id, ADESSO), false);
    const visto = elencoInviti(ADESSO).find((i) => i.id === invito.id);
    assert.equal(visto?.stato, "usato");
    assert.equal(visto?.collector_id, id);
    assert.equal(visto?.passo, 4);
  });
});

test("chiudiInvito non chiude un invito scaduto", () => {
  withTenant(T, () => {
    const { invito } = creaInvito(dati(), "r", ADESSO);
    assert.equal(chiudiInvito(dbTraffico(), invito.id, collectorFinto(), dopo(61)), false);
  });
});

test("validazioni rifiutate", () => {
  withTenant(T, () => {
    const rifiuta = (d: Partial<DatiInvito>, campo: string) =>
      assert.throws(() => creaInvito(dati(d), "r", ADESSO), (e: unknown) => e instanceof InvitoNonValido && e.campo === campo, campo);
    rifiuta({ nome: "" }, "nome");
    rifiuta({ nome: "x".repeat(81) }, "nome");
    rifiuta({ nome: "sonda; rm -rf /" }, "nome");
    rifiuta({ tipo: "altro" as "proxmox" }, "tipo");
    rifiuta({ indirizzo: "192.0.2.10" }, "indirizzo");
    rifiuta({ indirizzo: "192.0.2.10/31" }, "indirizzo");
    rifiuta({ indirizzo: "192.0.2.10/7" }, "indirizzo");
    rifiuta({ indirizzo: "192.0.2.300/24" }, "indirizzo");
    rifiuta({ indirizzo: "192.0.2.0/24" }, "indirizzo"); // l'indirizzo della rete
    rifiuta({ indirizzo: "192.0.2.255/24" }, "indirizzo"); // il broadcast
    rifiuta({ indirizzo: "2001:db8::1/64" }, "indirizzo");
    rifiuta({ gateway: "198.51.100.1" }, "gateway");
    rifiuta({ gateway: "non-un-indirizzo" }, "gateway");
    rifiuta({ vlan_fuori: [0] }, "vlan_fuori");
    rifiuta({ vlan_fuori: [4095] }, "vlan_fuori");
    rifiuta({ vlan_fuori: [1.5] }, "vlan_fuori");
    rifiuta({ esportatori: ["198.51.100.0/24"] }, "esportatori");
    rifiuta({ esportatori: Array.from({ length: 17 }, (_, i) => `198.51.100.${i + 1}`) }, "esportatori");
    // il gateway uguale all'indirizzo della sonda non è un gateway
    assert.throws(() => creaInvito({ ...dati(), indirizzo: "192.0.2.1/24", gateway: "192.0.2.1" }, "r", ADESSO), InvitoNonValido);
  });
});

test("un indirizzo ha un solo invito aperto, e non quello di una sonda già registrata", () => {
  withTenant(T, () => {
    const d = dati();
    const primo = creaInvito(d, "r", ADESSO);
    assert.throws(() => creaInvito(d, "r", ADESSO), (e: unknown) => e instanceof InvitoNonValido && e.campo === "indirizzo");
    // scaduto il primo, l'indirizzo torna libero
    assert.ok(creaInvito(d, "r", dopo(61)).invito.id > primo.invito.id);
    creaCollector({ nome: "già lì", sede: "", url: "https://192.0.2.99:8477", gettone: "gettone-di-prova-lungo", impronta: "AA" });
    assert.throws(() => creaInvito(dati({ indirizzo: "192.0.2.99/24" }), "r", ADESSO), (e: unknown) => e instanceof InvitoNonValido && e.campo === "indirizzo");
  });
});

test("togliere il collector toglie il suo invito", () => {
  withTenant(T, () => {
    const { invito } = creaInvito(dati(), "r", ADESSO);
    const id = collectorFinto();
    assert.equal(chiudiInvito(dbTraffico(), invito.id, id, ADESSO), true);
    assert.equal(eliminaCollector(id), true);
    assert.equal(elencoInviti(ADESSO).some((i) => i.id === invito.id), false);
  });
});

test("avanzamento: non torna indietro, l'errore resta al passo in cui è nato", () => {
  withTenant(T, () => {
    const { invito } = creaInvito(dati(), "r", ADESSO);
    const leggi = (quando = ADESSO) => elencoInviti(quando).find((i) => i.id === invito.id)!;
    assert.equal(PASSI_INVITO.length, 5);
    passoInvito(invito.id, 2);
    passoInvito(invito.id, 1);
    assert.equal(leggi().passo, 2, "non torna indietro");
    // errore mentre si fa il passo 3: i passi fatti restano 2, l'errore sta al 3
    passoInvito(invito.id, 3, "apt-get: rete non raggiungibile");
    assert.deepEqual([leggi().passo, leggi().errore, leggi().errore_passo], [2, "apt-get: rete non raggiungibile", 3]);
    assert.equal(situazioneInvito(leggi(), ADESSO), "ferma");
    // un errore su un passo già fatto non si scrive
    passoInvito(invito.id, 1, "vecchio");
    assert.equal(leggi().errore, "apt-get: rete non raggiungibile");
    // scaduto sotto il passo 4: «non finita», con l'ultimo errore ancora lì
    assert.equal(situazioneInvito(leggi(dopo(61)), dopo(61)), "non_finita");
    assert.equal(leggi(dopo(61)).errore, "apt-get: rete non raggiungibile");
    // il passo riesce a un secondo giro: l'errore se ne va
    passoInvito(invito.id, 3);
    assert.deepEqual([leggi().passo, leggi().errore, leggi().errore_passo], [3, null, null]);
    assert.equal(situazioneInvito(leggi(), ADESSO), "in_corso");
    // valori fuori misura non entrano
    passoInvito(invito.id, 9);
    passoInvito(invito.id, -1);
    assert.equal(leggi().passo, 3);
    // l'errore è tagliato a 300 caratteri e senza caratteri di controllo
    passoInvito(invito.id, 4, `a\u0000b\n${"x".repeat(400)}`);
    assert.equal(leggi().errore?.length, 300);
    assert.ok(!/[\u0000-\u001f]/.test(leggi().errore ?? ""));
  });
});

test("situazione: in attesa, finita, annullata", () => {
  withTenant(T, () => {
    const { invito } = creaInvito(dati(), "r", ADESSO);
    const leggi = () => elencoInviti(ADESSO).find((i) => i.id === invito.id)!;
    assert.equal(situazioneInvito(leggi(), ADESSO), "in_attesa");
    chiudiInvito(dbTraffico(), invito.id, collectorFinto(), ADESSO);
    assert.equal(situazioneInvito(leggi(), ADESSO), "in_corso", "registrata, regole non ancora mandate");
    passoInvito(invito.id, 5);
    assert.equal(situazioneInvito(leggi(), ADESSO), "finita");
    const altro = creaInvito(dati(), "r", ADESSO);
    annullaInvito(altro.invito.id);
    assert.equal(situazioneInvito(elencoInviti(ADESSO).find((i) => i.id === altro.invito.id)!, ADESSO), "annullata");
  });
});
