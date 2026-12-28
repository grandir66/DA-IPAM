/**
 * IPAM legge i collector di traffico (20/11/2026), a giri, col cursore: chiede solo le
 * righe dopo l'ultima ricevuta. Stesso schema di `trunk/sensore-trunk.ts`.
 *
 * Regole da non rompere:
 * - cursore e righe nella stessa transazione: una pagina o entra intera o non entra;
 * - un errore scrive `ultimo_errore` e NON tocca il cursore (si riparte da lì);
 * - lo stesso flusso visto da due collector non si somma: la lettura per host prende
 *   il massimo fra i collector (caso 4 del piano).
 */
import { tipoDi } from "./tipi-traffico";
import { isIP } from "node:net";
import type Database from "better-sqlite3";
import { getCurrentTenantCode, getTenantDb, getTenantSetting, setTenantSetting } from "@/lib/db-tenant";
import { encrypt, safeDecrypt } from "@/lib/crypto";
import { assicuraTabelleTraffico } from "./schema";
import { collectorGet, CollectorErrore, type CollectorAccesso } from "./collector-client";
import { calcolaVolumi, fontiInApprendimento, creaRegistratore, creaRegistratoreEsterni, creaRegistratoreFatti, creaRegistratoreIdentita } from "./anomalie";
import { GIORNI_IDENTITA, identitaValida, type IdentitaCollector } from "./identita";
import { registraNomiIp, sfoltisciEsterni, type EsternoCollector, type NomeIpCollector } from "./esterno";
import { registraConnessioni, sfoltisciConnessioni, type ConnessioneCollector } from "./connessioni";
import { scriviTentativi } from "@/lib/protezione/tentativi";
import { credenzialiDaSonda, tentativiDaSonda, type EscaSonda } from "./esche-sonda";
import { apriSegreto } from "@/lib/honeypot/chiave-password";
import { scriviCredenziali } from "@/lib/protezione/password-esche";
import { leggiSoglie } from "@/lib/protezione/soglie-impostazioni";
import { accessiAccesi, registraAccessi, sfoltisciAccessi, type AccessoCollector } from "./accessi";
import { ripulisciRumore, rumoreDiSonda } from "./sonde";
import { aggiornaStatoRegoleCon } from "./regole";
import { registraAvvisi, registraFirme, sfoltisciAvvisi, type AvvisoCollector, type FirmaCollector } from "./avvisi";
import { ERRORE_VERSIONE_NON_VALIDA, registraRiservati, riallineaRiservati, riservatiAccesiDb, sfoltisciRiservati, versioneAmmessa, type RiservatoCollector, type Scrittori } from "./riservati";

export const PAGINA = 1000;
export const PAGINE_PER_GIRO = 20;
export const GIORNI_TENUTI = 90;
/** Le coppie per ora (`traffico_ore`) si tengono una settimana. */
export const GIORNI_ORE = 7;
const FONTI = new Set(["mirror", "netflow", "sflow"]);

export interface RigaCollector {
  seq: number;
  inizio: string;
  durata_s: number;
  client: string;
  server: string;
  proto: number;
  porta: number;
  byte: number;
  pacchetti: number;
  flussi: number;
  esterni: number;
  /** `mirror`, `netflow` o `sflow`; un collector vecchio non la manda: mirror. */
  fonte?: string;
  /** Solo dal profilo avanzato (Zeek): byte del server verso il client, e 1 se il server ha risposto. Assenti o null = non so. */
  byte_ritorno?: number | null;
  risposta?: number | null;
  /** Dal collector 0.4.0, solo per i flussi: gli apparati che hanno visto la coppia, indirizzi separati da virgola. */
  apparati?: string | null;
}
export interface StatoCollector {
  versione: string;
  nome: string;
  avviato: string;
  ultimo_seq: number;
  pacchetti_visti: number;
  pacchetti_persi: number;
  copertura: number;
  /** Dalla sonda avanzata (23/11): un collector di prima non li manda. */
  profilo?: string;
  motore?: string;
  versione_motore?: string;
  freno?: boolean;
  scartati?: number;
  /** Ultima finestra in cui il collector ha tolto dettaglio per il tetto sulle righe (24/11); "" = mai. */
  finestra_tagliata?: string;
  /** Flussi dagli apparati (01/12): chi manda, e quante righe sono arrivate da chi non è dichiarato. Un collector di prima non li manda. */
  apparati?: ApparatoCollector[];
  flussi_rifiutati?: number;
  /** Suricata (collector 0.6.0): `attivo`, `spento` o `fermo`. Un collector di prima non lo manda: senza Suricata. */
  suricata?: string;
  versione_suricata?: string;
  suricata_visti?: number;
  suricata_persi?: number;
  /** Valori riservati (collector 0.8.0): `acceso` solo con la chiave di IPAM, `versione` della chiave. Mai la chiave né il sale. */
  riservati?: { acceso?: boolean; versione?: number };
  riservati_falliti?: number;
  riservati_scartati?: number;
}
export interface ApparatoCollector {
  indirizzo: string;
  fonte: string;
  primo_visto: string;
  ultimo_visto: string;
  versione: number;
  campionamento: number;
}
/** Una riga di `/v1/apparati`: byte di una finestra per apparato e coppia di interfacce (ifIndex). */
export interface PortaApparatoCollector {
  seq: number;
  inizio: string;
  apparato: string;
  fonte: string;
  if_in: number;
  if_out: number;
  /** Dal collector 0.3.0: protocollo e porta del servizio (0 e 0 = non distinti). Un collector di prima non li manda. */
  proto?: number;
  porta?: number;
  byte: number;
  pacchetti: number;
  flussi: number;
}
interface Pagina<T> {
  righe: T[];
  ultimo_seq: number;
  altri: boolean;
  buco: boolean;
}
type PaginaCoppie = Pagina<RigaCollector>;
/** Un fatto dei controlli sul contenuto: dice cosa è successo, mai il valore (password, comunità). */
export interface FattoCollector {
  seq: number;
  visto: string;
  tipo: string;
  client: string;
  server: string;
  porta: number;
  dettaglio: unknown;
}
export interface NomeCollector {
  seq: number;
  visto: string;
  client: string;
  tipo: string;
  nome: string;
  conteggio: number;
}

