/**
 * Quale account di Active Directory è di quale computer: una regola sola per la lettura di AD e per la scansione di rete.
 *
 * Riccardo, 16/12/2026: «il collegamento deve essere con l'oggetto, né con l'IP neppure col MAC address, che potrebbe
 * cambiare al cambiare del tipo di rete: Wi-Fi, cablata, docking, VPN». Sull'hub account cancellati restavano
 * sull'indirizzo di allora e davano a un PC il sistema operativo di un altro. Regole:
 *  1. decide il nome del computer; indirizzo e MAC non collegano mai;
 *  2. l'account sta su tutte le righe di quel computer (`ad_computer_host`); `host_id` è la principale;
 *  3. un account che AD non elenca più non sta su nessun computer;
 *  4. il nome scritto da AD su una riga non prova niente da solo: vale se lo dice anche un'altra fonte, altrimenti un
 *     collegamento sbagliato si confermerebbe da sé;
 *  5. il DNS inverso segue l'indirizzo: non smentisce il nome che la macchina dà di sé. Fa eccezione il server rinominato,
 *     dove l'account col nome vecchio non entra più da tempo.
 * Si ricalcola tutto a ogni giro, quindi un collegamento che non regge più si scioglie da solo.
 */
import type Database from "better-sqlite3";
import { recomputeAttributionForDb } from "@/lib/attribution/recompute";
import { nomeCorto } from "@/lib/integrations/eset-abbina";
import { NOME_GENERICO } from "@/lib/agenti/copertura";

/**
 * Riga letta da AD nell'ultima settimana di letture della sua integrazione. Il confronto è con l'ultima lettura e non con
 * adesso: se AD non risponde per un mese, nessuno si scollega.
 */
const AD_ANCORA_ELENCATO = (t: string): string =>
  `julianday(${t}.synced_at) >= (SELECT MAX(julianday(ult.synced_at)) FROM ad_computers ult WHERE ult.integration_id = ${t}.integration_id) - 7`;

/** Fra due account nominati dalla stessa riga, il nome proprio cede solo se il suo account è fermo da tanto in più. */
const GIORNI_RINOMINATO = 30;

interface Account { id: number; sam_account_name: string; dns_host_name: string | null; operating_system: string | null; ultimo: string | null }
interface Riga {
  id: number; mac: string | null; status: string | null; last_seen: string | null; os_info: string | null; physical_device_id: number | null;
  hostname: string | null; hostname_source: string | null; custom_name: string | null; dns_forward: string | null; dns_reverse: string | null;
  gruppo: string | null; principale: number | null;
}

export interface AccountCollegato { account: Account; /** La principale per prima. */ host: number[] }

const nomeUtile = (s: string | null | undefined): string | null => {
  const n = nomeCorto(s);
  return n && !NOME_GENERICO.test(n) ? n : null;
};
const macNudo = (m: string | null | undefined): string => (m ?? "").replace(/[^0-9a-f]/gi, "").toLowerCase();
const giorno = (a: Account): number => (a.ultimo ? Date.parse(a.ultimo) || 0 : 0) / 86_400_000;

/** Una fonte che su questa installazione non c'è (tabella assente) non conferma niente. Ogni altro errore si vede. */
function seCe<T>(db: Database.Database, sql: string): T[] {
  try {
    return db.prepare(sql).all() as T[];
  } catch (e) {
    if (e instanceof Error && /no such table/i.test(e.message)) return [];
    throw e;
  }
}

