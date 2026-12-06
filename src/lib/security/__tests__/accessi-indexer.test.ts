/**
 * Accessi falliti della dashboard dagli istogrammi dell'indexer (Riccardo, 20/10).
 *
 * Prima la dashboard ripartiva ogni gruppo d'allarme sulla sua durata: 24 barre quasi
 * uguali (massimo 13 in un'ora sull'hub), i picchi sparivano per costruzione. L'indexer
 * conta le ore davvero; i suoi bucket sono in UTC, i giorni si sommano in ora italiana.
 *
 * Run: node --import tsx --test src/lib/security/__tests__/accessi-indexer.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { accessiDaSerie, corpoBloccati, inizioFinestra, leggiBloccati, primiBersagliati } from "../accessi-indexer";
import type { TargetedAccount } from "@/lib/integrations/wazuh-alerts-stats";

const ORA = new Date("2026-10-20T10:25:00.000Z"); // 12:25 italiane (ora legale)
const b = (iso: string, n: number, altro = 0) => ({ bucket: iso, auth_failure: n, ransomware: altro });

// Riccardo, 06/12/2026: le 24 ore piene, non 23 più l'ora in corso.
test("24 punti ora per ora, le 24 ore piene prima di quella in corso, le ore mancanti valgono 0", () => {
  const r = accessiDaSerie([b("2026-10-20T10:00:00.000Z", 7, 99), b("2026-10-20T08:00:00.000Z", 3)], ORA);
  assert.equal(r.ore.length, 24);
  assert.deepEqual(r.ore[23], { ora: "11", falliti: 0 });
  assert.deepEqual(r.ore[22], { ora: "10", falliti: 3 });
  assert.equal(r.ore[0].ora, "12");
  assert.equal(r.totale24h, 3, "solo auth_failure, e l'ora in corso (7) resta fuori");
});

test("le 24 ore prima: dalla 48ª alla 25ª ora piena indietro, escluse le altre", () => {
  const r = accessiDaSerie(
    [
      b("2026-10-19T11:00:00.000Z", 5), // 23 ore piene fa: dentro le 24
      b("2026-10-19T10:00:00.000Z", 4), // 24ª ora piena: dentro le 24
      b("2026-10-18T11:00:00.000Z", 2), // 47ª: nelle 24 prima
      b("2026-10-18T10:00:00.000Z", 1), // 48ª: nelle 24 prima
      b("2026-10-18T09:00:00.000Z", 8), // 49ª: fuori
    ],
    ORA,
  );
  assert.equal(r.totale24h, 9);
  assert.equal(r.totale24hPrima, 3);
});

test("tendenza su blocchi di 24 ore piene: l'ora in corso non la fa pendere verso «giù»", () => {
  // 10 all'ora costanti per 49 ore: l'ora in corso (parziale) ne ha solo 2.
  const righe = Array.from({ length: 49 }, (_, k) => b(new Date(Date.parse("2026-10-20T10:00:00.000Z") - (k + 1) * 3_600_000).toISOString(), 10));
  righe.push(b("2026-10-20T10:00:00.000Z", 2));
  assert.equal(accessiDaSerie(righe, ORA).tendenza, "pari");
  righe.push(b("2026-10-19T12:00:00.000Z", 5)); // 22 ore fa: un picco nelle ultime 24 piene
  assert.equal(accessiDaSerie(righe, ORA).tendenza, "su");
});

test("14 giorni in ora italiana: le 23:00 UTC del 19 sono l'1:00 del 20", () => {
  const r = accessiDaSerie([b("2026-10-19T23:00:00.000Z", 8), b("2026-10-19T21:00:00.000Z", 2), b("2026-10-06T22:00:00.000Z", 50)], ORA);
  assert.equal(r.giorni.length, 14);
  assert.deepEqual(r.giorni[13], { giorno: "2026-10-20", falliti: 8 });
  assert.deepEqual(r.giorni[12], { giorno: "2026-10-19", falliti: 2 });
  assert.equal(r.giorni[0].giorno, "2026-10-07");
  assert.equal(r.giorni[0].falliti, 50, "le 22:00 UTC del 6 sono la mezzanotte del 7");
});

test("serie vuota: tutto a zero, nessun errore", () => {
  const r = accessiDaSerie([], ORA);
  assert.equal(r.totale24h, 0);
  assert.equal(r.giorni.every((g) => g.falliti === 0), true);
});

const acc = (account: string, count: number, extra: Partial<TargetedAccount> = {}): TargetedAccount => ({
  account, count, sourceIp: null, workstation: null, detectedBy: null, lastSeenAt: null, system: "windows", kind: "utente", ...extra,
});

test("bersagliati (25/10): solo Windows e Linux come il grafico, i primi tre per volume", () => {
  const r = primiBersagliati([
    acc("m365@x.it", 900, { system: "microsoft365" }),
    acc("admin", 40, { system: "altro" }),
    acc("mario", 5),
    acc("root", 30, { system: "linux", sourceIp: "203.0.113.9" }),
    acc("PC01$", 12, { kind: "computer" }),
    acc("anna", 20, { workstation: "PC-ANNA", sourceIp: "10.0.0.5" }),
  ]);
  assert.deepEqual(r.map((b) => b.account), ["root", "anna", "PC01$"]);
  assert.equal(r[0].origine, "203.0.113.9");
  assert.equal(r[1].origine, "PC-ANNA · 10.0.0.5");
  assert.equal(r[2].computer, true);
  assert.equal(r[2].origine, null);
});

test("bersagliati: il loopback non è un'origine", () => {
  const [b1, b2] = primiBersagliati([acc("a", 2, { sourceIp: "127.0.0.1", workstation: "SRV" }), acc("b", 1, { sourceIp: "::1" })]);
  assert.equal(b1.origine, "SRV");
  assert.equal(b2.origine, null);
});

test("finestra della serie: dalla mezzanotte italiana di 13 giorni fa", () => {
  // 20/10 12:25 italiane, ora legale: la mezzanotte del 7/10 è il 6/10 alle 22:00 UTC.
  assert.equal(new Date(inizioFinestra(ORA)).toISOString(), "2026-10-06T22:00:00.000Z");
  // Dopo il cambio d'ora (ora solare): mezzanotte del 13/11 = 12/11 alle 23:00 UTC.
  assert.equal(new Date(inizioFinestra(new Date("2026-11-26T09:00:00.000Z"))).toISOString(), "2026-11-12T23:00:00.000Z");
});

// Riccardo, 06/12/2026: gli account bloccati contati sull'indexer, non stimati dai gruppi (che contavano due volte i DC).
test("account bloccati: evento 4740 dalla data chiesta, solo il totale", () => {
  const c = corpoBloccati("2026-11-06T16:00:00.000Z") as { size: number; query: { bool: { filter: unknown[] } } };
  assert.equal(c.size, 0);
  assert.deepEqual(c.query.bool.filter[0], { term: { "data.win.system.eventID": "4740" } });
  assert.equal(leggiBloccati({ hits: { total: { value: 41, relation: "eq" } } }), 41);
  assert.equal(leggiBloccati({ hits: { total: 3 } }), 3);
  assert.equal(leggiBloccati({}), null);
});
