/** Le letture di «Agenti»: solo dati che IPAM ha già, nessuna connessione ai computer. */
import type Database from "better-sqlite3";
import { gruppiApparato } from "@/lib/assegnatari/abbinamenti";
import { utentiAbituali } from "@/lib/assegnatari/abituale";
import { eAccountDiServizio, eNomeAmministrativo } from "@/lib/assegnatari/account";
import { RISPOSTA_DI_SAMBA, type SistemaScelto } from "./sistema";
import { leggiIdentita, trovaIdentita } from "@/lib/hosts/identita-computer";
import { componi, type Copertura, type HostComputer, type IdAgente, type Segnale } from "./copertura";

const haTabella = (db: Database.Database, t: string): boolean =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t) !== undefined;

function elencoMac(json: string | null): string[] {
  try {
    const v: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

type Riga = { host_id: number | null; nome: string | null; mac: string | null; sistema: string | null; visto: string | null };
const aSegnale = (agente: IdAgente) => (r: Riga): Segnale => ({ agente, hostId: r.host_id, nome: r.nome, mac: r.mac ? [r.mac] : [], sistema: r.sistema, visto: r.visto });

/**
 * L'inventario si aggancia per nome o indirizzo, e i Mac si chiamano tutti «MacBook-Pro»: se il suo seriale è di un computer
 * che IPAM riconosce su altre righe, vale quello (16/12/2026: era sulla riga di un altro Mac).
 */
function delComputer(db: Database.Database, r: { host_id: number | null; nome: string | null; mac: string | null; seriale: string | null }): number | null {
  if (!r.seriale) return r.host_id;
  const trova = trovaIdentita(leggiIdentita(db));
  const suo = trova({ mac: r.mac, nomi: [r.nome], seriale: r.seriale });
  if (!suo) return r.host_id;
  const righe = (db.prepare("SELECT id, mac, hostname, custom_name, serial_number FROM hosts ORDER BY last_seen DESC").all() as Array<{ id: number; mac: string | null; hostname: string | null; custom_name: string | null; serial_number: string | null }>)
    .filter((h) => trova({ mac: h.mac, nomi: [h.hostname, h.custom_name], seriale: h.serial_number })?.id === suo.id);
  return righe.length === 0 || righe.some((h) => h.id === r.host_id) ? r.host_id : righe[0].id;
}

/** Una fonte per agente. Aggiungerne uno: la voce in `AGENTI` e la sua lettura qui. */
const FONTI: Record<IdAgente, { tabella: string; leggi: (db: Database.Database) => Segnale[] }> = {
  wazuh: {
    tabella: "wazuh_agent",
    leggi: (db) => (db.prepare(
      // L'agente 000 è il server Wazuh stesso: il suo contatto è una data fissa nel 9999.
      // Il nome è `name`: in `hostname` Wazuh scrive la riga di sistema («Linux |pbs |7.0…»), visto sull'hub il 16/12.
      `SELECT host_id, name AS nome, mac, TRIM(COALESCE(os_name, os_platform, '') || ' ' || COALESCE(os_version, '')) AS sistema,
              CASE WHEN last_keep_alive LIKE '9999%' THEN synced_at ELSE last_keep_alive END AS visto FROM wazuh_agent`,
    ).all() as Riga[]).map(aSegnale("wazuh")),
  },
  sysmon: {
    // Gli eventi arrivano con l'agente Wazuh di quel computer: l'aggancio è il suo.
    tabella: "sysmon_visto",
    leggi: (db) => (db.prepare(
      `SELECT w.host_id, w.name AS nome, w.mac, NULL AS sistema, v.ultimo AS visto FROM sysmon_visto v JOIN wazuh_agent w ON w.agent_id = v.agent_id`,
    ).all() as Riga[]).map(aSegnale("sysmon")),
  },
  eset: {
    tabella: "eset_macchina",
    leggi: (db) => (db.prepare(
      `SELECT a.host_id, COALESCE(NULLIF(m.hostname, ''), m.nome) AS nome, m.mac, m.sistema, m.ultimo_contatto AS visto
       FROM eset_macchina m LEFT JOIN eset_abbinamento a ON a.macchina_uuid = m.uuid`,
    ).all() as Riga[]).map((r) => ({ ...aSegnale("eset")(r), mac: elencoMac(r.mac) })),
  },
  glpi: {
    tabella: "inv_agent_endpoint",
    leggi: (db) => (db.prepare(
      `SELECT host_id, hostname AS nome, primary_mac AS mac, COALESCE(os_name, os_family) AS sistema, last_seen_at AS visto,
              CASE WHEN json_valid(inventory_json) THEN COALESCE(json_extract(inventory_json, '$.hardware.serial'), json_extract(inventory_json, '$.bios.system_serial')) END AS seriale
       FROM inv_agent_endpoint`,
    ).all() as Array<Riga & { seriale: string | null }>).map((r) => ({ ...aSegnale("glpi")(r), hostId: delComputer(db, r) })),
  },
  ad: {
    tabella: "ad_computers",
    // Si aggancia per nome: `host_id` resta sull'indirizzo di allora, e sull'hub (16/12) dava a un PC l'account di un
    // altro. Una riga che l'ultima lettura non ha rinfrescato è un account che in AD non c'è più.
    leggi: (db) => (db.prepare(
      `SELECT COALESCE(NULLIF(dns_host_name, ''), RTRIM(sam_account_name, '$')) AS nome, operating_system AS sistema, last_logon_at AS visto, enabled
       FROM ad_computers WHERE julianday(synced_at) >= (SELECT MAX(julianday(synced_at)) FROM ad_computers) - 7`,
    ).all() as Array<{ nome: string | null; sistema: string | null; visto: string | null; enabled: number }>)
      .map((r) => ({ agente: "ad" as const, hostId: null, nome: r.nome, mac: [], sistema: r.sistema, visto: r.visto, disattivato: r.enabled === 0 })),
  },
  mesh: {
    tabella: "mc_node",
    leggi: (db) => (db.prepare(
      `SELECT host_id, COALESCE(NULLIF(rname, ''), name) AS nome, primary_mac AS mac, osdesc AS sistema,
              CASE WHEN conn > 0 THEN synced_at ELSE last_connect END AS visto FROM mc_node`,
    ).all() as Riga[]).map(aSegnale("mesh")),
  },
  choco: {
    tabella: "patch_operations",
    leggi: (db) => {
      // Wazuh, Sysmon, MeshCentral e GLPI via SSH stanno nello stesso registro ma non passano da Chocolatey: non dicono se c'è.
      // Un codice d'uscita vuol dire che il computer ha risposto; senza codice non ci si è arrivati, e non si sa.
      const righe = db.prepare(
        `SELECT host_id, action, status, exit_code, error_message, started_at FROM patch_operations
         WHERE package_manager = 'choco' AND COALESCE(package_id, '') NOT IN ('wazuh-agent', 'meshagent', 'glpi-agent', 'sysmon') AND status NOT IN ('queued', 'running', 'cancelled') ORDER BY started_at DESC`,
      ).all() as Array<{ host_id: number; action: string; status: string; exit_code: number | null; error_message: string | null; started_at: string | null }>;
      const per = new Map<number, Segnale>();
      for (const r of righe) {
        const prima = per.get(r.host_id);
        if (prima && prima.esito !== "non_letto") continue;
        const base = { agente: "choco" as const, hostId: r.host_id, nome: null, mac: [], sistema: null, visto: r.started_at };
        if (r.exit_code === null && r.status === "failed") {
          if (!prima) per.set(r.host_id, { ...base, esito: "non_letto", motivo: /AUTH_REJECTED/.test(r.error_message ?? "") ? "credenziali rifiutate" : /TCP_|WinRM/i.test(r.error_message ?? "") ? "WinRM non risponde" : "verifica fallita" });
        } else {
          // «Non c'è» la verifica lo scrive come riuscita, con uscita 1 e CHOCO_MISSING (`patch/executor.ts`).
          const assente = r.exit_code === 127 || (r.exit_code !== 0 && (r.action === "probe" || r.action === "bootstrap"));
          per.set(r.host_id, { ...base, esito: assente ? "assente" : "presente" });
        }
      }
      return [...per.values()];
    },
  },
};

function leggiHost(db: Database.Database): HostComputer[] {
  const { capo } = gruppiApparato(db);
  return (db.prepare(
    `SELECT id, ip, mac, custom_name, hostname, dns_reverse, classification, os_info, attr_os_name, attr_confidence_os, last_seen, serial_number FROM hosts`,
  ).all() as Array<{ id: number; ip: string; mac: string | null; custom_name: string | null; hostname: string | null; dns_reverse: string | null; classification: string | null; os_info: string | null; attr_os_name: string | null; attr_confidence_os: number | null; last_seen: string | null; serial_number: string | null }>)
    .map((h) => ({ id: h.id, capo: capo(h.id), ip: h.ip, mac: h.mac, nomi: [h.custom_name, h.hostname, h.dns_reverse], classificazione: h.classification, sistema: h.os_info, attribuito: h.attr_os_name, certezza: h.attr_confidence_os, visto: h.last_seen, seriale: h.serial_number?.trim() || null }));
}

export function leggiCopertura(db: Database.Database, adesso: number): Copertura {
  const segnali = (Object.keys(FONTI) as IdAgente[]).flatMap((id) => (haTabella(db, FONTI[id].tabella) ? FONTI[id].leggi(db) : []));
  // Sysmon ha la colonna appena c'è Wazuh, anche se non lo manda ancora nessuno: è da lì che si installa.
  return componi(leggiHost(db), segnali, adesso, segnali.some((s) => s.agente === "wazuh") ? ["sysmon"] : []);
}

export interface Utente { nome: string; come: string }

/** L'utente abituale di Apparati; dove non c'è (server, pochi accessi) l'account con più accessi alla tastiera in 30 giorni. */
export function leggiUtenti(db: Database.Database): Map<number, Utente> {
  const out = new Map<number, Utente>();
  if (haTabella(db, "host_accessi_utente")) {
    const righe = db.prepare(
      `SELECT host_id, account, SUM(conteggio) AS n FROM host_accessi_utente
       WHERE giorno >= date('now', '-30 days') AND fonte <> 'wazuh_rete' GROUP BY host_id, account ORDER BY n DESC`,
    ).all() as Array<{ host_id: number; account: string; n: number }>;
    for (const r of righe) {
      if (out.has(r.host_id) || eAccountDiServizio(r.account) || /^defaultuser\d*$|\$$/.test(r.account)) continue;
      out.set(r.host_id, { nome: r.account, come: eNomeAmministrativo(r.account) ? "più accessi, amministratore" : "più accessi" });
    }
  }
  for (const [id, u] of utentiAbituali(db)) {
    if (u.origine === "condiviso") out.set(id, { nome: "condiviso", come: "più persone" });
    else if (u.nome) out.set(id, { nome: u.nome, come: u.aMano ? "assegnato" : "abituale" });
  }
  return out;
}

/**
 * Il sistema scelto, per host: lo stesso di «Agenti» anche in Discovery, nella scheda e nelle reti (Riccardo, 16/12/2026).
 * Client e server passano da `sistemaDi`; gli altri apparati tengono ciò che ha letto la scansione, tranne la risposta di Samba.
 * `os_info` non si riscrive: lo usano la classificazione e le altre regole.
 */
export function leggiSistemi(db: Database.Database, adesso = Date.now()): Map<number, SistemaScelto> {
  const out = new Map<number, SistemaScelto>();
  for (const c of leggiCopertura(db, adesso).computer) {
    for (const id of c.hostIds) out.set(id, { nome: c.sistema, dedotto: c.sistemaDedotto, fonte: c.sistemaFonte });
  }
  for (const h of db.prepare("SELECT id, os_info FROM hosts WHERE os_info LIKE 'Windows 7 / Server%'").all() as Array<{ id: number; os_info: string }>) {
    if (!out.has(h.id) && RISPOSTA_DI_SAMBA.test(h.os_info.trim())) out.set(h.id, { nome: null, dedotto: false, fonte: null });
  }
  return out;
}

/** Gli host con accanto il sistema scelto. Un guasto qui non toglie la lista: resta `os_info` e lo dice il registro. */
export function conSistema<T extends { id: number }>(db: Database.Database, host: readonly T[]): Array<T & { sistema?: SistemaScelto }> {
  try {
    const s = leggiSistemi(db);
    return host.map((h) => (s.has(h.id) ? { ...h, sistema: s.get(h.id) } : h));
  } catch (e) {
    console.error("[sistema] scelta del sistema operativo:", e);
    return [...host];
  }
}
