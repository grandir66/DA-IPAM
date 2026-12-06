/**
 * I dati dell'ESVA (il filtro della posta) dei domini del cliente, letti da DA-Link (02/12/2026).
 *
 * Riccardo, 02/12/2026: «vorrei aggiungere una ui anche per i servizi esva che su radar sono presenti per tutti i
 * clienti e filtreremo per i domini del cliente»; fonte: «Da Link». Piano
 * `docs/superpowers/plans/2026-12-02-eset-esva-in-ipam.md`, Task V3; tavola
 * `docs/superpowers/tavole/2026-12-02-esva-pannello.html`.
 *
 * Stessa forma dei dati ESET (`eset-dalink.ts`): DA-IPAM non ha l'accesso all'ESVA, lo raccoglie DA-Link per tutti e
 * ogni appliance legge i domini del SUO cliente con la chiave del suo oggetto. Qui si controlla una seconda volta che
 * la risposta porti il codice dell'istanza: una risposta di un altro cliente non si scrive (zona rossa).
 *
 * Domini, messaggi fermati e quarantena sono una COPIA, sostituita intera a ogni giro riuscito; un giro fallito, o
 * zero domini dopo un giro che ne aveva visti, lascia la copia di prima. I conti per giorno invece si accumulano in
 * `esva_storico_giorno`: DA-Link tiene i messaggi 35 giorni, lo storico lungo del cliente sta qui.
 *
 * Nasce spento, cliente per cliente: `esva.da_dalink` in `tenant_settings`. Solo lettura verso l'ESVA: rilascio dalla
 * quarantena, liste e domini si gestiscono là.
 */
import type Database from "better-sqlite3";

export const CHIAVE_ESVA_DALINK = "esva.da_dalink";
export const PERCORSO_ESVA = "/api/v1/esva/appliance";
export const MAX_RISPOSTA_ESVA = 16 * 1024 * 1024;
// Dal 02/12/2026 (Riccardo: «dividili in voci separate») phishing, malevoli, allegati e RBL locale sono gruppi a sé, non
// più «altro». «ripulite» = consegnate dopo la pulizia (Quicksand): non sono messaggi fermati.
export const GRUPPI_ESVA = ["pulite", "ripulite", "spam", "high_spam", "virus", "phishing", "malevoli", "allegati", "rbl_locale", "bloccate", "altro"] as const;
/** I gruppi dei messaggi consegnati: tutti gli altri sono «fermati». */
export const CONSEGNATI_ESVA: readonly string[] = ["pulite", "ripulite"];
export type GruppoEsva = (typeof GRUPPI_ESVA)[number];

/**
 * Le tre fasi della posta (06/12/2026, Riccardo: «le mail totali, bloccate anche da altre regole prima dell'inoltro ai
 * motori aggiuntivi»). «ingresso»: rifiutate dalle regole di connessione (DNS, SPF, destinatario, liste nere) prima
 * dell'analisi del contenuto; «motori»: fermate da antispam, antivirus, phishing, allegati; «consegnati».
 */
export type FaseEsva = "ingresso" | "motori" | "consegnati";
export const FASI_ESVA: readonly FaseEsva[] = ["ingresso", "motori", "consegnati"];
export function faseDiGruppo(gruppo: string): FaseEsva {
  if (gruppo === "bloccate" || gruppo === "rbl_locale") return "ingresso";
  if (gruppo === "pulite" || gruppo === "ripulite") return "consegnati";
  return "motori";
}

/**
 * Gli esiti dell'ESVA in italiano, uno per uno (06/12/2026, Riccardo: «la tipologie di blocco che vengono rilevate nel
 * dettaglio»). Chiave: l'esito in minuscolo come lo scrive l'ESVA. Elenco dagli esiti visti su DA-Link dal 26/11 più
 * quelli che DA-Link riconosce (`dalink/esva.py`); un esito nuovo si mostra col nome dell'ESVA, non si indovina.
 */
