/**
 * I dati delle cinque pagine «ESET» (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4; tavola
 * `docs/superpowers/tavole/2026-12-01-eset-pannello.html`, oggetti 1-14).
 *
 * Solo lettura della copia arrivata da DA-Link (`eset-dalink.ts`) e dello storico (`eset-storico.ts`). Regola della
 * tavola: mai uno zero che non è uno zero. Dove un numero non si sa (Vulnerability & Patch Management spento, nessun
 * giro riuscito) si restituisce `null` con il motivo, e la pagina lo dice a parole.
 */
import type Database from "better-sqlite3";
import { assicuraSchemaEset, statoModuloEset } from "./eset-dalink";
import { assicuraSchemaStoricoEset, giornoItaliano, GIORNI_MUTA } from "./eset-storico";
import { livello, ORDINE_LIVELLO, STATI_INCIDENTE_APERTI } from "./eset-parole";

/** Le classificazioni di host su cui ci si aspetta l'agente ESET (riquadro «Copertura», oggetto 3). */
export const CLASSI_CON_AGENTE = ["workstation", "notebook", "server", "vm"] as const;
const GIORNI = 86_400_000;
const APERTI_SQL = STATI_INCIDENTE_APERTI.map((s) => `'${s}'`).join(",");
const ALTE_SQL = "('SEVERITY_LEVEL_HIGH','SEVERITY_LEVEL_CRITICAL')";
/** Righe al massimo nell'elenco degli incidenti e rilevamenti (Link ne passa al più 5000 in 90 giorni). */
export const MAX_RIGHE_ELENCO = 5000;

const n = (db: Database.Database, sql: string, ...args: unknown[]): number =>
  (db.prepare(sql).get(...args) as { n: number | null }).n ?? 0;

const json = <T>(s: string | null | undefined, vuoto: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : vuoto;
  } catch {
    return vuoto;
  }
};

function prepara(db: Database.Database): void {
  assicuraSchemaEset(db);
  assicuraSchemaStoricoEset(db);
}

function vpmAttivo(db: Database.Database): boolean | null {
  const r = db.prepare("SELECT valore FROM eset_stato WHERE chiave = 'vpm'").get() as { valore: string | null } | undefined;
  return r?.valore === "1" ? true : r?.valore === "0" ? false : null;
}

// ─────────────────────────── testata (oggetto 2) ───────────────────────────

export interface TestataEset {
  ultimoOk: string | null;
  ultimoErrore: string | null;
  /** Ore dall'ultimo giro riuscito: oltre 24 la testata avvisa che i dati sono vecchi (caso 12). */
  oreDaUltimoOk: number | null;
  console: string[];
  macchine: number;
  /** Fra `macchine`, quelle che non si sentono da oltre 30 giorni: fuori dalla copertura (Riccardo, 06/12/2026). */
  ferme: number;
  vpm: boolean | null;
}

export function testataEset(db: Database.Database, ora: Date): TestataEset {
  prepara(db);
  const s = statoModuloEset(db);
  const console = (db.prepare("SELECT DISTINCT console FROM eset_macchina WHERE console IS NOT NULL ORDER BY console").all() as Array<{ console: string }>).map((r) => r.console);
  return {
    ultimoOk: s.ultimoOk,
    ultimoErrore: s.ultimoErrore,
    oreDaUltimoOk: s.ultimoOk ? Math.floor((ora.getTime() - new Date(s.ultimoOk).getTime()) / 3_600_000) : null,
    console,
    macchine: s.macchine,
    ferme: (db.prepare("SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 1").get() as { n: number }).n,
    vpm: vpmAttivo(db),
  };
}

// ─────────────────────────── panoramica (oggetti 3-10) ───────────────────────────

export interface RigaRecente {
  quando: string | null;
  cosa: string;
  /** `incidente` o la categoria ESET del rilevamento. */
  categoria: string;
  incidente: boolean;
  macchina: string | null;
  host_id: number | null;
  gravita: string | null;
  stato: string | null;
  oggetto: string | null;
  processo: string | null;
  utente: string | null;
  risposta: string | null;
  descrizione: string | null;
  mitre: string[];
}