/** Un collector come lo vede l'interfaccia: senza gettone, nemmeno cifrato. */
export interface CollectorTraffico {
  /** Righe di flussi che il collector ha scartato perché arrivate da un apparato non dichiarato; null = collector di prima. */
  flussi_rifiutati: number | null;
  id: number;
  nome: string;
  sede: string;
  url: string;
  impronta: string;
  attivo: boolean;
  cursore_coppie: number;
  ultimo_contatto: string | null;
  ultimo_errore: string | null;
  ultimo_buco: string | null;
  copertura: number | null;
  creato: string;
  /** `avanzato` (Zeek) o `leggero` (pmacctd); null = il collector non lo dice (versione di prima). */
  profilo: string | null;
  motore: string | null;
  versione_motore: string | null;
  /** 1 = Zeek fermo perché il disco è oltre il 70%. */
  freno: number | null;
  /** Stato di Suricata come lo dice il collector; null = collector di prima. */
  suricata: string | null;
  versione_suricata: string | null;
  suricata_visti: number | null;
  suricata_persi: number | null;
  /** C'è il gettone di scrittura (regole di Suricata da IPAM). Il gettone non esce mai. */
  ha_scrittura?: boolean;
}
interface RigaCollectorDb extends Omit<CollectorTraffico, "attivo" | "ha_scrittura"> {
  attivo: number;
  gettone_enc: string;
}

export type Lettore = <T>(c: CollectorAccesso, percorso: string) => Promise<T>;
/** Chiamata dopo ogni finestra scritta, dentro la stessa transazione. Di serie: `creaRegistratore` (abitudini e anomalie). */
export type DopoFinestra = (db: Database.Database, inizio: string, righe: RigaCollector[], fontiNuove?: Set<string>) => void;

export function dbTraffico(): Database.Database {
  const d = getTenantDb(getCurrentTenantCode() ?? "DEFAULT");
  assicuraTabelleTraffico(d);
  return d;
}

const CAMPI = "id, nome, sede, url, impronta, attivo, cursore_coppie, ultimo_contatto, ultimo_errore, ultimo_buco, copertura, creato, profilo, motore, versione_motore, freno, flussi_rifiutati, suricata, versione_suricata, suricata_visti, suricata_persi";
/** Un testo corto che viene da /v1/stato: solo lettere, cifre, punti e trattini, mai altro. */
function testoStato(v: unknown): string | null {
  return typeof v === "string" && /^[a-z0-9.\-]{1,32}$/i.test(v) ? v : null;
}

export function elencoCollector(): CollectorTraffico[] {
  const righe = dbTraffico().prepare(`SELECT ${CAMPI}, gettone_scrittura_enc IS NOT NULL AS ha_scrittura FROM traffico_collector ORDER BY nome, id`).all() as (RigaCollectorDb & { ha_scrittura: number })[];
  return righe.map((r) => ({ ...r, attivo: r.attivo === 1, ha_scrittura: r.ha_scrittura === 1 }));
}

export function contaCollectorAttivi(): number {
  return (dbTraffico().prepare("SELECT COUNT(*) AS n FROM traffico_collector WHERE attivo = 1").get() as { n: number }).n;
}

export function creaCollector(c: { nome: string; sede: string; url: string; gettone: string; impronta: string; gettone_scrittura?: string }): number {
  const r = dbTraffico()
    .prepare("INSERT INTO traffico_collector (nome, sede, url, gettone_enc, gettone_scrittura_enc, impronta, creato) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))")
    .run(c.nome, c.sede, c.url, encrypt(c.gettone), c.gettone_scrittura ? encrypt(c.gettone_scrittura) : null, c.impronta);
  return Number(r.lastInsertRowid);
}

export function aggiornaCollector(
  id: number,
  /** `gettone_scrittura: null` toglie il gettone di scrittura. */
  c: Partial<{ nome: string; sede: string; url: string; gettone: string; gettone_scrittura: string | null; impronta: string; attivo: boolean }>,
): boolean {
  const campi: string[] = [];
  const valori: (string | number | null)[] = [];
  if (c.nome !== undefined) { campi.push("nome = ?"); valori.push(c.nome); }
  if (c.sede !== undefined) { campi.push("sede = ?"); valori.push(c.sede); }
  if (c.url !== undefined) { campi.push("url = ?"); valori.push(c.url); }
  if (c.impronta !== undefined) { campi.push("impronta = ?"); valori.push(c.impronta); }
  if (c.gettone !== undefined) { campi.push("gettone_enc = ?"); valori.push(encrypt(c.gettone)); }
  if (c.gettone_scrittura !== undefined) {
    // Un gettone nuovo azzera «accetta scritture»: lo si riscopre al prossimo invio.
    campi.push("gettone_scrittura_enc = ?", "regole_scritture = NULL");
    valori.push(c.gettone_scrittura === null ? null : encrypt(c.gettone_scrittura));
  }
  if (c.attivo !== undefined) { campi.push("attivo = ?"); valori.push(c.attivo ? 1 : 0); }
  if (campi.length === 0) return dbTraffico().prepare("SELECT 1 FROM traffico_collector WHERE id = ?").get(id) !== undefined;
  return dbTraffico().prepare(`UPDATE traffico_collector SET ${campi.join(", ")} WHERE id = ?`).run(...valori, id).changes > 0;
}