export const ESITI_ESVA: Record<string, { nome: string; spiega: string }> = {
  "user unknown": { nome: "Destinatario inesistente", spiega: "l'indirizzo non esiste fra le caselle del dominio" },
  "recipient verification failed": { nome: "Destinatario non verificato", spiega: "il server di posta del cliente non ha riconosciuto il destinatario" },
  "sender revdns fail": { nome: "Server mittente senza DNS inverso", spiega: "l'indirizzo IP di chi spedisce non ha un nome valido" },
  "invalid sender (dns)": { nome: "Dominio del mittente inesistente", spiega: "il dominio del mittente non ha record DNS" },
  "invalid sender": { nome: "Mittente non valido", spiega: "indirizzo del mittente malformato o rifiutato" },
  "spf helo fail": { nome: "SPF del server non valido", spiega: "il nome con cui si presenta il server non autorizza quell'IP" },
  "spf from fail": { nome: "SPF del mittente non valido", spiega: "il dominio del mittente non autorizza il server che spedisce" },
  "spf failed": { nome: "SPF non valido", spiega: "il dominio del mittente non autorizza il server che spedisce" },
  "helo problems": { nome: "Presentazione del server non valida", spiega: "il server mittente si presenta con un nome scorretto" },
  spoofing: { nome: "Mittente falsificato", spiega: "si presenta con un dominio che non è il suo" },
  antispoofing: { nome: "Mittente falsificato (antispoofing)", spiega: "usa un dominio del cliente da un server esterno" },
  blocklisted: { nome: "Mittente in lista nera", spiega: "bloccato da una lista nera dell'ESVA o del cliente" },
  blocked: { nome: "Bloccato da regola", spiega: "fermato da una regola impostata sull'ESVA" },
  rejected: { nome: "Rifiutato", spiega: "rifiutato alla connessione" },
  "relay access denied": { nome: "Inoltro non permesso", spiega: "tentativo di usare l'ESVA per spedire ad altri domini" },
  rbl: { nome: "Lista nera pubblica (RBL)", spiega: "l'IP del mittente è in una lista nera pubblica" },
  "local rbl": { nome: "Lista nera locale (RBL)", spiega: "l'IP del mittente è nella lista nera tenuta sull'ESVA" },
  "high spam": { nome: "Spam certo", spiega: "punteggio antispam molto alto" },
  spam: { nome: "Spam probabile", spiega: "punteggio antispam sopra la soglia" },
  "high mcp": { nome: "Contenuto vietato, certo (MCP)", spiega: "regola di contenuto dell'ESVA con punteggio molto alto" },
  mcp: { nome: "Contenuto vietato (MCP)", spiega: "regola di contenuto dell'ESVA sopra la soglia" },
  virus: { nome: "Virus", spiega: "allegato o contenuto infetto" },
  phishing: { nome: "Phishing", spiega: "imita un servizio per rubare credenziali o denaro" },
  malicious: { nome: "Contenuto malevolo", spiega: "link o file giudicati pericolosi" },
  "attachment blocked": { nome: "Allegato vietato", spiega: "tipo di allegato non ammesso dalle regole" },
  "quicksand blocked": { nome: "Allegato attivo bloccato (QuickSand)", spiega: "documento con macro o codice attivo" },
  clean: { nome: "Pulito", spiega: "analizzato e consegnato" },
  welcomelisted: { nome: "Mittente in lista bianca", spiega: "consegnato senza analisi antispam" },
  off: { nome: "Filtro spento", spiega: "destinatario o dominio con il filtro disattivato" },
  watermarked: { nome: "Risposta riconosciuta", spiega: "ritorno di un messaggio spedito dal cliente (filigrana)" },
  release: { nome: "Rilasciato dalla quarantena", spiega: "trattenuto e poi consegnato a mano" },
  "quicksand uri disarm": { nome: "Link disattivati (QuickSand)", spiega: "consegnato con i link resi innocui" },
  "quicksand sanitized": { nome: "Allegato ripulito (QuickSand)", spiega: "consegnato con l'allegato privato del codice attivo" },
};
export function esitoInItaliano(esito: string): { nome: string; spiega: string | null } {
  const e = ESITI_ESVA[esito.trim().toLowerCase()];
  return e ? e : { nome: esito.trim() || "Sconosciuto", spiega: null };
}
export type VersoEsva = "entrata" | "uscita";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS esva_dominio (
  dominio TEXT PRIMARY KEY,
  sull_esva INTEGER NOT NULL DEFAULT 1,
  relay_a TEXT,
  antispoofing INTEGER,
  rbl INTEGER,
  account INTEGER,
  indirizzi INTEGER,
  alias INTEGER,
  funzionali INTEGER,
  messaggi INTEGER NOT NULL DEFAULT 0,
  fermati INTEGER NOT NULL DEFAULT 0,
  in_quarantena INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS esva_fermato (
  id TEXT PRIMARY KEY,
  ricevuto TEXT NOT NULL,
  esito TEXT NOT NULL,
  gruppo TEXT NOT NULL,
  in_quarantena INTEGER NOT NULL DEFAULT 0,
  mittente TEXT,
  verso TEXT NOT NULL,
  domini TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_esva_fermato_ricevuto ON esva_fermato(ricevuto);
CREATE TABLE IF NOT EXISTS esva_quarantena (
  dominio TEXT PRIMARY KEY,
  in_quarantena INTEGER NOT NULL DEFAULT 0,
  mittenti TEXT NOT NULL DEFAULT '[]'
);
-- Lo storico del cliente: una riga per giorno (UTC), verso e gruppo. Resta fra un giro e l'altro.
CREATE TABLE IF NOT EXISTS esva_storico_giorno (
  giorno TEXT NOT NULL,
  verso TEXT NOT NULL,
  gruppo TEXT NOT NULL,
  messaggi INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (giorno, verso, gruppo)
);
-- Lo stesso storico diviso per l'esito dell'ESVA (06/12/2026). Parte dal rilascio di DA-Link che lo manda.
CREATE TABLE IF NOT EXISTS esva_storico_esito (
  giorno TEXT NOT NULL,
  verso TEXT NOT NULL,
  gruppo TEXT NOT NULL,
  esito TEXT NOT NULL,
  messaggi INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (giorno, verso, gruppo, esito)
);
CREATE TABLE IF NOT EXISTS esva_stato (chiave TEXT PRIMARY KEY, valore TEXT);
CREATE TABLE IF NOT EXISTS esva_giro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iniziato TEXT NOT NULL,
  finito TEXT,
  esito TEXT NOT NULL,
  dettaglio TEXT,
  domini INTEGER,
  fermati INTEGER
);
`;

export function assicuraSchemaEsva(db: Database.Database): void {
  db.exec(SCHEMA);
}

export function esvaDaDalinkAcceso(db: Database.Database): boolean {
  const r = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(CHIAVE_ESVA_DALINK) as { value: string } | undefined;
  return r?.value === "1";
}

export function impostaEsvaDaDalink(db: Database.Database, acceso: boolean): void {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(CHIAVE_ESVA_DALINK, acceso ? "1" : "0");
}

/** Per il catalogo dei moduli. Non scrive dati. */
export function statoModuloEsva(db: Database.Database): { acceso: boolean; domini: number; ultimoOk: string | null; ultimoErrore: string | null } {
  assicuraSchemaEsva(db);
  const domini = (db.prepare("SELECT COUNT(*) AS n FROM esva_dominio").get() as { n: number }).n;
  const ok = db.prepare("SELECT finito FROM esva_giro WHERE esito = 'ok' ORDER BY id DESC LIMIT 1").get() as { finito: string | null } | undefined;
  const ultimo = db.prepare("SELECT esito, dettaglio FROM esva_giro WHERE esito != 'in corso' ORDER BY id DESC LIMIT 1").get() as { esito: string; dettaglio: string | null } | undefined;
  return { acceso: esvaDaDalinkAcceso(db), domini, ultimoOk: ok?.finito ?? null, ultimoErrore: ultimo?.esito === "errore" ? (ultimo.dettaglio ?? "errore") : null };
}

// ─────────────────────────── la risposta di DA-Link ───────────────────────────

export interface DominioEsva {
  dominio: string; sull_esva: boolean; relay_a: string | null; antispoofing: boolean | null; rbl: boolean | null;
  account: number | null; indirizzi: number | null; alias: number | null; funzionali: number | null;
  messaggi: number; fermati: number; in_quarantena: number;
}
export interface FermatoEsva {
  id: string; ricevuto: string; esito: string; gruppo: string; in_quarantena: boolean; mittente: string | null; verso: VersoEsva; domini: string[];
}
export interface QuarantenaEsva { dominio: string; in_quarantena: number; mittenti: Array<{ mittente: string; messaggi: number }> }
export interface GiornoEsva { giorno: string; verso: VersoEsva; gruppo: string; messaggi: number }
export interface GiornoEsitoEsva extends GiornoEsva { esito: string }
export interface RispostaEsva {
  cliente: string;
  giro: { fine: string | null; stato: string; messaggio: string | null } | null;
  ultima_lettura_buona: string | null;
  domini: DominioEsva[];
  giornaliero: GiornoEsva[];
  /** Vuoto se DA-Link non lo manda ancora (rilasci prima del 06/12/2026). */
  giornaliero_esiti: GiornoEsitoEsva[];
  fermati: FermatoEsva[];
  fermati_troncati: boolean;
  quarantena: QuarantenaEsva[];
}

const testo = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x : null);
const numero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
const numeroONull = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? Math.floor(x) : null);
const siNoONull = (x: unknown): boolean | null => (typeof x === "boolean" ? x : null);
const verso = (x: unknown): VersoEsva => (x === "uscita" ? "uscita" : "entrata");
const oggetti = (x: unknown): Array<Record<string, unknown>> =>
  Array.isArray(x) ? x.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null) : [];

/** Legge e controlla la risposta. Un altro cliente, o una forma che non torna, è un rifiuto col motivo. */
export function leggiRispostaEsva(corpo: string, codcliAtteso: string): { ok: true; dati: RispostaEsva } | { ok: false; motivo: string } {
  let j: unknown;
  try {
    j = JSON.parse(corpo);
  } catch {
    return { ok: false, motivo: "la risposta di DA-Link non è JSON: resta la copia di prima" };
  }
  if (typeof j !== "object" || j === null) return { ok: false, motivo: "la risposta di DA-Link non ha la forma attesa" };
  const r = j as Record<string, unknown>;
  if (r.versione !== 1) return { ok: false, motivo: `versione del contratto ESVA sconosciuta (${String(r.versione)})` };
  if (String(r.cliente ?? "") !== codcliAtteso) return { ok: false, motivo: "DA-Link ha risposto per un altro cliente: rifiutato, niente scritto" };
  if (!Array.isArray(r.domini) || !Array.isArray(r.fermati) || !Array.isArray(r.giornaliero) || !Array.isArray(r.quarantena)) {
    return { ok: false, motivo: "nella risposta di DA-Link mancano gli elenchi attesi" };
  }
  const giro = typeof r.giro === "object" && r.giro !== null ? (r.giro as Record<string, unknown>) : null;
  return {
    ok: true,
    dati: {
      cliente: codcliAtteso,
      giro: giro ? { fine: testo(giro.fine), stato: String(giro.stato ?? ""), messaggio: testo(giro.messaggio) } : null,
      ultima_lettura_buona: testo(r.ultima_lettura_buona),
      domini: oggetti(r.domini).filter((d) => testo(d.dominio)).map((d) => ({
        dominio: String(d.dominio).toLowerCase(), sull_esva: d.sull_esva !== false, relay_a: testo(d.relay_a), antispoofing: siNoONull(d.antispoofing),
        rbl: siNoONull(d.rbl), account: numeroONull(d.account), indirizzi: numeroONull(d.indirizzi), alias: numeroONull(d.alias),
        funzionali: numeroONull(d.funzionali), messaggi: numero(d.messaggi), fermati: numero(d.fermati), in_quarantena: numero(d.in_quarantena),
      })),
      giornaliero: oggetti(r.giornaliero).filter((g) => /^\d{4}-\d{2}-\d{2}$/.test(String(g.giorno ?? ""))).map((g) => ({
        giorno: String(g.giorno), verso: verso(g.verso), gruppo: String(g.gruppo ?? "altro"), messaggi: numero(g.messaggi),
      })),
      giornaliero_esiti: oggetti(r.giornaliero_esiti).filter((g) => /^\d{4}-\d{2}-\d{2}$/.test(String(g.giorno ?? ""))).map((g) => ({
        giorno: String(g.giorno), verso: verso(g.verso), gruppo: String(g.gruppo ?? "altro"), esito: String(g.esito ?? "").trim() || "sconosciuto", messaggi: numero(g.messaggi),
      })),
      fermati: oggetti(r.fermati).filter((f) => testo(f.id) && testo(f.ricevuto)).map((f) => ({
        id: String(f.id), ricevuto: String(f.ricevuto), esito: String(f.esito ?? ""), gruppo: String(f.gruppo ?? "altro"),
        in_quarantena: f.in_quarantena === true, mittente: testo(f.mittente), verso: verso(f.verso),
        domini: Array.isArray(f.domini) ? f.domini.filter((x): x is string => typeof x === "string") : [],
      })),
      fermati_troncati: r.fermati_troncati === true,
      quarantena: oggetti(r.quarantena).filter((q) => testo(q.dominio)).map((q) => ({
        dominio: String(q.dominio), in_quarantena: numero(q.in_quarantena),
        mittenti: oggetti(q.mittenti).map((m) => ({ mittente: String(m.mittente ?? "sconosciuto"), messaggi: numero(m.messaggi) })),
      })),
    },
  };
}

// ─────────────────────────── copia, storico, giro ───────────────────────────

export interface ContiEsva { domini: number; fermati: number }

function ultimiDominiEsva(db: Database.Database): number {
  const r = db.prepare("SELECT domini FROM esva_giro WHERE esito = 'ok' ORDER BY id DESC LIMIT 1").get() as { domini: number | null } | undefined;
  return r?.domini ?? 0;
}

/** Sostituisce la copia in una transazione e aggiorna lo storico dei giorni che DA-Link ha mandato (gli altri restano). */
export function scriviCopiaEsva(db: Database.Database, dati: RispostaEsva): ContiEsva {
  const b = (x: boolean | null): number | null => (x === null ? null : x ? 1 : 0);
  db.transaction(() => {
    db.exec("DELETE FROM esva_dominio; DELETE FROM esva_fermato; DELETE FROM esva_quarantena;");
    const insD = db.prepare(`INSERT INTO esva_dominio (dominio, sull_esva, relay_a, antispoofing, rbl, account, indirizzi, alias, funzionali, messaggi, fermati, in_quarantena)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const d of dati.domini) insD.run(d.dominio, d.sull_esva ? 1 : 0, d.relay_a, b(d.antispoofing), b(d.rbl), d.account, d.indirizzi, d.alias, d.funzionali, d.messaggi, d.fermati, d.in_quarantena);
    const insF = db.prepare("INSERT OR REPLACE INTO esva_fermato (id, ricevuto, esito, gruppo, in_quarantena, mittente, verso, domini) VALUES (?,?,?,?,?,?,?,?)");
    for (const f of dati.fermati) insF.run(f.id, f.ricevuto, f.esito, f.gruppo, f.in_quarantena ? 1 : 0, f.mittente, f.verso, f.domini.join(","));
    const insQ = db.prepare("INSERT OR REPLACE INTO esva_quarantena (dominio, in_quarantena, mittenti) VALUES (?,?,?)");
    for (const q of dati.quarantena) insQ.run(q.dominio, q.in_quarantena, JSON.stringify(q.mittenti));
    // Storico: i giorni presenti nella risposta si riscrivono interi (un gruppo sparito non resta), gli altri non si toccano.
    const giorni = [...new Set(dati.giornaliero.map((g) => g.giorno))];
    const via = db.prepare("DELETE FROM esva_storico_giorno WHERE giorno = ?");
    for (const g of giorni) via.run(g);
    const insG = db.prepare("INSERT OR REPLACE INTO esva_storico_giorno (giorno, verso, gruppo, messaggi) VALUES (?,?,?,?)");
    for (const g of dati.giornaliero) insG.run(g.giorno, g.verso, g.gruppo, g.messaggi);
    // Per esito, stessa regola; una risposta senza questo elenco (DA-Link di prima) non tocca niente.
    const viaE = db.prepare("DELETE FROM esva_storico_esito WHERE giorno = ?");
    for (const g of new Set(dati.giornaliero_esiti.map((x) => x.giorno))) viaE.run(g);
    const insE = db.prepare(`INSERT INTO esva_storico_esito (giorno, verso, gruppo, esito, messaggi) VALUES (?,?,?,?,?)
      ON CONFLICT(giorno, verso, gruppo, esito) DO UPDATE SET messaggi = messaggi + excluded.messaggi`);
    for (const g of dati.giornaliero_esiti) insE.run(g.giorno, g.verso, g.gruppo, g.esito, g.messaggi);
    const insS = db.prepare("INSERT INTO esva_stato (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore");
    insS.run("giro_link_stato", dati.giro?.stato ?? null);
    insS.run("giro_link_messaggio", dati.giro?.messaggio ?? null);
    insS.run("lettura_esva", dati.ultima_lettura_buona);
    insS.run("fermati_troncati", dati.fermati_troncati ? "1" : "0");
  })();
  return { domini: dati.domini.length, fermati: dati.fermati.length };
}

