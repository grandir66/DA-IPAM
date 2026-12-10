/**
 * Valori riservati (10/12/2026, passo S8). **ZONA ROSSA: password e comunità SNMP viste in chiaro sulla rete.**
 *
 * Il collector, a cui IPAM dà una chiave pubblica, salva CIFRATI (RSA-3072, OAEP-SHA256) i valori che passano in chiaro.
 * IPAM genera la coppia di chiavi, tiene la privata, legge le righe cifrate e mostra un valore SOLO a un amministratore
 * che scrive un motivo, lasciando una riga nel registro delle richieste, che non si modifica e non si cancella.
 *
 * Regole da non rompere (prove: `__tests__/riservati.test.ts`):
 * - un valore in chiaro non sta mai in un log, in un errore, nel database, in una risposta diversa da «Mostra»;
 * - la chiave privata non esce da questo file: nessuna funzione esportata la restituisce, nessuna rotta la tocca. Sta cifrata
 *   (`encrypt`) in `traffico_riservati_chiavi`, una tabella a parte e NON in `tenant_settings` (che viaggia intera negli export);
 * - «Mostra»: controlli → decifratura in memoria → UNA transazione che scrive la riga del registro → solo se il commit
 *   riesce si restituisce il valore. Se il registro non si scrive, il valore non esce;
 * - l'interruttore è la presenza della chiave: acceso = c'è, spento = non c'è. A interruttore spento IPAM non legge
 *   `/v1/riservati` e non tiene righe;
 * - le eccezioni di questo modulo portano testi fissi, mai un dato; le rotte registrano nei log solo il NOME del tipo;
 * - la sonda va trattata come possibilmente compromessa: niente di ciò che manda decide da solo qualcosa di durevole. Versioni
 *   e date che dichiara hanno un limite (`versioneAmmessa`, finestra delle date), le righe per sonda un tetto, e IPAM non cambia
 *   mai chiave da solo: una chiave nuova nasce solo da un'accensione chiesta da un amministratore.
 */
import crypto from "node:crypto";
import { isIP } from "node:net";
import type Database from "better-sqlite3";
import { getCurrentTenantCode, getTenantDb, getTenantSetting, setTenantSetting } from "@/lib/db-tenant";
import { encrypt, safeDecrypt } from "@/lib/crypto";
import { assicuraTabelleTraffico } from "./schema";
import { collectorDelete, collectorPut, CollectorErrore, type CollectorAccesso, type RispostaCollector } from "./collector-client";
import { accessoScritturaCollector } from "./regole";
import {
  NOME_STATO_RISERVATI, NOME_STATO_RISERVATI_COLLECTOR, NOME_TIPO_RISERVATO,
  type StatoRiservati, type StatoRiservatiCollector,
} from "./frasi";

/** I valori si tengono 30 giorni dall'ultima volta che si sono visti; il fatto resta in `traffico_anomalie`. */
export const GIORNI_RISERVATI = 30;
/** «Mostra» riusciti per utente nella finestra: oltre, 429. Contati dal registro stesso. */
export const MOSTRA_MASSIMI = 10;
export const FINESTRA_MOSTRA_MINUTI = 10;
export const PER_PAGINA_RISERVATI = 50;
export const PER_PAGINA_RICHIESTE = 50;
export const MOTIVO_MINIMO_LETTERE = 10;
export const MOTIVO_MASSIMO = 500;
/** La versione più alta mai usata, anche dopo lo spegnimento: una versione non si riusa (il collector la ricorda). */
export const IMPOSTAZIONE_VERSIONE_MASSIMA = "traffico_riservati_versione_max";
/** Una versione di chiave ammessa sta in [1, 2_000_000_000]. */
export const VERSIONE_MASSIMA_AMMESSA = 2_000_000_000;
/** Una versione dichiarata da una sonda conta per la prossima solo se non supera la corrente di IPAM + questo margine. */
export const MARGINE_VERSIONE_SONDA = 1000;
/** Righe di `traffico_riservati` per sonda: oltre, le nuove si scartano. */
export const RIGHE_MASSIME_PER_SONDA = 20_000;
/** Le date dichiarate dalla sonda: non oltre «adesso + 1 giorno», non più vecchie di 40 giorni. */
const FUTURO_MASSIMO_MS = 86_400_000;
const PASSATO_MASSIMO_MS = 40 * 86_400_000;
/** Testi fissi dello stato di una sonda (mai un dato). */
export const ERRORE_VERSIONE_NON_VALIDA = "versione dichiarata non valida";
export const ERRORE_CONFLITTO = "la sonda ha già usato questa versione: spegnere e riaccendere";
export const ERRORE_ARCHIVIO_PIENO = "archivio pieno";

/** L'unico controllo sulle versioni della chiave: intero sicuro in [1, 2_000_000_000]. */
/** Minuti dal 2026-01-01 UTC: la base sotto cui una versione nuova non scende mai (resta sotto 2e9 per millenni). */
let baseVersione = (): number => Math.max(0, Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000));
/** Solo per le prove: sostituisce l'orologio delle versioni. */
export function impostaBaseVersionePerProva(f: () => number): void { baseVersione = f; }

export function versioneAmmessa(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 1 && n <= VERSIONE_MASSIMA_AMMESSA;
}

type Scrittore = <T>(c: CollectorAccesso, percorso: string, corpo: unknown) => Promise<RispostaCollector<T>>;
type Cancellatore = <T>(c: CollectorAccesso, percorso: string) => Promise<RispostaCollector<T>>;
export interface Scrittori { put?: Scrittore; elimina?: Cancellatore }

/** Chi chiede: l'id e il nome vengono dalla sessione; il ruolo decide. */
export interface Attore { id: number; nome: string; ruolo: string }

