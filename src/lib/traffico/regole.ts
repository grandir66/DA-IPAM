/**
 * Le regole di Suricata dei collector, scelte in IPAM (09/12/2026). Un solo documento di scelte per cliente
 * (`traffico_regole_scelte`), con una versione che cresce a ogni salvataggio; l'invio lo manda a ogni collector col
 * suo gettone di SCRITTURA (diverso da quello di lettura, cifrato allo stesso modo in `gettone_scrittura_enc`).
 *
 * Regole da non rompere:
 * - `validaScelte` ripete le regole di `collector-traffico/collector/regole.py` (`valida`): stessi limiti, stessi motivi.
 *   Se cambiano là, cambiano qui;
 * - un invio non parte mai da solo: lo stato dice «da allineare» e basta (automatismi nuovi nascono spenti);
 * - il gettone di scrittura non esce mai: né negli errori, né nello stato, né nei log;
 * - questo modulo non importa `lettura.ts` (che importa lui): apre il database da sé.
 */
import { isIP } from "node:net";
import type Database from "better-sqlite3";
import { getCurrentTenantCode, getNetworks, getTenantDb } from "@/lib/db-tenant";
import { safeDecrypt } from "@/lib/crypto";
import { assicuraTabelleTraffico } from "./schema";
import { collectorGet, collectorPut, CollectorErrore, type CollectorAccesso, type RispostaCollector } from "./collector-client";
import { NOME_FONTE_REGOLE, NOME_STATO_REGOLE, type StatoRegoleCollector } from "./frasi";

type Lettore = <T>(c: CollectorAccesso, percorso: string) => Promise<T>;
type Scrittore = <T>(c: CollectorAccesso, percorso: string, corpo: unknown) => Promise<RispostaCollector<T>>;

// ---- limiti: gli stessi del collector (regole.py)
export const FONTI_AMMESSE: readonly string[] = Object.keys(NOME_FONTE_REGOLE);
const CHIAVI = ["versione", "home_net", "fonti", "spente", "accese", "soglie", "soppressioni", "nostre"];
export const MAX_SPENTE = 5000;
export const MAX_SOGLIE = 2000;
export const MAX_NOSTRE = 200;
export const MAX_RETI = 1000;
export const SID_NOSTRI: [number, number] = [1_000_000, 1_999_999];
const RETI_PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"];
/** Un `in_applicazione` senza risposta del collector si dà per vivo per questo tempo (il collector ne tiene 45 minuti). */
const ATTESA_APPLICAZIONE_MS = 45 * 60_000;

export interface Soglia { sid: number; tipo: "limit" | "threshold" | "both"; per: "by_src" | "by_dst"; volte: number; secondi: number }
export interface Soppressione { sid: number; per: "by_src" | "by_dst"; ip: string }
/** Le scelte del cliente. `home_net` vuoto = si calcola dalle reti di IPAM. */
export interface Scelte {
  home_net: string[];
  fonti: string[];
  spente: string[];
  accese: string[];
  soglie: Soglia[];
  soppressioni: Soppressione[];
  nostre: string[];
}
/** Il documento che il collector vuole: le scelte, la versione e `home_net` sempre pieno. */
export interface DocumentoRegole extends Scelte { versione: number }

export const SCELTE_DI_SERIE: Scelte = { home_net: [], fonti: ["et/open", "sslbl/ssl-fp-blacklist", "sslbl/ja3-fingerprints"], spente: [], accese: [], soglie: [], soppressioni: [], nostre: [] };

// ---- validazione (funzione pura)
const breve = (x: unknown): string => {
  let t: string;
  try { t = JSON.stringify(x) ?? String(x); } catch { t = String(x); }
  return t.slice(0, 40);
};
const intero = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const oggetto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Una rete o un indirizzo, scritti come il collector li vuole: niente `/0`, niente spazi attorno, niente zona IPv6. */
function reteValida(x: unknown): boolean {
  if (typeof x !== "string" || !x || x.length > 60 || x !== x.trim() || x.includes("%")) return false;
  const parti = x.split("/");
  if (parti.length > 2) return false;
  const v = isIP(parti[0]);
  if (!v) return false;
  if (parti.length === 1) return true;
  if (!/^[0-9]{1,3}$/.test(parti[1])) return false;
  return intero(Number(parti[1]), 1, v === 4 ? 32 : 128);
}

