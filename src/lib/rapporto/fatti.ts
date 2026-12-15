/**
 * Rapporto settimanale (Riccardo, 14-15/12/2026): «un report sensato preso da tutti i moduli… dando peso ai problemi
 * presenti (porte, traffico, vulnerabilità, Active Directory)… deve aiutare e non generare ulteriori domande».
 *
 * Qui solo i FATTI, letti dal database del cliente, ognuno col suo peso deterministico e con l'azione da fare.
 * Nessuna IA (per ora): ogni frase del rapporto nasce da un fatto, e un fatto porta i nomi (macchine, account,
 * indirizzi), non solo il conteggio, perché chi legge sappia dove mettere le mani senza aprire altro.
 *
 * Ogni lettura è isolata: una tabella che manca (modulo mai acceso) dà «non disponibile», mai un errore del rapporto.
 * Il peso: 0-100. ≥70 ■ «prima di tutto», 40-69 ▲ «questa settimana», <40 ● «quando c'è tempo».
 */
import type Database from "better-sqlite3";
import { gruppoAvviso, indirizzoInterno, tipologiaAvviso, TIPOLOGIE, type Tipologia } from "@/lib/traffico/avvisi";
import { CHIAVE_SONDE, indirizziPropri, ipValido } from "@/lib/traffico/sonde";

import { EVENTI_ACCOUNT, type LetturaWazuh } from "./wazuh";

type Db = Database.Database;

export type Area = "vulnerabilita" | "accessi" | "ad" | "agenti" | "porte" | "traffico" | "inventario";

export const NOME_AREA: Record<Area, string> = {
  vulnerabilita: "Vulnerabilità",
  accessi: "Accessi e tentativi",
  ad: "Active Directory",
  agenti: "Protezione delle macchine (Wazuh, ESET)",
  porte: "Porte esposte",
  traffico: "Traffico",
  inventario: "Inventario",
};

export interface Fatto {
  id: string;
  area: Area;
  titolo: string;
  /** Il numero che si confronta con la settimana prima. */
  numero: number;
  peso: number;
  /** Cosa fare, una frase all'infinito. */
  azione: string;
  /** I primi nomi (al più 8): «SRV-01 · 12 CVE sfruttate». */
  righe: string[];
  /** Tutti i nomi (non solo i primi 8): servono al confronto con la settimana prima. */
  nomi?: string[];
  /** Pagina di IPAM dove si lavora. */
  pagina: string;
}

export interface Inventario {
  host: number;
  accesi: number;
  nuovi7: number;
  windows: number;
  linux: number;
  apparati: { tipo: string; n: number }[];
}

export interface Assenza {
  cosa: string;
  perche: string;
}

/** Ciò che il rapporto non conta perché è già noto (Riccardo, 15/12: «contiene falsi positivi già noti»). */
export interface Escluso {
  cosa: string;
  n: number;
  perche: string;
}

/** Una macchina con falle sfruttate, e i programmi da cui vengono. */
export interface MacchinaSfruttata { nome: string; kev: number; tot: number; programmi: string[] }
export interface ProgrammaSfruttato { nome: string; macchine: string[]; cve: number }
/** Avvisi di rete raccolti per origine: un'origine è una cosa da guardare, non le sue cento righe. */
export interface OrigineRete { ip: string; nome: string; interno: boolean; tipo: Tipologia; destinazioni: number; volte: number; firma: string; gravita: number; /** Probabile falso allarme, e perché: resta in tabella ma non dà l'allarme. */ dubbio: string }

/** I dati già raggruppati per causa, da cui il modello scrive grafici, tabelle e considerazioni. */
export interface Dettagli {
  macchine: MacchinaSfruttata[];
  programmi: ProgrammaSfruttato[];
  eset: { attive: number; mute: string[]; dismesse: string[] } | null;
  origini: OrigineRete[];
  accessi: LetturaWazuh | null;
  incidenti: { nome: string; grave: boolean; il: string }[];
}

export interface Fatti {
  dettagli: Dettagli;
  fatti: Fatto[];
  inventario: Inventario;
  assenti: Assenza[];
  esclusi: Escluso[];
}

/** Una lettura che non deve far cadere il rapporto: tabella o colonna mancante → null. */
function leggi<T>(db: Db, sql: string, ...p: unknown[]): T[] | null {
  try {
    return db.prepare(sql).all(...p) as T[];
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/no such (table|column)/.test(m)) return null;
    throw e;
  }
}
function uno(db: Db, sql: string, ...p: unknown[]): number | null {
  const r = leggi<{ n: number | null }>(db, sql, ...p);
  return r === null ? null : Number(r[0]?.n ?? 0);
}
/** Data salvata in qualunque forma (ISO con T/Z o SQLite) confrontabile. */
const JD = (col: string) => `julianday(replace(replace(${col},'T',' '),'Z',''))`;