/** Errore con un testo FISSO e il codice HTTP che la rotta deve dare. Mai un dato dentro. */
export class RiservatiErrore extends Error {
  constructor(readonly codice: number, messaggio: string) {
    super(messaggio);
    this.name = "RiservatiErrore";
  }
}

export interface RiservatoCollector {
  seq: number; giorno: string; visto: string; tipo: string; client: string; server: string; porta: number; impronta: string;
  noto: number; troppo_lungo: number; cifrato: string; versione_chiave: number; volte: number;
}

function db(): Database.Database {
  const d = getTenantDb(getCurrentTenantCode() ?? "DEFAULT");
  assicuraTabelleTraffico(d);
  return d;
}

// ---------------------------------------------------------------- controlli sull'attore e sul motivo

const ADMIN = new Set(["admin", "superadmin"]);
function controllaAmministratore(chi: Attore): void {
  if (!chi || !ADMIN.has(chi.ruolo) || !Number.isInteger(chi.id) || chi.id < 0 || typeof chi.nome !== "string" || !chi.nome.trim()) {
    throw new RiservatiErrore(403, "Solo un amministratore può farlo");
  }
}

/** Il motivo: tagliato, almeno 10 lettere vere (non spazi o punteggiatura, e non la stessa lettera ripetuta), al più 500 caratteri. */
export function validaMotivo(motivo: unknown): string {
  if (typeof motivo !== "string") throw new RiservatiErrore(400, "Serve un motivo");
  const t = motivo.trim();
  if (t.length > MOTIVO_MASSIMO) throw new RiservatiErrore(400, `Il motivo supera ${MOTIVO_MASSIMO} caratteri`);
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(t)) throw new RiservatiErrore(400, "Il motivo contiene caratteri non ammessi");
  const lettere = t.match(/\p{L}/gu) ?? [];
  if (lettere.length < MOTIVO_MINIMO_LETTERE || new Set(lettere.map((l) => l.toLowerCase())).size < 4) {
    throw new RiservatiErrore(400, `Il motivo deve avere almeno ${MOTIVO_MINIMO_LETTERE} lettere e dire davvero perché`);
  }
  return t;
}

// ---------------------------------------------------------------- registro delle richieste

type Esito = "riuscita" | "fallita";
interface VoceRegistro {
  azione: "mostra" | "accensione" | "spegnimento";
  utente_id: number; utente_nome: string; motivo: string; esito: Esito;
  tipo?: string; client?: string; server?: string; porta?: number; impronta?: string;
  /** Solo un testo fisso della lista chiusa qui sotto. */
  errore?: string;
}
const ERRORI_FISSI = {
  chiave_vecchia: "cifrato con una chiave che non c'è più",
  troppo_lungo: "valore troppo lungo: non è stato conservato",
  decifratura: "decifratura non riuscita",
  chiave_illeggibile: "la chiave non si legge",
  troppe_richieste: "troppe richieste",
  non_leggibile: "valore non leggibile",
} as const;