const SID = /^[0-9]{1,10}$/;
const GRUPPO = /^group:[A-Za-z0-9._-]{1,80}$/;
const PROIBITI = /\b(lua|luajit|dataset|datarep)\s*:|filestore/i;
const CONTROLLO = /[\x00-\x1f\x7f]/;
const SID_REGOLA = /(?<![A-Za-z0-9_])sid\s*:\s*(\d+)\s*;/i;
const SID_QUALSIASI = /(?<![A-Za-z0-9_])sid\s*:/gi;
const REV_REGOLA = /(?<![A-Za-z0-9_])rev\s*:\s*\d+\s*;/i;

function erroreRegola(r: unknown): string {
  if (typeof r !== "string") return "una regola non è un testo";
  if (r.length > 4000) return "regola più lunga di 4000 caratteri";
  if (CONTROLLO.test(r)) return "regola su più righe o con caratteri di controllo";
  if (!r.startsWith("alert ") || !r.endsWith(")")) return `la regola deve cominciare con «alert » e finire con «)» (${breve(r)})`;
  if (PROIBITI.test(r)) return "regola con lua, luajit, dataset, datarep o filestore";
  if ((r.match(SID_QUALSIASI) ?? []).length !== 1) return "serve esattamente un sid";
  const m = SID_REGOLA.exec(r);
  if (!m || Number(m[1]) < SID_NOSTRI[0] || Number(m[1]) > SID_NOSTRI[1]) return `il sid deve stare fra ${SID_NOSTRI[0]} e ${SID_NOSTRI[1]}`;
  if (!REV_REGOLA.test(r)) return "manca rev";
  return "";
}

