import type Database from "better-sqlite3";
import { FUSO_UTENTI, parseDbDate } from "@/lib/db-date";
import { fraseAvviso } from "../frasi-avvisi";
import { memoriaBreve } from "@/lib/memoria-breve";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";
import { corpoPerGiorno, leggiPerGiorno, perGiornoDc, type OccorrenzeGiorno } from "./log-occorrenze";
import { nelCliente, moduloAttivo, type ContestoCliente } from "../contesto";
import type { Gravita, RiquadroCliente, SchedaCliente, VoceAttenzione } from "../registro";

export interface TipoAvviso {
  gravita: Gravita;
  /** fraseAvviso(rule_description); descrizione vuota → «Avviso». */
  testo: string;
  /** Occorrenze del tipo nei 7 giorni (una per riga dove il conteggio non c'è: ESET, indexer spento). */
  avvisi: number;
  /** agent_name distinti; i vuoti non contano. */
  computer: number;
  /** last_seen_at più recente del tipo. */
  ultima: string;
}

export interface LogSicurezza {
  sottoControllo: number;
  totaleComputer: number;
  /** Sette giorni, dal più vecchio a oggi. `giorno` è YYYY-MM-DD in ora italiana. */
  perGiorno: Array<{ giorno: string; avvisi: number }>;
  /** Al più 30, i più gravi prima. */
  tipi: TipoAvviso[];
  /** Quanti tipi ci sono in tutto nei 7 giorni: `tipi` si ferma a 30 (06/12/2026: il riquadro diceva «30 tipi» con 34). */
  totaleTipi: number;
  /** Somma di perGiorno. */
  totaleSettimana: number;
}

const MASSIMO_TIPI = 30;
const MASSIMO_VOCI = 3;
const GIORNI = 7;
const PESO: Record<Gravita, number> = { grave: 0, attenzione: 1, nota: 2 };

interface RigaFinestra {
  id: number;
  category: string;
  agent_id: string | null;
  rule_id: string | null;
  first_seen_at: string;
  occurrence_count: number;
  rule_level: number;
  rule_description: string | null;
  agent_name: string | null;
  last_seen_at: string;
}

function pulito(v: string | null | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

function tabella(db: Database.Database, nome: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome);
}

function gravitaDi(livello: number): Gravita {
  if (livello >= 12) return "grave";
  if (livello >= 7) return "attenzione";
  return "nota";
}

function fraseDi(descrizione: string | null): string {
  const t = pulito(descrizione);
  return t ? fraseAvviso(t) : "Avviso";
}

/** Giorno di calendario italiano (YYYY-MM-DD), come in kpi-dashboard. */
function giornoItaliano(t: number): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO_UTENTI, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

function mezzanotteItaliana(giorno: string): number {
  const [y, m, d] = giorno.split("-").map(Number);
  const utc = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const ore = Number(new Intl.DateTimeFormat("en-GB", { timeZone: FUSO_UTENTI, hour: "2-digit", hourCycle: "h23" }).format(utc));
  return utc - ore * 3_600_000;
}

function giornoPiu(giorno: string, delta: number): string {
  const [y, m, d] = giorno.split("-").map(Number);
  const data = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + delta));
  const mese = String(data.getUTCMonth() + 1).padStart(2, "0");
  const giornoMese = String(data.getUTCDate()).padStart(2, "0");
  return `${data.getUTCFullYear()}-${mese}-${giornoMese}`;
}

function setteGiorni(ora: Date): string[] {
  const oggi = giornoItaliano(ora.getTime());
  const giorni: string[] = [];
  for (let i = GIORNI - 1; i >= 0; i--) giorni.push(giornoPiu(oggi, -i));
  return giorni;
}

function righeNellaFinestra(db: Database.Database, giorni: readonly string[]): RigaFinestra[] {
  if (!tabella(db, "wazuh_alert_event")) return [];
  const dal = new Date(mezzanotteItaliana(giorni[0] ?? "")).toISOString();
  return db.prepare(`
    SELECT id, category, agent_id, rule_id, first_seen_at, occurrence_count, rule_level, rule_description, agent_name, last_seen_at
    FROM wazuh_alert_event
    WHERE diagnostic = 0 AND last_seen_at >= ?
  `).all(dal) as RigaFinestra[];
}