export type EsitoGiroEsva =
  | { esito: "spento" | "non_configurato"; dettaglio: string }
  | { esito: "errore"; dettaglio: string }
  | ({ esito: "ok" } & ContiEsva);

export interface DipendenzeGiroEsva {
  db: Database.Database;
  /** Il codice cliente dell'istanza per DA-Link. */
  codcli: string;
  chiedi: () => Promise<{ status: number; body: string }>;
  ora?: () => Date;
}

/** Un giro: spento non chiama nessuno; ogni esito lascia una riga in `esva_giro`. */
export async function giroEsva(d: DipendenzeGiroEsva): Promise<EsitoGiroEsva> {
  assicuraSchemaEsva(d.db);
  if (!esvaDaDalinkAcceso(d.db)) return { esito: "spento", dettaglio: "lettura dei dati ESVA da DA-Link spenta per questo cliente" };
  const ora = d.ora ?? (() => new Date());
  const id = Number(d.db.prepare("INSERT INTO esva_giro (iniziato, esito) VALUES (?, 'in corso')").run(ora().toISOString()).lastInsertRowid);
  const fallito = (dettaglio: string): EsitoGiroEsva => {
    d.db.prepare("UPDATE esva_giro SET finito = ?, esito = 'errore', dettaglio = ? WHERE id = ?").run(ora().toISOString(), dettaglio.slice(0, 300), id);
    return { esito: "errore", dettaglio };
  };
  let r: { status: number; body: string };
  try {
    r = await d.chiedi();
  } catch (e) {
    return fallito(`DA-Link non raggiunto (${e instanceof Error ? e.name : "errore"}): resta la copia di prima`);
  }
  if (r.status === 503) return fallito("DA-Link non dà ancora i dati ESVA alle appliance (lettura spenta là): resta la copia di prima");
  if (r.status !== 200) return fallito(`DA-Link ha risposto ${r.status}: resta la copia di prima`);
  const letta = leggiRispostaEsva(r.body, d.codcli);
  if (!letta.ok) return fallito(letta.motivo);
  if (letta.dati.domini.length === 0 && ultimiDominiEsva(d.db) > 0) {
    return fallito("DA-Link ha dato zero domini dopo un giro che ne aveva visti: rifiutato, resta la copia di prima");
  }
  let conti: ContiEsva;
  try {
    conti = scriviCopiaEsva(d.db, letta.dati);
  } catch (e) {
    return fallito(`copia non scritta (${e instanceof Error ? e.name : "errore"}): resta quella di prima`);
  }
  d.db.prepare("UPDATE esva_giro SET finito = ?, esito = 'ok', domini = ?, fermati = ? WHERE id = ?").run(ora().toISOString(), conti.domini, conti.fermati, id);
  d.db.exec("DELETE FROM esva_giro WHERE id NOT IN (SELECT id FROM esva_giro ORDER BY id DESC LIMIT 200)");
  return { esito: "ok", ...conti };
}

