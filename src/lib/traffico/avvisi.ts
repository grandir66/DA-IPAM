/**
 * Avvisi di rete di Suricata (09/12/2026), letti dal collector (`/v1/avvisi`, `/v1/firme`).
 *
 * Regole da non rompere:
 * - un avviso aperto da una sonda nota (IPAM stesso, o macchine messe a mano in `sonde.ts`) si scarta all'ingresso:
 *   nella prova dell'ufficio facevano da sole un terzo del rumore;
 * - lo stesso evento visto da due collector nella stessa finestra si prende al massimo, mai sommato; fra finestre
 *   diverse si somma. Si tiene per finestra e collector il valore visto (`traffico_avvisi_finestre`) e al totale
 *   si aggiunge solo l'aumento del massimo: ripetere una pagina non cambia niente;
 * - tre gruppi (Riccardo, 09/12): `avviso` o `informativa`, calcolato da `gruppoAvviso`; le regole spente
 *   non arrivano nemmeno dal collector.
 */
import { isIP } from "node:net";
import type Database from "better-sqlite3";
import { privato } from "./oggetti";

export const GIORNI_AVVISI = 90;
/** Le finestre per collector servono solo a non sommare lo stesso evento: bastano pochi giorni. */
const GIORNI_FINESTRE = 3;
export const STATI_AVVISO = ["nuovo", "visto", "falso_positivo", "chiuso"] as const;
export type StatoAvviso = (typeof STATI_AVVISO)[number];
export type GruppoAvviso = "avviso" | "informativa";

export interface AvvisoCollector {
  seq: number; inizio: string; durata_s?: number; sid: number; gid: number; rev?: number; gravita: number;
  client: string; server: string; proto: number; porta: number; verso: string; app_proto?: string; volte: number;
}
export interface FirmaCollector {
  seq: number; sid: number; gid?: number; rev: number; testo: string; categoria: string; gravita: number; fonte: string; accesa: boolean | number;
}

const DATA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const intero = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const testoPulito = (v: unknown, max: number, vuoto = false): v is string =>
  typeof v === "string" && v.length <= max && (vuoto || v.length > 0) && !/[\u0000-\u001f\u007f]/.test(v);

export function avvisoValido(r: AvvisoCollector): boolean {
  return (
    !!r && typeof r.inizio === "string" && DATA.test(r.inizio) &&
    intero(r.sid, 1, 2 ** 31) && intero(r.gid, 1, 2 ** 31) && intero(r.volte, 1, 1e9) && intero(r.gravita, 1, 4) &&
    typeof r.client === "string" && isIP(r.client) !== 0 && typeof r.server === "string" && isIP(r.server) !== 0 &&
    intero(r.proto, 0, 255) && intero(r.porta, 0, 65535) && (r.verso === "to_server" || r.verso === "to_client") &&
    (r.app_proto === undefined || testoPulito(r.app_proto, 32, true))
  );
}

export function firmaValida(r: FirmaCollector): boolean {
  return (
    !!r && intero(r.sid, 1, 2 ** 31) && intero(r.rev, 0, 1e6) && testoPulito(r.testo, 500) && testoPulito(r.categoria, 100, true) &&
    intero(r.gravita, 1, 4) && testoPulito(r.fonte, 64, true) && (typeof r.accesa === "boolean" || r.accesa === 0 || r.accesa === 1)
  );
}

/** Indirizzo «di casa»: privato (RFC 1918, CGNAT, link-local) o IPv6 ULA / link-local. */
export function indirizzoInterno(ip: string): boolean {
  if (privato(ip)) return true;
  if (isIP(ip) !== 6) return false;
  const p = ip.toLowerCase();
  return /^f[cd][0-9a-f]{2}:/.test(p) || /^fe[89ab][0-9a-f]:/.test(p);
}

const FAMIGLIE_INFORMATIVE = ["ET INFO", "ET DNS", "ET DYN_DNS", "ET FILE_SHARING", "ET HUNTING", "ET POLICY", "ET REMOTE_ACCESS", "ET GAMES", "ET CHAT", "ET P2P"];
const FAMIGLIE_REPUTAZIONE = ["ET DROP", "ET CINS", "ET TOR", "ET COMPROMISED", "ET 3CORESec"];
/** Sempre avviso, anche se la famiglia è «ET INFO»: password Basic in chiaro e NTLMv1 (igiene). */
const SEMPRE_AVVISO = new Set([2006380, 2067086]);