export interface GruppoVuln {
  oggetto: string;
  versione: string;
  editore: string | null;
  cve: string[];
  kev: number;
  exploit: number;
  gravita: string | null;
  macchine: number;
  /** Patch nota per almeno una macchina; `porta_a` la versione che la chiude, se ESET la dice. */
  patch: boolean;
  porta_a: string | null;
  riavvio: boolean | null;
  aperta_dal: string | null;
}

export interface PanoramicaEset {
  testata: TestataEset;
  copertura: { macchine: number; agganciate: number; hostSenzaEset: number };
  protezione: { conProblemi: number; mute: number; isolate: number };
  vulnerabilita: { totale: number; alte: number; entrate7: number; chiuse7: number } | null;
  patch: { mancanti: number; macchine: number; sicurezza: number; riavvio: number; fallite: number } | null;
  incidenti: { aperti: number; alti: number; sitiBloccati30: number };
  recenti: RigaRecente[];
  diffuse: GruppoVuln[];
}

export function panoramicaEset(db: Database.Database, ora: Date): PanoramicaEset {
  prepara(db);
  const testata = testataEset(db, ora);
  const muta = new Date(ora.getTime() - GIORNI_MUTA * GIORNI).toISOString();
  const settimana = giornoItaliano(new Date(ora.getTime() - 7 * GIORNI));
  const trenta = new Date(ora.getTime() - 30 * GIORNI).toISOString();
  // Caso 11: senza Vulnerability & Patch Management su questo cliente vulnerabilità e patch non sono zero, non si sanno.
  const vpm = testata.vpm !== false;
  return {
    testata,
    copertura: {
      macchine: n(db, "SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 0"),
      agganciate: n(db, `SELECT COUNT(*) AS n FROM eset_macchina m JOIN eset_abbinamento a ON a.macchina_uuid = m.uuid
        WHERE a.host_id IS NOT NULL AND COALESCE(m.ferma, 0) = 0`),
      hostSenzaEset: contaHostSenzaEset(db),
    },
    protezione: {
      conProblemi: n(db, `SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 0
        AND stato_eset IS NOT NULL AND stato_eset != 'DEVICE_FUNCTIONALITY_STATUS_OK'`),
      mute: n(db, "SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(ferma, 0) = 1 OR (ultimo_contatto IS NOT NULL AND ultimo_contatto < ?)", muta),
      isolate: n(db, "SELECT COUNT(*) AS n FROM eset_macchina WHERE COALESCE(isolata, 0) = 1"),
    },
    vulnerabilita: vpm
      ? {
          totale: n(db, "SELECT COUNT(*) AS n FROM eset_vuln WHERE fonte = 'eset'"),
          alte: n(db, `SELECT COUNT(*) AS n FROM eset_vuln WHERE fonte = 'eset' AND gravita IN ${ALTE_SQL}`),
          entrate7: n(db, "SELECT COUNT(*) AS n FROM eset_storico_vuln WHERE comparsa_il >= ?", settimana),
          chiuse7: n(db, "SELECT COUNT(*) AS n FROM eset_storico_vuln WHERE sparita_il IS NOT NULL AND sparita_il >= ?", settimana),
        }
      : null,
    patch: vpm
      ? {
          mancanti: n(db, "SELECT COUNT(*) AS n FROM eset_patch"),
          macchine: n(db, "SELECT COUNT(DISTINCT macchina_uuid) AS n FROM eset_patch"),
          sicurezza: n(db, "SELECT COUNT(*) AS n FROM eset_patch WHERE categoria = 'PATCH_CATEGORY_SECURITY_UPDATE'"),
          riavvio: n(db, "SELECT COUNT(*) AS n FROM eset_patch WHERE riavvio = 1"),
          fallite: n(db, "SELECT COUNT(*) AS n FROM eset_patch_fallita"),
        }
      : null,
    incidenti: {
      aperti: n(db, `SELECT COUNT(*) AS n FROM eset_incidente WHERE stato IN (${APERTI_SQL})`),
      alti: (db.prepare(`SELECT gravita FROM eset_incidente WHERE stato IN (${APERTI_SQL})`).all() as Array<{ gravita: string | null }>)
        .filter((r) => ORDINE_LIVELLO[livello(r.gravita)] <= ORDINE_LIVELLO.alta).length,
      sitiBloccati30: n(db, "SELECT COUNT(*) AS n FROM eset_rilevamento WHERE categoria = 'DETECTION_CATEGORY_WEB_ACCESS' AND quando >= ?", trenta),
    },
    recenti: incidentiERilevamenti(db, 8),
    diffuse: vpm ? vulnPerProgramma(db).slice(0, 8) : [],
  };
}

