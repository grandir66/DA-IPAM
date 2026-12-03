/**
 * I dati ESET delle postazioni del cliente, letti da DA-Link (17/11/2026).
 *
 * Riccardo, 16/11/2026: «anche la pagina dei findings deve arricchirsi con i dati ricevuti da
 * ESET, come l'archivio dei software delle postazioni». DA-IPAM non ha credenziali ESET: li
 * raccoglie DA-Link per tutti i clienti e ogni appliance legge i SUOI con la chiave del suo
 * oggetto, la stessa del segnale (`/etc/dalink/oggetto.env`). Il cliente lo decide DA-Link dalla
 * chiave; qui si controlla una seconda volta che la risposta porti il codice dell'istanza, e una
 * risposta di un altro cliente non si scrive (zona rossa: i dati di A non arrivano a B).
 *
 * È una COPIA: a ogni giro si sostituisce intera, in una transazione. Un giro fallito, o una
 * risposta vuota dopo un giro che aveva visto macchine, lascia la copia di prima (una lettura
 * fallita che svuota la copia sarebbe una cancellazione differita). Restano fra un giro e l'altro
 * solo gli agganci agli host (`eset_abbinamento`), che sono decisioni e non dati di ESET.
 *
 * Nasce spento, cliente per cliente: `eset.da_dalink` in `tenant_settings`.
 * Piano: DA-Link `docs/superpowers/plans/2026-11-16-eset-verso-da-ipam.md`, Task 2.
 */
import type Database from "better-sqlite3";
import { aggiornaStoricoEset } from "./eset-storico";