// ─────────────────────────── le viste delle quattro pagine ───────────────────────────

export interface TestataEsva {
  acceso: boolean;
  ultimoOk: string | null;
  oreDaUltimoOk: number | null;
  ultimoErrore: string | null;
  /** Quando DA-Link ha letto l'ESVA l'ultima volta con successo (UTC, «AAAA-MM-GG HH:MM:SS»). */
  letturaEsva: string | null;
  /** L'ultimo giro di DA-Link sull'ESVA non è riuscito del tutto: il motivo. */
  avvisoLink: string | null;
  domini: number;
}

export function testataEsva(db: Database.Database, ora: Date): TestataEsva {
  const s = statoModuloEsva(db);
  const stato = Object.fromEntries((db.prepare("SELECT chiave, valore FROM esva_stato").all() as Array<{ chiave: string; valore: string | null }>).map((r) => [r.chiave, r.valore]));
  const ore = s.ultimoOk ? Math.floor((ora.getTime() - new Date(s.ultimoOk).getTime()) / 3_600_000) : null;
  const statoLink = stato.giro_link_stato ?? null;
  return {
    acceso: s.acceso, ultimoOk: s.ultimoOk, oreDaUltimoOk: ore, ultimoErrore: s.ultimoErrore, letturaEsva: stato.lettura_esva ?? null,
    avvisoLink: statoLink && statoLink !== "riuscito" && statoLink !== "in_corso" ? (stato.giro_link_messaggio ?? `giro ${statoLink}`) : null,
    domini: s.domini,
  };
}