/** Toglie il collector e le sue coppie: senza di lui non hanno più una fonte da cui aggiornarsi. */
export function eliminaCollector(id: number): boolean {
  const d = dbTraffico();
  return d.transaction(() => {
    d.prepare("DELETE FROM traffico_coppie WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_ore WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_identita WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_esterni WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_connessioni WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_accessi WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_riservati WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_avvisi_finestre WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_avvisi_sonde WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_apparati WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_apparati_porte WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_apparati_tipi WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_nat WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_fonti WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM traffico_inviti WHERE collector_id = ?").run(id);
    d.prepare("DELETE FROM honeypot_distribuiti WHERE collector_id = ?").run(id);
    return d.prepare("DELETE FROM traffico_collector WHERE id = ?").run(id).changes > 0;
  })();
}

/** L'accesso a un collector registrato, col gettone decifrato. Null se non c'è o il gettone non si legge. */
export function accessoCollector(id: number): CollectorAccesso | null {
  const r = dbTraffico().prepare("SELECT url, gettone_enc, impronta FROM traffico_collector WHERE id = ?").get(id) as
    | { url: string; gettone_enc: string; impronta: string }
    | undefined;
  if (!r) return null;
  const gettone = safeDecrypt(r.gettone_enc);
  return gettone ? { url: r.url, gettone, impronta: r.impronta } : null;
}

const DATA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
/** Un indirizzo IPv4 o IPv6 scritto per esteso: l'apparato arriva dal collector, non lo si prende per buono. */
const indirizzoValido = (v: unknown): v is string => typeof v === "string" && isIP(v) !== 0;
/** Tipi di nome accettati dal collector. `software` (sonda avanzata e tappa 7, 23/11): versione dichiarata in rete;
 *  la scheda dell'host la mostra a parte, sotto «Programmi dichiarati» (`nomiDiHost`), non fra i nomi chiesti. */
const TIPI_NOME = new Set(["dns", "sni", "software"]);
function rigaValida(r: RigaCollector): boolean {
  return (
    Number.isInteger(r.seq) && typeof r.inizio === "string" && DATA.test(r.inizio) &&
    typeof r.client === "string" && r.client.length > 0 && r.client.length <= 64 &&
    typeof r.server === "string" && r.server.length > 0 && r.server.length <= 64 &&
    Number.isInteger(r.proto) && Number.isInteger(r.porta) &&
    Number.isFinite(r.byte) && Number.isFinite(r.pacchetti) && Number.isFinite(r.flussi)
  );
}

/** Un campo facoltativo del profilo avanzato: un numero intero non negativo, altrimenti «non so». */
function forseNumero(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}
// Sul conflitto: i byte del ritorno si sommano solo se tutte e due le righe li sanno (altrimenti la somma
// sarebbe una parte spacciata per il tutto); «ha risposto» è 1 se una delle due l'ha visto, 0 solo se tutte e due dicono 0.
const RITORNO = (t: string) => `byte_ritorno = CASE WHEN ${t}.byte_ritorno IS NULL OR excluded.byte_ritorno IS NULL THEN NULL ELSE ${t}.byte_ritorno + excluded.byte_ritorno END,
      risposta = CASE WHEN ${t}.risposta = 1 OR excluded.risposta = 1 THEN 1 WHEN ${t}.risposta IS NULL OR excluded.risposta IS NULL THEN NULL ELSE 0 END`;

/** Gli indirizzi degli apparati che hanno visto una coppia, ripuliti: solo indirizzi veri, al più 8, ordinati. null = nessuno. */
export function apparatiValidi(testo: string | null | undefined): string | null {
  if (typeof testo !== "string" || testo === "") return null;
  const buoni = [...new Set(testo.split(",").map((x) => x.trim()).filter((x) => indirizzoValido(x)))].sort().slice(0, 8);
  return buoni.length > 0 ? buoni.join(",") : null;
}

/** Una riga di `/v1/nat` (collector 0.4.0): una traduzione raccontata da un apparato che fa NAT. */
export interface NatCollector {
  seq: number;
  inizio: string;
  apparato: string;
  fonte: string;
  /** `uscita`: interno → indirizzo pubblico con cui esce. `entrata`: pubblicazione, pubblico:porta → interno:porta_interna. */
  verso: string;
  interno: string;
  pubblico: string;
  proto: number;
  porta: number;
  porta_interna: number;
  byte: number;
  pacchetti: number;
  flussi: number;
}