const comincia = (testo: string, famiglia: string): boolean => testo === famiglia || testo.startsWith(`${famiglia} `);

/** Schema a tre gruppi confermato il 09/12 (spec §«Regole e avvisi di serie»). Pura. */
export function gruppoAvviso(a: { sid?: number; gravita: number; testo?: string | null; clientInterno: boolean }): GruppoAvviso {
  if (a.sid !== undefined && SEMPRE_AVVISO.has(a.sid)) return "avviso";
  if (a.gravita >= 3) return "informativa";
  const testo = (a.testo ?? "").trim();
  if (!testo) return "avviso";
  if (FAMIGLIE_INFORMATIVE.some((f) => comincia(testo, f))) return "informativa";
  if (FAMIGLIE_REPUTAZIONE.some((f) => comincia(testo, f))) return a.clientInterno ? "avviso" : "informativa";
  return "avviso";
}

/** Tipologie della pagina (10/12, tavola approvata): dalla famiglia nel testo della firma, perché la classe di Suricata è troppo generica («misc-activity» copre metà degli avvisi veri). */
export const TIPOLOGIE = {
  scansioni: "Scansioni", attacchi: "Tentativi di attacco", malware: "Malware e phishing", fama: "Indirizzi di cattiva fama",
  policy: "Uso della rete", dns: "Nomi e DNS", info: "Informazioni", altro: "Altro",
} as const;
export type Tipologia = keyof typeof TIPOLOGIE;
const FAMIGLIE_TIPOLOGIA: [Tipologia, string[]][] = [
  ["scansioni", ["ET SCAN", "GPL SCAN"]],
  ["fama", FAMIGLIE_REPUTAZIONE],
  ["malware", ["ET MALWARE", "ET TROJAN", "ET CNC", "ET CURRENT_EVENTS", "ET PHISHING", "ET MOBILE_MALWARE", "ET COINMINER", "ET ADWARE_PUP", "ET EXPLOIT_KIT", "ET WORM", "SSLBL:"]],
  ["attacchi", ["ET EXPLOIT", "ET ATTACK_RESPONSE", "ET SHELLCODE", "ET WEB_SERVER", "ET WEB_SPECIFIC_APPS", "ET WEB_CLIENT", "ET DOS", "ET SQL", "ET NETBIOS", "GPL ATTACK_RESPONSE", "GPL WEB_SERVER", "GPL EXPLOIT", "GPL SHELLCODE", "GPL NETBIOS", "GPL SQL"]],
  ["policy", ["ET POLICY", "ET FILE_SHARING", "ET P2P", "ET GAMES", "ET CHAT", "ET REMOTE_ACCESS"]],
  ["dns", ["ET DNS", "ET DYN_DNS"]],
  ["info", ["ET INFO", "ET HUNTING", "ET USER_AGENTS"]],
];
/** Pura. Una firma senza testo o di famiglia sconosciuta è «altro». */
export function tipologiaAvviso(testo: string | null | undefined): Tipologia {
  const t = (testo ?? "").trim();
  for (const [tipo, famiglie] of FAMIGLIE_TIPOLOGIA) if (famiglie.some((f) => comincia(t, f))) return tipo;
  return "altro";
}

