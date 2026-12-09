/**
 * Soglie regolabili, picco e blocco automatico (Riccardo, 09/12/2026). L'incidente: un indirizzo con 28.959 contatti
 * alle esche in un giorno risultava «sotto soglia» due giorni dopo, perché lo stato guardava solo gli ultimi dieci
 * minuti; e il blocco lo poteva decidere solo una persona.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { daBloccare, secondiDaChiedere, type StatoBloccoAuto } from "../blocco-auto";
import { ESCHE, NOMI_ESCHE, SOLO_OPENCANARY, leggiConfEsche, scriviConfEsche } from "../esche-elenco";
import { SOGLIE_DI_SERIE, normalizzaSoglie } from "../soglie";
import { attesaDaEvento, daAvvisare, picchi, tentativoDaEvento, type Tentativo } from "../tentativi";

const ADESSO = new Date("2026-12-09T10:00:00.000Z");
const fa = (minuti: number): string => new Date(ADESSO.getTime() - minuti * 60_000).toISOString();
const esca = (indirizzo: string, minuti: number, porta = 445): Tentativo => ({ il: fa(minuti), fonte: "esca", indirizzo, porta, cosa: "esca smb" });
const VUOTO: StatoBloccoAuto = { bloccati: [], sbloccati: {} };

test("le soglie salvate male tornano ai valori di serie, e il blocco automatico nasce spento", () => {
  assert.deepEqual(normalizzaSoglie(null), SOGLIE_DI_SERIE);
  assert.equal(SOGLIE_DI_SERIE.bloccoAuto, false);
  assert.equal(SOGLIE_DI_SERIE.password, false);
  const s = normalizzaSoglie({ finestraMin: 0, avviso: { esca: 7, ssh: "tanti" }, bloccoAuto: "si", bloccoDurata: 123, passwordGiorni: 9999 });
  assert.equal(s.finestraMin, 10);
  assert.equal(s.avviso.esca, 7);
  assert.equal(s.avviso.ssh, 5);
  assert.equal(s.bloccoAuto, false);
  assert.equal(s.bloccoDurata, 0);
  assert.equal(s.passwordGiorni, 30);
});

test("il picco ricorda chi la soglia l'ha superata due giorni fa; l'avviso segue la soglia scelta", () => {
  const vecchi = Array.from({ length: 40 }, (_, i) => esca("192.0.2.173", 2 * 1440 + i / 10));
  const tutti = [...vecchi, esca("192.0.2.9", 1)];
  const p = picchi(tutti, 10);
  assert.equal(p.get("esca|192.0.2.173")?.quanti, 40);
  assert.equal(p.get("esca|192.0.2.9")?.quanti, 1);
  // Adesso la finestra è vuota: nessun avviso nuovo, ma il picco resta.
  assert.equal(daAvvisare(tutti, ADESSO, {}, new Set()).length, 0);
  const tre = [esca("192.0.2.9", 1), esca("192.0.2.9", 2), esca("192.0.2.9", 3)];
  assert.equal(daAvvisare(tre, ADESSO, {}, new Set()).length, 1);
  assert.equal(daAvvisare(tre, ADESSO, {}, new Set(), { ...SOGLIE_DI_SERIE, avviso: { ...SOGLIE_DI_SERIE.avviso, esca: 4 } }).length, 0);
  // Finestra più corta: i tre contatti non ci stanno più tutti.
  assert.equal(daAvvisare(tre, ADESSO, {}, new Set(), { ...SOGLIE_DI_SERIE, finestraMin: 2 }).length, 0);
  // Per il filtro contano le porte diverse, non le righe.
  const filtro: Tentativo[] = [1, 2, 3, 4].map((m) => ({ il: fa(m), fonte: "filtro", indirizzo: "192.0.2.5", porta: m < 3 ? 80 : 81, cosa: "scartato" }));
  assert.equal(picchi(filtro, 10).get("filtro|192.0.2.5")?.quanti, 2);
});

test("blocco automatico: spento non blocca; acceso blocca chi supera la soglia, mai i protetti né chi è stato sbloccato", () => {
  const venti = Array.from({ length: 25 }, (_, i) => esca("192.0.2.173", i / 5));
  const acceso = { ...SOGLIE_DI_SERIE, bloccoAuto: true };
  const libero = (): null => null;
  assert.deepEqual(daBloccare(venti, ADESSO, SOGLIE_DI_SERIE, VUOTO, new Set(), libero), []);
  const b = daBloccare(venti, ADESSO, acceso, VUOTO, new Set(), libero);
  assert.equal(b.length, 1);
  assert.equal(b[0].indirizzo, "192.0.2.173");
  assert.match(b[0].motivo, /25 contatti \(Esche\) in 10 min/);
  // Sotto la soglia di blocco (20) ma sopra quella di avviso (3): non si blocca.
  assert.deepEqual(daBloccare(venti.slice(0, 19), ADESSO, acceso, VUOTO, new Set(), libero), []);
  // Protetto (fidato, la macchina, da lì è entrato un amministratore): mai.
  assert.deepEqual(daBloccare(venti, ADESSO, acceso, VUOTO, new Set(), (ip) => (ip === "192.0.2.173" ? "fidato" : null)), []);
  // Già bloccato: non si ripete.
  assert.deepEqual(daBloccare(venti, ADESSO, acceso, VUOTO, new Set(["192.0.2.173"]), libero), []);
  // Sbloccato da una persona un minuto fa: i tentativi di prima non lo ribloccano, quelli dopo sì.
  const sbloccato = { bloccati: [], sbloccati: { "192.0.2.173": fa(1) } };
  assert.equal(daBloccare(venti, ADESSO, acceso, sbloccato, new Set(), libero).length, 0);
  assert.equal(daBloccare(venti, ADESSO, acceso, { bloccati: [], sbloccati: { "192.0.2.173": fa(30) } }, new Set(), libero).length, 1);
});

test("la durata chiesta a nftables: 7 giorni per «finché non lo sblocco», il resto se scade prima, 0 se è scaduto", () => {
  const base = { indirizzo: "192.0.2.1", dal: fa(60), motivo: "x" };
  assert.equal(secondiDaChiedere({ ...base, fino: null }, ADESSO), 604800);
  assert.equal(secondiDaChiedere({ ...base, fino: new Date(ADESSO.getTime() + 3_600_000).toISOString() }, ADESSO), 3600);
  assert.equal(secondiDaChiedere({ ...base, fino: fa(1) }, ADESSO), 0);
});

test("esche: le nuove esistono solo con OpenCanary, nessuna porta doppia, e la riga porta programma e password in attesa", () => {
  const porte = NOMI_ESCHE.map((n) => `${ESCHE[n].porta}/${ESCHE[n].udp ? "udp" : "tcp"}`);
  assert.equal(new Set(porte).size, porte.length);
  assert.equal(new Set(NOMI_ESCHE.map((n) => ESCHE[n].ascolta)).size, NOMI_ESCHE.length);
  // 80, 443, 22 e 8080 sono di DA-IPAM: mai un'esca lì.
  for (const n of NOMI_ESCHE) assert.equal([22, 80, 443, 8080].includes(ESCHE[n].porta), false, n);
  const nostro = scriviConfEsche({ accese: ["ftp", "redis", "snmp"], lente: false, motore: "nostro" });
  assert.match(nostro, /^ESCHE=ftp$/m);
  const oc = leggiConfEsche(scriviConfEsche({ accese: ["ftp", "redis", "snmp"], lente: false, motore: "opencanary", password: true }));
  assert.deepEqual(oc.accese, ["ftp", "redis", "snmp"]);
  assert.equal(oc.password, true);
  assert.equal(leggiConfEsche("ESCHE=ftp\n").password, false);
  assert.ok(SOLO_OPENCANARY.includes("tftp"));
  const riga = '{"il":"2026-12-09T09:00:00.000Z","esca":"ssh","porta":2222,"indirizzo":"192.0.2.7","utente":"root","password":{"lunga":8,"impronta":"aa"},"cliente":"SSH-2.0-x","attesa":"dff98691323e8f0c9b60cdf894d43eeb"}';
  assert.equal(tentativoDaEvento(riga)?.cliente, "SSH-2.0-x");
  assert.deepEqual(attesaDaEvento(riga), { attesa: "dff98691323e8f0c9b60cdf894d43eeb", lunga: 8 });
  // Un nome che non è quello scritto da OpenCanary non diventa un percorso.
  assert.equal(attesaDaEvento('{"attesa":"../../etc/passwd"}'), null);
});