const fmt = (n: number) => n.toLocaleString("it-IT");
/** Lo stesso nome una volta sola (un host con due indirizzi, una coppia con più firme). */
function unici<T>(xs: T[], chiave: (x: T) => string): T[] {
  const visti = new Set<string>();
  return xs.filter((x) => { const k = chiave(x).toLowerCase(); if (visti.has(k)) return false; visti.add(k); return true; });
}

/** Peso che cresce col volume ma non esplode: 10 → base, 100.000 → base+40. */
export function pesoVolume(n: number, base: number, tetto: number): number {
  if (n <= 0) return 0;
  return Math.min(tetto, Math.round(base + 10 * Math.log10(n)));
}

export const OS_FUORI_SUPPORTO = /(windows (server )?(2003|2008|2012)|windows (xp|vista|7)\b|server 2012)/i;
const PORTE_GESTIONE: Record<number, string> = {
  21: "FTP", 22: "SSH", 23: "Telnet", 161: "SNMP", 445: "SMB", 3389: "Desktop remoto",
  5985: "WinRM", 5986: "WinRM", 8291: "Winbox", 8728: "API MikroTik", 8729: "API MikroTik",
};
const PORTE_IN_CHIARO = new Set([21, 23]);

/** Un indirizzo vero di Internet (non interno, non locale della macchina, non un nome). */
export const daInternet = (ip: string) => /^\d+\.\d+\.\d+\.\d+$|^[23][0-9a-f]{3}:/i.test(ip) && !/^(127\.|0\.)/.test(ip) && !indirizzoInterno(ip);
/** Porte di programmi di assistenza remota: una firma di malware lì sopra è quasi sempre il programma stesso. */
const PORTE_ASSISTENZA: Record<number, string> = { 5938: "TeamViewer", 6568: "AnyDesk", 7070: "AnyDesk" };
/** Apparati che ascoltano la rete: nel loro traffico si vede ciò che hanno rilevato, non sono l'origine (Riccardo, 15/12). */
const APPARATO_DI_ASCOLTO = /\b(lecs|ndr)\b/i;

/** «7-Zip 24.08 (x64)» e «7-Zip» sono lo stesso programma. */
export function nomeProgramma(x: string): string {
  return x.replace(/\s*\([^)]*\)/g, "").replace(/\s+v?\d+(\.\d+)+.*$/, "").replace(/^Microsoft (?=Windows|\.NET|ASP)/, "").trim();
}