/** Scrive una pagina di avvisi. Scarta le righe non valide e quelle aperte da una sonda nota. */
export function registraAvvisi(d: Database.Database, collectorId: number, righe: AvvisoCollector[], sonde: Set<string> = new Set()): void {
  const leggi = d.prepare(`
    SELECT volte FROM traffico_avvisi_finestre
    WHERE inizio = ? AND sid = ? AND gid = ? AND client = ? AND server = ? AND proto = ? AND porta = ? AND collector_id = ?`);
  const altri = d.prepare(`
    SELECT COALESCE(MAX(volte), 0) AS m FROM traffico_avvisi_finestre
    WHERE inizio = ? AND sid = ? AND gid = ? AND client = ? AND server = ? AND proto = ? AND porta = ?`);
  const scrivi = d.prepare(`
    INSERT INTO traffico_avvisi_finestre (inizio, sid, gid, client, server, proto, porta, collector_id, volte) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(inizio, sid, gid, client, server, proto, porta, collector_id) DO UPDATE SET volte = excluded.volte`);
  const ins = d.prepare(`
    INSERT INTO traffico_avvisi (sid, gid, gravita, client, server, proto, porta, verso, app_proto, prima_vista, ultima_vista, volte)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(sid, gid, client, server, proto, porta) DO UPDATE SET
      gravita = excluded.gravita, verso = excluded.verso,
      app_proto = CASE WHEN excluded.app_proto <> '' THEN excluded.app_proto ELSE traffico_avvisi.app_proto END,
      prima_vista = MIN(traffico_avvisi.prima_vista, excluded.prima_vista),
      ultima_vista = MAX(traffico_avvisi.ultima_vista, excluded.ultima_vista),
      volte = traffico_avvisi.volte + excluded.volte`);
  const vista = d.prepare(`
    INSERT INTO traffico_avvisi_sonde (sid, gid, client, server, proto, porta, collector_id, ultima) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(sid, gid, client, server, proto, porta, collector_id) DO UPDATE SET ultima = MAX(ultima, excluded.ultima)`);
  d.transaction(() => {
    for (const r of righe) {
      if (!avvisoValido(r) || sonde.has(r.client)) continue;
      const chiave = [r.inizio, r.sid, r.gid, r.client, r.server, r.proto, r.porta] as const;
      const mio = (leggi.get(...chiave, collectorId) as { volte: number } | undefined)?.volte;
      const prima = (altri.get(...chiave) as { m: number }).m;
      const mioNuovo = Math.max(mio ?? 0, r.volte);
      scrivi.run(...chiave, collectorId, mioNuovo);
      vista.run(r.sid, r.gid, r.client, r.server, r.proto, r.porta, collectorId, r.inizio);
      // il totale cresce solo di quanto sale il massimo fra collector per questa finestra
      const aumento = Math.max(prima, mioNuovo) - prima;
      ins.run(r.sid, r.gid, r.gravita, r.client, r.server, r.proto, r.porta, r.verso, r.app_proto ?? "", r.inizio, r.inizio, aumento);
    }
  })();
}

/** Scrive una pagina di firme (testo e gravità, per mostrare l'avviso). */
export function registraFirme(d: Database.Database, righe: FirmaCollector[]): void {
  const ins = d.prepare(`
    INSERT INTO traffico_firme (sid, rev, testo, categoria, gravita, fonte, accesa, aggiornata) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(sid) DO UPDATE SET rev = excluded.rev, testo = excluded.testo, categoria = excluded.categoria,
      gravita = excluded.gravita, fonte = excluded.fonte, accesa = excluded.accesa, aggiornata = excluded.aggiornata`);
  for (const r of righe) {
    if (!firmaValida(r)) continue;
    ins.run(r.sid, r.rev, r.testo, r.categoria, r.gravita, r.fonte, r.accesa === true || r.accesa === 1 ? 1 : 0);
  }
}

export function sfoltisciAvvisi(d: Database.Database): void {
  d.prepare("DELETE FROM traffico_avvisi WHERE ultima_vista < datetime('now', ?)").run(`-${GIORNI_AVVISI} days`);
  d.prepare("DELETE FROM traffico_avvisi_finestre WHERE inizio < datetime('now', ?)").run(`-${GIORNI_FINESTRE} days`);
  d.prepare("DELETE FROM traffico_avvisi_sonde WHERE ultima < datetime('now', ?)").run(`-${GIORNI_AVVISI} days`);
}

export interface RigaAvviso {
  id: number; sid: number; gid: number; gravita: number; client: string; server: string; proto: number; porta: number; verso: string;
  app_proto: string; prima_vista: string; ultima_vista: string; volte: number; stato: StatoAvviso; testo: string | null; gruppo: GruppoAvviso;
  tipologia: Tipologia;
  /** Id dei collector che l'hanno visto. */
  sonde: number[];
}
export interface VoceRiquadro<C> { chiave: C; n: number }
/** I tre riquadri della pagina: contano gli avvisi di periodo, vista e ricerca, **prima** dei filtri dei riquadri stessi. */
export interface RiquadriAvvisi {
  tipologie: VoceRiquadro<Tipologia>[];
  /** I primi 5 indirizzi che aprono più avvisi; `altre` = quanti altri indirizzi, `altreN` = i loro avvisi. */
  origini: VoceRiquadro<string>[]; altre: number; altreN: number;
  /** Per collector; un avviso visto da due sonde conta per tutte e due. */
  sonde: (VoceRiquadro<number> & { nome: string })[];
}
export interface ElencoAvvisi { righe: RigaAvviso[]; totale: number; pagina: number; perPagina: number; giorni: number; ore: number | null; riquadri: RiquadriAvvisi }
/** Le tre viste della pagina «Avvisi di rete»: da guardare, informative, chiusi (stati `falso_positivo` e `chiuso`). */
export type VistaAvvisi = "da_guardare" | "informative" | "chiusi";
const APERTI = new Set<StatoAvviso>(["nuovo", "visto"]);
const inVista = (r: { gruppo: GruppoAvviso; stato: StatoAvviso }, v: VistaAvvisi): boolean =>
  v === "chiusi" ? !APERTI.has(r.stato) : APERTI.has(r.stato) && r.gruppo === (v === "da_guardare" ? "avviso" : "informativa");