// ─────────────────────────── andamento (oggetto 8) ───────────────────────────

export interface GiornoStorico {
  giorno: string;
  macchine: number;
  vuln: number;
  vuln_alte: number;
  patch_mancanti: number;
  incidenti_aperti: number;
  rilevamenti: number;
  siti_bloccati: number;
  vpm: number | null;
}

/** I giorni registrati negli ultimi `giorni` (0 = dall'inizio). Un giorno senza giro riuscito non c'è. */
export function andamentoEset(db: Database.Database, ora: Date, giorni: number): GiornoStorico[] {
  prepara(db);
  const dal = giorni > 0 ? giornoItaliano(new Date(ora.getTime() - giorni * GIORNI)) : "0000-00-00";
  return db.prepare(
    `SELECT giorno, macchine, vuln, vuln_alte, patch_mancanti, incidenti_aperti, rilevamenti, siti_bloccati, vpm
       FROM eset_storico_giorno WHERE giorno >= ? ORDER BY giorno`,
  ).all(dal) as GiornoStorico[];
}

export interface DettaglioGiorno {
  giorno: string;
  numeri: GiornoStorico | null;
  entrate: Array<{ cve: string; oggetto: string; versione: string; macchina: string }>;
  uscite: Array<{ cve: string; oggetto: string; versione: string; macchina: string }>;
}

/** Il clic su un giorno del grafico: com'era, cosa è entrato e cosa è uscito. */
export function giornoEset(db: Database.Database, giorno: string): DettaglioGiorno {
  prepara(db);
  const numeri = (db.prepare(
    `SELECT giorno, macchine, vuln, vuln_alte, patch_mancanti, incidenti_aperti, rilevamenti, siti_bloccati, vpm
       FROM eset_storico_giorno WHERE giorno = ?`,
  ).get(giorno) as GiornoStorico | undefined) ?? null;
  const righe = (col: "comparsa_il" | "sparita_il") => db.prepare(
    `SELECT s.cve, s.oggetto, s.versione, COALESCE(m.nome, s.macchina_uuid) AS macchina
       FROM eset_storico_vuln s LEFT JOIN eset_macchina m ON m.uuid = s.macchina_uuid
      WHERE s.${col} = ? ORDER BY s.oggetto, s.cve LIMIT 500`,
  ).all(giorno) as DettaglioGiorno["entrate"];
  return { giorno, numeri, entrate: righe("comparsa_il"), uscite: righe("sparita_il") };
}

// ─────────────────────────── incidenti e rilevamenti (oggetto 9) ───────────────────────────