/** Scrive una pagina e sposta il cursore, tutto insieme. Ritorna le righe entrate. */
function scriviPagina(d: Database.Database, collectorId: number, p: PaginaCoppie, dopoFinestra: DopoFinestra | undefined, sonde: Set<string>): number {
  const ins = d.prepare(`
    INSERT INTO traffico_coppie (giorno, collector_id, fonte, client, server, proto, porta, byte, pacchetti, flussi, esterni, prima_vista, ultima_vista, byte_ritorno, risposta, apparati)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(giorno, collector_id, fonte, client, server, proto, porta) DO UPDATE SET
      ${RITORNO("traffico_coppie")},
      apparati = CASE
        WHEN excluded.apparati IS NULL THEN traffico_coppie.apparati
        WHEN traffico_coppie.apparati IS NULL THEN excluded.apparati
        WHEN instr(',' || traffico_coppie.apparati || ',', ',' || excluded.apparati || ',') > 0 THEN traffico_coppie.apparati
        ELSE traffico_coppie.apparati || ',' || excluded.apparati END,
      byte = traffico_coppie.byte + excluded.byte,
      pacchetti = traffico_coppie.pacchetti + excluded.pacchetti,
      flussi = traffico_coppie.flussi + excluded.flussi,
      esterni = MAX(traffico_coppie.esterni, excluded.esterni),
      prima_vista = MIN(traffico_coppie.prima_vista, excluded.prima_vista),
      ultima_vista = MAX(traffico_coppie.ultima_vista, excluded.ultima_vista)`);
  // La stessa riga anche per ora: «Ultima ora» e l'andamento (piano del 23/11, tappa 1).
  const insOra = d.prepare(`
    INSERT INTO traffico_ore (ora, client, server, proto, porta, collector_id, fonte, byte, pacchetti, flussi, esterni, byte_ritorno, risposta, apparati)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ora, client, server, proto, porta, collector_id, fonte) DO UPDATE SET
      ${RITORNO("traffico_ore")},
      apparati = CASE
        WHEN excluded.apparati IS NULL THEN traffico_ore.apparati
        WHEN traffico_ore.apparati IS NULL THEN excluded.apparati
        WHEN instr(',' || traffico_ore.apparati || ',', ',' || excluded.apparati || ',') > 0 THEN traffico_ore.apparati
        ELSE traffico_ore.apparati || ',' || excluded.apparati END,
      byte = traffico_ore.byte + excluded.byte,
      pacchetti = traffico_ore.pacchetti + excluded.pacchetti,
      flussi = traffico_ore.flussi + excluded.flussi,
      esterni = MAX(traffico_ore.esterni, excluded.esterni)`);
  return d.transaction(() => {
    // Le scansioni di una sonda nota non si salvano (vedi `sonde.ts`); il cursore avanza lo stesso.
    const buone = p.righe.filter((r) => rigaValida(r) && !rumoreDiSonda(r, sonde));
    const finestre = new Map<string, RigaCollector[]>();
    for (const r of buone) {
      const fonte = FONTI.has(r.fonte ?? "") ? r.fonte : "mirror";
      const ritorno = forseNumero(r.byte_ritorno);
      const risposta = forseNumero(r.risposta) === null ? null : Math.min(1, forseNumero(r.risposta)!);
      const chi = fonte === "mirror" ? null : apparatiValidi(r.apparati);
      ins.run(r.inizio.slice(0, 10), collectorId, fonte, r.client, r.server, r.proto, r.porta, r.byte, r.pacchetti, r.flussi, r.esterni ?? 0, r.inizio, r.inizio, ritorno, risposta, chi);
      insOra.run(`${r.inizio.slice(0, 13)}:00:00`, r.client, r.server, r.proto, r.porta, collectorId, fonte, r.byte, r.pacchetti, r.flussi, r.esterni ?? 0, ritorno, risposta, chi);
      const f = finestre.get(r.inizio);
      if (f) f.push(r);
      else finestre.set(r.inizio, [r]);
    }
    if (dopoFinestra) {
      for (const [inizio, righe] of finestre) {
        const nuove = fontiInApprendimento(d, collectorId, inizio, new Set(righe.map((r) => (FONTI.has(r.fonte ?? "") ? r.fonte! : "mirror"))));
        dopoFinestra(d, inizio, righe, nuove);
      }
    }
    d.prepare("UPDATE traffico_collector SET cursore_coppie = ?, ultimo_buco = CASE WHEN ? = 1 THEN datetime('now') ELSE ultimo_buco END WHERE id = ?")
      .run(p.ultimo_seq, p.buco ? 1 : 0, collectorId);
    return buone.length;
  })();
}

/**
 * Fatti e nomi: stessa lettura a pagine delle coppie, ognuno col suo cursore. Un collector
 * senza l'ascolto (versione vecchia) risponde 404: non è un errore, non c'è niente da leggere.
 */