/** Le occorrenze di una riga nei giorni della finestra; senza conteggio, una nel giorno dell'ultima volta. */
function quoteDi(riga: RigaFinestra, nelSet: ReadonlySet<string>, occ: OccorrenzeGiorno | null): Map<string, number> {
  const contate = occ?.get(riga.id);
  if (contate) return new Map([...contate].filter(([g, n]) => nelSet.has(g) && n > 0));
  const istante = parseDbDate(riga.last_seen_at).getTime();
  const giorno = Number.isNaN(istante) ? "" : giornoItaliano(istante);
  return nelSet.has(giorno) ? new Map([[giorno, 1]]) : new Map();
}

function perGiorno(giorni: readonly string[], righe: readonly RigaFinestra[], occ: OccorrenzeGiorno | null): LogSicurezza["perGiorno"] {
  const nelSet = new Set(giorni);
  const conti = new Map(giorni.map((g) => [g, 0]));
  for (const riga of righe) {
    for (const [g, n] of quoteDi(riga, nelSet, occ)) conti.set(g, (conti.get(g) ?? 0) + n);
  }
  return giorni.map((giorno) => ({ giorno, avvisi: conti.get(giorno) ?? 0 }));
}

function tipiDi(giorni: readonly string[], righe: readonly RigaFinestra[], occ: OccorrenzeGiorno | null): TipoAvviso[] {
  const nelSet = new Set(giorni);
  const gruppi = new Map<string, { livello: number; avvisi: number; computer: Set<string>; ultima: string; ultimaT: number }>();
  for (const riga of righe) {
    const quote = [...quoteDi(riga, nelSet, occ).values()].reduce((a, b) => a + b, 0);
    if (quote === 0) continue;
    const istante = parseDbDate(riga.last_seen_at).getTime();
    const testo = fraseDi(riga.rule_description);
    let gruppo = gruppi.get(testo);
    if (!gruppo) {
      gruppo = { livello: riga.rule_level, avvisi: 0, computer: new Set(), ultima: riga.last_seen_at, ultimaT: istante };
      gruppi.set(testo, gruppo);
    }
    gruppo.avvisi += quote;
    if (riga.rule_level > gruppo.livello) gruppo.livello = riga.rule_level;
    const computer = pulito(riga.agent_name);
    if (computer) gruppo.computer.add(computer);
    if (istante >= gruppo.ultimaT) {
      gruppo.ultima = riga.last_seen_at;
      gruppo.ultimaT = istante;
    }
  }
  return [...gruppi.entries()]
    .map(([testo, gruppo]) => ({
      gravita: gravitaDi(gruppo.livello),
      testo,
      avvisi: gruppo.avvisi,
      computer: gruppo.computer.size,
      ultima: gruppo.ultima,
    }))
    .sort((a, b) => PESO[a.gravita] - PESO[b.gravita] || b.avvisi - a.avvisi || a.testo.localeCompare(b.testo, "it"));
}

/**
 * Va chiamata dentro il contesto del cliente. Conta solo gli avvisi veri (diagnostic = 0) degli ultimi 7 giorni.
 * `occ`: le occorrenze per riga e giorno (`occorrenzeLog`); senza, ogni riga vale un avviso.
 */
export function logSicurezza(db: Database.Database, ora: Date, occ: OccorrenzeGiorno | null = null): LogSicurezza {
  const giorni = setteGiorni(ora);
  let sottoControllo = 0;
  let totaleComputer = 0;
  if (tabella(db, "wazuh_agent")) {
    const computer = db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS accesi FROM wazuh_agent").get() as { n: number; accesi: number | null };
    totaleComputer = computer.n;
    sottoControllo = computer.accesi ?? 0;
  }
  const righe = righeNellaFinestra(db, giorni);
  const barre = perGiorno(giorni, righe, occ);
  const tipi = tipiDi(giorni, righe, occ);
  return {
    sottoControllo,
    totaleComputer,
    perGiorno: barre,
    tipi: tipi.slice(0, MASSIMO_TIPI),
    totaleTipi: tipi.length,
    totaleSettimana: barre.reduce((n, g) => n + g.avvisi, 0),
  };
}

const ATTESA_INDEXER_MS = 5_000;
const DURATA_OCCORRENZE = 5 * 60_000;

/**
 * Le occorrenze per riga e giorno: `dc_evento` per i domain controller, l'indexer per gli agenti. Tenute 5 minuti
 * (riquadro, elenco «da guardare» e pagina le chiedono insieme). Indexer spento o lento: quelle righe restano senza
 * conteggio, e valgono un avviso, come prima.
 */