/** Gli errori del documento intero (elenco vuoto = buono). Stesse regole di `valida` del collector. */
export function validaScelte(documento: unknown): string[] {
  if (!oggetto(documento)) return ["il documento non è un oggetto"];
  const err: string[] = [];
  for (const k of Object.keys(documento)) if (!CHIAVI.includes(k)) err.push(`chiave sconosciuta: ${breve(k)}`);
  for (const k of CHIAVI.filter((x) => !(x in documento)).sort()) err.push(`manca la chiave ${k}`);
  if (err.length) return err;
  const d = documento;
  if (!intero(d.versione, 1, 2 ** 53)) err.push("versione: serve un intero maggiore di zero");

  const reti = d.home_net;
  if (!Array.isArray(reti) || reti.length === 0) err.push("home_net: serve un elenco non vuoto");
  else if (reti.length > MAX_RETI) err.push(`home_net: al massimo ${MAX_RETI} reti`);
  else for (const x of reti) if (!reteValida(x)) err.push(`home_net: rete non valida o troppo larga (${breve(x)})`);

  if (!Array.isArray(d.fonti) || d.fonti.length === 0) err.push("fonti: serve un elenco non vuoto");
  else for (const f of d.fonti) if (typeof f !== "string" || !FONTI_AMMESSE.includes(f)) err.push(`fonti: fonte non ammessa (${breve(f)})`);

  const insiemi: Record<string, Set<string>> = {};
  for (const nome of ["spente", "accese"]) {
    const voci = d[nome];
    if (!Array.isArray(voci)) { err.push(`${nome}: serve un elenco`); continue; }
    if (voci.length > MAX_SPENTE) { err.push(`${nome}: al massimo ${MAX_SPENTE} voci`); continue; }
    for (const v of voci) {
      if (typeof v !== "string" || !(SID.test(v) || GRUPPO.test(v))) err.push(`${nome}: voce non ammessa (${breve(v)}): solo un sid o group:<file>`);
    }
    insiemi[nome] = new Set(voci.filter((v): v is string => typeof v === "string"));
  }
  if (insiemi.spente && insiemi.accese && [...insiemi.spente].some((v) => insiemi.accese.has(v))) err.push("spente e accese: la stessa voce è in tutte e due");

  if (!Array.isArray(d.soglie) || d.soglie.length > MAX_SOGLIE) err.push(`soglie: serve un elenco di al massimo ${MAX_SOGLIE} voci`);
  else {
    for (const s of d.soglie) {
      if (!oggetto(s) || !stessiCampi(s, ["sid", "tipo", "per", "volte", "secondi"]) || !intero(s.sid, 1, 4294967295)
        || !["limit", "threshold", "both"].includes(s.tipo as string) || !["by_src", "by_dst"].includes(s.per as string)
        || !intero(s.volte, 1, 100000) || !intero(s.secondi, 1, 86400)) err.push(`soglie: voce non valida (${breve(s)})`);
    }
  }
  if (!Array.isArray(d.soppressioni) || d.soppressioni.length > MAX_SOGLIE) err.push(`soppressioni: serve un elenco di al massimo ${MAX_SOGLIE} voci`);
  else {
    for (const s of d.soppressioni) {
      if (!oggetto(s) || !stessiCampi(s, ["sid", "per", "ip"]) || !intero(s.sid, 1, 4294967295)
        || !["by_src", "by_dst"].includes(s.per as string) || !reteValida(s.ip)) err.push(`soppressioni: voce non valida (${breve(s)})`);
    }
  }

  if (!Array.isArray(d.nostre) || d.nostre.length > MAX_NOSTRE) err.push(`nostre: serve un elenco di al massimo ${MAX_NOSTRE} regole`);
  else {
    const visti = new Set<number>();
    for (const r of d.nostre) {
      const m = erroreRegola(r);
      if (m) { err.push(`nostre: ${m}`); continue; }
      const sid = Number(SID_REGOLA.exec(r as string)![1]);
      if (visti.has(sid)) err.push(`nostre: sid ${sid} ripetuto`);
      visti.add(sid);
    }
  }
  return err;
}
const stessiCampi = (o: Record<string, unknown>, campi: string[]): boolean => {
  const k = Object.keys(o);
  return k.length === campi.length && campi.every((c) => k.includes(c));
};

// ---- database
function db(): Database.Database {
  const d = getTenantDb(getCurrentTenantCode() ?? "DEFAULT");
  assicuraTabelleTraffico(d);
  return d;
}

export interface ScelteSalvate { versione: number; scelte: Scelte; aggiornato_il: string | null; aggiornato_da: string | null }

/** Le scelte correnti; versione 0 e scelte di serie se non è mai stato salvato niente. Un documento illeggibile è un errore, non un ripiego. */
export function leggiScelte(): ScelteSalvate {
  const r = db().prepare("SELECT documento, versione, aggiornato_il, aggiornato_da FROM traffico_regole_scelte WHERE id = 1").get() as
    | { documento: string; versione: number; aggiornato_il: string; aggiornato_da: string }
    | undefined;
  if (!r) return { versione: 0, scelte: structuredClone(SCELTE_DI_SERIE), aggiornato_il: null, aggiornato_da: null };
  let scelte: Scelte;
  try { scelte = { ...structuredClone(SCELTE_DI_SERIE), ...(JSON.parse(r.documento) as Partial<Scelte>) }; }
  catch { throw new Error("Le scelte salvate delle regole non si leggono"); }
  return { versione: r.versione, scelte, aggiornato_il: r.aggiornato_il, aggiornato_da: r.aggiornato_da };
}