export function raccogliFatti(db: Db, adesso = new Date(), wazuh: LetturaWazuh | { errore: string } | null = null): Fatti {
  const dettagli: Dettagli = { macchine: [], programmi: [], eset: null, origini: [], accessi: null, incidenti: [] };
  const fatti: Fatto[] = [];
  const assenti: Assenza[] = [];
  const esclusi: Escluso[] = [];
  const ora = adesso.toISOString().replace("T", " ").slice(0, 19);
  const giorni = (n: number) => `julianday('${ora}') - ${n}`;

  // ── Inventario (non pesa: è il quadro) ──────────────────────────────────────────────────────────
  const hostRighe =
    leggi<{ os: string | null; last_seen: string | null; first_seen: string | null }>(
      db,
      `SELECT COALESCE(attr_os_name, os_info) os, last_seen, first_seen FROM hosts`,
    ) ??
    leggi<{ os: string | null; last_seen: string | null; first_seen: string | null }>(
      db,
      `SELECT os_info os, last_seen, first_seen FROM hosts`,
    ) ??
    [];
  const jAdesso = adesso.getTime();
  const eta = (s: string | null) => (s ? (jAdesso - new Date(s.replace(" ", "T") + (/[zZ+]/.test(s.slice(10)) ? "" : "Z")).getTime()) / 86_400_000 : Infinity);
  const inventario: Inventario = {
    host: hostRighe.length,
    accesi: hostRighe.filter((h) => eta(h.last_seen) <= 1).length,
    nuovi7: hostRighe.filter((h) => eta(h.first_seen) <= 7).length,
    windows: hostRighe.filter((h) => /windows/i.test(h.os ?? "")).length,
    linux: hostRighe.filter((h) => /linux|debian|ubuntu|centos|red hat|rocky|alma|suse/i.test(h.os ?? "")).length,
    apparati:
      leggi<{ tipo: string; n: number }>(
        db,
        `SELECT COALESCE(NULLIF(device_type,''),'altro') tipo, count(*) n FROM network_devices GROUP BY 1 ORDER BY n DESC`,
      ) ?? [],
  };

  // ── Sistemi fuori supporto, ancora accesi nell'ultima settimana ────────────────────────────────
  const vecchi =
    leggi<{ nome: string; os: string }>(
      db,
      `SELECT COALESCE(NULLIF(custom_name,''), NULLIF(hostname,''), ip) nome, COALESCE(attr_os_name, os_info) os
         FROM hosts WHERE ${JD("last_seen")} >= ${giorni(7)}`,
    ) ?? leggi<{ nome: string; os: string }>(db, `SELECT COALESCE(NULLIF(hostname,''), ip) nome, os_info os FROM hosts`);
  if (vecchi) {
    const f = unici(vecchi.filter((h) => OS_FUORI_SUPPORTO.test(h.os ?? "") && !(h.os ?? "").includes(" / ")), (h) => h.nome);
    fatti.push({
      id: "os_fuori_supporto",
      area: "vulnerabilita",
      titolo: `${fmt(f.length)} sistemi fuori supporto ancora accesi`,
      numero: f.length,
      peso: f.length > 0 ? Math.min(80, 60 + f.length) : 0,
      azione: "Pianificare la sostituzione o l'isolamento: nessuna patch li correggerà più.",
      righe: f.slice(0, 8).map((h) => `${h.nome} · ${h.os}`),
      pagina: "/hosts",
    });
  }

  // ── Falle del momento: esiti delle verifiche ───────────────────────────────────────────────────
  const verifiche = leggi<{ nome: string; esito: string; rimedio: string | null }>(
    db,
    `SELECT COALESCE(NULLIF(h.custom_name,''), NULLIF(h.hostname,''), h.ip) nome, v.esito, v.rimedio
       FROM falle_verifiche v JOIN hosts h ON h.id = v.host_id
      WHERE v.esito IN ('colpito','senza_correzione','da_riavviare')`,
  );
  if (verifiche) {
    fatti.push({
      id: "falle_colpite",
      area: "vulnerabilita",
      titolo: `${fmt(verifiche.length)} server colpiti da una falla del momento`,
      numero: verifiche.length,
      peso: verifiche.length > 0 ? 95 : 0,
      azione: "Applicare il rimedio indicato per ogni server (pagina Falle del momento); «da riavviare» vuol dire patch già installata.",
      righe: verifiche.slice(0, 8).map((v) => `${v.nome} · ${v.esito.replace("_", " ")}${v.rimedio ? ` — ${v.rimedio}` : ""}`),
      pagina: "/falle",
    });
  }

  // ── CVE sfruttate (CISA KEV o exploit pubblico) sulle macchine, da ESET ───────────────────────
  // Le macchine che ESET non sente da oltre 60 giorni sono quasi sempre dismesse: le loro falle non si contano.
  const vuln = leggi<{ uuid: string; nome: string; cve: string; kev: number; oggetto: string }>(
    db,
    `SELECT m.uuid, m.nome, v.cve, v.kev, COALESCE(v.oggetto,'') oggetto
       FROM eset_vuln v JOIN eset_macchina m ON m.uuid = v.macchina_uuid
      WHERE (v.kev = 1 OR v.exploit = 1) AND ${JD("m.ultimo_contatto")} >= ${giorni(60)}`,
  );
  if (vuln) {
    const perMacchina = new Map<string, { nome: string; kev: Set<string>; tot: Set<string>; prog: Map<string, Set<string>> }>();
    const perProg = new Map<string, { macchine: Set<string>; cve: Set<string> }>();
    for (const v of vuln) {
      const m = perMacchina.get(v.uuid) ?? { nome: v.nome, kev: new Set(), tot: new Set(), prog: new Map() };
      perMacchina.set(v.uuid, m);
      m.tot.add(v.cve);
      if (v.kev) m.kev.add(v.cve);
      const p = nomeProgramma(v.oggetto) || "altro";
      m.prog.set(p, (m.prog.get(p) ?? new Set()).add(v.cve));
      const pr = perProg.get(p) ?? { macchine: new Set(), cve: new Set() };
      perProg.set(p, pr);
      pr.macchine.add(v.nome);
      pr.cve.add(v.cve);
    }
    dettagli.macchine = [...perMacchina.values()]
      .map((m) => ({ nome: m.nome, kev: m.kev.size, tot: m.tot.size, programmi: [...m.prog].sort((x, y) => y[1].size - x[1].size).map(([n]) => n) }))
      .sort((x, y) => y.tot - x.tot || y.kev - x.kev);
    dettagli.programmi = [...perProg]
      .map(([nome, p]) => ({ nome, macchine: [...p.macchine], cve: p.cve.size }))
      .sort((x, y) => y.cve * y.macchine.length - x.cve * x.macchine.length);
    const cve = new Set(vuln.map((v) => v.cve)).size;
    const n = dettagli.macchine.length;
    fatti.push({
      id: "cve_sfruttate",
      area: "vulnerabilita",
      titolo: `${fmt(n)} macchine con vulnerabilità già sfruttate dagli attaccanti (${fmt(cve)} diverse)`,
      numero: n,
      peso: n > 0 ? Math.min(90, 60 + Math.round(5 * Math.log2(n + 1))) : 0,
      azione: "Aggiornare o togliere i programmi indicati, partendo dalle macchine in cima.",
      righe: dettagli.macchine.map((m) => `${m.nome} · ${m.tot} sfruttate (${m.kev} nel catalogo CISA) · ${m.programmi.slice(0, 4).join(", ")}`),
      nomi: dettagli.macchine.map((m) => m.nome),
      pagina: "/eset",
    });
  } else {
    assenti.push({ cosa: "Vulnerabilità sfruttate per macchina", perche: "ESET non è collegato" });
  }

  // ── Wazuh: vulnerabilità critiche aperte (quadro) ───────────────────────────────────────────────
  const wcrit = leggi<{ nome: string; n: number }>(
    db,
    `SELECT a.name nome, count(DISTINCT v.cve) n FROM wazuh_vuln v JOIN wazuh_agent a ON a.agent_id = v.agent_id
      WHERE upper(v.severity) = 'CRITICAL' AND COALESCE(v.status,'') NOT IN ('SOLVED','OBSOLETE')
      GROUP BY a.agent_id ORDER BY n DESC`,
  );
  if (wcrit) {
    const tot = wcrit.reduce((s, r) => s + r.n, 0);
    fatti.push({
      id: "wazuh_critiche",
      area: "vulnerabilita",
      titolo: `${fmt(tot)} vulnerabilità critiche aperte su ${fmt(wcrit.length)} macchine (Wazuh)`,
      numero: tot,
      peso: tot > 0 ? 35 : 0,
      azione: "Aggiornare le macchine in cima alla lista; il numero conta, ma pesano di più le «sfruttate».",
      righe: wcrit.slice(0, 8).map((r) => `${r.nome} · ${r.n} critiche`),
      pagina: "/vulnerabilities",
    });
  }

  // ── Accessi falliti e modifiche agli account: contati per data nell'indice di Wazuh (`wazuh.ts`) ──
  if (wazuh && !("errore" in wazuh)) {
    dettagli.accessi = wazuh;
    const esterni = wazuh.indirizzi.some(daInternet);
    fatti.push({
      id: "accessi_falliti",
      area: "accessi",
      titolo: `${fmt(wazuh.falliti)} accessi falliti in 7 giorni`,
      numero: wazuh.falliti,
      peso: wazuh.falliti === 0 ? 0 : esterni ? 75 : pesoVolume(wazuh.falliti, 20, 65),
      azione: "Correggere la password o il nome utente dove è salvato.",
      righe: wazuh.account.slice(0, 8).map((a) => `${a.account} · ${fmt(a.n)} tentativi · ${[...new Set(a.modi.map((m) => m.macchina))].slice(0, 4).join(", ")}`),
      nomi: wazuh.account.map((a) => a.account),
      pagina: "/protezione/tentativi",
    });
    // Le modifiche fatte da un computer (nome che finisce con $) o dal sistema sono automatismi di Windows.
    const umane = wazuh.modifiche.filter((m) => !m.chi.endsWith("$") && m.chi !== "-" && m.chi !== "SYSTEM");
    const auto = wazuh.modifiche.filter((m) => !umane.includes(m)).reduce((t, m) => t + m.n, 0);
    if (auto) esclusi.push({ cosa: "Modifiche agli account", n: auto, perche: "fatte da Windows stesso, non da una persona" });
    const tot = umane.reduce((t, m) => t + m.n, 0);
    fatti.push({
      id: "modifiche_account",
      area: "ad",
      titolo: `${fmt(tot)} modifiche ad account e gruppi in 7 giorni`,
      numero: tot,
      peso: tot > 0 ? 35 : 0,
      azione: "Confermare che le abbia fatte davvero la persona indicata.",
      righe: umane.slice(0, 12).map((m) => `${m.su === "-" ? "(nome non registrato)" : m.su} · ${EVENTI_ACCOUNT[m.evento] ?? m.evento} da ${m.chi}${m.n > 1 ? ` (${m.n} volte)` : ""}`),
      pagina: "/active-directory",
    });
  } else {
    assenti.push({ cosa: "Accessi falliti e modifiche agli account", perche: wazuh ? `Wazuh non ha risposto (${wazuh.errore.slice(0, 120)})` : "Wazuh non è collegato" });
  }

  // ── Active Directory ────────────────────────────────────────────────────────────────────────────
  const adUtenti = leggi<{ nome: string; last_logon_at: string | null; password_last_set_at: string | null; raw_data: string | null }>(
    db,
    `SELECT COALESCE(NULLIF(sam_account_name,''), display_name) nome, last_logon_at, password_last_set_at, raw_data
       FROM ad_users WHERE enabled = 1`,
  );
  if (adUtenti && adUtenti.length > 0) {
    const fermi = adUtenti.filter((u) => eta(u.last_logon_at) > 60).sort((a, b) => eta(b.last_logon_at) - eta(a.last_logon_at));
    const vecchiePw = adUtenti.filter((u) => eta(u.password_last_set_at) > 365);
    const admin = adUtenti.filter((u) => /CN=Domain Admins,|CN=Enterprise Admins,|CN=Administrators,/i.test(u.raw_data ?? ""));
    const giorniFa = (s: string | null) => (s ? `${Math.floor(eta(s))} giorni` : "mai");
    fatti.push({
      id: "ad_utenti_fermi",
      area: "ad",
      titolo: `${fmt(fermi.length)} account attivi non usati da oltre 60 giorni`,
      numero: fermi.length,
      peso: fermi.length > 0 ? Math.min(50, 30 + fermi.length) : 0,
      azione: "Disabilitare quelli di persone uscite o di servizi dismessi: sono porte aperte che nessuno guarda.",
      nomi: fermi.map((u) => u.nome),
      righe: fermi.slice(0, 8).map((u) => `${u.nome} · ultimo accesso ${u.last_logon_at ? `${giorniFa(u.last_logon_at)} fa` : "mai"}`),
      pagina: "/active-directory",
    });
    fatti.push({
      id: "ad_password_vecchie",
      area: "ad",
      titolo: `${fmt(vecchiePw.length)} account attivi con la password ferma da oltre un anno`,
      numero: vecchiePw.length,
      peso: vecchiePw.length > 0 ? Math.min(45, 25 + vecchiePw.length) : 0,
      azione: "Cambiare la password, a partire dagli account amministrativi e di servizio.",
      nomi: vecchiePw.map((u) => u.nome),
      righe: vecchiePw.slice(0, 8).map((u) => `${u.nome} · cambiata ${u.password_last_set_at ? `${giorniFa(u.password_last_set_at)} fa` : "mai"}`),
      pagina: "/active-directory",
    });
    fatti.push({
      id: "ad_amministratori",
      area: "ad",
      titolo: `${fmt(admin.length)} account con diritti di amministratore del dominio`,
      numero: admin.length,
      peso: admin.length > 5 ? Math.min(45, 20 + 2 * admin.length) : 0,
      azione: "Ridurli a chi ne ha bisogno; per il lavoro di tutti i giorni si usa un utente normale.",
      nomi: admin.map((u) => u.nome),
      righe: admin.map((u) => u.nome),
      pagina: "/active-directory",
    });
  } else {
    assenti.push({ cosa: "Account di Active Directory", perche: "l'integrazione AD non è configurata o non ha letto utenti" });
  }
  const adPc = leggi<{ nome: string; last_logon_at: string | null }>(
    db,
    `SELECT COALESCE(NULLIF(dns_host_name,''), sam_account_name) nome, last_logon_at FROM ad_computers WHERE enabled = 1`,
  );
  if (adPc && adPc.length > 0) {
    const fermi = adPc.filter((c) => eta(c.last_logon_at) > 60);
    fatti.push({
      id: "ad_computer_fermi",
      area: "ad",
      titolo: `${fmt(fermi.length)} computer nel dominio che non si collegano da oltre 60 giorni (su ${fmt(adPc.length)})`,
      numero: fermi.length,
      peso: fermi.length > 0 ? Math.min(35, 15 + Math.round(fermi.length / 10)) : 0,
      azione: "Disabilitare e poi togliere dal dominio quelli dismessi: l'elenco pulito rende visibili quelli nuovi.",
      nomi: fermi.map((c) => c.nome),
      righe: fermi.slice(0, 8).map((c) => c.nome),
      pagina: "/active-directory",
    });
  }

  // ── Agenti: Wazuh scollegati, ESET che non risponde ────────────────────────────────────────────
  const wAgenti = leggi<{ name: string; status: string; last_keep_alive: string | null }>(
    db,
    `SELECT name, status, last_keep_alive FROM wazuh_agent WHERE agent_id <> '000' AND status <> 'active' ORDER BY last_keep_alive DESC`,
  );
  if (wAgenti) {
    fatti.push({
      id: "wazuh_scollegati",
      area: "agenti",
      titolo: `${fmt(wAgenti.length)} macchine con l'agente Wazuh scollegato o mai collegato`,
      numero: wAgenti.length,
      peso: wAgenti.length > 0 ? Math.min(55, 30 + wAgenti.length) : 0,
      azione: "Per ognuna: se è dismessa, togliere l'agente dal manager; se è viva, riavviare il servizio Wazuh. Finché è scollegata non si vede cosa le succede.",
      nomi: wAgenti.map((a) => a.name),
      righe: wAgenti.slice(0, 8).map((a) => `${a.name} · ${a.status === "never_connected" ? "mai collegato" : `scollegato${a.last_keep_alive ? ` dal ${a.last_keep_alive.slice(0, 10)}` : ""}`}`),
      pagina: "/hosts",
    });
  }
  const eFerme = leggi<{ nome: string; ultimo_contatto: string | null }>(
    db,
    `SELECT nome, ultimo_contatto FROM eset_macchina WHERE ${JD("ultimo_contatto")} < ${giorni(7)} ORDER BY ultimo_contatto DESC`,
  );
  if (eFerme) {
    const tutte = uno(db, `SELECT count(*) n FROM eset_macchina`) ?? 0;
    // Un PC reinstallato lascia una voce vecchia col suo stesso nome: se quello nuovo parla, non è fermo.
    const vive = new Set((leggi<{ nome: string }>(db, `SELECT nome FROM eset_macchina WHERE ${JD("ultimo_contatto")} >= ${giorni(7)}`) ?? []).map((m) => m.nome.toLowerCase()));
    const ferme = unici(eFerme, (m) => m.nome).filter((m) => !vive.has(m.nome.toLowerCase()));
    const mute = ferme.filter((m) => eta(m.ultimo_contatto) <= 60);
    const dismesse = ferme.filter((m) => eta(m.ultimo_contatto) > 60);
    dettagli.eset = { attive: tutte - eFerme.length, mute: mute.map((m) => m.nome), dismesse: dismesse.map((m) => m.nome) };
    const riga = (m: { nome: string; ultimo_contatto: string | null }) => `${m.nome} · ultimo contatto ${m.ultimo_contatto?.slice(0, 10) ?? "mai"}`;
    fatti.push({
      id: "eset_mute",
      area: "agenti",
      titolo: `${fmt(mute.length)} PC con l'antivirus fermo da 7-60 giorni`,
      numero: mute.length,
      peso: mute.length > 0 ? Math.min(68, 45 + 2 * mute.length) : 0,
      azione: "Accendere il PC e verificare che l'agente ESET si colleghi.",
      righe: mute.map(riga),
      nomi: mute.map((m) => m.nome),
      pagina: "/eset",
    });
    fatti.push({
      id: "eset_dismesse",
      area: "agenti",
      titolo: `${fmt(dismesse.length)} macchine mute da oltre 60 giorni, probabilmente dismesse`,
      numero: dismesse.length,
      peso: dismesse.length > 0 ? 25 : 0,
      azione: "Toglierle dalla console ESET: occupano licenze e falsano i conti.",
      righe: dismesse.slice(0, 30).map(riga),
      nomi: dismesse.map((m) => m.nome),
      pagina: "/eset",
    });
    const fallite = leggi<{ nome: string; n: number }>(
      db,
      `SELECT m.nome, count(DISTINCT p.oggetto) n FROM eset_patch_fallita p JOIN eset_macchina m ON m.uuid = p.macchina_uuid
        WHERE ${JD("p.iniziata")} >= ${giorni(30)} GROUP BY m.uuid ORDER BY n DESC`,
    );
    if (fallite) {
      const tot = fallite.reduce((s, r) => s + r.n, 0);
      fatti.push({
        id: "eset_patch_fallite",
        area: "agenti",
        titolo: `${fmt(tot)} aggiornamenti falliti in 30 giorni su ${fmt(fallite.length)} macchine`,
        numero: tot,
        peso: tot > 0 ? Math.min(60, 35 + fallite.length) : 0,
        azione: "Sulle prime macchine dell'elenco l'aggiornamento automatico non passa: farlo a mano (spesso manca un riavvio o spazio su disco).",
        righe: fallite.slice(0, 8).map((r) => `${r.nome} · ${r.n} falliti`),
        pagina: "/eset",
      });
    }
    const incidenti = leggi<{ nome: string; gravita: string | null; stato: string | null; creato: string }>(
      db,
      `SELECT nome, gravita, stato, creato FROM eset_incidente WHERE ${JD("creato")} >= ${giorni(7)} ORDER BY creato DESC`,
    );
    if (incidenti) {
      const aperti = incidenti.filter((i) => !/closed|resolved|chius/i.test(i.stato ?? ""));
      dettagli.incidenti = aperti
        .map((i) => ({ nome: i.nome, grave: /high|alta|critic/i.test(i.gravita ?? ""), il: i.creato.slice(0, 10) }))
        .sort((x, y) => Number(y.grave) - Number(x.grave));
      const alti = dettagli.incidenti.filter((i) => i.grave).length;
      fatti.push({
        id: "eset_incidenti",
        area: "agenti",
        titolo: `${fmt(aperti.length)} incidenti ESET della settimana ancora aperti${alti ? `, ${alti} gravi` : ""}`,
        numero: aperti.length,
        peso: alti > 0 ? 75 : aperti.length > 0 ? 45 : 0,
        azione: "Aprirli nella console ESET e chiuderli con una decisione: falso allarme o intervento.",
        righe: dettagli.incidenti.map((i) => `${i.nome} · ${i.grave ? "grave" : "media gravità"} · ${i.il}`),
        pagina: "/eset",
      });
    }
  } else {
    assenti.push({ cosa: "Antivirus ESET", perche: "ESET non è collegato" });
  }

  // ── Porte di gestione e servizi nuovi ──────────────────────────────────────────────────────────
  const porte = leggi<{ nome: string; porta: number; primo_visto: string | null }>(
    db,
    `SELECT COALESCE(NULLIF(h.custom_name,''), NULLIF(h.hostname,''), h.ip) nome, s.porta, s.primo_visto
       FROM servizi_rete s JOIN hosts h ON h.id = s.host_id WHERE ${JD("s.ultimo_visto")} >= ${giorni(7)}`,
  );
  if (porte) {
    const gestione = porte.filter((p) => PORTE_GESTIONE[p.porta]);
    const inChiaro = gestione.filter((p) => PORTE_IN_CHIARO.has(p.porta));
    const perPorta = new Map<string, number>();
    for (const p of gestione) perPorta.set(PORTE_GESTIONE[p.porta], (perPorta.get(PORTE_GESTIONE[p.porta]) ?? 0) + 1);
    fatti.push({
      id: "porte_in_chiaro",
      area: "porte",
      titolo: `${fmt(inChiaro.length)} servizi Telnet o FTP (password in chiaro sulla rete)`,
      numero: inChiaro.length,
      peso: inChiaro.length > 0 ? Math.min(60, 45 + inChiaro.length) : 0,
      azione: "Spegnerli o sostituirli con SSH/SFTP: chiunque ascolti la rete legge le password.",
      nomi: [...new Set(inChiaro.map((p) => p.nome))],
      righe: inChiaro.slice(0, 8).map((p) => `${p.nome} · ${PORTE_GESTIONE[p.porta]} (${p.porta})`),
      pagina: "/esposizione",
    });
    fatti.push({
      id: "porte_gestione",
      area: "porte",
      titolo: `${fmt(gestione.length)} porte di gestione aperte nella rete`,
      numero: gestione.length,
      peso: gestione.length > 0 ? 20 : 0,
      azione: "Le porte di gestione vanno raggiunte solo dalla rete dei tecnici: chiuderle altrove sul firewall.",
      righe: [...perPorta].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} · ${n}`),
      pagina: "/esposizione",
    });
    const nuove = porte.filter((p) => eta(p.primo_visto) <= 7);
    fatti.push({
      id: "servizi_nuovi",
      area: "porte",
      titolo: `${fmt(nuove.length)} servizi comparsi questa settimana su ${fmt(new Set(nuove.map((p) => p.nome)).size)} macchine`,
      numero: nuove.length,
      peso: nuove.length > 0 ? Math.min(50, 25 + nuove.filter((p) => PORTE_GESTIONE[p.porta]).length * 3) : 0,
      azione: "Confermare che ognuno sia voluto (installazione nuova, apparato nuovo); quelli che nessuno riconosce vanno chiusi.",
      righe: [...new Set(nuove.map((p) => p.nome))].slice(0, 25).map((n) => `${n} · porte ${nuove.filter((p) => p.nome === n).map((p) => `${p.porta}${PORTE_GESTIONE[p.porta] ? ` ${PORTE_GESTIONE[p.porta]}` : ""}`).join(", ")}`),
      pagina: "/esposizione",
    });
  }

  // ── Traffico: avvisi della sonda (Suricata) ───────────────────────────────────────────────────
  const sonde = uno(db, `SELECT count(*) n FROM traffico_collector`);
  if (sonde && sonde > 0) {
    const grezzi = leggi<{ sid: number; client: string; server: string; porta: number; proto: number; volte: number; gravita: number; stato: string; testo: string | null }>(
      db,
      `SELECT a.sid, a.client, a.server, a.porta, a.proto, a.volte, a.gravita, a.stato, f.testo FROM traffico_avvisi a
         LEFT JOIN traffico_firme f ON f.sid = a.sid WHERE ${JD("a.ultima_vista")} >= ${giorni(7)} ORDER BY a.gravita, a.volte DESC`,
    ) ?? [];
    // Le sonde note (IPAM stesso e quelle scritte in Traffico) e, firma per firma, chi ha già un avviso segnato falso positivo.
    const sonde = new Set([
      ...indirizziPropri(),
      ...((leggi<{ value: string }>(db, `SELECT value FROM tenant_settings WHERE key = ?`, CHIAVE_SONDE) ?? [])[0]?.value ?? "").split(",").map((x) => x.trim()).filter(ipValido),
    ]);
    const falsi = new Set(grezzi.filter((a) => a.stato === "falso_positivo").map((a) => `${a.sid}|${a.client}`));
    const conto = { sonda: 0, falso: 0, chiuso: 0, info: 0 };
    const avvisi = grezzi.filter((a) => {
      if (sonde.has(a.client) || (sonde.has(a.server) && (a.porta === 0 || a.proto === 1))) return (conto.sonda++, false);
      if (a.stato === "falso_positivo" || falsi.has(`${a.sid}|${a.client}`)) return (conto.falso++, false);
      if (a.stato === "chiuso") return (conto.chiuso++, false);
      if (gruppoAvviso({ sid: a.sid, gravita: a.gravita, testo: a.testo, clientInterno: indirizzoInterno(a.client) }) !== "avviso") return (conto.info++, false);
      return true;
    });
    if (conto.sonda) esclusi.push({ cosa: "Avvisi di rete", n: conto.sonda, perche: "traffico delle sonde note (IPAM e quelle scritte in Traffico)" });
    if (conto.falso) esclusi.push({ cosa: "Avvisi di rete", n: conto.falso, perche: "segnati falso positivo, o stessa firma dallo stesso indirizzo di uno segnato" });
    if (conto.chiuso) esclusi.push({ cosa: "Avvisi di rete", n: conto.chiuso, perche: "già chiusi" });
    if (conto.info) esclusi.push({ cosa: "Avvisi di rete", n: conto.info, perche: "informativi (stessa regola della pagina Avvisi di rete)" });
    const nomiIp = new Map((leggi<{ ip: string; n: string | null }>(db, `SELECT ip, COALESCE(NULLIF(custom_name,''), NULLIF(hostname,'')) n FROM hosts`) ?? []).map((h) => [h.ip, h.n ?? ""]));
    const perOrigine = new Map<string, OrigineRete & { dest: Set<string> }>();
    let contorno = 0, ascolto = 0;
    for (const a of avvisi) {
      if (APPARATO_DI_ASCOLTO.test(nomiIp.get(a.client) ?? "")) { ascolto++; continue; }
      const tipo = tipologiaAvviso(a.testo);
      const interno = indirizzoInterno(a.client);
      // Nomi DNS, programmi e indirizzi di cattiva fama che bussano da fuori: contorno, non cose da guardare.
      if (tipo === "dns" || tipo === "info" || tipo === "policy" || (tipo === "fama" && !interno)) { contorno++; continue; }
      const programma = tipo === "malware" ? PORTE_ASSISTENZA[a.porta] : undefined;
      const k = `${a.client}|${tipo}|${programma ?? ""}`;
      const o = perOrigine.get(k) ?? { ip: a.client, nome: nomiIp.get(a.client) ?? "", interno, tipo, destinazioni: 0, volte: 0, firma: a.testo ?? "", gravita: 9, dubbio: programma ? `porta ${a.porta}, usata da ${programma}` : "", dest: new Set<string>() };
      perOrigine.set(k, o);
      o.dest.add(a.server);
      o.volte += a.volte;
      if (a.gravita < o.gravita) { o.gravita = a.gravita; o.firma = a.testo ?? o.firma; }
    }
    const peggio: Partial<Record<Tipologia, number>> = { malware: 0, attacchi: 1, fama: 2, scansioni: 3 };
    // Una macchina nostra che apre SSH di continuo verso una o due macchine non sta scansionando: una scansione ne tocca molte.
    let normali = 0;
    dettagli.origini = [...perOrigine.values()]
      .map(({ dest, ...o }) => ({ ...o, destinazioni: dest.size }))
      .filter((o) => {
        const poco = o.interno && !o.dubbio && ((o.tipo === "scansioni" && o.destinazioni < 5) || o.tipo === "altro" || (o.gravita > 1 && o.tipo === "attacchi" && o.volte < 3));
        if (poco) normali++;
        return !poco;
      })
      .sort((x, y) => Number(y.interno) - Number(x.interno) || Number(!!x.dubbio) - Number(!!y.dubbio) || (peggio[x.tipo] ?? 4) - (peggio[y.tipo] ?? 4) || y.volte - x.volte);
    if (normali) esclusi.push({ cosa: "Macchine interne", n: normali, perche: "collegamenti ripetuti verso poche macchine (SSH, telefonia), non una scansione né un attacco" });
    if (ascolto) esclusi.push({ cosa: "Avvisi di rete", n: ascolto, perche: "dal nostro apparato di ascolto della rete (NDR): mostra ciò che ha rilevato, non ne è l'origine" });
    if (contorno) esclusi.push({ cosa: "Avvisi di rete", n: contorno, perche: "richieste di nomi, programmi riconosciuti e indirizzi di cattiva fama che bussano da Internet" });
    const n = new Set(dettagli.origini.filter((o) => o.interno).map((o) => o.ip)).size;
    const seri = dettagli.origini.some((o) => o.interno && !o.dubbio && o.gravita === 1 && (o.tipo === "malware" || o.tipo === "attacchi"));
    fatti.push({
      id: "traffico_avvisi",
      area: "traffico",
      titolo: `${fmt(n)} macchine interne con traffico sospetto in 7 giorni`,
      numero: n,
      peso: dettagli.origini.length === 0 ? 0 : dettagli.origini.some((o) => o.interno && o.tipo === "malware" && !o.dubbio) ? 92 : seri ? 70 : 45,
      azione: "Controllare le macchine interne in cima; se il traffico è voluto, segnarlo falso positivo in Avvisi di rete.",
      righe: [...dettagli.origini.filter((o) => o.interno).slice(0, 30), ...dettagli.origini.filter((o) => !o.interno).slice(0, 8)].map((o) => `${o.nome || o.ip} (${o.ip}) · ${TIPOLOGIE[o.tipo]} · ${fmt(o.volte)} volte verso ${o.destinazioni} · ${o.firma}`),
      nomi: [...new Set(dettagli.origini.filter((o) => o.interno).map((o) => o.nome || o.ip))],
      pagina: "/traffico",
    });
  } else {
    assenti.push({ cosa: "Traffico di rete", perche: "nessuna sonda di traffico installata" });
  }

  fatti.sort((a, b) => b.peso - a.peso);
  return { fatti, inventario, assenti, esclusi, dettagli };
}

/** Il segno per chi non distingue i colori (Riccardo è daltonico): forma, non tinta. */
export function segno(peso: number): "■" | "▲" | "●" {
  return peso >= 70 ? "■" : peso >= 40 ? "▲" : "●";
}