const PER_PAGINA = 50;
export const ORE_AVVISI = [1, 6];
export interface PeriodoAvvisi { giorni: number; ore?: number }
/** Il periodo come lo vuole SQLite: le ore, se date, vincono sui giorni. `ultima_vista` è l'inizio della finestra di 5 minuti. */
function dalPeriodo(o: PeriodoAvvisi): { dal: string; giorni: number; ore: number | null } {
  const giorni = Math.max(1, Math.min(GIORNI_AVVISI, Math.trunc(o.giorni)));
  const ore = o.ore === undefined ? null : Math.max(1, Math.min(24, Math.trunc(o.ore)));
  return { dal: ore === null ? `-${giorni} days` : `-${ore} hours`, giorni, ore };
}
const perNumero = <C,>(m: Map<C, number>): VoceRiquadro<C>[] =>
  [...m.entries()].map(([chiave, n]) => ({ chiave, n })).sort((x, y) => y.n - x.n || (String(x.chiave) < String(y.chiave) ? -1 : 1));

/**
 * Gli avvisi del periodo (ultima vista), più recenti prima. Il gruppo si calcola qui, per questo il filtro per gruppo
 * si applica dopo la lettura: gli avvisi sono già uniti per chiave, e in 90 giorni restano pochi.
 */