/** Le reti interne di IPAM (censite), altrimenti le tre private. Solo IPv4 con prefisso valido, senza doppioni. */
export function homeNetAutomatica(): string[] {
  let cidr: string[] = [];
  try { cidr = getNetworks().map((n) => String(n.cidr ?? "").trim()); } catch { cidr = []; }
  const buone = [...new Set(cidr.filter((c) => reteValida(c) && c.includes("/")))].slice(0, MAX_RETI);
  return buone.length > 0 ? buone : [...RETI_PRIVATE];
}

const homeNetDi = (s: Scelte): string[] => (s.home_net.length > 0 ? s.home_net : homeNetAutomatica());

export type EsitoSalvataggio = { ok: true; versione: number } | { ok: false; motivi: string[] };

/** Valida, aumenta la versione e registra chi. Un documento non valido non si salva. */
export function salvaScelte(input: unknown, utente: string): EsitoSalvataggio {
  if (!oggetto(input)) return { ok: false, motivi: ["il documento non è un oggetto"] };
  const ammesse = CHIAVI.filter((k) => k !== "versione");
  const motivi: string[] = [];
  for (const k of Object.keys(input)) if (!ammesse.includes(k)) motivi.push(`chiave sconosciuta: ${breve(k)}`);
  for (const k of ammesse.filter((x) => x !== "home_net" && !(x in input))) motivi.push(`manca la chiave ${k}`);
  if (motivi.length) return { ok: false, motivi };
  const d = db();
  return d.transaction((): EsitoSalvataggio => {
    const scelte = { home_net: [], ...input } as unknown as Scelte;
    // Si riparte sopra la versione più alta già applicata da una sonda: una sonda che arriva da un altro IPAM, o un
    // IPAM reinstallato, altrimenti si vedrebbe rifiutare ogni invio («versione non maggiore»). Visto il 09/12 sul banco.
    const applicate = d.prepare("SELECT MAX(regole_versione_applicata) AS m FROM traffico_collector").get() as { m: number | null } | undefined;
    const versione = Math.max(leggiScelte().versione, applicate?.m ?? 0) + 1;
    // Si valida il documento come lo vedrà il collector (con la versione nuova e `home_net` pieno).
    const errori = validaScelte({ ...scelte, versione, home_net: Array.isArray(scelte.home_net) && scelte.home_net.length === 0 ? homeNetAutomatica() : scelte.home_net });
    if (errori.length) return { ok: false, motivi: errori };
    const pulito: Scelte = {
      home_net: scelte.home_net, fonti: scelte.fonti, spente: scelte.spente, accese: scelte.accese,
      soglie: scelte.soglie, soppressioni: scelte.soppressioni, nostre: scelte.nostre,
    };
    d.prepare(`
      INSERT INTO traffico_regole_scelte (id, documento, versione, aggiornato_il, aggiornato_da) VALUES (1, ?, ?, datetime('now'), ?)
      ON CONFLICT(id) DO UPDATE SET documento = excluded.documento, versione = excluded.versione,
        aggiornato_il = excluded.aggiornato_il, aggiornato_da = excluded.aggiornato_da`)
      .run(JSON.stringify(pulito), versione, utente.slice(0, 120));
    return { ok: true, versione };
  })();
}

/** L'accesso in SCRITTURA a un collector (gettone di scrittura decifrato). Null se manca o non si legge. */
export function accessoScritturaCollector(id: number): CollectorAccesso | null {
  const r = db().prepare("SELECT url, gettone_scrittura_enc, impronta FROM traffico_collector WHERE id = ?").get(id) as
    | { url: string; gettone_scrittura_enc: string | null; impronta: string }
    | undefined;
  if (!r?.gettone_scrittura_enc) return null;
  const gettone = safeDecrypt(r.gettone_scrittura_enc);
  return gettone ? { url: r.url, gettone, impronta: r.impronta } : null;
}

/**
 * Il documento da mandare a un collector, o null se non c'è niente da mandare (scelte mai salvate o collector sconosciuto).
 * Sonde note: NIENTE da generare qui. Gli avvisi delle sonde di IPAM (`sonde.ts`) si scartano già all'ingresso in IPAM,
 * quindi non servono soppressioni lato collector.
 */