/** Incidenti e rilevamenti in un elenco solo, dal più recente (decisione del 01/12: i siti bloccati stanno qui). */
export function incidentiERilevamenti(db: Database.Database, limite = MAX_RIGHE_ELENCO): RigaRecente[] {
  prepara(db);
  const incidenti = (db.prepare(
    `SELECT i.uuid, i.nome, i.descrizione, i.gravita, i.stato, i.creato, i.aggiornato, i.mitre,
            (SELECT GROUP_CONCAT(COALESCE(m.nome, im.macchina_uuid), ', ') FROM eset_incidente_macchina im
               LEFT JOIN eset_macchina m ON m.uuid = im.macchina_uuid WHERE im.incidente_uuid = i.uuid) AS macchine,
            (SELECT a.host_id FROM eset_incidente_macchina im JOIN eset_abbinamento a ON a.macchina_uuid = im.macchina_uuid
              WHERE im.incidente_uuid = i.uuid AND a.host_id IS NOT NULL LIMIT 1) AS host_id
       FROM eset_incidente i ORDER BY COALESCE(i.creato, '') DESC LIMIT ?`,
  ).all(limite) as Array<{ nome: string; descrizione: string | null; gravita: string | null; stato: string | null; creato: string | null; mitre: string; macchine: string | null; host_id: number | null }>)
    .map((i): RigaRecente => ({
      quando: i.creato, cosa: i.nome, categoria: "incidente", incidente: true, macchina: i.macchine, host_id: i.host_id,
      gravita: i.gravita, stato: i.stato, oggetto: null, processo: null, utente: null, risposta: null,
      descrizione: i.descrizione, mitre: json<string[]>(i.mitre, []),
    }));
  const rilevamenti = (db.prepare(
    `SELECT r.nome, r.categoria, r.gravita, r.tipo, r.oggetto, r.processo, r.utente, r.quando, r.risposta,
            m.nome AS macchina, a.host_id
       FROM eset_rilevamento r LEFT JOIN eset_macchina m ON m.uuid = r.macchina_uuid
       LEFT JOIN eset_abbinamento a ON a.macchina_uuid = r.macchina_uuid
      ORDER BY COALESCE(r.quando, '') DESC LIMIT ?`,
  ).all(limite) as Array<{ nome: string; categoria: string | null; gravita: string | null; tipo: string | null; oggetto: string | null; processo: string | null; utente: string | null; quando: string | null; risposta: string | null; macchina: string | null; host_id: number | null }>)
    .map((r): RigaRecente => ({
      quando: r.quando, cosa: r.nome || r.tipo || "rilevamento", categoria: r.categoria ?? "", incidente: false,
      macchina: r.macchina, host_id: r.host_id, gravita: r.gravita, stato: null, oggetto: r.oggetto, processo: r.processo,
      utente: r.utente, risposta: r.risposta, descrizione: r.tipo, mitre: [],
    }));
  return [...incidenti, ...rilevamenti]
    .sort((a, b) => (b.quando ?? "").localeCompare(a.quando ?? ""))
    .slice(0, limite);
}

// ─────────────────────────── vulnerabilità (oggetto 10) ───────────────────────────

/** Le vulnerabilità viste dall'agente, raggruppate per programma e versione, dalle più diffuse. */
export function vulnPerProgramma(db: Database.Database): GruppoVuln[] {
  prepara(db);
  const righe = db.prepare(
    `SELECT oggetto, versione, MAX(editore) AS editore, GROUP_CONCAT(DISTINCT cve) AS cve,
            COUNT(DISTINCT CASE WHEN kev = 1 THEN cve END) AS kev, COUNT(DISTINCT CASE WHEN exploit = 1 THEN cve END) AS exploit,
            GROUP_CONCAT(DISTINCT gravita) AS gravita, COUNT(DISTINCT macchina_uuid) AS macchine,
            MAX(COALESCE(patch, 0)) AS patch, GROUP_CONCAT(DISTINCT patch_uuid) AS patch_uuid
       FROM eset_vuln WHERE fonte = 'eset' GROUP BY oggetto, versione`,
  ).all() as Array<{ oggetto: string; versione: string; editore: string | null; cve: string | null; kev: number; exploit: number; gravita: string | null; macchine: number; patch: number; patch_uuid: string | null }>;
  const patchPer = db.prepare("SELECT porta_a, riavvio FROM eset_patch WHERE uuid = ? LIMIT 1");
  const apertaDal = db.prepare("SELECT MIN(comparsa_il) AS dal FROM eset_storico_vuln WHERE oggetto = ? AND versione = ? AND sparita_il IS NULL");
  return righe
    .map((r): GruppoVuln => {
      // Le patch della vulnerabilità: la prima che ESET conosce dice a che versione porta e se vuole il riavvio.
      // `patch_uuid` è un elenco JSON per riga: GROUP_CONCAT li unisce con la virgola, quindi «[…],[…]».
      const uuids = json<string[][]>(r.patch_uuid ? `[${r.patch_uuid}]` : null, []).flat();
      const p = uuids.map((u) => patchPer.get(u) as { porta_a: string | null; riavvio: number | null } | undefined).find(Boolean);
      const gravita = (r.gravita ?? "").split(",").filter(Boolean).sort((a, b) => ORDINE_LIVELLO[livello(a)] - ORDINE_LIVELLO[livello(b)])[0] ?? null;
      return {
        oggetto: r.oggetto, versione: r.versione, editore: r.editore, cve: (r.cve ?? "").split(",").filter(Boolean).sort(),
        kev: r.kev, exploit: r.exploit, gravita, macchine: r.macchine, patch: r.patch === 1 || !!p,
        porta_a: p?.porta_a ?? null, riavvio: p ? (p.riavvio == null ? null : p.riavvio === 1) : null,
        aperta_dal: (apertaDal.get(r.oggetto, r.versione) as { dal: string | null }).dal,
      };
    })
    .sort((a, b) => b.macchine - a.macchine || b.kev - a.kev || b.cve.length - a.cve.length || a.oggetto.localeCompare(b.oggetto));
}