/** Una colonna dell'andamento: i messaggi del giorno nelle tre fasi. */
export interface GiornoAndamento {
  giorno: string;
  consegnati: number; motori: number; ingresso: number;
  /** I tre conti di prima, letti dalla vetrina (`lib/vetrina/schermo.ts`): pulite, spam, il resto dei fermati. */
  pulite: number; spam: number; gravi: number;
}
export interface RigaEsito { esito: string; nome: string; spiega: string | null; gruppo: string; messaggi: number }
export interface FaseRiepilogo {
  fase: FaseEsva;
  messaggi: number;
  /** Esito per esito, dal più numeroso. */
  esiti: RigaEsito[];
  /** Messaggi della fase nei giorni senza dettaglio per esito (prima del rilascio di DA-Link del 06/12/2026). */
  senzaDettaglio: number;
}
export interface PanoramicaEsva {
  testata: TestataEsva;
  giorni: number;
  passati: number; entrata: number; uscita: number;
  fermati: number; percentualeFermati: number | null;
  virus: number;
  inQuarantena: number;
  caselle: number | null;
  senzaProtezione: number;
  andamento: GiornoAndamento[];
  /** I fermati del periodo, tipo per tipo, dal più numeroso. */
  perTipo: Array<{ gruppo: string; messaggi: number }>;
  /** Le tre fasi, nell'ordine ingresso, motori, consegnati. */
  fasi: FaseRiepilogo[];
  domini: RigaDominio[];
}
export interface RigaDominio extends Omit<DominioEsva, "sull_esva" | "antispoofing" | "rbl"> { sull_esva: boolean; antispoofing: boolean | null; rbl: boolean | null }