export function documentoPerCollector(collectorId: number): DocumentoRegole | null {
  if (!db().prepare("SELECT 1 FROM traffico_collector WHERE id = ?").get(collectorId)) return null;
  const { versione, scelte } = leggiScelte();
  if (versione === 0) return null;
  return {
    versione,
    home_net: homeNetDi(scelte),
    fonti: scelte.fonti, spente: scelte.spente, accese: scelte.accese,
    soglie: scelte.soglie, soppressioni: scelte.soppressioni, nostre: scelte.nostre,
  };
}

// ---- messaggi sicuri
/** Un testo da tenere o mostrare: senza il gettone (se per caso ci fosse), senza indirizzi, corto. */
function pulisci(t: unknown, gettone?: string, max = 300): string {
  let s = typeof t === "string" ? t : t instanceof Error ? t.message : String(t);
  if (gettone) s = s.split(gettone).join("…");
  return s.replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "…").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, max);
}
const interoOpp = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

// ---- invio
export type EsitoInvio =
  | "in_applicazione" | "riprova_dopo" | "rifiutato" | "non_accetta" | "versione_non_maggiore"
  | "gettone_rifiutato" | "senza_gettone" | "senza_suricata" | "senza_scelte" | "non_trovato" | "errore";
export interface RisultatoInvio { collector_id: number; esito: EsitoInvio; versione?: number; errore?: string; motivi?: string[] }

const CON_SURICATA = new Set(["attivo", "fermo"]);

/** Manda le scelte a un collector. Mai un'eccezione per un esito atteso (404, 409, 422…): l'esito lo dice. */
export async function inviaRegole(collectorId: number, o: { put?: Scrittore; leggi?: Lettore } = {}): Promise<RisultatoInvio> {
  const put = o.put ?? collectorPut;
  const leggi = o.leggi ?? collectorGet;
  const d = db();
  const c = d.prepare("SELECT suricata FROM traffico_collector WHERE id = ?").get(collectorId) as { suricata: string | null } | undefined;
  if (!c) return { collector_id: collectorId, esito: "non_trovato" };
  const r = (esito: EsitoInvio, extra: Partial<RisultatoInvio> = {}): RisultatoInvio => ({ collector_id: collectorId, esito, ...extra });
  if (!c.suricata || !CON_SURICATA.has(c.suricata)) return r("senza_suricata");
  const accesso = accessoScritturaCollector(collectorId);
  if (!accesso) return r("senza_gettone");
  const doc = documentoPerCollector(collectorId);
  if (!doc) return r("senza_scelte");
  const errore = (testo: string) => d.prepare("UPDATE traffico_collector SET regole_errore = ? WHERE id = ?").run(testo, collectorId);
  let risposta: RispostaCollector<{ errore?: unknown; motivi?: unknown }>;
  try {
    risposta = await put(accesso, "/v1/regole/scelte", doc);
  } catch (e) {
    const m = pulisci(e, accesso.gettone);
    errore(m);
    return r("errore", { versione: doc.versione, errore: m });
  }
  const corpo = risposta.corpo ?? {};
  switch (risposta.stato) {
    case 202:
      d.prepare(`UPDATE traffico_collector SET regole_versione_inviata = ?, regole_inviata_il = datetime('now'), regole_in_applicazione = 1,
        regole_errore = NULL, regole_scritture = 1 WHERE id = ?`).run(doc.versione, collectorId);
      return r("in_applicazione", { versione: doc.versione });
    case 401: {
      const m = "Il collector rifiuta il gettone di scrittura";
      errore(m);
      return r("gettone_rifiutato", { versione: doc.versione, errore: m });
    }
    case 404:
      d.prepare("UPDATE traffico_collector SET regole_scritture = 0 WHERE id = ?").run(collectorId);
      return r("non_accetta", { versione: doc.versione });
    case 409: {
      const testo = pulisci(corpo.errore, accesso.gettone);
      if (/in corso/i.test(testo)) return r("riprova_dopo", { versione: doc.versione, errore: testo });
      if (/spento/i.test(testo)) return r("senza_suricata", { versione: doc.versione, errore: testo });
      // Versione non maggiore di quella applicata: si rilegge lo stato per dire a che punto è.
      try { await aggiornaStatoRegoleCon(d, leggi, { ...accesso, gettone: accessoLetturaGettone(collectorId) ?? "" }, collectorId); } catch { /* lo stato resta quello di prima */ }
      return r("versione_non_maggiore", { versione: doc.versione, errore: testo });
    }
    case 422: {
      const motivi = (Array.isArray(corpo.motivi) ? corpo.motivi : []).filter((x): x is string => typeof x === "string").slice(0, 20).map((x) => pulisci(x, accesso.gettone, 200));
      errore(pulisci(motivi.length ? motivi.join("; ") : "documento rifiutato dal collector", accesso.gettone, 500));
      d.prepare("UPDATE traffico_collector SET regole_inviata_il = datetime('now'), regole_scritture = 1 WHERE id = ?").run(collectorId);
      return r("rifiutato", { versione: doc.versione, motivi });
    }
    default: {
      const m = `Il collector risponde ${risposta.stato}`;
      errore(m);
      return r("errore", { versione: doc.versione, errore: m });
    }
  }
}