/** I nomi che altre fonti danno alla riga: servono solo a confermare un nome scritto da AD. */
function nomiDiAltreFonti(db: Database.Database, righe: Riga[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  const metti = (id: number, nome: string | null): void => {
    const n = nomeUtile(nome);
    if (n) (out.get(id) ?? out.set(id, new Set()).get(id)!).add(n);
  };
  for (const sql of [
    "SELECT host_id AS id, name AS nome FROM wazuh_agent WHERE host_id IS NOT NULL",
    "SELECT a.host_id AS id, COALESCE(m.hostname, m.nome) AS nome FROM eset_abbinamento a JOIN eset_macchina m ON m.uuid = a.macchina_uuid WHERE a.host_id IS NOT NULL",
    "SELECT host_id AS id, name AS nome FROM mc_node WHERE host_id IS NOT NULL",
    "SELECT host_id AS id, sysname AS nome FROM network_devices WHERE host_id IS NOT NULL",
  ]) for (const r of seCe<{ id: number; nome: string | null }>(db, sql)) metti(r.id, r.nome);
  // Il nome che la scheda di rete della riga dichiara al DHCP: lo dice la macchina, il MAC serve solo a leggerlo.
  const perMac = new Map<string, Set<string>>();
  for (const sql of [
    "SELECT mac_normalized AS mac, hostname AS nome FROM mac_ip_mapping WHERE hostname IS NOT NULL",
    "SELECT mac_address AS mac, hostname AS nome FROM ad_dhcp_leases WHERE hostname IS NOT NULL",
  ]) for (const r of seCe<{ mac: string | null; nome: string }>(db, sql)) {
    const m = macNudo(r.mac);
    if (m.length === 12) (perMac.get(m) ?? perMac.set(m, new Set()).get(m)!).add(r.nome);
  }
  for (const h of righe) {
    metti(h.id, h.dns_reverse);
    metti(h.id, h.dns_forward);
    for (const n of perMac.get(macNudo(h.mac)) ?? []) metti(h.id, n);
  }
  return out;
}

/** L'account di cui la riga porta il nome, o null. `conferme` = i nomi che le danno altre fonti. */
function accountDellaRiga(h: Riga, perNome: Map<string, Account>, conferme: Set<string> | undefined): { account: Account | null; haNome: boolean } {
  let scoperto = nomeUtile(h.hostname);
  let aMano = nomeUtile(h.custom_name);
  if (h.hostname_source === "ad" && scoperto && !conferme?.has(scoperto)) {
    // Con un nome scritto da AD anche il nome mostrato poteva essere riempito da lì.
    if (aMano === scoperto) aMano = null;
    scoperto = null;
  }
  const propri = [scoperto, aMano].filter((n): n is string => n !== null);
  const delDns = [h.dns_reverse, h.dns_forward].map(nomeUtile).filter((n): n is string => n !== null);
  const trova = (nomi: string[]): Account[] => nomi.map((n) => perNome.get(n)).filter((a): a is Account => a !== undefined);
  const suoi = trova(propri).sort((a, b) => giorno(b) - giorno(a));
  // Ha un nome suo e AD non lo conosce: non è di nessun account, qualunque cosa dica il DNS del suo indirizzo.
  if (propri.length > 0 && suoi.length === 0) return { account: null, haNome: true };
  const dns = trova(delDns).sort((a, b) => giorno(b) - giorno(a))[0];
  const suo = suoi[0];
  const account = !suo ? dns ?? null : dns && giorno(dns) - giorno(suo) > GIORNI_RINOMINATO ? dns : suo;
  return { account, haNome: propri.length > 0 || delDns.length > 0 };
}

/** Sola lettura: gli account elencati da AD col computer che ne porta il nome, in tutte le sue righe. */
export function abbinaAccountAd(db: Database.Database): AccountCollegato[] {
  const perNome = new Map<string, Account>();
  const account = db.prepare(
    `SELECT c.id, c.sam_account_name, c.dns_host_name, c.operating_system, c.last_logon_at AS ultimo FROM ad_computers c WHERE ${AD_ANCORA_ELENCATO("c")} ORDER BY c.id`,
  ).all() as Account[];
  for (const a of account) {
    for (const n of new Set([nomeUtile(a.dns_host_name), nomeUtile(a.sam_account_name.replace(/\$$/, ""))])) {
      // Due account con lo stesso nome (computer rimesso nel dominio): vale quello entrato per ultimo.
      const prima = n ? perNome.get(n) : undefined;
      if (n && (!prima || giorno(a) >= giorno(prima))) perNome.set(n, a);
    }
  }
  if (perNome.size === 0) return [];
  const righe = db.prepare(
    `SELECT h.id, h.mac, h.status, h.last_seen, h.os_info, h.physical_device_id, h.hostname, h.hostname_source, h.custom_name, h.dns_forward, h.dns_reverse,
            ml.group_id AS gruppo, ml.is_primary AS principale
     FROM hosts h LEFT JOIN multihomed_links ml ON ml.host_id = h.id`,
  ).all() as Riga[];
  const conferme = nomiDiAltreFonti(db, righe);
  const di = new Map<number, Account>();
  const senzaNome: Riga[] = [];
  const perGruppo = new Map<string, Set<Account | null>>();
  const gruppiDi = (h: Riga): string[] => [h.gruppo ? `g:${h.gruppo}` : null, h.physical_device_id ? `p:${h.physical_device_id}` : null].filter((g): g is string => g !== null);
  for (const h of righe) {
    const { account: a, haNome } = accountDellaRiga(h, perNome, conferme.get(h.id));
    if (a) di.set(h.id, a);
    if (!haNome) { senzaNome.push(h); continue; }
    for (const g of gruppiDi(h)) (perGruppo.get(g) ?? perGruppo.set(g, new Set()).get(g)!).add(a);
  }
  // Un indirizzo senza nome di un computer che IPAM conosce già come uno solo: segue il computer, se è d'accordo tutto il gruppo.
  for (const h of senzaNome) {
    const voci = new Set(gruppiDi(h).flatMap((g) => [...(perGruppo.get(g) ?? [])]));
    const [unica] = voci;
    if (voci.size === 1 && unica) di.set(h.id, unica);
  }
  const perAccount = new Map<Account, Riga[]>();
  for (const h of righe) {
    const a = di.get(h.id);
    if (a) (perAccount.get(a) ?? perAccount.set(a, []).get(a)!).push(h);
  }
  return [...perAccount].map(([a, rr]) => ({
    account: a,
    host: rr.sort((x, y) => (y.principale ?? 0) - (x.principale ?? 0) || Number(y.status === "online") - Number(x.status === "online")
      || (y.last_seen ?? "").localeCompare(x.last_seen ?? "") || x.id - y.id).map((r) => r.id),
  }));
}

/**
 * Rifà i collegamenti e ritira dagli host lasciati ciò che il riconoscimento aveva dedotto da AD. Le righe di AD e gli host
 * restano; il nome dell'host non si riscrive (regola 4). `tutti`: dopo una lettura di AD il riconoscimento si rifà anche
 * sugli host già collegati, perché l'account può dire un sistema nuovo.
 */
export function ricollegaAccountAd(db: Database.Database, opts: { tutti?: boolean } = {}): { linked: number; enriched: number; sciolti: number } {
  const abbinati = abbinaAccountAd(db);
  const chiave = (ad: number, host: number): string => `${ad}:${host}`;
  const prima = db.prepare("SELECT ad_computer_id AS ad, host_id AS host FROM ad_computer_host UNION SELECT id, host_id FROM ad_computers WHERE host_id IS NOT NULL")
    .all() as Array<{ ad: number; host: number }>;
  const eranoLi = new Set(prima.map((r) => chiave(r.ad, r.host)));
  const adesso = new Set(abbinati.flatMap((a) => a.host.map((h) => chiave(a.account.id, h))));
  const sciolti = prima.filter((r) => !adesso.has(chiave(r.ad, r.host)));
  const daRifare = new Set(sciolti.map((r) => r.host));
  let linked = 0;
  let enriched = 0;
  db.transaction(() => {
    db.prepare("DELETE FROM ad_computer_host").run();
    db.prepare("UPDATE ad_computers SET host_id = NULL WHERE host_id IS NOT NULL").run();
    const riga = db.prepare("INSERT INTO ad_computer_host (ad_computer_id, host_id) VALUES (?, ?)");
    const capo = db.prepare("UPDATE ad_computers SET host_id = ? WHERE id = ?");
    const os = db.prepare("UPDATE hosts SET os_info = ?, updated_at = datetime('now') WHERE id = ? AND (os_info IS NULL OR os_info IN ('', 'unknown'))");
    for (const { account, host } of abbinati) {
      capo.run(host[0], account.id);
      for (const h of host) {
        riga.run(account.id, h);
        const nuovo = !eranoLi.has(chiave(account.id, h));
        if (nuovo) linked++;
        if (nuovo || opts.tutti) daRifare.add(h);
        if (account.operating_system) enriched += os.run(account.operating_system, h).changes;
      }
    }
    const ora = new Date().toISOString();
    const ritira = db.prepare(
      `UPDATE attribution_evidence SET expires_at = ? WHERE host_id = ? AND source = 'ad' AND superseded_by IS NULL
         AND (expires_at IS NULL OR expires_at > ?)`,
    );
    // Se un altro account prende l'host, il ricalcolo qui sotto riscrive l'evidenza col suo.
    for (const h of new Set(sciolti.map((r) => r.host))) ritira.run(ora, h, ora);
  })();
  for (const h of daRifare) recomputeAttributionForDb(db, h, "scan");
  if (linked > 0 || sciolti.length > 0) console.info(`[ad] collegamenti: ${linked} nuovi, ${sciolti.length} sciolti`);
  return { linked, enriched, sciolti: sciolti.length };
}