const si = (x: number | null): boolean | null => (x === null ? null : x === 1);

export function dominiEsva(db: Database.Database): RigaDominio[] {
  const righe = db.prepare("SELECT * FROM esva_dominio ORDER BY messaggi DESC, dominio").all() as Array<Record<string, number | string | null>>;
  return righe.map((r) => ({
    dominio: String(r.dominio), sull_esva: r.sull_esva === 1, relay_a: r.relay_a as string | null, antispoofing: si(r.antispoofing as number | null),
    rbl: si(r.rbl as number | null), account: r.account as number | null, indirizzi: r.indirizzi as number | null, alias: r.alias as number | null,
    funzionali: r.funzionali as number | null, messaggi: Number(r.messaggi), fermati: Number(r.fermati), in_quarantena: Number(r.in_quarantena),
  }));
}

/** `giorni`: 14, 30, 90, 365 o 0 per tutto lo storico. I giorni sono in UTC, come li conta DA-Link. */
export function panoramicaEsva(db: Database.Database, ora: Date, giorni: number): PanoramicaEsva {
  const da = giorni > 0 ? new Date(ora.getTime() - (giorni - 1) * 86_400_000).toISOString().slice(0, 10) : "0000-00-00";
  const righe = db.prepare("SELECT giorno, verso, gruppo, messaggi FROM esva_storico_giorno WHERE giorno >= ? ORDER BY giorno").all(da) as GiornoEsva[];
  let entrata = 0, uscita = 0, fermati = 0, fermatiEntrata = 0, virus = 0;
  const perGiorno = new Map<string, GiornoAndamento>();
  const perTipo = new Map<string, number>();
  for (const r of righe) {
    if (r.verso === "uscita") uscita += r.messaggi; else entrata += r.messaggi;
    const consegnato = CONSEGNATI_ESVA.includes(r.gruppo);
    if (!consegnato) {
      fermati += r.messaggi;
      if (r.verso !== "uscita") fermatiEntrata += r.messaggi;
      perTipo.set(r.gruppo, (perTipo.get(r.gruppo) ?? 0) + r.messaggi);
    }
    if (r.gruppo === "virus") virus += r.messaggi;
    const g = perGiorno.get(r.giorno) ?? { giorno: r.giorno, consegnati: 0, motori: 0, ingresso: 0, pulite: 0, spam: 0, gravi: 0 };
    g[faseDiGruppo(r.gruppo)] += r.messaggi;
    if (consegnato) g.pulite += r.messaggi;
    else if (r.gruppo === "spam" || r.gruppo === "high_spam") g.spam += r.messaggi;
    else g.gravi += r.messaggi;
    perGiorno.set(r.giorno, g);
  }
  const totaleFase: Record<FaseEsva, number> = { ingresso: 0, motori: 0, consegnati: 0 };
  for (const g of perGiorno.values()) for (const f of FASI_ESVA) totaleFase[f] += g[f];
  const perEsito = db.prepare(`SELECT gruppo, esito, SUM(messaggi) AS messaggi FROM esva_storico_esito WHERE giorno >= ?
    GROUP BY gruppo, lower(esito) ORDER BY messaggi DESC`).all(da) as Array<{ gruppo: string; esito: string; messaggi: number }>;
  const fasi: FaseRiepilogo[] = FASI_ESVA.map((fase) => {
    const esiti = perEsito.filter((e) => faseDiGruppo(e.gruppo) === fase).map((e) => ({ ...e, ...esitoInItaliano(e.esito), esito: e.esito }));
    const conDettaglio = esiti.reduce((t, e) => t + e.messaggi, 0);
    return { fase, messaggi: totaleFase[fase], esiti, senzaDettaglio: Math.max(0, totaleFase[fase] - conDettaglio) };
  });
  const domini = dominiEsva(db);
  const conCaselle = domini.filter((d) => d.account !== null);
  return {
    testata: testataEsva(db, ora), giorni,
    passati: entrata + uscita, entrata, uscita, fermati,
    percentualeFermati: entrata > 0 ? Math.round((fermatiEntrata / entrata) * 100) : null,
    virus,
    inQuarantena: (db.prepare("SELECT COALESCE(SUM(in_quarantena), 0) AS n FROM esva_quarantena").get() as { n: number }).n,
    caselle: conCaselle.length ? conCaselle.reduce((s, d) => s + (d.account ?? 0), 0) : null,
    // Solo la RBL fa avviso. L'opzione «antispoofing» del dominio è spenta su 49 domini su 50 dell'ESVA (letto il
    // 02/12/2026) e l'ESVA ferma comunque i messaggi con esito «Spoofing»: è un'opzione in più, non la protezione.
    senzaProtezione: domini.filter((d) => d.sull_esva && d.rbl === false).length,
    andamento: [...perGiorno.values()],
    perTipo: [...perTipo.entries()].map(([gruppo, messaggi]) => ({ gruppo, messaggi })).sort((a, b) => b.messaggi - a.messaggi),
    fasi,
    domini,
  };
}