async function leggiFattiENomi(
  d: Database.Database, leggi: Lettore, accesso: CollectorAccesso, c: { id: number; cursore_fatti: number; cursore_nomi: number; cursore_identita: number; cursore_esterni: number; cursore_nomi_ip: number; cursore_connessioni: number; cursore_accessi: number; cursore_apparati: number; cursore_nat: number; cursore_esche?: number; nome?: string },
  registraFatti: (d: Database.Database, fatti: FattoCollector[]) => void,
  registraIdentita: (d: Database.Database, collectorId: number, righe: IdentitaCollector[]) => void,
  registraEsterni: (d: Database.Database, collectorId: number, righe: EsternoCollector[]) => void,
  sonde: Set<string>,
): Promise<void> {
  const aPagine = async <T extends { seq: number }>(percorso: string, da: number, scrivi: (p: Pagina<T>) => void) => {
    let cursore = da;
    for (let n = 0; n < PAGINE_PER_GIRO; n++) {
      let p: Pagina<T>;
      try {
        p = await leggi<Pagina<T>>(accesso, `${percorso}?dopo=${cursore}&limite=${PAGINA}`);
      } catch (e) {
        if (e instanceof CollectorErrore && e.stato === 404) return;
        throw e;
      }
      if (!p || !Array.isArray(p.righe) || !Number.isInteger(p.ultimo_seq)) throw new Error("Risposta del collector senza righe");
      d.transaction(() => scrivi(p))();
      cursore = p.ultimo_seq;
      if (!p.altri) break;
    }
  };
  const testo = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
  await aPagine<FattoCollector>("/v1/fatti", c.cursore_fatti, (p) => {
    registraFatti(d, p.righe.filter((f) => DATA.test(f.visto ?? "") && testo(f.tipo, 40) && testo(f.client, 64) && typeof f.server === "string" && f.server.length <= 64 && Number.isInteger(f.porta)));
    d.prepare("UPDATE traffico_collector SET cursore_fatti = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  const ins = d.prepare(`
    INSERT INTO traffico_nomi (giorno, client, tipo, nome, conteggio, prima_vista, ultima_vista) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(giorno, client, tipo, nome) DO UPDATE SET
      conteggio = traffico_nomi.conteggio + excluded.conteggio,
      prima_vista = MIN(traffico_nomi.prima_vista, excluded.prima_vista),
      ultima_vista = MAX(traffico_nomi.ultima_vista, excluded.ultima_vista)`);
  await aPagine<NomeCollector>("/v1/nomi", c.cursore_nomi, (p) => {
    for (const n of p.righe) {
      if (!DATA.test(n.visto ?? "") || !testo(n.client, 64) || !TIPI_NOME.has(n.tipo) || !testo(n.nome, 253) || !Number.isFinite(n.conteggio)) continue;
      ins.run(n.visto.slice(0, 10), n.client, n.tipo, n.nome, n.conteggio, n.visto, n.visto);
    }
    d.prepare("UPDATE traffico_collector SET cursore_nomi = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // Chi è un indirizzo (23/11): un collector che non le legge ancora risponde 404, come sopra.
  await aPagine<IdentitaCollector>("/v1/identita", c.cursore_identita, (p) => {
    registraIdentita(d, c.id, p.righe.filter(identitaValida));
    d.prepare("UPDATE traffico_collector SET cursore_identita = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // Verso l'esterno (23/11): le destinazioni tenute dal collector e il nome con cui sono state chiamate.
  await aPagine<EsternoCollector>("/v1/esterni", c.cursore_esterni, (p) => {
    registraEsterni(d, c.id, p.righe.filter((r) => !rumoreDiSonda({ client: r?.interno ?? "", server: "", proto: 0, porta: 1 }, sonde)));
    d.prepare("UPDATE traffico_collector SET cursore_esterni = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  await aPagine<NomeIpCollector>("/v1/nomi-ip", c.cursore_nomi_ip, (p) => {
    registraNomiIp(d, p.righe);
    d.prepare("UPDATE traffico_collector SET cursore_nomi_ip = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // Cosa non va (23/11): aperture senza risposta, rifiutate, tempi. Le sonde note bussano a vuoto per mestiere.
  await aPagine<ConnessioneCollector>("/v1/connessioni", c.cursore_connessioni, (p) => {
    registraConnessioni(d, c.id, p.righe, sonde);
    d.prepare("UPDATE traffico_collector SET cursore_connessioni = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // Flussi dagli apparati (01/12): byte per apparato e coppia di interfacce. Un collector di prima risponde 404, come sopra.
  const insPorta = d.prepare(`
    INSERT INTO traffico_apparati_porte (giorno, collector_id, indirizzo, fonte, if_in, if_out, byte, pacchetti, flussi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(giorno, collector_id, indirizzo, fonte, if_in, if_out) DO UPDATE SET
      byte = traffico_apparati_porte.byte + excluded.byte,
      pacchetti = traffico_apparati_porte.pacchetti + excluded.pacchetti,
      flussi = traffico_apparati_porte.flussi + excluded.flussi`);
  const insTipo = d.prepare(`
    INSERT INTO traffico_apparati_tipi (giorno, collector_id, indirizzo, fonte, if_in, if_out, tipo, byte) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(giorno, collector_id, indirizzo, fonte, if_in, if_out, tipo) DO UPDATE SET byte = traffico_apparati_tipi.byte + excluded.byte`);
  await aPagine<PortaApparatoCollector>("/v1/apparati", c.cursore_apparati, (p) => {
    for (const r of p.righe) {
      if (!DATA.test(r.inizio ?? "") || !indirizzoValido(r.apparato) || !FONTI.has(r.fonte) || r.fonte === "mirror") continue;
      if (![r.if_in, r.if_out, r.byte, r.pacchetti, r.flussi].every((n) => Number.isInteger(n) && n >= 0)) continue;
      insPorta.run(r.inizio.slice(0, 10), c.id, r.apparato, r.fonte, r.if_in, r.if_out, r.byte, r.pacchetti, r.flussi);
      // Il tipo di traffico solo se il collector manda protocollo e porta: senza, la coppia resta senza tipi (non «Altro»).
      const { proto, porta } = r;
      if (proto !== undefined && porta !== undefined && Number.isInteger(proto) && Number.isInteger(porta) && proto >= 0 && porta >= 0 && r.byte > 0) {
        insTipo.run(r.inizio.slice(0, 10), c.id, r.apparato, r.fonte, r.if_in, r.if_out, tipoDi(proto, porta), r.byte);
      }
    }
    d.prepare("UPDATE traffico_collector SET cursore_apparati = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // Traduzioni NAT raccontate dagli apparati (01/12, collector 0.4.0). Un collector di prima risponde 404, come sopra.
  const insNat = d.prepare(`
    INSERT INTO traffico_nat (giorno, collector_id, apparato, verso, interno, pubblico, proto, porta, porta_interna, byte, pacchetti, flussi, prima_vista, ultima_vista)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(giorno, collector_id, apparato, verso, interno, pubblico, proto, porta, porta_interna) DO UPDATE SET
      byte = traffico_nat.byte + excluded.byte, pacchetti = traffico_nat.pacchetti + excluded.pacchetti, flussi = traffico_nat.flussi + excluded.flussi,
      prima_vista = MIN(traffico_nat.prima_vista, excluded.prima_vista), ultima_vista = MAX(traffico_nat.ultima_vista, excluded.ultima_vista)`);
  await aPagine<NatCollector>("/v1/nat", c.cursore_nat, (p) => {
    for (const r of p.righe) {
      if (!DATA.test(r.inizio ?? "") || !indirizzoValido(r.apparato) || !indirizzoValido(r.interno) || !indirizzoValido(r.pubblico)) continue;
      if (r.verso !== "uscita" && r.verso !== "entrata") continue;
      if (![r.proto, r.porta, r.porta_interna, r.byte, r.pacchetti, r.flussi].every((n) => Number.isInteger(n) && n >= 0) || r.porta > 65535 || r.porta_interna > 65535) continue;
      insNat.run(r.inizio.slice(0, 10), c.id, r.apparato, r.verso, r.interno, r.pubblico, r.proto, r.porta, r.porta_interna, r.byte, r.pacchetti, r.flussi, r.inizio, r.inizio);
    }
    d.prepare("UPDATE traffico_collector SET cursore_nat = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  // ZONA ROSSA (tappa 7): i nomi utente si leggono solo se l'installazione ha l'interruttore acceso (Riccardo lo accende).
  if (accessiAccesi()) {
    await aPagine<AccessoCollector>("/v1/accessi", c.cursore_accessi, (p) => {
      registraAccessi(d, c.id, p.righe);
      d.prepare("UPDATE traffico_collector SET cursore_accessi = ? WHERE id = ?").run(p.ultimo_seq, c.id);
    });
  }
  // Le esche della sonda (ruolo «esche», 13/12/2026): ogni contatto entra nel registro dei tentativi come quelli
  // delle esche dell'appliance, con la sonda e l'indirizzo esca toccato in `dove`. Una sonda senza il ruolo dà
  // pagine vuote, una vecchia 404: niente da leggere. Il file si scrive prima del cursore: un guasto fra i due
  // ripete al più una pagina, non la perde.
  await aPagine<EscaSonda>("/v1/esche", c.cursore_esche ?? 0, (p) => {
    scriviTentativi(tentativiDaSonda(p.righe, c.nome ?? `sonda ${c.id}`));
    if (leggiSoglie().password) scriviCredenziali(credenzialiDaSonda(p.righe, apriSegreto));
    d.prepare("UPDATE traffico_collector SET cursore_esche = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
}

/**
 * Avvisi di Suricata e firme (09/12): si leggono solo se il collector dice di avere Suricata (`attivo` o `fermo`: un
 * motore fermo può avere righe ancora da leggere). Un collector vecchio (404, o senza il campo) non è un errore.
 * Cursore e righe nella stessa transazione; un errore ferma questa lettura senza spostare il cursore.
 */
async function leggiSuricata(
  d: Database.Database, leggi: Lettore, accesso: CollectorAccesso,
  c: { id: number; cursore_avvisi: number; cursore_firme: number }, stato: StatoCollector | undefined, sonde: Set<string>,
): Promise<void> {
  const intero = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  d.prepare("UPDATE traffico_collector SET suricata = ?, versione_suricata = ?, suricata_visti = ?, suricata_persi = ? WHERE id = ?")
    .run(testoStato(stato?.suricata), testoStato(stato?.versione_suricata), intero(stato?.suricata_visti), intero(stato?.suricata_persi), c.id);
  if (stato?.suricata !== "attivo" && stato?.suricata !== "fermo") return;
  const aPagine = async <T,>(percorso: string, da: number, scrivi: (p: Pagina<T>) => void) => {
    let cursore = da;
    for (let n = 0; n < PAGINE_PER_GIRO; n++) {
      let p: Pagina<T>;
      try {
        p = await leggi<Pagina<T>>(accesso, `${percorso}?dopo=${cursore}&limite=${PAGINA}`);
      } catch (e) {
        if (e instanceof CollectorErrore && e.stato === 404) return;
        throw e;
      }
      if (!p || !Array.isArray(p.righe) || !Number.isInteger(p.ultimo_seq)) throw new Error("Risposta del collector senza righe");
      d.transaction(() => scrivi(p))();
      cursore = p.ultimo_seq;
      if (!p.altri) break;
    }
  };
  // Stato delle regole scelte da IPAM: se fallisce non ferma la lettura degli avvisi.
  try {
    await aggiornaStatoRegoleCon(d, leggi, accesso, c.id);
  } catch (e) {
    console.error("[traffico] stato regole del collector", c.id, e instanceof Error ? e.name : "sconosciuto");
  }
  // Le firme prima: l'avviso si mostra col suo testo.
  await aPagine<FirmaCollector>("/v1/firme", c.cursore_firme, (p) => {
    registraFirme(d, p.righe);
    d.prepare("UPDATE traffico_collector SET cursore_firme = ? WHERE id = ?").run(p.ultimo_seq, c.id);
  });
  await aPagine<AvvisoCollector>("/v1/avvisi", c.cursore_avvisi, (p) => {
    registraAvvisi(d, c.id, p.righe, sonde);
    d.prepare("UPDATE traffico_collector SET cursore_avvisi = ?, ultimo_buco = CASE WHEN ? = 1 THEN datetime('now') ELSE ultimo_buco END WHERE id = ?")
      .run(p.ultimo_seq, p.buco ? 1 : 0, c.id);
  });
}

/**
 * Valori riservati (10/12, ZONA ROSSA): lo stato di cosa il collector dice di avere, sempre; le righe cifrate SOLO a interruttore
 * acceso e con `riservati.acceso` nello stato del collector. Cursore e righe nella stessa transazione; un errore non sposta il cursore.
 * Nessun valore passa di qui in chiaro: le righe sono già cifrate con la chiave pubblica di IPAM.
 */
async function leggiRiservati(
  d: Database.Database, leggi: Lettore, accesso: CollectorAccesso, c: { id: number; cursore_riservati: number }, stato: StatoCollector | undefined,
): Promise<void> {
  const intero = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  const r = stato?.riservati;
  if (r && typeof r === "object") {
    if (r.acceso === true && !versioneAmmessa(r.versione)) {
      // una versione fuori limite non decide niente: si tiene quella di prima, si dice l'errore e non si leggono le righe
      d.prepare("UPDATE traffico_collector SET riservati_falliti = ?, riservati_scartati = ?, riservati_errore = ? WHERE id = ?")
        .run(intero(stato?.riservati_falliti), intero(stato?.riservati_scartati), ERRORE_VERSIONE_NON_VALIDA, c.id);
      return;
    }
    d.prepare(`UPDATE traffico_collector SET riservati_versione = ?, riservati_falliti = ?, riservati_scartati = ?,
        riservati_errore = CASE WHEN riservati_errore = ? THEN NULL ELSE riservati_errore END WHERE id = ?`)
      .run(r.acceso === true ? r.versione : 0, intero(stato?.riservati_falliti), intero(stato?.riservati_scartati), ERRORE_VERSIONE_NON_VALIDA, c.id);
  }
  if (!riservatiAccesiDb(d) || r?.acceso !== true) return;
  let cursore = c.cursore_riservati;
  for (let n = 0; n < PAGINE_PER_GIRO; n++) {
    let p: Pagina<RiservatoCollector>;
    try {
      p = await leggi<Pagina<RiservatoCollector>>(accesso, `/v1/riservati?dopo=${cursore}&limite=${PAGINA}`);
    } catch (e) {
      if (e instanceof CollectorErrore && e.stato === 404) return;
      throw e;
    }
    if (!p || !Array.isArray(p.righe) || !Number.isInteger(p.ultimo_seq)) throw new Error("Risposta del collector senza righe");
    const continua = d.transaction((): boolean => {
      if (!riservatiAccesiDb(d)) return false; // spento mentre si leggeva: la pagina non si tiene
      registraRiservati(d, c.id, p.righe);
      d.prepare("UPDATE traffico_collector SET cursore_riservati = ? WHERE id = ?").run(p.ultimo_seq, c.id);
      return true;
    })();
    if (!continua) return;
    cursore = p.ultimo_seq;
    if (!p.altri) break;
  }
}

/** Gli apparati che mandano flussi, come li dichiara il collector in `/v1/stato`. Chi sparisce da lì resta, con l'ultima volta che si è visto. */
function registraApparati(d: Database.Database, collectorId: number, stato: StatoCollector | undefined): void {
  if (typeof stato?.flussi_rifiutati === "number" && Number.isInteger(stato.flussi_rifiutati)) {
    d.prepare("UPDATE traffico_collector SET flussi_rifiutati = ? WHERE id = ?").run(stato.flussi_rifiutati, collectorId);
  }
  if (!Array.isArray(stato?.apparati)) return;
  const ins = d.prepare(`
    INSERT INTO traffico_apparati (collector_id, indirizzo, fonte, primo_visto, ultimo_visto, versione, campionamento) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(collector_id, indirizzo, fonte) DO UPDATE SET
      ultimo_visto = MAX(traffico_apparati.ultimo_visto, excluded.ultimo_visto), versione = excluded.versione, campionamento = excluded.campionamento`);
  d.transaction(() => {
    for (const a of stato.apparati!.slice(0, 500)) {
      if (!indirizzoValido(a?.indirizzo) || !FONTI.has(a.fonte) || !DATA.test(a.primo_visto ?? "") || !DATA.test(a.ultimo_visto ?? "")) continue;
      ins.run(collectorId, a.indirizzo, a.fonte, a.primo_visto, a.ultimo_visto, Number.isInteger(a.versione) ? a.versione : 0, Number.isInteger(a.campionamento) ? a.campionamento : 0);
    }
  })();
}

function sfoltisciUnaVoltaAlGiorno(d: Database.Database): void {
  const oggi = new Date().toISOString().slice(0, 10);
  if (getTenantSetting("traffico_ultima_pulizia") === oggi) return;
  d.prepare("DELETE FROM traffico_coppie WHERE giorno < date('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_nomi WHERE giorno < date('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_ore WHERE ora < datetime('now', ?)").run(`-${GIORNI_ORE} days`);
  d.prepare("DELETE FROM traffico_apparati_porte WHERE giorno < date('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_apparati_tipi WHERE giorno < date('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_nat WHERE giorno < date('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_apparati WHERE ultimo_visto < datetime('now', ?)").run(`-${GIORNI_TENUTI} days`);
  d.prepare("DELETE FROM traffico_identita WHERE ultima_vista < datetime('now', ?)").run(`-${GIORNI_IDENTITA} days`);
  sfoltisciEsterni(d);
  sfoltisciConnessioni(d);
  sfoltisciAccessi(d);
  sfoltisciAvvisi(d);
  // Il volume si giudica sul giorno chiuso: ieri contro i 14 giorni prima.
  calcolaVolumi(d, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  setTenantSetting("traffico_ultima_pulizia", oggi);
}

/** Messaggio d'errore da tenere nel database: corto e senza indirizzi. */
function motivo(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "…").slice(0, 200);
}

/** A fine giro: la chiave ai collector che non l'hanno (o il `DELETE` a chi non ha confermato) e i valori oltre i 30 giorni. Non lancia. */
async function fineGiroRiservati(d: Database.Database, scrittori: Scrittori): Promise<void> {
  await riallineaRiservati(d, scrittori);
  sfoltisciRiservati(d);
  if (!riservatiAccesiDb(d)) d.prepare("DELETE FROM traffico_riservati").run(); // spento: nessuna riga si tiene
}

export async function sincronizzaTraffico(
  leggi: Lettore = collectorGet,
  dopoFinestra?: DopoFinestra,
  /** Le sonde note; il job passa `sondeNote()`. Vuoto di serie: una prova non dipende dagli indirizzi della macchina. */
  sonde: Set<string> = new Set(),
  /** Per le prove: chi scrive ai collector (la chiave dei valori riservati, lo spegnimento). Di serie il client vero. */
  scrittori: Scrittori = {},
): Promise<{ collector: number; righe: number; errori: number }> {
  const d = dbTraffico();
  ripulisciRumore(d, sonde);
  const attivi = d.prepare("SELECT id, nome, cursore_esche, url, gettone_enc, impronta, cursore_coppie, cursore_fatti, cursore_nomi, cursore_identita, cursore_esterni, cursore_nomi_ip, cursore_connessioni, cursore_accessi, cursore_apparati, cursore_nat, cursore_avvisi, cursore_firme, cursore_riservati FROM traffico_collector WHERE attivo = 1 ORDER BY id").all() as
    { id: number; nome: string; cursore_esche: number; cursore_riservati: number; cursore_avvisi: number; cursore_firme: number; cursore_apparati: number; cursore_nat: number; url: string; gettone_enc: string; impronta: string; cursore_coppie: number; cursore_fatti: number; cursore_nomi: number; cursore_identita: number; cursore_esterni: number; cursore_nomi_ip: number; cursore_connessioni: number; cursore_accessi: number }[];
  const esito = { collector: attivi.length, righe: 0, errori: 0 };
  if (attivi.length === 0) {
    await fineGiroRiservati(d, scrittori);
    return esito;
  }
  // Abitudini e anomalie: reti, host e matrice si leggono una volta per giro.
  const registra = dopoFinestra ?? creaRegistratore();
  const registraFatti = creaRegistratoreFatti(sonde);
  const registraIdentita = creaRegistratoreIdentita(sonde);
  const registraEsterni = creaRegistratoreEsterni(sonde);
  for (const c of attivi) {
    try {
      const gettone = safeDecrypt(c.gettone_enc);
      if (!gettone) throw new Error("Gettone del collector illeggibile: va reinserito");
      const accesso: CollectorAccesso = { url: c.url, gettone, impronta: c.impronta };
      const stato = await leggi<StatoCollector>(accesso, "/v1/stato");
      let cursore = c.cursore_coppie;
      for (let n = 0; n < PAGINE_PER_GIRO; n++) {
        const p = await leggi<PaginaCoppie>(accesso, `/v1/coppie?dopo=${cursore}&limite=${PAGINA}`);
        if (!p || !Array.isArray(p.righe) || !Number.isInteger(p.ultimo_seq)) throw new Error("Risposta del collector senza righe");
        esito.righe += scriviPagina(d, c.id, p, registra, sonde);
        cursore = p.ultimo_seq;
        if (!p.altri) break;
      }
      await leggiFattiENomi(d, leggi, accesso, c, registraFatti, registraIdentita, registraEsterni, sonde);
      registraApparati(d, c.id, stato);
      await leggiSuricata(d, leggi, accesso, c, stato, sonde);
      await leggiRiservati(d, leggi, accesso, c, stato);
      const tagliata = stato?.finestra_tagliata;
      if (typeof tagliata === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(tagliata)) {
        d.prepare("UPDATE traffico_collector SET ultimo_buco = ? WHERE id = ? AND (ultimo_buco IS NULL OR ultimo_buco < ?)").run(tagliata, c.id, tagliata);
      }
      d.prepare("UPDATE traffico_collector SET ultimo_contatto = datetime('now'), ultimo_errore = NULL, copertura = ?, profilo = ?, motore = ?, versione_motore = ?, freno = ? WHERE id = ?")
        .run(
          typeof stato?.copertura === "number" ? stato.copertura : null,
          testoStato(stato?.profilo), testoStato(stato?.motore), testoStato(stato?.versione_motore),
          typeof stato?.freno === "boolean" ? (stato.freno ? 1 : 0) : null,
          c.id,
        );
    } catch (e) {
      esito.errori++;
      d.prepare("UPDATE traffico_collector SET ultimo_errore = ? WHERE id = ?").run(motivo(e), c.id);
    }
  }
  await fineGiroRiservati(d, scrittori);
  sfoltisciUnaVoltaAlGiorno(d);
  return esito;
}

export interface CoppiaHost {
  altro: string;
  proto: number;
  porta: number;
  byte: number;
  pacchetti: number;
  flussi: number;
  esterni: number;
  prima_vista: string;
  ultima_vista: string;
  /** Le fonti che hanno visto la coppia, separate da virgola (`mirror`, `netflow`, `sflow`). */
  fonti: string;
}

/**
 * Con chi parla un host negli ultimi `giorni`. Per ogni coppia il totale del periodo si fa
 * collector per collector e fonte per fonte, e poi si prende il massimo: due punti di ascolto
 * sulla stessa strada (o il mirror e il NetFlow dello stesso tratto) vedono lo stesso flusso,
 * sommarli lo conterebbe due volte.
 */
export function coppieDiHost(ip: string, giorni = 7): { parlaCon: CoppiaHost[]; gliParlano: CoppiaHost[] } {
  const d = dbTraffico();
  const da = `-${Math.max(1, Math.min(GIORNI_TENUTI, Math.trunc(giorni)))} days`;
  const leggi = (mio: "client" | "server", altro: "client" | "server") =>
    d.prepare(`
      SELECT altro, proto, porta, MAX(byte) AS byte, MAX(pacchetti) AS pacchetti, MAX(flussi) AS flussi, MAX(esterni) AS esterni,
             MIN(prima_vista) AS prima_vista, MAX(ultima_vista) AS ultima_vista, GROUP_CONCAT(DISTINCT fonte) AS fonti
      FROM (
        SELECT collector_id, fonte, ${altro} AS altro, proto, porta, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi,
               MAX(esterni) AS esterni, MIN(prima_vista) AS prima_vista, MAX(ultima_vista) AS ultima_vista
        FROM traffico_coppie WHERE ${mio} = ? AND giorno >= date('now', ?)
        GROUP BY collector_id, fonte, ${altro}, proto, porta)
      GROUP BY altro, proto, porta ORDER BY byte DESC LIMIT 500`).all(ip, da) as CoppiaHost[];
  return { parlaCon: leggi("client", "server"), gliParlano: leggi("server", "client") };
}

export interface NomeHost {
  tipo: "dns" | "sni" | "software";
  nome: string;
  conteggio: number;
  ultima_vista: string;
}

/** I nomi che un host ha chiesto al DNS o a cui si è presentato in TLS, e i programmi che dichiara (`software`), negli ultimi `giorni`. */
export function nomiDiHost(ip: string, giorni = 7): NomeHost[] {
  const da = `-${Math.max(1, Math.min(GIORNI_TENUTI, Math.trunc(giorni)))} days`;
  return dbTraffico().prepare(`
    SELECT tipo, nome, SUM(conteggio) AS conteggio, MAX(ultima_vista) AS ultima_vista FROM traffico_nomi
    WHERE client = ? AND tipo IN ('dns', 'sni', 'software') AND giorno >= date('now', ?) GROUP BY tipo, nome ORDER BY conteggio DESC LIMIT 200`).all(ip, da) as NomeHost[];
}