export function occorrenzeLog(c: ContestoCliente): Promise<OccorrenzeGiorno> {
  return memoriaBreve(`log-occorrenze:${c.tenantCode}`, DURATA_OCCORRENZE, async () => {
    const giorni = setteGiorni(c.ora);
    const dalle = new Date(mezzanotteItaliana(giorni[0] ?? "")).toISOString();
    const { righe, occ, corpo, cfg } = nelCliente(c, (db) => {
      const righe = righeNellaFinestra(db, giorni);
      return { righe, occ: perGiornoDc(db, righe, dalle), corpo: corpoPerGiorno(righe, dalle), cfg: getWazuhConfig() };
    });
    const client = corpo && righe.length > 0 && cfg.enabled && cfg.indexerUrl
      ? createWazuhIndexerClient({ url: cfg.indexerUrl, username: cfg.indexerUsername, password: cfg.indexerPassword, verifyTls: cfg.indexerVerifyTls })
      : null;
    if (corpo && client) {
      let scaduto: ReturnType<typeof setTimeout> | undefined;
      try {
        const risposta = await Promise.race([
          client.aggregaAlert(corpo),
          new Promise<never>((_, rifiuta) => { scaduto = setTimeout(() => rifiuta(new Error("attesa oltre 5 secondi")), ATTESA_INDEXER_MS); }),
        ]);
        for (const [id, g] of leggiPerGiorno(risposta)) occ.set(id, g);
      } catch (e) {
        console.warn(`[cliente] log di sicurezza, occorrenze dall'indexer non lette: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        clearTimeout(scaduto);
      }
    }
    return occ;
  });
}

function contestoRiquadro(tipi: number): string {
  const n = tipi === 1 ? "1 tipo" : `${tipi} tipi`;
  return `avvisi in 7 giorni · ${n}`;
}

/**
 * Il log già contato, tenuto 5 minuti (07/12/2026): riquadro ed elenco «da guardare» lo chiedevano tutti e due
 * a ogni apertura della Dashboard, 2 s l'uno sull'hub 533. La pagina del log continua a contarlo sul momento.
 */
export function logSicurezzaInMemoria(c: ContestoCliente): Promise<LogSicurezza> {
  return memoriaBreve(`log-sicurezza:${c.tenantCode}`, DURATA_OCCORRENZE, async () => {
    const occ = await occorrenzeLog(c);
    return nelCliente(c, (db) => logSicurezza(db, new Date(), occ));
  });
}

async function riquadroLog(c: ContestoCliente): Promise<RiquadroCliente> {
  const log = await logSicurezzaInMemoria(c);
  {
    const gravi = log.tipi.filter((t) => t.gravita === "grave").length;
    const attenzioni = log.tipi.filter((t) => t.gravita === "attenzione").length;
    return {
      numero: String(log.totaleSettimana),
      contesto: contestoRiquadro(log.totaleTipi),
      aperti: gravi + attenzioni,
      stato: gravi > 0 ? "grave" : attenzioni > 0 ? "attenzione" : "a_posto",
    };
  }
}

async function attenzioneLog(c: ContestoCliente): Promise<VoceAttenzione[]> {
  return (await logSicurezzaInMemoria(c)).tipi
    .filter((t) => t.gravita === "grave")
    .slice(0, MASSIMO_VOCI)
    .map((t) => ({
      gravita: "grave" as const,
      testo: `${t.testo} · ${contoTipo(t.avvisi, t.computer)}`,
      href: "/cliente/log-sicurezza",
      scheda: "Log di sicurezza",
    }));
}

/** «2 avvisi su 3 computer», «1 avviso», «1 avviso su 1 computer». Con zero computer non si dice «su». */
export function contoTipo(avvisi: number, computer: number): string {
  const quantiAvvisi = avvisi === 1 ? "1 avviso" : `${avvisi} avvisi`;
  if (computer <= 0) return quantiAvvisi;
  const quantiComputer = computer === 1 ? "1 computer" : `${computer} computer`;
  return `${quantiAvvisi} su ${quantiComputer}`;
}

export const schedaLogSicurezza: SchedaCliente = {
  id: "log-sicurezza",
  titolo: "Log di sicurezza",
  ordine: 50,
  icona: "FileText",
  attiva: (c) => moduloAttivo(c, "siem"),
  riquadro: riquadroLog,
  attenzione: attenzioneLog,
};
