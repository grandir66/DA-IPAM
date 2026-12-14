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
import { gruppoAvviso, indirizzoInterno } from "@/lib/traffico/avvisi";
import { CHIAVE_SONDE, indirizziPropri, ipValido } from "@/lib/traffico/sonde";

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

export interface Fatti {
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

const EVENTI_ACCOUNT: Record<string, string> = {
  "4720": "account creati", "4722": "account riattivati", "4724": "password reimpostate", "4726": "account cancellati",
  "4728": "aggiunte a gruppi globali", "4732": "aggiunte a gruppi locali", "4756": "aggiunte a gruppi universali",
  "4738": "account modificati", "4719": "politica di audit cambiata", "4697": "servizi installati", "7045": "servizi installati",
};
const EVENTI_GRAVI = new Set(["4720", "4728", "4732", "4756"]);

export function raccogliFatti(db: Db, adesso = new Date()): Fatti {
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
  const kev = leggi<{ nome: string; kev: number; exploit: number }>(
    db,
    `SELECT m.nome, count(DISTINCT CASE WHEN v.kev=1 THEN v.cve END) kev, count(DISTINCT v.cve) exploit
       FROM eset_vuln v JOIN eset_macchina m ON m.uuid = v.macchina_uuid
      WHERE v.kev = 1 OR v.exploit = 1 GROUP BY m.uuid ORDER BY kev DESC, exploit DESC`,
  );
  if (kev) {
    const cve = uno(db, `SELECT count(DISTINCT cve) n FROM eset_vuln WHERE kev = 1 OR exploit = 1`) ?? 0;
    fatti.push({
      id: "cve_sfruttate",
      area: "vulnerabilita",
      titolo: `${fmt(cve)} vulnerabilità già sfruttate dagli attaccanti, su ${fmt(kev.length)} macchine`,
      numero: kev.length,
      peso: kev.length > 0 ? Math.min(90, 60 + Math.round(5 * Math.log2(kev.length + 1))) : 0,
      azione: "Aggiornare queste macchine per prime (sono in ordine: in cima quelle con più falle sfruttate).",
      righe: kev.slice(0, 8).map((k) => `${k.nome} · ${k.kev} nel catalogo CISA, ${k.exploit} con exploit`),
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

  // ── Accessi falliti (Wazuh dai controller di dominio) ──────────────────────────────────────────
  const falliti = leggi<{ event_id: string; source_ip: string | null; target_user: string | null; n: number }>(
    db,
    `SELECT event_id, source_ip, target_user, sum(occurrence_count) n FROM wazuh_alert_event
      WHERE event_id IN ('4625','4771','4776') AND COALESCE(acknowledged,0) = 0 AND ${JD("last_seen_at")} >= ${giorni(7)}
      GROUP BY event_id, source_ip, target_user`,
  );
  if (falliti) {
    const tot = falliti.reduce((s, r) => s + Number(r.n), 0);
    const perIp = new Map<string, number>();
    const perUtente = new Map<string, number>();
    for (const r of falliti) {
      if (r.source_ip) perIp.set(r.source_ip, (perIp.get(r.source_ip) ?? 0) + Number(r.n));
      if (r.target_user) perUtente.set(r.target_user, (perUtente.get(r.target_user) ?? 0) + Number(r.n));
    }
    const primi = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k);
    fatti.push({
      id: "accessi_falliti",
      area: "accessi",
      titolo: `${fmt(tot)} accessi falliti al dominio in 7 giorni`,
      numero: tot,
      peso: pesoVolume(tot, 25, 80),
      azione:
        "Per ogni sorgente in cima: se è un PC o un servizio con una password vecchia salvata, correggerla; se non si sa cos'è, bloccarla. Un account bersagliato da molte sorgenti va controllato (password, blocco).",
      righe: [
        ...primi(perIp, 5).map(([ip, n]) => `da ${ip} · ${fmt(n)} tentativi`),
        ...primi(perUtente, 3).map(([u, n]) => `verso ${u} · ${fmt(n)} tentativi`),
      ],
      pagina: "/protezione/tentativi",
    });

    const mod = leggi<{ event_id: string; target_user: string | null; n: number }>(
      db,
      `SELECT event_id, target_user, sum(occurrence_count) n FROM wazuh_alert_event
        WHERE event_id IN (${Object.keys(EVENTI_ACCOUNT).map((k) => `'${k}'`).join(",")}) AND COALESCE(acknowledged,0) = 0 AND ${JD("last_seen_at")} >= ${giorni(7)}
        GROUP BY event_id, target_user ORDER BY n DESC`,
    ) ?? [];
    const presi = uno(db, `SELECT COALESCE(sum(occurrence_count),0) n FROM wazuh_alert_event WHERE acknowledged = 1 AND ${JD("last_seen_at")} >= ${giorni(7)}`) ?? 0;
    if (presi > 0) esclusi.push({ cosa: "Eventi Wazuh", n: presi, perche: "già presi in carico in Wazuh" });
    // 4719 (politica di audit) si ripete a ogni applicazione dei criteri di gruppo: una riga negli esclusi, non una voce.
    const audit = mod.filter((r) => r.event_id === "4719").reduce((s, r) => s + Number(r.n), 0);
    if (audit > 0) esclusi.push({ cosa: "Cambi della politica di audit (4719)", n: audit, perche: "si ripetono a ogni applicazione dei criteri di gruppo; da guardare solo se compaiono fuori dai controller" });
    const modVere = mod.filter((r) => r.event_id !== "4719");
    mod.length = 0;
    mod.push(...modVere);
    const perTipo = new Map<string, number>();
    for (const r of mod) perTipo.set(EVENTI_ACCOUNT[r.event_id], (perTipo.get(EVENTI_ACCOUNT[r.event_id]) ?? 0) + Number(r.n));
    const gravi = mod.filter((r) => EVENTI_GRAVI.has(r.event_id)).reduce((s, r) => s + Number(r.n), 0);
    const totMod = mod.reduce((s, r) => s + Number(r.n), 0);
    fatti.push({
      id: "modifiche_account",
      area: "ad",
      titolo: `${fmt(totMod)} modifiche ad account, gruppi e servizi in 7 giorni`,
      numero: totMod,
      peso: gravi > 0 ? Math.min(65, 45 + gravi) : totMod > 0 ? 20 : 0,
      azione: "Controllare che ogni creazione di account, aggiunta a un gruppo o cambio della politica di audit sia stata fatta da chi doveva.",
      righe: [...perTipo].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => `${t} · ${fmt(n)}`),
      pagina: "/active-directory",
    });
  } else {
    assenti.push({ cosa: "Accessi falliti e modifiche agli account", perche: "Wazuh non è collegato" });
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
      righe: fermi.slice(0, 8).map((u) => `${u.nome} · ultimo accesso ${giorniFa(u.last_logon_at)} fa`),
      pagina: "/active-directory",
    });
    fatti.push({
      id: "ad_password_vecchie",
      area: "ad",
      titolo: `${fmt(vecchiePw.length)} account attivi con la password ferma da oltre un anno`,
      numero: vecchiePw.length,
      peso: vecchiePw.length > 0 ? Math.min(45, 25 + vecchiePw.length) : 0,
      azione: "Cambiare la password, a partire dagli account amministrativi e di servizio.",
      righe: vecchiePw.slice(0, 8).map((u) => `${u.nome} · cambiata ${giorniFa(u.password_last_set_at)} fa`),
      pagina: "/active-directory",
    });
    fatti.push({
      id: "ad_amministratori",
      area: "ad",
      titolo: `${fmt(admin.length)} account con diritti di amministratore del dominio`,
      numero: admin.length,
      peso: admin.length > 5 ? Math.min(45, 20 + 2 * admin.length) : 0,
      azione: "Ridurli a chi ne ha bisogno; per il lavoro di tutti i giorni si usa un utente normale.",
      righe: admin.slice(0, 8).map((u) => u.nome),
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
      righe: wAgenti.slice(0, 8).map((a) => `${a.name} · ${a.status === "never_connected" ? "mai collegato" : `scollegato${a.last_keep_alive ? ` dal ${a.last_keep_alive.slice(0, 10)}` : ""}`}`),
      pagina: "/hosts",
    });
  }
  const eFerme = leggi<{ nome: string; ultimo_contatto: string | null }>(
    db,
    `SELECT nome, ultimo_contatto FROM eset_macchina WHERE ${JD("ultimo_contatto")} < ${giorni(7)} ORDER BY ultimo_contatto DESC`,
  );
  if (eFerme) {
    fatti.push({
      id: "eset_ferme",
      area: "agenti",
      titolo: `${fmt(eFerme.length)} macchine che non sentono ESET da oltre 7 giorni`,
      numero: eFerme.length,
      peso: eFerme.length > 0 ? Math.min(55, 30 + eFerme.length) : 0,
      azione: "Togliere dalla console quelle dismesse; sulle altre l'antivirus non si aggiorna: verificare che l'agente giri.",
      righe: unici(eFerme, (m) => m.nome).slice(0, 8).map((m) => `${m.nome} · ultimo contatto ${m.ultimo_contatto?.slice(0, 10) ?? "mai"}`),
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
    const incidenti = leggi<{ nome: string; gravita: string | null }>(
      db,
      `SELECT nome, gravita FROM eset_incidente WHERE ${JD("creato")} >= ${giorni(7)} ORDER BY creato DESC`,
    );
    if (incidenti) {
      const alti = incidenti.filter((i) => /high|alta|critic/i.test(i.gravita ?? "")).length;
      fatti.push({
        id: "eset_incidenti",
        area: "agenti",
        titolo: `${fmt(incidenti.length)} incidenti ESET nuovi in 7 giorni${alti ? `, ${alti} gravi` : ""}`,
        numero: incidenti.length,
        peso: alti > 0 ? 75 : incidenti.length > 0 ? 35 : 0,
        azione: "Aprire gli incidenti gravi nella console ESET e chiuderli con una decisione (falso allarme o intervento).",
        righe: incidenti.slice(0, 8).map((i) => `${i.nome}${i.gravita ? ` · ${i.gravita}` : ""}`),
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
      titolo: `${fmt(nuove.length)} servizi comparsi questa settimana`,
      numero: nuove.length,
      peso: nuove.length > 0 ? Math.min(50, 25 + nuove.filter((p) => PORTE_GESTIONE[p.porta]).length * 3) : 0,
      azione: "Confermare che ognuno sia voluto (installazione nuova, apparato nuovo); quelli che nessuno riconosce vanno chiusi.",
      righe: nuove.slice(0, 8).map((p) => `${p.nome} · porta ${p.porta}${PORTE_GESTIONE[p.porta] ? ` (${PORTE_GESTIONE[p.porta]})` : ""}`),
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
    const gravi = avvisi.filter((a) => a.gravita === 1).length;
    fatti.push({
      id: "traffico_avvisi",
      area: "traffico",
      titolo: `${fmt(avvisi.length)} avvisi di rete importanti in 7 giorni${gravi ? `, ${gravi} di gravità massima` : ""}`,
      numero: avvisi.length,
      peso: gravi > 0 ? 70 : avvisi.length > 0 ? 40 : 0,
      azione: "Partire dagli avvisi di gravità massima: se la macchina interna non ha motivo di quel traffico, isolarla e controllarla.",
      righe: unici(avvisi, (a) => `${a.client}>${a.server}:${a.porta}`).slice(0, 8).map((a) => `${a.client} → ${a.server}:${a.porta} · ${a.testo ?? "firma " + a.gravita} · ${fmt(a.volte)} volte`),
      pagina: "/traffico",
    });
  } else {
    assenti.push({ cosa: "Traffico di rete", perche: "nessuna sonda di traffico installata" });
  }

  fatti.sort((a, b) => b.peso - a.peso);
  return { fatti, inventario, assenti, esclusi };
}

/** Il segno per chi non distingue i colori (Riccardo è daltonico): forma, non tinta. */
export function segno(peso: number): "■" | "▲" | "●" {
  return peso >= 70 ? "■" : peso >= 40 ? "▲" : "●";
}