/** Il gettone di LETTURA, per rileggere lo stato dopo un 409 (l'accesso di scrittura non vale sulle letture). */
function accessoLetturaGettone(id: number): string | null {
  const r = db().prepare("SELECT gettone_enc FROM traffico_collector WHERE id = ?").get(id) as { gettone_enc: string } | undefined;
  return r ? safeDecrypt(r.gettone_enc) : null;
}

// ---- stato
interface StatoCollectorRegole {
  versione_chiesta: number | null;
  versione_applicata: number | null;
  applicata_il: string | null;
  caricate: number | null;
  fallite: number | null;
  errore: string | null;
  in_applicazione: boolean;
}

/** Legge `/v1/regole/stato` (gettone di lettura) e aggiorna le colonne. 404 = collector di prima: niente. Risposta di altra forma: niente. */
export async function aggiornaStatoRegoleCon(d: Database.Database, leggi: Lettore, accesso: CollectorAccesso, collectorId: number): Promise<void> {
  assicuraTabelleTraffico(d);
  let s: Partial<StatoCollectorRegole> | null;
  try {
    s = await leggi<Partial<StatoCollectorRegole>>(accesso, "/v1/regole/stato");
  } catch (e) {
    if (e instanceof CollectorErrore && e.stato === 404) return;
    throw e;
  }
  if (!oggetto(s) || !("versione_applicata" in s)) return;
  const applicata = interoOpp(s.versione_applicata);
  // L'errore della sonda conta solo se riguarda una versione chiesta e non applicata: quello di una richiesta vecchia,
  // superata da un'applicazione riuscita, non è più uno stato (09/12: restava «Errore» con le regole buone).
  const chiesta = interoOpp(s.versione_chiesta);
  const errore = typeof s.errore === "string" && s.errore && chiesta !== applicata ? pulisci(s.errore, accesso.gettone, 500) : null;
  const inApplicazione = s.in_applicazione === true ? 1 : 0;
  const prima = d.prepare("SELECT regole_versione_inviata AS inviata FROM traffico_collector WHERE id = ?").get(collectorId) as { inviata: number | null } | undefined;
  if (!prima) return;
  // L'errore di un rifiuto (422) o di un invio fallito resta finché il collector non applica una versione almeno pari a quella mandata.
  const supera = applicata !== null && applicata >= (prima.inviata ?? 0);
  const regoleErrore = errore ?? (inApplicazione === 0 && supera ? null : undefined);
  d.prepare(`UPDATE traffico_collector SET regole_versione_applicata = ?, regole_applicata_il = ?, regole_caricate = ?, regole_fallite = ?,
      regole_in_applicazione = ?${regoleErrore === undefined ? "" : ", regole_errore = ?"} WHERE id = ?`)
    .run(applicata, typeof s.applicata_il === "string" ? s.applicata_il.slice(0, 40) : null, interoOpp(s.caricate), interoOpp(s.fallite), inApplicazione,
      ...(regoleErrore === undefined ? [] : [regoleErrore]), collectorId);
}