export interface DettaglioVuln {
  cve: string;
  gravita: string | null;
  cvss: number | null;
  rischio: number | null;
  kev: boolean;
  exploit: boolean;
  patch: boolean;
  macchine: Array<{ nome: string; host_id: number | null; prima_vista: string | null }>;
}

/** Il dettaglio di un programma: CVE per CVE, con le macchine che la hanno. */
export function dettaglioVulnProgramma(db: Database.Database, oggetto: string, versione: string): DettaglioVuln[] {
  prepara(db);
  const righe = db.prepare(
    `SELECT v.cve, v.gravita, v.cvss, v.rischio, v.kev, v.exploit, v.patch, v.prima_vista, m.nome, a.host_id
       FROM eset_vuln v LEFT JOIN eset_macchina m ON m.uuid = v.macchina_uuid
       LEFT JOIN eset_abbinamento a ON a.macchina_uuid = v.macchina_uuid
      WHERE v.fonte = 'eset' AND v.oggetto = ? AND v.versione = ? ORDER BY v.cve, m.nome`,
  ).all(oggetto, versione) as Array<{ cve: string; gravita: string | null; cvss: number | null; rischio: number | null; kev: number; exploit: number; patch: number | null; prima_vista: string | null; nome: string | null; host_id: number | null }>;
  const per = new Map<string, DettaglioVuln>();
  for (const r of righe) {
    const d = per.get(r.cve) ?? { cve: r.cve, gravita: r.gravita, cvss: r.cvss, rischio: r.rischio, kev: r.kev === 1, exploit: r.exploit === 1, patch: r.patch === 1, macchine: [] };
    d.macchine.push({ nome: r.nome ?? "—", host_id: r.host_id, prima_vista: r.prima_vista });
    per.set(r.cve, d);
  }
  return [...per.values()].sort((a, b) => ORDINE_LIVELLO[livello(a.gravita)] - ORDINE_LIVELLO[livello(b.gravita)] || (b.cvss ?? 0) - (a.cvss ?? 0));
}

// ─────────────────────────── patch ───────────────────────────

export interface GruppoPatch {
  /** Il programma: ESET non lo manda con la patch, si ricava dalle vulnerabilità che la patch chiude. */
  oggetto: string;
  /** L'editore, come lo manda ESET nella patch di un'applicazione. */
  editore: string | null;
  porta_a: string | null;
  categoria: string | null;
  gravita: string | null;
  cve: number;
  riavvio: boolean;
  uscita_il: string | null;
  macchine: string[];
}

export interface PatchEset {
  vpm: boolean | null;
  mancanti: GruppoPatch[];
  fallite: Array<{ macchina: string; host_id: number | null; oggetto: string; da_versione: string | null; a_versione: string | null; iniziata: string | null; esito: string | null }>;
}