export const CHIAVE_ESET_DALINK = "eset.da_dalink";
/** La versione che si chiede a DA-Link (02/12/2026: la 2 porta il pannello ESET). Si accetta anche la 1. */
export const VERSIONE_CONTRATTO = 2;
export const VERSIONI_ACCETTATE = [1, 2] as const;
export const PERCORSO_ESET = "/api/v1/eset/appliance?versione=2";
/** Domarc pesa 6 MB (misurato il 17/11/2026): 96 MB reggono un cliente quindici volte più grande. */
export const MAX_RISPOSTA_ESET = 96 * 1024 * 1024;
export const CONSOLE_ESET = ["edr", "mdr"] as const;
export const FONTI_VULN_ESET = ["eset", "software"] as const;
export type FonteVulnEset = (typeof FONTI_VULN_ESET)[number];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS eset_macchina (
  uuid TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  hostname TEXT,
  mac TEXT NOT NULL DEFAULT '[]',
  seriale TEXT,
  ip_locale TEXT,
  sistema TEXT,
  console TEXT,
  protezione TEXT,
  ultimo_contatto TEXT,
  letto_il TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS eset_vuln (
  macchina_uuid TEXT NOT NULL,
  cve TEXT NOT NULL,
  fonte TEXT NOT NULL,
  oggetto TEXT NOT NULL DEFAULT '',
  versione TEXT NOT NULL DEFAULT '',
  gravita TEXT,
  patch INTEGER,
  kev INTEGER NOT NULL DEFAULT 0,
  exploit INTEGER NOT NULL DEFAULT 0,
  cvss REAL
);
CREATE INDEX IF NOT EXISTS idx_eset_vuln_macchina ON eset_vuln(macchina_uuid);
CREATE INDEX IF NOT EXISTS idx_eset_vuln_cve ON eset_vuln(cve);
CREATE TABLE IF NOT EXISTS eset_software (
  macchina_uuid TEXT NOT NULL,
  nome TEXT NOT NULL,
  editore TEXT NOT NULL DEFAULT '',
  versione TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_eset_software_macchina ON eset_software(macchina_uuid);
CREATE INDEX IF NOT EXISTS idx_eset_software_nome ON eset_software(nome);
-- L'aggancio macchina ESET -> host: resta fra un giro e l'altro (Task 3).
CREATE TABLE IF NOT EXISTS eset_abbinamento (
  macchina_uuid TEXT PRIMARY KEY,
  host_id INTEGER,
  per TEXT NOT NULL,
  a_mano INTEGER NOT NULL DEFAULT 0,
  quando TEXT NOT NULL
);
-- Versione 2 del contratto (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E2): rifatte a
-- ogni giro come le altre tabelle della copia.
CREATE TABLE IF NOT EXISTS eset_patch (
  macchina_uuid TEXT NOT NULL,
  uuid TEXT NOT NULL,
  ambito TEXT,
  oggetto TEXT NOT NULL DEFAULT '',
  porta_a TEXT,
  categoria TEXT,
  gravita TEXT,
  cve TEXT NOT NULL DEFAULT '[]',
  uscita_il TEXT,
  riavvio INTEGER
);
CREATE INDEX IF NOT EXISTS idx_eset_patch_macchina ON eset_patch(macchina_uuid);
CREATE TABLE IF NOT EXISTS eset_patch_fallita (
  macchina_uuid TEXT NOT NULL,
  ambito TEXT,
  oggetto TEXT NOT NULL DEFAULT '',
  da_versione TEXT,
  a_versione TEXT,
  iniziata TEXT,
  esito TEXT
);
CREATE TABLE IF NOT EXISTS eset_scansione (
  macchina_uuid TEXT PRIMARY KEY,
  iniziata TEXT,
  finita TEXT,
  riuscita INTEGER,
  trovate INTEGER
);
CREATE TABLE IF NOT EXISTS eset_incidente (
  uuid TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  descrizione TEXT,
  gravita TEXT,
  stato TEXT,
  creato TEXT,
  aggiornato TEXT,
  rilevamenti INTEGER,
  versione TEXT,
  mitre TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS eset_incidente_macchina (
  incidente_uuid TEXT NOT NULL,
  macchina_uuid TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_eset_incidente_macchina ON eset_incidente_macchina(macchina_uuid);
CREATE TABLE IF NOT EXISTS eset_rilevamento (
  uuid TEXT PRIMARY KEY,
  macchina_uuid TEXT,
  nome TEXT NOT NULL DEFAULT '',
  categoria TEXT,
  gravita TEXT,
  tipo TEXT,
  oggetto TEXT,
  processo TEXT,
  utente TEXT,
  quando TEXT,
  risposta TEXT
);
CREATE INDEX IF NOT EXISTS idx_eset_rilevamento_quando ON eset_rilevamento(quando);
-- Fatti della copia che non sono di una macchina: versione ricevuta, Vulnerability & Patch Management.
CREATE TABLE IF NOT EXISTS eset_stato (
  chiave TEXT PRIMARY KEY,
  valore TEXT
);
CREATE TABLE IF NOT EXISTS eset_giro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iniziato TEXT NOT NULL,
  finito TEXT,
  esito TEXT NOT NULL,
  macchine INTEGER,
  vulnerabilita INTEGER,
  software INTEGER,
  dettaglio TEXT
);
`;

/** Colonne aggiunte dalla versione 2 alle tabelle che le appliance hanno già: additive, idempotenti. */
const COLONNE_V2: ReadonlyArray<[string, string, string]> = [
  ["eset_macchina", "tipo", "TEXT"],
  ["eset_macchina", "produttore", "TEXT"],
  ["eset_macchina", "modello", "TEXT"],
  ["eset_macchina", "stato_eset", "TEXT"],
  ["eset_macchina", "problemi", "INTEGER"],
  ["eset_macchina", "isolata", "INTEGER NOT NULL DEFAULT 0"],
  ["eset_macchina", "ferma", "INTEGER NOT NULL DEFAULT 0"],
  ["eset_macchina", "componenti", "TEXT NOT NULL DEFAULT '[]'"],
  ["eset_vuln", "rischio", "INTEGER"],
  ["eset_vuln", "prima_vista", "TEXT"],
  ["eset_vuln", "ultima_vista", "TEXT"],
  ["eset_vuln", "patch_uuid", "TEXT NOT NULL DEFAULT '[]'"],
  ["eset_vuln", "editore", "TEXT"],
];

export function assicuraSchemaEset(db: Database.Database): void {
  db.exec(SCHEMA);
  for (const [tabella, colonna, tipo] of COLONNE_V2) {
    const ci = (db.prepare(`PRAGMA table_info(${tabella})`).all() as Array<{ name: string }>).some((c) => c.name === colonna);
    if (!ci) db.exec(`ALTER TABLE ${tabella} ADD COLUMN ${colonna} ${tipo}`);
  }
}

/** Per il catalogo dei moduli: acceso, quante macchine, ultimo giro riuscito e ultimo errore. Non scrive dati. */
export function statoModuloEset(db: Database.Database): { acceso: boolean; macchine: number; ultimoOk: string | null; ultimoErrore: string | null } {
  assicuraSchemaEset(db);
  const macchine = (db.prepare("SELECT COUNT(*) AS n FROM eset_macchina").get() as { n: number }).n;
  const ok = db.prepare("SELECT finito FROM eset_giro WHERE esito = 'ok' ORDER BY id DESC LIMIT 1").get() as { finito: string | null } | undefined;
  const ultimo = db.prepare("SELECT esito, dettaglio FROM eset_giro WHERE esito != 'in corso' ORDER BY id DESC LIMIT 1").get() as { esito: string; dettaglio: string | null } | undefined;
  return {
    acceso: esetDaDalinkAcceso(db),
    macchine,
    ultimoOk: ok?.finito ?? null,
    ultimoErrore: ultimo?.esito === "errore" ? (ultimo.dettaglio ?? "errore") : null,
  };
}

export function esetDaDalinkAcceso(db: Database.Database): boolean {
  const r = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(CHIAVE_ESET_DALINK) as { value: string } | undefined;
  return r?.value === "1";
}

export function impostaEsetDaDalink(db: Database.Database, acceso: boolean): void {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(CHIAVE_ESET_DALINK, acceso ? "1" : "0");
}

export interface VulnEset {
  cve: string;
  fonte: FonteVulnEset;
  oggetto: string;
  versione: string;
  gravita: string | null;
  patch: boolean | null;
  kev: boolean;
  exploit: boolean;
  cvss: number | null;
  /** Dalla versione 2. */
  rischio?: number | null;
  prima_vista?: string | null;
  ultima_vista?: string | null;
  patch_uuid?: string[];
  editore?: string | null;
}
export interface SoftwareEset { nome: string; editore: string; versione: string }
export interface PatchEset {
  uuid: string; ambito: string | null; oggetto: string; porta_a: string | null; categoria: string | null;
  gravita: string | null; cve: string[]; uscita_il: string | null; riavvio: boolean | null;
}
export interface PatchFallitaEset {
  ambito: string | null; oggetto: string; da_versione: string | null; a_versione: string | null; iniziata: string | null; esito: string | null;
}
export interface ScansioneEset { iniziata: string | null; finita: string | null; riuscita: boolean | null; trovate: number | null }
export interface IncidenteEset {
  uuid: string; nome: string; descrizione: string | null; gravita: string | null; stato: string | null; creato: string | null;
  aggiornato: string | null; rilevamenti: number | null; versione: string | null; mitre: string[]; macchine: string[];
}
export interface RilevamentoEset {
  uuid: string; macchina_uuid: string | null; nome: string; categoria: string | null; gravita: string | null; tipo: string | null;
  oggetto: string | null; processo: string | null; utente: string | null; quando: string | null; risposta: string | null;
}
export interface MacchinaEset {
  uuid: string;
  nome: string;
  hostname: string | null;
  mac: string[];
  seriale: string | null;
  ip_locale: string | null;
  sistema: string | null;
  console: string | null;
  protezione: string | null;
  ultimo_contatto: string | null;
  vulnerabilita: VulnEset[];
  software: SoftwareEset[];
  /** Dalla versione 2 (con la 1 restano ai valori vuoti). */
  tipo?: string | null;
  produttore?: string | null;
  modello?: string | null;
  stato_eset?: string | null;
  problemi?: number | null;
  isolata?: boolean;
  ferma?: boolean;
  componenti?: Array<{ nome: string; versione: string }>;
  patch?: PatchEset[];
  patch_fallite?: PatchFallitaEset[];
  scansione?: ScansioneEset | null;
}
export interface RispostaEset {
  codcli: string;
  macchine: MacchinaEset[];
  versione?: number;
  incidenti?: IncidenteEset[];
  rilevamenti?: RilevamentoEset[];
  /** Il cliente ha Vulnerability & Patch Management (almeno una scansione); null = non detto (versione 1). */
  vpm?: boolean | null;
}

const testo = (v: unknown, max = 500): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const elenco = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];
const intero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const siNo = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const testi = (v: unknown, max = 80, quanti = 200): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, quanti).map((x) => x.trim().slice(0, max)) : [];

/**
 * Legge la risposta di DA-Link al confine. Rifiuta (con il motivo) ciò che non è della versione
 * attesa o non è di questa istanza; il resto lo normalizza. Mai un'eccezione: è dato altrui.
 */
export function leggiRispostaEset(corpo: string, codcliAtteso: string): { ok: true; dati: RispostaEset } | { ok: false; motivo: string } {
  let v: unknown;
  try {
    v = JSON.parse(corpo);
  } catch {
    return { ok: false, motivo: "DA-Link ha mandato una risposta non leggibile" };
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, motivo: "DA-Link ha mandato una risposta di forma inattesa" };
  const o = v as Record<string, unknown>;
  const versione = VERSIONI_ACCETTATE.find((x) => x === o.versione);
  if (versione === undefined) return { ok: false, motivo: `versione del contratto inattesa (${String(o.versione).slice(0, 20)})` };
  // Secondo controllo del cliente, a questa estremità: la risposta di un altro cliente non si scrive.
  if (typeof o.codcli !== "string" || o.codcli !== codcliAtteso) return { ok: false, motivo: "la risposta è di un altro cliente: non scritta" };
  if (!Array.isArray(o.macchine)) return { ok: false, motivo: "nella risposta manca l'elenco delle macchine" };

  const macchine: MacchinaEset[] = [];
  const viste = new Set<string>();
  for (const m of elenco(o.macchine)) {
    const uuid = testo(m.uuid, 64);
    if (!uuid || viste.has(uuid)) continue;
    viste.add(uuid);
    const vulnerabilita: VulnEset[] = [];
    for (const x of elenco(m.vulnerabilita)) {
      const cve = testo(x.cve, 40);
      const fonte = FONTI_VULN_ESET.find((f) => f === x.fonte);
      if (!cve || !fonte) continue;
      vulnerabilita.push({
        cve,
        fonte,
        oggetto: testo(x.oggetto, 300) ?? "",
        versione: testo(x.versione, 300) ?? "",
        gravita: testo(x.gravita, 40),
        patch: typeof x.patch === "boolean" ? x.patch : null,
        kev: x.kev === true,
        exploit: x.exploit_pubblico === true,
        cvss: typeof x.cvss === "number" && Number.isFinite(x.cvss) ? x.cvss : null,
        rischio: intero(x.rischio),
        prima_vista: testo(x.prima_vista, 40),
        ultima_vista: testo(x.ultima_vista, 40),
        patch_uuid: testi(x.patch_uuid, 64, 50),
        editore: testo(x.editore, 300),
      });
    }
    const software: SoftwareEset[] = [];
    for (const x of elenco(m.software)) {
      const nome = testo(x.nome, 300);
      if (nome) software.push({ nome, editore: testo(x.editore, 300) ?? "", versione: testo(x.versione, 120) ?? "" });
    }
    macchine.push({
      uuid,
      nome: testo(m.nome, 200) ?? uuid,
      hostname: testo(m.hostname, 255),
      mac: Array.isArray(m.mac) ? m.mac.filter((x): x is string => typeof x === "string").map((x) => x.trim().toLowerCase().replace(/-/g, ":")).filter((x) => /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(x)) : [],
      seriale: testo(m.seriale, 120),
      ip_locale: testo(m.ip_locale, 64),
      sistema: testo(m.sistema, 200),
      console: CONSOLE_ESET.find((c) => c === m.console) ?? null,
      protezione: testo(m.protezione, 40),
      ultimo_contatto: testo(m.ultimo_contatto, 40),
      vulnerabilita,
      software,
      tipo: testo(m.tipo, 80),
      produttore: testo(m.produttore, 200),
      modello: testo(m.modello, 200),
      stato_eset: testo(m.stato_eset, 80),
      problemi: intero(m.problemi),
      isolata: m.isolata === true,
      ferma: m.ferma === true,
      componenti: elenco(m.componenti).map((c) => ({ nome: testo(c.nome, 200) ?? "", versione: testo(c.versione, 80) ?? "" })).filter((c) => c.nome),
      patch: elenco(m.patch).flatMap((p): PatchEset[] => {
        const uuid = testo(p.uuid, 64);
        return uuid ? [{ uuid, ambito: testo(p.ambito, 40), oggetto: testo(p.oggetto, 300) ?? "", porta_a: testo(p.porta_a, 120),
          categoria: testo(p.categoria, 80), gravita: testo(p.gravita, 40), cve: testi(p.cve, 40, 200),
          uscita_il: testo(p.uscita_il, 20), riavvio: siNo(p.riavvio) }] : [];
      }),
      patch_fallite: elenco(m.patch_fallite).map((p) => ({ ambito: testo(p.ambito, 40), oggetto: testo(p.oggetto, 300) ?? "",
        da_versione: testo(p.da_versione, 120), a_versione: testo(p.a_versione, 120), iniziata: testo(p.iniziata, 40), esito: testo(p.esito, 80) })),
      scansione: m.scansione && typeof m.scansione === "object" && !Array.isArray(m.scansione)
        ? (() => { const sc = m.scansione as Record<string, unknown>;
          return { iniziata: testo(sc.iniziata, 40), finita: testo(sc.finita, 40), riuscita: siNo(sc.riuscita), trovate: intero(sc.trovate) }; })()
        : null,
    });
  }
  const incidenti: IncidenteEset[] = [];
  for (const x of elenco(o.incidenti)) {
    const uuid = testo(x.uuid, 64);
    if (!uuid) continue;
    incidenti.push({ uuid, nome: testo(x.nome, 500) ?? uuid, descrizione: testo(x.descrizione, 4000), gravita: testo(x.gravita, 60),
      stato: testo(x.stato, 60), creato: testo(x.creato, 40), aggiornato: testo(x.aggiornato, 40), rilevamenti: intero(x.rilevamenti),
      versione: testo(x.versione, 10), mitre: testi(x.mitre, 20, 50), macchine: testi(x.macchine, 64, 500).filter((u) => viste.has(u)) });
  }
  const rilevamenti: RilevamentoEset[] = [];
  for (const x of elenco(o.rilevamenti)) {
    const uuid = testo(x.uuid, 64);
    if (!uuid) continue;
    const macchina = testo(x.macchina_uuid, 64);
    rilevamenti.push({ uuid, macchina_uuid: macchina && viste.has(macchina) ? macchina : null, nome: testo(x.nome, 300) ?? "",
      categoria: testo(x.categoria, 80), gravita: testo(x.gravita, 40), tipo: testo(x.tipo, 120), oggetto: testo(x.oggetto, 500),
      processo: testo(x.processo, 500), utente: testo(x.utente, 200), quando: testo(x.quando, 40), risposta: testo(x.risposta, 300) });
  }
  return {
    ok: true,
    dati: { codcli: o.codcli, macchine, versione, incidenti, rilevamenti,
      vpm: versione >= 2 ? o.vulnerability_patch_management === true : null },
  };
}

export interface ContiEset { macchine: number; vulnerabilita: number; software: number }

/** Quante macchine aveva visto l'ultimo giro riuscito (0 se mai). */
export function ultimeMacchineEset(db: Database.Database): number {
  const r = db.prepare("SELECT macchine FROM eset_giro WHERE esito = 'ok' ORDER BY id DESC LIMIT 1").get() as { macchine: number | null } | undefined;
  return r?.macchine ?? 0;
}

/** Sostituisce la copia intera in una transazione. Gli agganci di macchine sparite si tolgono. */
export function scriviCopiaEset(db: Database.Database, dati: RispostaEset, ora: Date): ContiEset {
  const letto = ora.toISOString();
  const conti: ContiEset = { macchine: 0, vulnerabilita: 0, software: 0 };
  const b = (x: boolean | null | undefined): number | null => (x === null || x === undefined ? null : x ? 1 : 0);
  db.transaction(() => {
    db.exec(`DELETE FROM eset_vuln; DELETE FROM eset_software; DELETE FROM eset_macchina; DELETE FROM eset_patch;
      DELETE FROM eset_patch_fallita; DELETE FROM eset_scansione; DELETE FROM eset_incidente_macchina; DELETE FROM eset_incidente;
      DELETE FROM eset_rilevamento;`);
    const insM = db.prepare(`INSERT INTO eset_macchina (uuid, nome, hostname, mac, seriale, ip_locale, sistema, console, protezione, ultimo_contatto, letto_il,
      tipo, produttore, modello, stato_eset, problemi, isolata, ferma, componenti) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insV = db.prepare(`INSERT INTO eset_vuln (macchina_uuid, cve, fonte, oggetto, versione, gravita, patch, kev, exploit, cvss,
      rischio, prima_vista, ultima_vista, patch_uuid, editore) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insS = db.prepare("INSERT INTO eset_software (macchina_uuid, nome, editore, versione) VALUES (?,?,?,?)");
    const insP = db.prepare("INSERT INTO eset_patch (macchina_uuid, uuid, ambito, oggetto, porta_a, categoria, gravita, cve, uscita_il, riavvio) VALUES (?,?,?,?,?,?,?,?,?,?)");
    const insF = db.prepare("INSERT INTO eset_patch_fallita (macchina_uuid, ambito, oggetto, da_versione, a_versione, iniziata, esito) VALUES (?,?,?,?,?,?,?)");
    const insC = db.prepare("INSERT INTO eset_scansione (macchina_uuid, iniziata, finita, riuscita, trovate) VALUES (?,?,?,?,?)");
    for (const m of dati.macchine) {
      insM.run(m.uuid, m.nome, m.hostname, JSON.stringify(m.mac), m.seriale, m.ip_locale, m.sistema, m.console, m.protezione, m.ultimo_contatto, letto,
        m.tipo ?? null, m.produttore ?? null, m.modello ?? null, m.stato_eset ?? null, m.problemi ?? null, m.isolata ? 1 : 0, m.ferma ? 1 : 0,
        JSON.stringify(m.componenti ?? []));
      conti.macchine++;
      // Una macchina ferma (non si sente da più di 30 giorni) conta nel pannello ma non porta rilievi: in Findings,
      // Software e negli agganci resta fuori come con la versione 1, che non la mandava.
      if (m.ferma) continue;
      for (const v of m.vulnerabilita) {
        insV.run(m.uuid, v.cve, v.fonte, v.oggetto, v.versione, v.gravita, b(v.patch), v.kev ? 1 : 0, v.exploit ? 1 : 0, v.cvss,
          v.rischio ?? null, v.prima_vista ?? null, v.ultima_vista ?? null, JSON.stringify(v.patch_uuid ?? []), v.editore ?? null);
        conti.vulnerabilita++;
      }
      for (const s of m.software) {
        insS.run(m.uuid, s.nome, s.editore, s.versione);
        conti.software++;
      }
      for (const p of m.patch ?? []) insP.run(m.uuid, p.uuid, p.ambito, p.oggetto, p.porta_a, p.categoria, p.gravita, JSON.stringify(p.cve), p.uscita_il, b(p.riavvio));
      for (const p of m.patch_fallite ?? []) insF.run(m.uuid, p.ambito, p.oggetto, p.da_versione, p.a_versione, p.iniziata, p.esito);
      if (m.scansione) insC.run(m.uuid, m.scansione.iniziata, m.scansione.finita, b(m.scansione.riuscita), m.scansione.trovate);
    }
    const insI = db.prepare("INSERT OR REPLACE INTO eset_incidente (uuid, nome, descrizione, gravita, stato, creato, aggiornato, rilevamenti, versione, mitre) VALUES (?,?,?,?,?,?,?,?,?,?)");
    const insIM = db.prepare("INSERT INTO eset_incidente_macchina (incidente_uuid, macchina_uuid) VALUES (?,?)");
    for (const i of dati.incidenti ?? []) {
      insI.run(i.uuid, i.nome, i.descrizione, i.gravita, i.stato, i.creato, i.aggiornato, i.rilevamenti, i.versione, JSON.stringify(i.mitre));
      for (const u of i.macchine) insIM.run(i.uuid, u);
    }
    const insR = db.prepare("INSERT OR REPLACE INTO eset_rilevamento (uuid, macchina_uuid, nome, categoria, gravita, tipo, oggetto, processo, utente, quando, risposta) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    for (const r of dati.rilevamenti ?? []) insR.run(r.uuid, r.macchina_uuid, r.nome, r.categoria, r.gravita, r.tipo, r.oggetto, r.processo, r.utente, r.quando, r.risposta);
    const insStato = db.prepare("INSERT INTO eset_stato (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore");
    insStato.run("versione", String(dati.versione ?? 1));
    insStato.run("vpm", dati.vpm === null || dati.vpm === undefined ? null : dati.vpm ? "1" : "0");
    db.exec("DELETE FROM eset_abbinamento WHERE macchina_uuid NOT IN (SELECT uuid FROM eset_macchina)");
  })();
  return conti;
}

export type EsitoGiroEset =
  | { esito: "spento" | "non_configurato"; dettaglio: string }
  | { esito: "errore"; dettaglio: string }
  | ({ esito: "ok" } & ContiEset);

export interface DipendenzeGiroEset {
  /** Il database del cliente dell'istanza. */
  db: Database.Database;
  /** Il codice cliente dell'istanza per DA-Link (`DALINK_CODCLI`). */
  codcli: string;
  /** Chiede a DA-Link: stato HTTP e corpo, oppure rifiuta per rete, certificato o tempo. */
  chiedi: () => Promise<{ status: number; body: string }>;
  ora?: () => Date;
  /** Dopo una copia riuscita (Task 3: riaggancio agli host). Un suo guasto non annulla la copia. */
  dopo?: (db: Database.Database) => void;
}

/** Un giro: spento non chiama nessuno; ogni esito lascia una riga in `eset_giro`. */
export async function giroEset(d: DipendenzeGiroEset): Promise<EsitoGiroEset> {
  assicuraSchemaEset(d.db);
  if (!esetDaDalinkAcceso(d.db)) return { esito: "spento", dettaglio: "lettura dei dati ESET da DA-Link spenta per questo cliente" };
  const ora = d.ora ?? (() => new Date());
  const id = Number(d.db.prepare("INSERT INTO eset_giro (iniziato, esito) VALUES (?, 'in corso')").run(ora().toISOString()).lastInsertRowid);
  const fallito = (dettaglio: string): EsitoGiroEset => {
    d.db.prepare("UPDATE eset_giro SET finito = ?, esito = 'errore', dettaglio = ? WHERE id = ?").run(ora().toISOString(), dettaglio.slice(0, 300), id);
    return { esito: "errore", dettaglio };
  };
  let r: { status: number; body: string };
  try {
    r = await d.chiedi();
  } catch (e) {
    return fallito(`DA-Link non raggiunto (${e instanceof Error ? e.name : "errore"}): resta la copia di prima`);
  }
  if (r.status !== 200) return fallito(`DA-Link ha risposto ${r.status}: resta la copia di prima`);
  const letta = leggiRispostaEset(r.body, d.codcli);
  if (!letta.ok) return fallito(letta.motivo);
  if (letta.dati.macchine.length === 0 && ultimeMacchineEset(d.db) > 0) {
    return fallito("DA-Link ha dato zero macchine dopo un giro che ne aveva viste: rifiutato, resta la copia di prima");
  }
  let conti: ContiEset;
  try {
    conti = scriviCopiaEset(d.db, letta.dati, ora());
  } catch (e) {
    return fallito(`copia non scritta (${e instanceof Error ? e.name : "errore"}): resta quella di prima`);
  }
  try {
    d.dopo?.(d.db);
  } catch (e) {
    console.error("[eset] dopo la copia:", e instanceof Error ? e.message : "errore imprevisto");
  }
  // Lo storico del cliente (Task E3): dopo gli agganci, che servono al conto delle agganciate. Un suo guasto non
  // annulla la copia, ma si dice.
  try {
    aggiornaStoricoEset(d.db, ora());
  } catch (e) {
    console.error("[eset] storico non aggiornato:", e instanceof Error ? e.message : "errore imprevisto");
  }
  d.db.prepare("UPDATE eset_giro SET finito = ?, esito = 'ok', macchine = ?, vulnerabilita = ?, software = ? WHERE id = ?")
    .run(ora().toISOString(), conti.macchine, conti.vulnerabilita, conti.software, id);
  d.db.exec("DELETE FROM eset_giro WHERE id NOT IN (SELECT id FROM eset_giro ORDER BY id DESC LIMIT 200)");
  return { esito: "ok", ...conti };
}