export function elencoAvvisi(
  d: Database.Database,
  o: PeriodoAvvisi & { gruppo?: GruppoAvviso; vista?: VistaAvvisi; gravita?: number; cerca?: string; pagina?: number;
    tipologia?: Tipologia; origine?: string; sonda?: number },
): ElencoAvvisi {
  const { dal, giorni, ore } = dalPeriodo(o);
  const pagina = Math.max(1, Math.trunc(o.pagina ?? 1));
  const cerca = (o.cerca ?? "").trim().slice(0, 100);
  const dove = ["a.ultima_vista >= datetime('now', @dal)"];
  const par: Record<string, string | number> = { dal };
  if (o.gravita) { dove.push("a.gravita = @g"); par.g = o.gravita; }
  if (cerca) {
    dove.push("(a.client LIKE @c ESCAPE '\\' OR a.server LIKE @c ESCAPE '\\' OR f.testo LIKE @c ESCAPE '\\' OR CAST(a.sid AS TEXT) LIKE @c ESCAPE '\\')");
    par.c = `%${cerca.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
  }
  const tutte = d.prepare(`
    SELECT a.id, a.sid, a.gid, a.gravita, a.client, a.server, a.proto, a.porta, a.verso, a.app_proto, a.prima_vista, a.ultima_vista,
           a.volte, a.stato, f.testo AS testo
    FROM traffico_avvisi a LEFT JOIN traffico_firme f ON f.sid = a.sid
    WHERE ${dove.join(" AND ")} ORDER BY a.ultima_vista DESC, a.id DESC`).all(par) as Omit<RigaAvviso, "gruppo" | "tipologia" | "sonde">[];
  const viste = new Map<number, number[]>();
  for (const x of d.prepare(`
    SELECT a.id AS id, s.collector_id AS c FROM traffico_avvisi a
    JOIN traffico_avvisi_sonde s ON s.sid = a.sid AND s.gid = a.gid AND s.client = a.client AND s.server = a.server AND s.proto = a.proto AND s.porta = a.porta
    WHERE a.ultima_vista >= datetime('now', ?) ORDER BY s.collector_id`).all(dal) as { id: number; c: number }[]) {
    const l = viste.get(x.id); if (l) l.push(x.c); else viste.set(x.id, [x.c]);
  }
  const base: RigaAvviso[] = tutte
    .map((r) => ({
      ...r, gruppo: gruppoAvviso({ sid: r.sid, gravita: r.gravita, testo: r.testo, clientInterno: indirizzoInterno(r.client) }),
      tipologia: tipologiaAvviso(r.testo), sonde: viste.get(r.id) ?? [],
    }))
    .filter((r) => !o.gruppo || r.gruppo === o.gruppo)
    .filter((r) => !o.vista || inVista(r, o.vista));
  const perTipo = new Map<Tipologia, number>(), perOrigine = new Map<string, number>(), perSonda = new Map<number, number>();
  for (const r of base) {
    perTipo.set(r.tipologia, (perTipo.get(r.tipologia) ?? 0) + 1);
    perOrigine.set(r.client, (perOrigine.get(r.client) ?? 0) + 1);
    for (const c of r.sonde) perSonda.set(c, (perSonda.get(c) ?? 0) + 1);
  }
  const origini = perNumero(perOrigine);
  const nomiSonde = new Map((d.prepare("SELECT id, nome FROM traffico_collector").all() as { id: number; nome: string }[]).map((c) => [c.id, c.nome]));
  const riquadri: RiquadriAvvisi = {
    tipologie: perNumero(perTipo),
    origini: origini.slice(0, 5), altre: Math.max(0, origini.length - 5), altreN: origini.slice(5).reduce((t, x) => t + x.n, 0),
    sonde: perNumero(perSonda).map((x) => ({ ...x, nome: nomiSonde.get(x.chiave) ?? `Sonda ${x.chiave}` })),
  };
  const filtrate = base
    .filter((r) => !o.tipologia || r.tipologia === o.tipologia)
    .filter((r) => !o.origine || r.client === o.origine)
    .filter((r) => !o.sonda || r.sonde.includes(o.sonda));
  // Per vista: prima i più gravi (1 = alta), a parità i più recenti. Senza vista resta l'ordine per ultima vista.
  if (o.vista) filtrate.sort((x, y) => x.gravita - y.gravita || (x.ultima_vista < y.ultima_vista ? 1 : x.ultima_vista > y.ultima_vista ? -1 : y.id - x.id));
  return { righe: filtrate.slice((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA), totale: filtrate.length, pagina, perPagina: PER_PAGINA, giorni, ore, riquadri };
}

export function segnaAvviso(d: Database.Database, id: number, stato: "visto" | "falso_positivo" | "chiuso"): boolean {
  return d.prepare("UPDATE traffico_avvisi SET stato = ? WHERE id = ?").run(stato, id).changes > 0;
}

export interface RiepilogoAvvisi {
  /** Gruppo `avviso` in stato nuovo o visto. */
  da_guardare: number;
  /** Fra quelli da guardare, gravità 1. */
  gravita_alta: number;
  informative: number;
  chiusi: number;
  /** Percentuale di pacchetti persi sui collector con Suricata; null se nessuno ha dato i numeri. */
  persi_percentuale: number | null;
}

/** I numeri in cima alla pagina, per il periodo (non dipendono da ricerca e pagina). */
export function riepilogoAvvisi(d: Database.Database, periodo: number | PeriodoAvvisi): RiepilogoAvvisi {
  const { dal } = dalPeriodo(typeof periodo === "number" ? { giorni: periodo } : periodo);
  const righe = d.prepare(`
    SELECT a.sid, a.gravita, a.client, a.stato, f.testo AS testo
    FROM traffico_avvisi a LEFT JOIN traffico_firme f ON f.sid = a.sid
    WHERE a.ultima_vista >= datetime('now', ?)`).all(dal) as { sid: number; gravita: number; client: string; stato: StatoAvviso; testo: string | null }[];
  const r: RiepilogoAvvisi = { da_guardare: 0, gravita_alta: 0, informative: 0, chiusi: 0, persi_percentuale: null };
  for (const x of righe) {
    const gruppo = gruppoAvviso({ sid: x.sid, gravita: x.gravita, testo: x.testo, clientInterno: indirizzoInterno(x.client) });
    if (!APERTI.has(x.stato)) r.chiusi++;
    else if (gruppo === "informativa") r.informative++;
    else { r.da_guardare++; if (x.gravita === 1) r.gravita_alta++; }
  }
  const p = d.prepare(`SELECT COALESCE(SUM(suricata_persi), 0) AS persi, COALESCE(SUM(suricata_visti), 0) AS visti, COUNT(*) AS n
    FROM traffico_collector WHERE suricata IN ('attivo', 'fermo') AND suricata_visti IS NOT NULL`).get() as { persi: number; visti: number; n: number };
  if (p.n > 0 && p.visti > 0) r.persi_percentuale = Math.round((p.persi / p.visti) * 1000) / 10;
  return r;
}