export interface RigaFermato { id: string; ricevuto: string; esito: string; gruppo: string; in_quarantena: boolean; mittente: string | null; verso: VersoEsva; domini: string }
export interface FiltriFermati { cerca?: string; gruppo?: string; esito?: string; dominio?: string; giorno?: string; pagina?: number; perPagina?: number }
export const PER_PAGINA_FERMATI = 100;

function condizioniFermati(f: FiltriFermati): { dove: string; valori: Array<string | number> } {
  const dove: string[] = [];
  const valori: Array<string | number> = [];
  if (f.cerca?.trim()) {
    const t = `%${f.cerca.trim().toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    dove.push("(lower(COALESCE(mittente, '')) LIKE ? ESCAPE '\\' OR lower(domini) LIKE ? ESCAPE '\\' OR lower(esito) LIKE ? ESCAPE '\\')");
    valori.push(t, t, t);
  }
  if (f.gruppo && (GRUPPI_ESVA as readonly string[]).includes(f.gruppo)) { dove.push("gruppo = ?"); valori.push(f.gruppo); }
  if (f.esito?.trim()) { dove.push("lower(esito) = ?"); valori.push(f.esito.trim().toLowerCase()); }
  if (f.dominio?.trim()) { dove.push("(',' || domini || ',') LIKE ?"); valori.push(`%,${f.dominio.trim().toLowerCase()},%`); }
  // Il giorno dell'andamento (clic sulla colonna, 03/12): stesso giorno UTC dello storico (`date()` normalizza il fuso).
  if (f.giorno && /^\d{4}-\d{2}-\d{2}$/.test(f.giorno)) { dove.push("date(ricevuto) = ?"); valori.push(f.giorno); }
  return { dove: dove.length ? `WHERE ${dove.join(" AND ")}` : "", valori };
}

export function fermatiEsva(db: Database.Database, f: FiltriFermati): { righe: RigaFermato[]; totale: number; troncati: boolean } {
  const { dove, valori } = condizioniFermati(f);
  const perPagina = Math.min(Math.max(f.perPagina ?? PER_PAGINA_FERMATI, 1), 5000);
  const pagina = Math.max(f.pagina ?? 1, 1);
  const totale = (db.prepare(`SELECT COUNT(*) AS n FROM esva_fermato ${dove}`).get(...valori) as { n: number }).n;
  const righe = db.prepare(`SELECT id, ricevuto, esito, gruppo, in_quarantena, mittente, verso, domini FROM esva_fermato ${dove} ORDER BY ricevuto DESC LIMIT ? OFFSET ?`)
    .all(...valori, perPagina, (pagina - 1) * perPagina) as Array<Omit<RigaFermato, "in_quarantena"> & { in_quarantena: number }>;
  const troncati = (db.prepare("SELECT valore FROM esva_stato WHERE chiave = 'fermati_troncati'").get() as { valore: string | null } | undefined)?.valore === "1";
  return { righe: righe.map((r) => ({ ...r, in_quarantena: r.in_quarantena === 1 })), totale, troncati };
}

export function quarantenaEsva(db: Database.Database): QuarantenaEsva[] {
  const righe = db.prepare("SELECT dominio, in_quarantena, mittenti FROM esva_quarantena ORDER BY in_quarantena DESC, dominio").all() as Array<{ dominio: string; in_quarantena: number; mittenti: string }>;
  return righe.map((r) => {
    let mittenti: QuarantenaEsva["mittenti"] = [];
    try {
      const j: unknown = JSON.parse(r.mittenti);
      if (Array.isArray(j)) mittenti = j as QuarantenaEsva["mittenti"];
    } catch {
      mittenti = [];
    }
    return { dominio: r.dominio, in_quarantena: r.in_quarantena, mittenti };
  });
}