/** Come sopra, per un collector registrato (gettone di lettura dal database). */
export async function aggiornaStatoRegole(collectorId: number, leggi: Lettore = collectorGet): Promise<void> {
  const d = db();
  const gettone = accessoLetturaGettone(collectorId);
  const c = d.prepare("SELECT url, impronta FROM traffico_collector WHERE id = ?").get(collectorId) as { url: string; impronta: string } | undefined;
  if (!c || !gettone) throw new Error("Collector non trovato o gettone illeggibile");
  await aggiornaStatoRegoleCon(d, leggi, { url: c.url, impronta: c.impronta, gettone }, collectorId);
}

export interface StatoRegoleDiCollector {
  id: number;
  nome: string;
  sede: string;
  attivo: boolean;
  suricata: string | null;
  /** Il gettone di scrittura c'è (mai il valore). */
  gettone_scrittura: boolean;
  /** Gettone presente e il collector non ha risposto 404 a una scrittura. */
  accetta_scritture: boolean;
  versione_inviata: number | null;
  versione_applicata: number | null;
  inviata_il: string | null;
  applicata_il: string | null;
  caricate: number | null;
  fallite: number | null;
  errore: string | null;
  stato: StatoRegoleCollector;
  etichetta: string;
}
export interface StatoRegoleCompleto {
  versione: number;
  aggiornato_il: string | null;
  aggiornato_da: string | null;
  scelte: Scelte;
  /** `home_net` che andrà ai collector: l'elenco scritto a mano, altrimenti le reti di IPAM. */
  home_net_effettiva: string[];
  collector: StatoRegoleDiCollector[];
}

interface RigaStato {
  id: number; nome: string; sede: string; attivo: number; suricata: string | null; gettone_scrittura_enc: string | null; regole_scritture: number | null;
  regole_versione_inviata: number | null; regole_versione_applicata: number | null; regole_inviata_il: string | null; regole_applicata_il: string | null;
  regole_caricate: number | null; regole_fallite: number | null; regole_errore: string | null; regole_in_applicazione: number;
}

/** Lo stato di un collector rispetto alle scelte correnti (funzione pura: l'ora si passa). */
export function statoDi(r: RigaStato, versioneScelte: number, ora = Date.now()): StatoRegoleCollector {
  if (!r.suricata || !CON_SURICATA.has(r.suricata)) return "senza_suricata";
  if (r.regole_in_applicazione === 1) return "in_applicazione";
  if (r.regole_errore) return "errore";
  if (versioneScelte === 0 || (r.regole_versione_applicata ?? 0) >= versioneScelte) return "allineato";
  // Appena mandata, prima che il collector scriva il suo stato: si aspetta, non si dice «da allineare».
  const inviata = r.regole_inviata_il ? Date.parse(`${r.regole_inviata_il.replace(" ", "T")}Z`) : NaN;
  if (r.regole_versione_inviata === versioneScelte && Number.isFinite(inviata) && ora - inviata < ATTESA_APPLICAZIONE_MS) return "in_applicazione";
  if (!r.gettone_scrittura_enc || r.regole_scritture === 0) return "non_accetta";
  return "da_allineare";
}