function scriviRegistro(d: Database.Database, v: VoceRegistro): void {
  d.prepare(`
    INSERT INTO traffico_riservati_richieste (quando, azione, utente_id, utente_nome, motivo, esito, tipo, client, server, porta, impronta, errore)
    VALUES (datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(v.azione, v.utente_id, v.utente_nome.slice(0, 120), v.motivo, v.esito, v.tipo ?? "", v.client ?? "", v.server ?? "", v.porta ?? 0, v.impronta ?? "", v.errore ?? "");
}

export interface Richiesta {
  id: number; quando: string; azione: string; utente_id: number; utente_nome: string; motivo: string; esito: string;
  tipo: string; client: string; server: string; porta: number;
  /** Le prime 8 lettere dell'impronta: basta a riconoscere il valore, non a ricavarlo. */
  impronta: string;
  errore: string;
}

/** Il registro, dal più recente. Mai un valore: non c'è nemmeno nel database. */
export function elencoRichieste(d: Database.Database, pagina = 1): Richiesta[] {
  const p = Math.max(1, Math.trunc(Number(pagina) || 1));
  const righe = d.prepare(`
    SELECT id, quando, azione, utente_id, utente_nome, motivo, esito, tipo, client, server, porta, substr(impronta, 1, 8) AS impronta, errore
    FROM traffico_riservati_richieste ORDER BY id DESC LIMIT ? OFFSET ?`).all(PER_PAGINA_RICHIESTE, (p - 1) * PER_PAGINA_RICHIESTE) as Richiesta[];
  return righe;
}
export function contaRichieste(d: Database.Database): number {
  return (d.prepare("SELECT COUNT(*) AS n FROM traffico_riservati_richieste").get() as { n: number }).n;
}

// ---------------------------------------------------------------- la chiave

/** L'interruttore: acceso = esiste la chiave. A interruttore spento non c'è niente da leggere né da tenere. */
export function riservatiAccesiDb(d: Database.Database): boolean {
  return d.prepare("SELECT 1 FROM traffico_riservati_chiavi WHERE id = 1").get() !== undefined;
}
export function riservatiAccesi(): boolean {
  return riservatiAccesiDb(db());
}

function versioneCorrente(d: Database.Database): number | null {
  const r = d.prepare("SELECT versione FROM traffico_riservati_chiavi WHERE id = 1").get() as { versione: number } | undefined;
  return r?.versione ?? null;
}

/** La chiave privata in PEM: SOLO per uso interno a questo file. `privata` è null se non si decifra. */
function chiaveCorrente(d: Database.Database): { versione: number; privata: string | null } | null {
  const r = d.prepare("SELECT chiave_enc, versione FROM traffico_riservati_chiavi WHERE id = 1").get() as { chiave_enc: string; versione: number } | undefined;
  return r ? { versione: r.versione, privata: safeDecrypt(r.chiave_enc) } : null;
}

/** L'impostazione della versione massima: null se manca o è rovinata (fuori da [0, limite]). */
function versioneMemorizzata(): number | null {
  const m = Number(getTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA) ?? 0);
  return Number.isInteger(m) && m >= 0 && m <= VERSIONE_MASSIMA_AMMESSA ? m : null;
}
/**
 * La versione più alta già usata. Parte da quella memorizzata (se rovinata: dalla corrente salvata con la chiave, o da 0) e dalla
 * corrente; le versioni dichiarate dalle sonde contano solo se non superano quella base + 1000.
 */
function versioneMassima(d: Database.Database): number {
  const corrente = versioneCorrente(d);
  const base = Math.max(versioneMemorizzata() ?? (corrente ?? 0), corrente ?? 0);
  const delleSonde = (d.prepare("SELECT MAX(riservati_versione) AS m FROM traffico_collector WHERE riservati_versione BETWEEN 1 AND ?")
    .get(base + MARGINE_VERSIONE_SONDA) as { m: number | null }).m ?? 0;
  return Math.max(base, delleSonde);
}
function alzaVersioneMassima(v: number): void {
  if (versioneAmmessa(v) && v > (versioneMemorizzata() ?? 0)) setTenantSetting(IMPOSTAZIONE_VERSIONE_MASSIMA, String(v));
}

/** Una coppia di chiavi nuova. La privata esce di qui SOLO per essere cifrata e salvata dal chiamante. */
function generaCoppia(): { privata: string; sale: string } {
  const { privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 3072,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { privata: privateKey, sale: crypto.randomBytes(32).toString("hex") };
}

/** Da chiamare DENTRO una transazione: salva la coppia con la versione dopo tutte quelle già usate e azzera i cursori. */
function salvaCoppia(d: Database.Database, c: { privata: string; sale: string }): number {
  // Mai sotto l'orologio: una sonda già usata con un altro IPAM (o con un IPAM reinstallato) rifiuta per sempre ogni
  // versione non maggiore della sua, e quella sua non si crede a lei. L'orologio cresce da solo e non lo decide nessuna sonda
  // (visto il 10/12 sul banco: sonda ferma a 57377, IPAM ripartito da 1 → mai accendibile).
  const versione = Math.max(versioneMassima(d) + 1, baseVersione());
  if (!versioneAmmessa(versione)) throw new RiservatiErrore(500, "Le versioni della chiave sono esaurite");
  d.prepare(`
    INSERT INTO traffico_riservati_chiavi (id, chiave_enc, sale_enc, versione, creata_il) VALUES (1, ?, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET chiave_enc = excluded.chiave_enc, sale_enc = excluded.sale_enc, versione = excluded.versione, creata_il = excluded.creata_il`)
    .run(encrypt(c.privata), encrypt(c.sale), versione);
  alzaVersioneMassima(versione);
  d.prepare("UPDATE traffico_collector SET cursore_riservati = 0").run();
  return versione;
}

/** La parte pubblica e il sale da mandare al collector. Mai la privata. */
function documentoChiave(d: Database.Database): { versione: number; chiave_pubblica: string; sale: string } | null {
  const k = chiaveCorrente(d);
  const r = d.prepare("SELECT sale_enc FROM traffico_riservati_chiavi WHERE id = 1").get() as { sale_enc: string } | undefined;
  if (!k || !k.privata || !r) return null;
  const sale = safeDecrypt(r.sale_enc);
  if (!sale) return null;
  const chiave_pubblica = crypto.createPublicKey(crypto.createPrivateKey(k.privata)).export({ type: "spki", format: "pem" }) as string;
  return { versione: k.versione, chiave_pubblica, sale };
}

// ---------------------------------------------------------------- invio della chiave ai collector

/** Un testo da tenere: corto, senza indirizzi, senza caratteri di controllo. Gli errori del client non portano gettoni né valori. */
function testoErrore(e: unknown): string {
  const m = e instanceof CollectorErrore || (e instanceof Error && e.name === "ImprontaCambiata") ? e.message : `Errore: ${e instanceof Error ? e.name : "sconosciuto"}`;
  return m.replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "…").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 200);
}
function segna(d: Database.Database, id: number, stato: "acceso" | "da_accendere" | "da_spegnere" | null, errore: string | null, versione?: number): void {
  if (versione === undefined) d.prepare("UPDATE traffico_collector SET riservati_stato = ?, riservati_errore = ? WHERE id = ?").run(stato, errore, id);
  else d.prepare("UPDATE traffico_collector SET riservati_stato = ?, riservati_errore = ?, riservati_versione = ? WHERE id = ?").run(stato, errore, versione, id);
}

/**
 * Scrive lo stato di una sonda dopo un invio SOLO se, riletto dentro una transazione, l'interruttore è ancora acceso e la versione
 * corrente è ancora quella che si stava mandando. Altrimenti non scrive niente di «acceso»; se la sonda ha appena ricevuto una
 * chiave mentre IPAM si spegneva (`haRicevuto`) la segna `da_spegnere`, così il giro dello spegnimento le manda il `DELETE`.
 * Nessun percorso di qui crea o cambia la riga della chiave.
 */
function applicaSeValida(d: Database.Database, id: number, versione: number, scrivi: () => void, haRicevuto = false): void {
  d.transaction(() => {
    const acceso = riservatiAccesiDb(d);
    if (acceso && versioneCorrente(d) === versione) { scrivi(); return; }
    if (!acceso && haRicevuto) segna(d, id, "da_spegnere", null);
  }).immediate();
}

/**
 * Manda la chiave a una sonda. Su 409 (ha già usato quella versione o una più alta) la sonda resta `da_accendere` con un errore
 * fisso: IPAM non cambia chiave da solo, serve uno spegnimento e una nuova accensione chiesti da un amministratore.
 */
async function mandaChiave(d: Database.Database, id: number, doc: { versione: number; chiave_pubblica: string; sale: string }, put: Scrittore): Promise<void> {
  const accesso = accessoScritturaCollector(id);
  if (!accesso) {
    applicaSeValida(d, id, doc.versione, () => segna(d, id, "da_accendere", "Manca il gettone di scrittura del collector"));
    return;
  }
  let r: RispostaCollector<{ versione?: unknown; acceso?: unknown }>;
  try {
    r = await put<{ versione?: unknown; acceso?: unknown }>(accesso, "/v1/riservati/chiave", doc);
  } catch (e) {
    const t = testoErrore(e);
    applicaSeValida(d, id, doc.versione, () => segna(d, id, "da_accendere", t));
    return;
  }
  const errore = (t: string) => applicaSeValida(d, id, doc.versione, () => segna(d, id, "da_accendere", t));
  switch (r.stato) {
    case 200:
      if (r.corpo?.acceso === true && r.corpo.versione === doc.versione) {
        applicaSeValida(d, id, doc.versione, () => segna(d, id, "acceso", null, doc.versione), true);
      } else errore("Risposta del collector inattesa");
      return;
    case 401: errore("Il collector rifiuta il gettone di scrittura"); return;
    case 404: errore("Il collector non accetta la chiave: gettone di scrittura assente o collector troppo vecchio"); return;
    case 409: {
      const p = r.corpo?.versione;
      applicaSeValida(d, id, doc.versione, () => {
        if (!versioneAmmessa(p)) { segna(d, id, "da_accendere", ERRORE_VERSIONE_NON_VALIDA); return; }
        segna(d, id, "da_accendere", ERRORE_CONFLITTO);
        // la versione che la sonda dice di aver usato conta per la prossima accensione solo entro il margine
        if (p <= doc.versione + MARGINE_VERSIONE_SONDA) alzaVersioneMassima(p);
      });
      return;
    }
    case 422: errore("Il collector rifiuta la chiave o il sale"); return;
    default: errore(`Il collector risponde ${r.stato}`);
  }
}

/**
 * Dà la chiave corrente ai collector attivi che non l'hanno (o ne hanno un'altra versione). Nessun cambio di chiave: una sonda che
 * risponde 409 resta «da accendere» finché un amministratore non spegne e riaccende. Prima di ogni invio si controlla che la
 * chiave sia ancora quella.
 */
async function spingiChiave(d: Database.Database, put: Scrittore): Promise<void> {
  const doc = documentoChiave(d);
  if (!doc) return;
  const da = d.prepare(`SELECT id FROM traffico_collector WHERE attivo = 1 AND (riservati_stato IS NOT 'acceso' OR riservati_versione IS NOT ?) ORDER BY id`)
    .all(doc.versione) as { id: number }[];
  for (const { id } of da) {
    if (!riservatiAccesiDb(d) || versioneCorrente(d) !== doc.versione) return; // spento o cambiato durante il giro
    await mandaChiave(d, id, doc, put);
  }
}

/** Dice al collector di buttare chiave e valori. 204 = fatto; 404 = non ha la funzione, quindi non può avere la nostra chiave. */
async function spegniUno(d: Database.Database, id: number, elimina: Cancellatore): Promise<void> {
  const accesso = accessoScritturaCollector(id);
  if (!accesso) {
    segna(d, id, "da_spegnere", "Manca il gettone di scrittura: la chiave resta sul collector finché non si spegne a mano");
    return;
  }
  let r: RispostaCollector<unknown>;
  try {
    r = await elimina(accesso, "/v1/riservati/chiave");
  } catch (e) {
    segna(d, id, "da_spegnere", testoErrore(e));
    return;
  }
  if (r.stato === 204 || r.stato === 404) segna(d, id, null, null, 0);
  else if (r.stato === 401) segna(d, id, "da_spegnere", "Il collector rifiuta il gettone di scrittura");
  else if (r.stato === 500) segna(d, id, "da_spegnere", "Il collector non è riuscito a ripulire: si riprova");
  else segna(d, id, "da_spegnere", `Il collector risponde ${r.stato}`);
}

async function finisciSpegnimento(d: Database.Database, elimina: Cancellatore): Promise<void> {
  const da = d.prepare("SELECT id FROM traffico_collector WHERE riservati_stato = 'da_spegnere' ORDER BY id").all() as { id: number }[];
  for (const { id } of da) await spegniUno(d, id, elimina);
}

// ---------------------------------------------------------------- accensione e spegnimento

/** Accende i valori riservati: chiave e sale nuovi, riga `accensione` nel registro (nella stessa transazione), poi la chiave ai collector. */
export async function accendiRiservati(chi: Attore, motivo: string, o: Scrittori = {}): Promise<void> {
  controllaAmministratore(chi);
  const m = validaMotivo(motivo);
  const d = db();
  if (riservatiAccesiDb(d)) throw new RiservatiErrore(409, "I valori riservati sono già accesi");
  const coppia = generaCoppia();
  d.transaction(() => {
    if (riservatiAccesiDb(d)) throw new RiservatiErrore(409, "I valori riservati sono già accesi");
    salvaCoppia(d, coppia);
    d.prepare("UPDATE traffico_collector SET riservati_stato = CASE WHEN attivo = 1 THEN 'da_accendere' ELSE riservati_stato END, riservati_errore = NULL").run();
    scriviRegistro(d, { azione: "accensione", utente_id: chi.id, utente_nome: chi.nome, motivo: m, esito: "riuscita" });
  })();
  await spingiChiave(d, o.put ?? collectorPut);
}

/**
 * Spegne: chiave e sale si buttano, `traffico_riservati` si svuota, riga `spegnimento` nel registro (tutto in una transazione).
 * Poi `DELETE` ai collector: chi non risponde resta «da spegnere» e si riprova a ogni giro finché non conferma.
 */
export async function spegniRiservati(chi: Attore, motivo: string, o: Scrittori = {}): Promise<void> {
  controllaAmministratore(chi);
  const m = validaMotivo(motivo);
  const d = db();
  if (!riservatiAccesiDb(d)) throw new RiservatiErrore(409, "I valori riservati sono già spenti");
  const sicuro = d.pragma("secure_delete", { simple: true });
  d.pragma("secure_delete = ON"); // le pagine liberate si azzerano: la chiave e i valori non restano nel file
  try {
    d.transaction(() => {
      scriviRegistro(d, { azione: "spegnimento", utente_id: chi.id, utente_nome: chi.nome, motivo: m, esito: "riuscita" });
      d.prepare("DELETE FROM traffico_riservati").run();
      d.prepare("DELETE FROM traffico_riservati_chiavi").run();
      d.prepare("UPDATE traffico_collector SET cursore_riservati = 0").run();
      // «da spegnere» a chi ha o può avere la chiave (acceso, in attesa con gettone, o già da spegnere); a chi non ha nemmeno il gettone niente
      d.prepare(`UPDATE traffico_collector SET riservati_errore = NULL,
        riservati_stato = CASE WHEN riservati_stato IN ('acceso', 'da_spegnere') OR (attivo = 1 AND gettone_scrittura_enc IS NOT NULL) THEN 'da_spegnere' ELSE NULL END
        WHERE riservati_stato IS NOT NULL OR (attivo = 1 AND gettone_scrittura_enc IS NOT NULL)`).run();
    })();
  } finally {
    d.pragma(`secure_delete = ${sicuro ? "ON" : "OFF"}`);
  }
  await finisciSpegnimento(d, o.elimina ?? collectorDelete);
}

/**
 * Il giro: a interruttore acceso dà la chiave a chi non ce l'ha (o ne ha un'altra versione), a interruttore spento ripete
 * il `DELETE` a chi non l'ha ancora confermato. Non lancia: ogni collector tiene il suo errore (testo fisso).
 */
export async function riallineaRiservati(d: Database.Database, o: Scrittori = {}): Promise<void> {
  assicuraTabelleTraffico(d);
  try {
    if (riservatiAccesiDb(d)) await spingiChiave(d, o.put ?? collectorPut);
    else await finisciSpegnimento(d, o.elimina ?? collectorDelete);
  } catch (e) {
    console.error("[traffico] valori riservati: riallineamento non riuscito", e instanceof Error ? e.name : "sconosciuto");
  }
}

// ---------------------------------------------------------------- lettura dal collector

const TIPI = new Set(Object.keys(NOME_TIPO_RISERVATO));
const DATA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const GIORNO = /^\d{4}-\d{2}-\d{2}$/;
const IMPRONTA = /^[0-9a-fA-F]{32}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const LATO_PAROLE = new Set(["esterno", "diffusione"]);
const intero = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const lato = (v: unknown): v is string => typeof v === "string" && v.length <= 64 && (LATO_PAROLE.has(v) || isIP(v) !== 0);

/** Una data dichiarata dalla sonda: valida, non oltre adesso + 1 giorno, non più vecchia di 40 giorni. */
function dataInFinestra(iso: string, adesso: number): boolean {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t <= adesso + FUTURO_MASSIMO_MS && t >= adesso - PASSATO_MASSIMO_MS;
}

/** Una riga come la manda il collector. Una riga storta si scarta intera. */
export function riservatoValido(r: RiservatoCollector, adesso: number = Date.now()): boolean {
  if (!r || typeof r !== "object") return false;
  if (typeof r.tipo !== "string" || !TIPI.has(r.tipo) || !lato(r.client) || !lato(r.server)) return false;
  if (!intero(r.porta, 1, 65535) || typeof r.impronta !== "string" || !IMPRONTA.test(r.impronta)) return false;
  if (!intero(r.noto, 0, 1) || !intero(r.troppo_lungo, 0, 1) || !versioneAmmessa(r.versione_chiave) || !intero(r.volte, 1, 1e9)) return false;
  if (typeof r.giorno !== "string" || !GIORNO.test(r.giorno) || typeof r.visto !== "string" || !DATA.test(r.visto)) return false;
  if (!dataInFinestra(`${r.giorno}T00:00:00Z`, adesso) || !dataInFinestra(`${r.visto.replace(" ", "T")}Z`, adesso)) return false;
  if (typeof r.cifrato !== "string") return false;
  if (r.troppo_lungo === 1) return r.cifrato === "";
  return r.cifrato.length > 0 && r.cifrato.length <= 1024 && BASE64.test(r.cifrato);
}

/**
 * Scrive una pagina letta dal collector. A interruttore spento non scrive niente. La stessa chiave (valore, due host, porta,
 * versione della chiave, collector) è UNA riga: le ripetizioni si sommano giorno per giorno. Il collector manda per ogni giorno
 * il totale fin lì: una riga riletta con più ripetizioni aggiunge la differenza, non il totale (un giorno già passato non conta).
 */
export function registraRiservati(d: Database.Database, collectorId: number, righe: RiservatoCollector[], o: { tetto?: number; adesso?: number } = {}): void {
  assicuraTabelleTraffico(d);
  if (!riservatiAccesiDb(d)) return;
  const tetto = o.tetto ?? RIGHE_MASSIME_PER_SONDA;
  const ins = d.prepare(`
    INSERT INTO traffico_riservati (tipo, client, server, porta, impronta, noto, troppo_lungo, cifrato, versione_chiave, collector_id,
      volte, prima_vista, ultima_vista, giorno_ultimo, volte_giorno, letta_il)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(tipo, client, server, porta, impronta, versione_chiave, collector_id) DO UPDATE SET
      volte = traffico_riservati.volte + CASE
        WHEN excluded.giorno_ultimo > traffico_riservati.giorno_ultimo THEN excluded.volte_giorno
        WHEN excluded.giorno_ultimo = traffico_riservati.giorno_ultimo THEN MAX(excluded.volte_giorno - traffico_riservati.volte_giorno, 0)
        ELSE 0 END,
      volte_giorno = CASE
        WHEN excluded.giorno_ultimo > traffico_riservati.giorno_ultimo THEN excluded.volte_giorno
        WHEN excluded.giorno_ultimo = traffico_riservati.giorno_ultimo THEN MAX(excluded.volte_giorno, traffico_riservati.volte_giorno)
        ELSE traffico_riservati.volte_giorno END,
      giorno_ultimo = MAX(traffico_riservati.giorno_ultimo, excluded.giorno_ultimo),
      prima_vista = MIN(traffico_riservati.prima_vista, excluded.prima_vista),
      ultima_vista = MAX(traffico_riservati.ultima_vista, excluded.ultima_vista),
      letta_il = datetime('now')`);
  const esiste = d.prepare("SELECT 1 FROM traffico_riservati WHERE tipo = ? AND client = ? AND server = ? AND porta = ? AND impronta = ? AND versione_chiave = ? AND collector_id = ?");
  let presenti = (d.prepare("SELECT COUNT(*) AS n FROM traffico_riservati WHERE collector_id = ?").get(collectorId) as { n: number }).n;
  let pieno = false;
  for (const r of righe) {
    if (!riservatoValido(r, o.adesso)) continue;
    const impronta = r.impronta.toLowerCase();
    // una riga già presente si aggiorna sempre; una nuova oltre il tetto di questa sonda si scarta
    if (esiste.get(r.tipo, r.client, r.server, r.porta, impronta, r.versione_chiave, collectorId) === undefined) {
      if (presenti >= tetto) { pieno = true; continue; }
      presenti++;
    }
    ins.run(r.tipo, r.client, r.server, r.porta, impronta, r.noto, r.troppo_lungo, r.cifrato, r.versione_chiave, collectorId,
      r.volte, r.visto, r.visto, r.giorno, r.volte);
  }
  if (pieno) d.prepare("UPDATE traffico_collector SET riservati_errore = ? WHERE id = ?").run(ERRORE_ARCHIVIO_PIENO, collectorId);
  else d.prepare("UPDATE traffico_collector SET riservati_errore = NULL WHERE id = ? AND riservati_errore = ?").run(collectorId, ERRORE_ARCHIVIO_PIENO);
}

/** Via i valori letti da IPAM più di 30 giorni fa (`letta_il`, l'ora di IPAM, non una data della sonda). Il registro non si sfoltisce mai. */
export function sfoltisciRiservati(d: Database.Database): void {
  d.prepare("DELETE FROM traffico_riservati WHERE letta_il < datetime('now', ?)").run(`-${GIORNI_RISERVATI} days`);
}

// ---------------------------------------------------------------- l'elenco (MAI `cifrato`)

export interface RigaRiservato {
  /** L'id da dare a «Mostra»: la riga con la chiave più recente del gruppo. */
  id: number;
  tipo: string; etichetta: string; client: string; server: string; porta: number;
  /** Le prime 8 lettere. */
  impronta: string;
  volte: number; prima_vista: string; ultima_vista: string;
  noto: boolean; troppo_lungo: boolean;
  /** Si può chiedere «Mostra»: il valore c'è ed è cifrato con la chiave corrente. */
  mostrabile: boolean;
  /** Su quante coppie (client, server) diverse è passato lo stesso valore, questa compresa. */
  stesso_valore_su: number;
}
export interface ElencoRiservati { righe: RigaRiservato[]; totale: number; pagina: number; per_pagina: number }

/** I valori riservati raggruppati per (tipo, client, server, porta, impronta). Nessuna colonna `cifrato` esce da qui. `cerca`: client, server, tipo. */
export function elencoRiservati(d: Database.Database, o: { cerca?: string; pagina?: number } = {}): ElencoRiservati {
  assicuraTabelleTraffico(d);
  const pagina = Math.max(1, Math.trunc(Number(o.pagina) || 1));
  const cerca = (o.cerca ?? "").trim().slice(0, 100);
  const filtro = cerca ? "WHERE (tipo LIKE @c ESCAPE '\\' OR client LIKE @c ESCAPE '\\' OR server LIKE @c ESCAPE '\\')" : "";
  const parametri = { c: `%${cerca.replace(/[\\%_]/g, (x) => `\\${x}`)}%` };
  // per collector si sommano le chiavi (la stessa cosa vista con due versioni), fra collector si prende il massimo
  const base = `
    SELECT tipo, client, server, porta, impronta, MAX(volte) AS volte, MIN(prima_vista) AS prima_vista, MAX(ultima_vista) AS ultima_vista,
           MAX(noto) AS noto, MIN(troppo_lungo) AS troppo_lungo
    FROM (
      SELECT tipo, client, server, porta, impronta, collector_id, SUM(volte) AS volte, MIN(prima_vista) AS prima_vista, MAX(ultima_vista) AS ultima_vista,
             MAX(noto) AS noto, MIN(troppo_lungo) AS troppo_lungo
      FROM traffico_riservati ${filtro}
      GROUP BY tipo, client, server, porta, impronta, collector_id)
    GROUP BY tipo, client, server, porta, impronta`;
  const totale = (d.prepare(`SELECT COUNT(*) AS n FROM (${base})`).get(parametri) as { n: number }).n;
  const righe = d.prepare(`
    SELECT g.tipo, g.client, g.server, g.porta, substr(g.impronta, 1, 8) AS impronta, g.volte, g.prima_vista, g.ultima_vista, g.noto, g.troppo_lungo,
      (SELECT x.id FROM traffico_riservati x
         WHERE x.tipo = g.tipo AND x.client = g.client AND x.server = g.server AND x.porta = g.porta AND x.impronta = g.impronta
         ORDER BY x.versione_chiave DESC, x.troppo_lungo ASC, x.ultima_vista DESC, x.id LIMIT 1) AS id,
      (SELECT x.versione_chiave FROM traffico_riservati x
         WHERE x.tipo = g.tipo AND x.client = g.client AND x.server = g.server AND x.porta = g.porta AND x.impronta = g.impronta
         ORDER BY x.versione_chiave DESC, x.troppo_lungo ASC, x.ultima_vista DESC, x.id LIMIT 1) AS versione_chiave,
      (SELECT COUNT(DISTINCT x.client || '>' || x.server) FROM traffico_riservati x WHERE x.impronta = g.impronta) AS stesso_valore_su
    FROM (${base}) g ORDER BY g.ultima_vista DESC, g.client, g.server, g.porta LIMIT ${PER_PAGINA_RISERVATI} OFFSET ${(pagina - 1) * PER_PAGINA_RISERVATI}`)
    .all(parametri) as { tipo: string; client: string; server: string; porta: number; impronta: string; volte: number; prima_vista: string; ultima_vista: string; noto: number; troppo_lungo: number; id: number; versione_chiave: number; stesso_valore_su: number }[];
  const corrente = versioneCorrente(d);
  return {
    totale, pagina, per_pagina: PER_PAGINA_RISERVATI,
    righe: righe.map((r) => ({
      id: r.id, tipo: r.tipo, etichetta: NOME_TIPO_RISERVATO[r.tipo] ?? r.tipo, client: r.client, server: r.server, porta: r.porta,
      impronta: r.impronta, volte: r.volte, prima_vista: r.prima_vista, ultima_vista: r.ultima_vista,
      noto: r.noto === 1, troppo_lungo: r.troppo_lungo === 1,
      mostrabile: r.troppo_lungo === 0 && corrente !== null && r.versione_chiave === corrente,
      stesso_valore_su: r.stesso_valore_su,
    })),
  };
}

// ---------------------------------------------------------------- «Mostra»

/**
 * Il valore di una riga, a un amministratore che dice perché. Ordine: controlli → decifratura in memoria → UNA transazione che scrive
 * la riga del registro → solo se il commit riesce il valore esce. Se il registro non si scrive la funzione lancia e il valore non
 * lascia questa funzione. Un rifiuto per motivo o ruolo non lascia riga (non c'è ancora una richiesta); i fallimenti dopo i
 * controlli sì (`fallita`, con un testo fisso). Il conteggio dei «Mostra» riusciti nella finestra e la riga del registro stanno
 * in un'unica transazione IMMEDIATE: due richieste insieme non superano il limite.
 * Utente e valore escono così come sono, già controllati (stringhe, ≤ 320 caratteri, niente caratteri di controllo):
 * l'interfaccia lo mostra come testo, mai come HTML.
 */
export function mostraRiservato(d: Database.Database, id: number, chi: Attore, motivo: string): { utente: string; valore: string } {
  controllaAmministratore(chi);
  const m = validaMotivo(motivo);
  assicuraTabelleTraffico(d);
  const r = Number.isInteger(id) && id > 0
    ? d.prepare("SELECT tipo, client, server, porta, impronta, troppo_lungo, cifrato, versione_chiave FROM traffico_riservati WHERE id = ?").get(id) as
      | { tipo: string; client: string; server: string; porta: number; impronta: string; troppo_lungo: number; cifrato: string; versione_chiave: number }
      | undefined
    : undefined;
  if (!r) throw new RiservatiErrore(404, "Valore non trovato");
  const voce = (esito: Esito, errore?: string, motivoRiga = m): VoceRegistro => ({
    azione: "mostra", utente_id: chi.id, utente_nome: chi.nome, motivo: motivoRiga, esito, tipo: r.tipo, client: r.client, server: r.server, porta: r.porta, impronta: r.impronta, errore,
  });
  const fallita = (codice: number, errore: string, messaggio: string, motivoRiga = m): never => {
    scriviRegistro(d, voce("fallita", errore, motivoRiga));
    throw new RiservatiErrore(codice, messaggio);
  };

  // il limite si conta dal registro stesso (qui per rifiutare presto, e di nuovo dentro la transazione finale, che è quella che decide)
  const contaFatti = (): number => (d.prepare(`SELECT COUNT(*) AS n FROM traffico_riservati_richieste WHERE azione = 'mostra' AND esito = 'riuscita' AND utente_id = ? AND quando >= datetime('now', ?)`)
    .get(chi.id, `-${FINESTRA_MOSTRA_MINUTI} minutes`) as { n: number }).n;
  const limite = (): never => fallita(429, ERRORI_FISSI.troppe_richieste, "Troppe richieste: riprova fra qualche minuto", ERRORI_FISSI.troppe_richieste);
  if (contaFatti() >= MOSTRA_MASSIMI) limite();

  const k = chiaveCorrente(d);
  if (k && !k.privata) fallita(500, ERRORI_FISSI.chiave_illeggibile, "La chiave dei valori riservati non si legge");
  if (!k || r.versione_chiave !== k.versione) fallita(409, ERRORI_FISSI.chiave_vecchia, "Il valore è cifrato con una chiave che non c'è più");
  if (r.troppo_lungo === 1 || !r.cifrato) fallita(409, ERRORI_FISSI.troppo_lungo, "Il valore era troppo lungo e non è stato conservato");

  // decifratura in memoria: il chiaro non va in nessuna variabile oltre queste
  let utente: string;
  let valore: string;
  try {
    const chiaro = crypto.privateDecrypt(
      { key: crypto.createPrivateKey(k!.privata!), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      Buffer.from(r.cifrato, "base64"),
    );
    const j = JSON.parse(chiaro.toString("utf8")) as { u?: unknown; v?: unknown };
    chiaro.fill(0);
    if (typeof j.u !== "string" || typeof j.v !== "string") throw new Error("forma");
    utente = j.u;
    valore = j.v;
  } catch {
    return fallita(409, ERRORI_FISSI.decifratura, "Il valore non si è potuto decifrare");
  }
  // utente e valore escono così come sono: stringhe corte e senza caratteri di controllo, altrimenti non si mostrano
  const pulito = (x: string): boolean => x.length <= 320 && !/[\u0000-\u001f\u007f]/.test(x);
  if (!pulito(utente) || !pulito(valore)) return fallita(409, ERRORI_FISSI.non_leggibile, "Il valore non è leggibile");

  // conteggio e riga del registro in UNA transazione IMMEDIATE; il valore esce solo dopo il commit
  const sceso = d.transaction((): boolean => {
    if (contaFatti() >= MOSTRA_MASSIMI) {
      scriviRegistro(d, voce("fallita", ERRORI_FISSI.troppe_richieste, ERRORI_FISSI.troppe_richieste));
      return false;
    }
    scriviRegistro(d, voce("riuscita"));
    return true;
  }).immediate();
  if (!sceso) throw new RiservatiErrore(429, "Troppe richieste: riprova fra qualche minuto");
  return { utente, valore };
}

// ---------------------------------------------------------------- lo stato

export interface StatoRiservatiDiCollector {
  id: number; nome: string; sede: string; attivo: boolean;
  stato: StatoRiservatiCollector; etichetta: string;
  versione: number | null; errore: string | null; falliti: number | null; scartati: number | null;
  /** Il gettone di scrittura c'è (mai il valore). */
  gettone_scrittura: boolean;
}
export interface StatoRiservatiCompleto {
  acceso: boolean; stato: StatoRiservati; etichetta: string; versione: number | null;
  collector: StatoRiservatiDiCollector[];
}

/** Lo stato generale e per collector. Mai chiave, sale o valori. */
export function statoRiservati(d: Database.Database = db()): StatoRiservatiCompleto {
  assicuraTabelleTraffico(d);
  const versione = versioneCorrente(d);
  const acceso = versione !== null;
  const righe = d.prepare(`SELECT id, nome, sede, attivo, riservati_stato, riservati_versione, riservati_errore, riservati_falliti, riservati_scartati,
      gettone_scrittura_enc IS NOT NULL AS gettone FROM traffico_collector ORDER BY nome, id`).all() as {
    id: number; nome: string; sede: string; attivo: number; riservati_stato: string | null; riservati_versione: number | null; riservati_errore: string | null;
    riservati_falliti: number | null; riservati_scartati: number | null; gettone: number;
  }[];
  const collector = righe.map((r): StatoRiservatiDiCollector => {
    let stato: StatoRiservatiCollector;
    if (r.riservati_stato === "da_spegnere") stato = "da_spegnere";
    else if (!acceso) stato = "spento";
    else if (r.attivo === 1 && (r.riservati_stato !== "acceso" || r.riservati_versione !== versione)) stato = "da_accendere";
    else stato = r.riservati_stato === "acceso" ? "acceso" : "spento";
    return {
      id: r.id, nome: r.nome, sede: r.sede, attivo: r.attivo === 1, stato, etichetta: NOME_STATO_RISERVATI_COLLECTOR[stato],
      versione: r.riservati_versione, errore: r.riservati_errore, falliti: r.riservati_falliti, scartati: r.riservati_scartati, gettone_scrittura: r.gettone === 1,
    };
  });
  const generale: StatoRiservati = acceso
    ? (collector.some((c) => c.stato === "da_accendere") ? "da_completare" : "acceso")
    : (collector.some((c) => c.stato === "da_spegnere") ? "in_spegnimento" : "spento");
  return { acceso, stato: generale, etichetta: NOME_STATO_RISERVATI[generale], versione, collector };
}

export interface RiepilogoPagina {
  /** «Mostra» riusciti da questo utente negli ultimi `FINESTRA_MOSTRA_MINUTI` minuti (lo stesso conto che decide il limite). */
  mostra_recenti: number;
  mostra_massimo: number;
  /** L'ultima accensione riuscita del registro: da quando e da chi. Null se non c'è. */
  ultima_accensione: { quando: string; utente_nome: string } | null;
}

/** Due dati per la pagina: quante richieste ha già fatto l'utente e chi ha acceso per ultimo. Solo lettura del registro; mai un valore. */
export function riepilogoPagina(d: Database.Database, utenteId: number): RiepilogoPagina {
  assicuraTabelleTraffico(d);
  const n = (d.prepare(`SELECT COUNT(*) AS n FROM traffico_riservati_richieste WHERE azione = 'mostra' AND esito = 'riuscita' AND utente_id = ? AND quando >= datetime('now', ?)`)
    .get(utenteId, `-${FINESTRA_MOSTRA_MINUTI} minutes`) as { n: number }).n;
  const u = d.prepare(`SELECT quando, utente_nome FROM traffico_riservati_richieste WHERE azione = 'accensione' AND esito = 'riuscita' ORDER BY id DESC LIMIT 1`)
    .get() as { quando: string; utente_nome: string } | undefined;
  return { mostra_recenti: n, mostra_massimo: MOSTRA_MASSIMI, ultima_accensione: u ?? null };
}

/** L'attore dalla sessione. Null se manca un id numerico: il registro deve dire CHI è stato. */
export function attoreDaSessione(user: { id?: string | null; name?: string | null; email?: string | null; role?: string } | undefined | null): Attore | null {
  if (!user) return null;
  const id = Number(user.id);
  const nome = (user.email ?? user.name ?? "").trim();
  if (user.id === undefined || user.id === null || user.id === "" || !Number.isInteger(id) || id < 0 || !nome) return null;
  return { id, nome, ruolo: user.role ?? "" };
}
