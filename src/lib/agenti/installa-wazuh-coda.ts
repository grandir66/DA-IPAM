/**
 * La coda di «Installa Wazuh»: una macchina alla volta, per cliente. Le righe stanno in `patch_operations` (il registro che
 * Gestione patch ha già), così la finestra si può chiudere. Un riavvio di DA-IPAM non riprende niente: all'apertura del
 * database le righe in coda diventano «non riuscite», e chi vuole preme «Riprova».
 */
import { lookup } from "dns/promises";
import type Database from "better-sqlite3";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { buildWazuhAgentScript, registraColNome } from "@/lib/integrations/wazuh-agent-script";
import { createWazuhClient } from "@/lib/integrations/wazuh-api";
import { syncSingleAgent } from "@/lib/integrations/wazuh-sync";
import { executeSshInstall, executeWazuhInstall } from "@/lib/patch/executor";
import { caricaSshPerHost, sceltaWinrmPatchDb } from "@/lib/patch/credentials";
import { patchModuleTablesExist } from "@/lib/patch/schema";
import { nomeCorto } from "@/lib/integrations/eset-abbina";
import { ms, type Copertura } from "./copertura";
import { leggiCopertura } from "./lettura";
import { MINUTI_ATTESA } from "./installa-wazuh-soglie";
import { gruppoWazuhPer, soloPresenti, type Profilo } from "./gruppo-wazuh";
import type { Computer } from "./copertura";
import { dividi, esitoDi, motivoSilenzio, viaDi, type Esito, type Gruppi, type Operazione, type Server, type Via } from "./installa-wazuh";

export const PACCHETTO = "wazuh-agent";
export const LIMITE_MS = 10 * 60_000;

/** Il server a cui punteranno gli agenti, o null se Wazuh non è configurato. */
export async function serverWazuh(): Promise<Server | null> {
  const c = getWazuhConfig();
  if (!c.enabled || !c.url) return null;
  try {
    const nome = new URL(c.url).hostname;
    return { nome, ip: await lookup(nome).then((r) => r.address, () => null) };
  } catch {
    return null;
  }
}

/** C'è una credenziale verificata su questo host, e si può usare? Il filtro in SQL evita di decifrare dove non serve. */
export function verificataDb(db: Database.Database): (hostId: number, via: Via) => boolean {
  if (!patchModuleTablesExist(db)) return () => false;
  const c = db.prepare("SELECT 1 FROM host_credentials WHERE host_id = ? AND protocol_type = ? AND validated = 1 LIMIT 1");
  return (hostId, via) => {
    if (!c.get(hostId, via.toLowerCase())) return false;
    return via === "SSH" ? caricaSshPerHost(db, hostId, { soloVerificate: true }).ok : sceltaWinrmPatchDb(db, hostId, { registra: false, soloVerificate: true }).ok;
  };
}