export function patchEset(db: Database.Database): PatchEset {
  prepara(db);
  // La patch di un'applicazione porta solo l'editore (Link, `eset_patch.py`): il nome del programma sta nelle
  // vulnerabilità che la nominano in `patch_uuid`. Senza vulnerabilità collegate resta l'editore, detto come tale.
  const programma = new Map<string, string>();
  for (const v of db.prepare("SELECT oggetto, patch_uuid FROM eset_vuln WHERE fonte = 'eset' AND patch_uuid != '[]'").all() as Array<{ oggetto: string; patch_uuid: string }>) {
    for (const u of json<string[]>(v.patch_uuid, [])) if (v.oggetto && !programma.has(u)) programma.set(u, v.oggetto);
  }
  const righe = db.prepare(
    `SELECT p.uuid, p.ambito, p.oggetto, p.porta_a, p.categoria, p.gravita, p.cve, p.riavvio, p.uscita_il, COALESCE(m.nome, p.macchina_uuid) AS macchina
       FROM eset_patch p LEFT JOIN eset_macchina m ON m.uuid = p.macchina_uuid`,
  ).all() as Array<{ uuid: string; ambito: string | null; oggetto: string; porta_a: string | null; categoria: string | null; gravita: string | null; cve: string; riavvio: number | null; uscita_il: string | null; macchina: string }>;
  const per = new Map<string, GruppoPatch & { _cve: Set<string> }>();
  for (const r of righe) {
    const editore = r.ambito === "applicazione" ? r.oggetto || null : null;
    const nome = programma.get(r.uuid) ?? (editore ? `un programma di ${editore}` : r.oggetto.startsWith("sistema-") ? "Sistema operativo" : r.oggetto);
    const k = `${nome}\u0000${editore ?? ""}\u0000${r.porta_a ?? ""}`;
    const g = per.get(k) ?? { oggetto: nome, editore, porta_a: r.porta_a, categoria: r.categoria, gravita: r.gravita, cve: 0, riavvio: false, uscita_il: r.uscita_il, macchine: [], _cve: new Set<string>() };
    for (const c of json<string[]>(r.cve, [])) g._cve.add(c);
    if (r.riavvio === 1) g.riavvio = true;
    if (ORDINE_LIVELLO[livello(r.gravita)] < ORDINE_LIVELLO[livello(g.gravita)]) g.gravita = r.gravita;
    if (!g.macchine.includes(r.macchina)) g.macchine.push(r.macchina);
    per.set(k, g);
  }
  const mancanti = [...per.values()]
    .map(({ _cve, ...g }) => ({ ...g, cve: _cve.size, macchine: g.macchine.sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => Number(b.categoria === "PATCH_CATEGORY_SECURITY_UPDATE") - Number(a.categoria === "PATCH_CATEGORY_SECURITY_UPDATE")
      || b.macchine.length - a.macchine.length || a.oggetto.localeCompare(b.oggetto));
  const fallite = db.prepare(
    `SELECT COALESCE(m.nome, f.macchina_uuid) AS macchina, a.host_id, f.oggetto, f.da_versione, f.a_versione, f.iniziata, f.esito
       FROM eset_patch_fallita f LEFT JOIN eset_macchina m ON m.uuid = f.macchina_uuid
       LEFT JOIN eset_abbinamento a ON a.macchina_uuid = f.macchina_uuid ORDER BY COALESCE(f.iniziata, '') DESC`,
  ).all() as PatchEset["fallite"];
  return { vpm: vpmAttivo(db), mancanti, fallite };
}

// ─────────────────────────── macchine ───────────────────────────

export interface MacchinaEset {
  uuid: string;
  nome: string;
  hostname: string | null;
  ip_locale: string | null;
  sistema: string | null;
  tipo: string | null;
  produttore: string | null;
  modello: string | null;
  console: string | null;
  protezione: string | null;
  stato_eset: string | null;
  problemi: number | null;
  isolata: boolean;
  ferma: boolean;
  ultimo_contatto: string | null;
  /** Ferma, o non si sente da più di `GIORNI_MUTA` giorni. */
  muta: boolean;
  host_id: number | null;
  host_nome: string | null;
  vuln: number;
  vuln_alte: number;
  patch: number;
  incidenti_aperti: number;
  ultima_scansione: string | null;
  componenti: Array<{ nome: string; versione: string }>;
}

export interface MacchineEset {
  macchine: MacchinaEset[];
  /** Host che IPAM vede in rete, di un tipo su cui ci si aspetta l'agente, senza macchina ESET agganciata. */
  hostSenzaEset: Array<{ id: number; ip: string; nome: string | null; classificazione: string | null; stato: string | null }>;
}

function sqlHostSenzaEset(colonne: string): string {
  return `SELECT ${colonne} FROM hosts h
     WHERE h.classification IN (${CLASSI_CON_AGENTE.map((c) => `'${c}'`).join(",")})
       AND NOT EXISTS (SELECT 1 FROM eset_abbinamento a WHERE a.host_id = h.id)`;
}

function haTabellaHosts(db: Database.Database): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hosts'").get();
}

function contaHostSenzaEset(db: Database.Database): number {
  return haTabellaHosts(db) ? n(db, sqlHostSenzaEset("COUNT(*) AS n")) : 0;
}

export function macchineEset(db: Database.Database, ora: Date): MacchineEset {
  const soglia = new Date(ora.getTime() - GIORNI_MUTA * GIORNI).toISOString();
  prepara(db);
  const righe = db.prepare(
    `SELECT m.uuid, m.nome, m.hostname, m.ip_locale, m.sistema, m.tipo, m.produttore, m.modello, m.console, m.protezione,
            m.stato_eset, m.problemi, COALESCE(m.isolata, 0) AS isolata, COALESCE(m.ferma, 0) AS ferma, m.ultimo_contatto, m.componenti,
            a.host_id, ${haTabellaHosts(db) ? "COALESCE(NULLIF(h.custom_name, ''), NULLIF(h.hostname, ''), h.ip)" : "NULL"} AS host_nome,
            (SELECT COUNT(*) FROM eset_vuln v WHERE v.macchina_uuid = m.uuid AND v.fonte = 'eset') AS vuln,
            (SELECT COUNT(*) FROM eset_vuln v WHERE v.macchina_uuid = m.uuid AND v.fonte = 'eset' AND v.gravita IN ${ALTE_SQL}) AS vuln_alte,
            (SELECT COUNT(*) FROM eset_patch p WHERE p.macchina_uuid = m.uuid) AS patch,
            (SELECT COUNT(*) FROM eset_incidente_macchina im JOIN eset_incidente i ON i.uuid = im.incidente_uuid
              WHERE im.macchina_uuid = m.uuid AND i.stato IN (${APERTI_SQL})) AS incidenti_aperti,
            (SELECT COALESCE(s.finita, s.iniziata) FROM eset_scansione s WHERE s.macchina_uuid = m.uuid) AS ultima_scansione
       FROM eset_macchina m LEFT JOIN eset_abbinamento a ON a.macchina_uuid = m.uuid
       ${haTabellaHosts(db) ? "LEFT JOIN hosts h ON h.id = a.host_id" : ""}
      ORDER BY m.nome COLLATE NOCASE`,
  ).all() as Array<Omit<MacchinaEset, "isolata" | "ferma" | "componenti" | "muta"> & { isolata: number; ferma: number; componenti: string }>;
  return {
    macchine: righe.map((r) => ({
      ...r, isolata: r.isolata === 1, ferma: r.ferma === 1, componenti: json(r.componenti, []),
      muta: r.ferma === 1 || (r.ultimo_contatto != null && r.ultimo_contatto < soglia),
    })),
    hostSenzaEset: haTabellaHosts(db)
      ? (db.prepare(sqlHostSenzaEset("h.id, h.ip, COALESCE(NULLIF(h.custom_name, ''), NULLIF(h.hostname, '')) AS nome, h.classification AS classificazione, h.status AS stato") + " ORDER BY h.ip LIMIT 1000").all() as MacchineEset["hostSenzaEset"])
      : [],
  };
}