export function statoRegole(): StatoRegoleCompleto {
  const d = db();
  const s = leggiScelte();
  const righe = d.prepare(`SELECT id, nome, sede, attivo, suricata, gettone_scrittura_enc, regole_scritture, regole_versione_inviata, regole_versione_applicata,
    regole_inviata_il, regole_applicata_il, regole_caricate, regole_fallite, regole_errore, regole_in_applicazione FROM traffico_collector ORDER BY nome, id`).all() as RigaStato[];
  return {
    versione: s.versione, aggiornato_il: s.aggiornato_il, aggiornato_da: s.aggiornato_da, scelte: s.scelte, home_net_effettiva: homeNetDi(s.scelte),
    collector: righe.map((r) => {
      const stato = statoDi(r, s.versione);
      return {
        id: r.id, nome: r.nome, sede: r.sede, attivo: r.attivo === 1, suricata: r.suricata,
        gettone_scrittura: !!r.gettone_scrittura_enc, accetta_scritture: !!r.gettone_scrittura_enc && r.regole_scritture !== 0,
        versione_inviata: r.regole_versione_inviata, versione_applicata: r.regole_versione_applicata,
        inviata_il: r.regole_inviata_il, applicata_il: r.regole_applicata_il, caricate: r.regole_caricate, fallite: r.regole_fallite,
        errore: r.regole_errore, stato, etichetta: NOME_STATO_REGOLE[stato],
      };
    }),
  };
}

/** Collector attivi con Suricata e gettone di scrittura: quelli a cui «invia a tutti» manda qualcosa. */
export function collectorDaInviare(): number[] {
  return (db().prepare("SELECT id, suricata FROM traffico_collector WHERE attivo = 1 AND gettone_scrittura_enc IS NOT NULL ORDER BY id").all() as { id: number; suricata: string | null }[])
    .filter((c) => c.suricata !== null && CON_SURICATA.has(c.suricata)).map((c) => c.id);
}

// ---- firme
export const FIRME_PER_PAGINA = 50;
export interface FirmaRiga {
  sid: number; rev: number; testo: string; categoria: string; gravita: number; fonte: string; accesa: boolean;
  /** Il sid è fra le `spente` / `accese` delle scelte (i gruppi `group:` non si risolvono qui). */
  spenta_da_noi: boolean; accesa_da_noi: boolean;
}
export function elencoFirme(f: { cerca?: string; gravita?: number; accesa?: boolean; pagina?: number }): { righe: FirmaRiga[]; totale: number; pagina: number; per_pagina: number } {
  const d = db();
  const dove: string[] = [];
  const val: (string | number)[] = [];
  const cerca = f.cerca?.trim();
  if (cerca) {
    dove.push("(instr(lower(testo), lower(?)) > 0 OR instr(lower(categoria), lower(?)) > 0" + (SID.test(cerca) ? " OR sid = ?)" : ")"));
    val.push(cerca, cerca);
    if (SID.test(cerca)) val.push(Number(cerca));
  }
  if (f.gravita !== undefined) { dove.push("gravita = ?"); val.push(f.gravita); }
  if (f.accesa !== undefined) { dove.push("accesa = ?"); val.push(f.accesa ? 1 : 0); }
  const where = dove.length ? `WHERE ${dove.join(" AND ")}` : "";
  const pagina = Math.max(1, f.pagina ?? 1);
  const totale = (d.prepare(`SELECT COUNT(*) AS n FROM traffico_firme ${where}`).get(...val) as { n: number }).n;
  const righe = d.prepare(`SELECT sid, rev, testo, categoria, gravita, fonte, accesa FROM traffico_firme ${where} ORDER BY sid LIMIT ? OFFSET ?`)
    .all(...val, FIRME_PER_PAGINA, (pagina - 1) * FIRME_PER_PAGINA) as { sid: number; rev: number; testo: string; categoria: string; gravita: number; fonte: string; accesa: number }[];
  const { scelte } = leggiScelte();
  const spente = new Set(scelte.spente), accese = new Set(scelte.accese);
  return {
    totale, pagina, per_pagina: FIRME_PER_PAGINA,
    righe: righe.map((r) => ({ ...r, accesa: r.accesa === 1, spenta_da_noi: spente.has(String(r.sid)), accesa_da_noi: accese.has(String(r.sid)) })),
  };
}