const esiste = (db: Database.Database, t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

/**
 * Il gruppo di Wazuh proposto per ogni computer (18/12/2026), da ciò che IPAM sa già: classe dell'host, funzioni trovate o
 * messe a mano (`host_funzioni`, quelle tolte a mano no), account nell'OU «Domain Controllers» di Active Directory.
 */
export function profiloDb(db: Database.Database): (x: Computer) => Profilo | null {
  const classi = new Map((db.prepare("SELECT id, classification FROM hosts").all() as Array<{ id: number; classification: string | null }>).map((r) => [r.id, r.classification]));
  const funzioni = new Map<number, string[]>();
  if (esiste(db, "host_funzioni")) {
    for (const r of db.prepare("SELECT host_id, funzione FROM host_funzioni WHERE a_mano >= 0").all() as Array<{ host_id: number; funzione: string }>) {
      funzioni.set(r.host_id, [...(funzioni.get(r.host_id) ?? []), r.funzione]);
    }
  }
  const dc = new Set<number>();
  if (esiste(db, "ad_computers")) {
    const legami = esiste(db, "ad_computer_host") ? " UNION SELECT l.host_id FROM ad_computer_host l JOIN ad_computers c ON c.id = l.ad_computer_id WHERE c.distinguished_name LIKE '%OU=Domain Controllers,%'" : "";
    for (const r of db.prepare(`SELECT host_id FROM ad_computers WHERE host_id IS NOT NULL AND distinguished_name LIKE '%OU=Domain Controllers,%'${legami}`).all() as Array<{ host_id: number }>) dc.add(r.host_id);
  }
  return (x) => gruppoWazuhPer({
    famiglia: x.famiglia,
    sistema: x.sistema,
    tipo: x.tipo,
    classe: x.hostIds.map((id) => classi.get(id)).find((c) => c && c !== "unknown") ?? null,
    funzioni: x.hostIds.flatMap((id) => funzioni.get(id) ?? []),
    controllerDominio: x.hostIds.some((id) => dc.has(id)),
  });
}

export const leggiGruppi = (db: Database.Database, c: Copertura, server: Server | null, adesso: number): Gruppi =>
  dividi(c.computer, server, verificataDb(db), adesso, profiloDb(db));

/**
 * Dal server di Wazuh: i gruppi che ha (null = non letti, per esempio senza la policy `group:read`) e la sua versione, per
 * scaricare l'MSI uguale (null = non letta: vale quella fissa nel codice). Un errore qui non ferma niente, ma si scrive.
 */
export async function infoServer(): Promise<{ esistenti: Set<string> | null; versione: string | null; perche: string | null }> {
  const client = createWazuhClient(getWazuhConfig());
  if (!client) return { esistenti: null, versione: null, perche: "Wazuh senza utente API configurato" };
  const [g, v] = await Promise.allSettled([client.listGroups(), client.ping()]);
  if (g.status === "rejected") console.warn("[agenti] gruppi di Wazuh non letti:", g.reason instanceof Error ? g.reason.message : g.reason);
  const api = v.status === "fulfilled" ? (v.value.apiVersion ?? "").replace(/^v/, "") : "";
  const perche = g.status === "rejected" ? (g.reason instanceof Error ? g.reason.message : String(g.reason)).slice(0, 200) : null;
  return { perche, esistenti: g.status === "fulfilled" ? new Set(g.value) : null, versione: /^\d+\.\d+\.\d+$/.test(api) ? `${api}-1` : null };
}

/** Gli esiti delle ultime 24 ore, uno per computer: l'ultimo tentativo. */
export function leggiEsiti(db: Database.Database, c: Copertura, adesso: number, server: Server | null = null): Esito[] {
  if (!patchModuleTablesExist(db)) return [];
  const righe = db.prepare(
    `SELECT id, host_id AS hostId, status AS stato, started_at AS inizio, finished_at AS fine, error_message AS errore FROM patch_operations
     WHERE package_id = ? AND action = 'install'
       AND (status IN ('queued', 'running') OR julianday(COALESCE(started_at, finished_at)) > julianday(?) - 1) ORDER BY id DESC`,
  ).all(PACCHETTO, new Date(adesso).toISOString()) as Operazione[];
  const sua = new Map(c.computer.flatMap((x) => x.hostIds.map((id) => [id, x] as const)));
  const ip = db.prepare("SELECT ip FROM hosts WHERE id = ?");
  // Se l'agente non si aggancia per nome (in IPAM il computer può non averne uno), vale quello registrato da quell'indirizzo.
  const perIp = db.prepare("SELECT last_keep_alive FROM wazuh_agent WHERE ip = ? AND status = 'active' AND julianday(registered_at) >= julianday(?) ORDER BY last_keep_alive DESC LIMIT 1");
  const risposta = db.prepare("SELECT line FROM patch_operation_logs WHERE operation_id = ? ORDER BY id DESC LIMIT 60");
  const visti = new Set<string>();
  const out: Esito[] = [];
  for (const o of righe) {
    const x = sua.get(o.hostId);
    const chiave = x ? `c${x.hostId}` : `h${o.hostId}`;
    if (visti.has(chiave)) continue;
    visti.add(chiave);
    const indirizzo = (ip.get(o.hostId) as { ip: string } | undefined)?.ip ?? "";
    const w = x?.agenti.wazuh;
    const contatto = (w?.stato === "attivo" ? w.visto : null) ?? (o.inizio ? (perIp.get(indirizzo, o.inizio) as { last_keep_alive: string | null } | undefined)?.last_keep_alive ?? null : null);
    const esito = esitoDi(o, contatto, adesso);
    if (esito.stato === "non_arriva") esito.motivo = motivoSilenzio((risposta.pluck().all(o.id) as string[]).reverse().join("\n"), server) ?? esito.motivo;
    out.push({ operationId: o.id, hostId: o.hostId, nome: x?.nome ?? indirizzo, inizio: o.inizio, fine: o.fine, ...esito });
  }
  return out.reverse();
}

/** Mette in coda solo chi è fra i pronti adesso, e non c'è già. Restituisce quanti. */
export function accoda(db: Database.Database, gruppi: { pronti: ReadonlyArray<{ hostId: number }> }, hostIds: readonly number[], userId: number, pacchetto = PACCHETTO, profili?: ReadonlyMap<number, Profilo>): number {
  const ammessi = new Set(gruppi.pronti.map((p) => p.hostId));
  const gia = db.prepare("SELECT 1 FROM patch_operations WHERE host_id = ? AND package_id = ? AND (status = 'queued' OR (status = 'running' AND julianday(started_at) > julianday('now') - 15.0 / 1440))");
  const metti = db.prepare("INSERT INTO patch_operations (host_id, user_id, package_manager, package_id, action, status) VALUES (?, ?, 'choco', ?, 'install', 'queued')");
  return db.transaction(() => [...new Set(hostIds)].filter((id) => ammessi.has(id) && !gia.get(id, pacchetto)).map((id) => {
    const opId = Number(metti.run(id, userId, pacchetto).lastInsertRowid);
    const p = profili?.get(id);
    if (p) scelte.set(opId, p);
    return opId;
  }).length)();
}

export interface Lavoro { operationId: number; hostId: number; userId: number; via: Via; mac: boolean; nome: string; profilo?: Profilo | null }
export type Installa = (codice: string, l: Lavoro) => Promise<void>;

const dbDi = (codice: string) => getTenantDb(codice);

const installa: Installa = async (codice, l) => {
  const server = await serverWazuh();
  if (!server) throw new Error("Wazuh non è configurato in questa installazione");
  if (!l.profilo) throw new Error("gruppo di Wazuh non scelto: riapri la finestra e sceglilo");
  const info = await infoServer();
  const { gruppi, mancanti } = soloPresenti(l.profilo, info.esistenti);
  // I gruppi che il server non ha si tolgono (con loro l'agente non si registrerebbe) e si scrivono nel registro.
  const nota = dbDi(codice).prepare("INSERT INTO patch_operation_logs (operation_id, ts, stream, line) VALUES (?, ?, 'system', ?)");
  nota.run(l.operationId, new Date().toISOString(), `GRUPPI_WAZUH=${gruppi}${mancanti.length > 0 ? ` (sul server mancano: ${mancanti.join(", ")})` : ""}${info.esistenti ? "" : ` (gruppi non verificati: ${info.perche ?? "elenco non letto"})`}`);
  const opz = { tenantCode: codice, hostId: l.hostId, userId: l.userId, operationId: l.operationId, soloVerificate: true, limiteMs: LIMITE_MS };
  if (l.via === "WinRM") await executeWazuhInstall({ ...opz, managerHost: server.nome, gruppi, ...(info.versione ? { msiUrl: `https://packages.wazuh.com/4.x/windows/wazuh-agent-${info.versione}.msi` } : {}) });
  else await executeSshInstall({ ...opz, packageId: PACCHETTO, script: buildWazuhAgentScript(l.mac ? "macos" : "linux", server.nome, server.ip ?? undefined, { gruppi }) + registraColNome(l.mac ? "macos" : "linux", l.nome) });
};

const memoria = globalThis as typeof globalThis & { __wazuhCoda?: Set<string>; __wazuhAttesa?: Set<string>; __wazuhGruppi?: Map<number, Profilo> };
const inCorso = (memoria.__wazuhCoda ??= new Set());
/** Il gruppo scelto nella finestra, per riga della coda. Solo in memoria: un riavvio chiude comunque le righe in coda. */
const scelte = (memoria.__wazuhGruppi ??= new Map());
const inAttesa = (memoria.__wazuhAttesa ??= new Set());

/** Svuota la coda di un cliente per un pacchetto (Wazuh, o Sysmon), una alla volta. Se gira già non fa niente: chi gira prende anche le righe nuove. */
export async function lavora(codice: string, deps: { installa?: Installa; senti?: (codice: string) => void; pacchetto?: string } = {}): Promise<void> {
  const pacchetto = deps.pacchetto ?? PACCHETTO;
  const chiave = `${pacchetto}:${codice}`;
  if (inCorso.has(chiave)) return;
  inCorso.add(chiave);
  try {
    await withTenant(codice, async () => {
      const db = getTenantDb(codice);
      const prossima = db.prepare("SELECT id, host_id, user_id FROM patch_operations WHERE package_id = ? AND action = 'install' AND status = 'queued' ORDER BY id LIMIT 1");
      // Una volta per giro, e solo per Wazuh: Sysmon non ha gruppi.
      const profiloDi = pacchetto === PACCHETTO ? profiloDb(db) : null;
      for (let o = prossima.get(pacchetto) as { id: number; host_id: number; user_id: number } | undefined; o; o = prossima.get(pacchetto) as typeof o) {
        try {
          const x = leggiCopertura(db, Date.now()).computer.find((y) => y.hostId === o!.host_id);
          if (!x?.famiglia) throw new Error("il computer ha cambiato indirizzo: riapri la finestra");
          const profilo = scelte.get(o.id) ?? profiloDi?.(x) ?? null;
          await (deps.installa ?? installa)(codice, { operationId: o.id, hostId: o.host_id, userId: o.user_id, via: viaDi(x.famiglia), mac: x.famiglia === "macos", nome: x.nome, profilo });
        } catch (e) {
          db.prepare("UPDATE patch_operations SET error_message = ? WHERE id = ?").run((e instanceof Error ? e.message : String(e)).slice(0, 2000), o.id);
        } finally {
          scelte.delete(o.id);
        }
        // Qualunque cosa sia successa la riga non può restare in coda: girerebbe per sempre.
        const r = db.prepare("UPDATE patch_operations SET status = 'failed', started_at = COALESCE(started_at, ?), finished_at = ? WHERE id = ? AND status IN ('queued', 'running')");
        const ora = new Date().toISOString();
        if (r.run(ora, ora, o.id).changes === 0) (deps.senti ?? ((c) => void senti(c)))(codice);
      }
    });
  } finally {
    inCorso.delete(chiave);
  }
}

/** Chiede a Wazuh ogni 30 secondi se i nuovi agenti si sono presentati, finché tutti hanno risposto o passano i minuti d'attesa. */
export async function senti(codice: string): Promise<void> {
  if (inAttesa.has(codice)) return;
  inAttesa.add(codice);
  try {
    await withTenant(codice, async () => {
      const db = getTenantDb(codice);
      for (;;) {
        const adesso = Date.now();
        const aspetta = leggiEsiti(db, leggiCopertura(db, adesso), adesso).filter((e) => e.stato === "da_sentire");
        if (aspetta.length === 0) return;
        try {
          const client = createWazuhClient(getWazuhConfig());
          const noti = new Map((db.prepare("SELECT agent_id, status, last_keep_alive FROM wazuh_agent").all() as Array<{ agent_id: string; status: string | null; last_keep_alive: string | null }>).map((a) => [a.agent_id, a]));
          const dal = Math.min(...aspetta.map((e) => ms(e.inizio) ?? adesso));
          const nomi = new Set(aspetta.map((e) => nomeCorto(e.nome)));
          const nuovi = (await client?.listAgents() ?? []).filter((a) => a.status === "active" && (ms(a.lastKeepAlive ?? null) ?? 0) >= dal
            && (noti.get(a.id)?.status !== "active" || (nomi.has(nomeCorto(a.name ?? null)) && (ms(noti.get(a.id)?.last_keep_alive ?? null) ?? 0) < dal)));
          for (const a of nuovi.slice(0, 10)) await syncSingleAgent(a.id);
        } catch (e) {
          console.warn("[agenti] attesa di Wazuh:", e instanceof Error ? e.message : e);
        }
        await new Promise((r) => setTimeout(r, 30_000));
      }
    });
  } catch (e) {
    console.error(`[agenti] attesa di Wazuh fermata (${MINUTI_ATTESA} minuti al massimo):`, e);
  } finally {
    inAttesa.delete(codice);
  }
}
