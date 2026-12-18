/**
 * Un asset, una riga (Riccardo, 16/12/2026: «deve esserci un job di clean e di update delle macchine che si presentano con
 * nuovo IP o nuovo MAC su altre reti; deve essere identificata la macchina, l'oggetto, l'asset»).
 *
 * Quando la stessa macchina compare a un altro indirizzo, quello che è suo (asset, apparato, credenziali, nome scritto a
 * mano, chi la usa, sessioni remote…) passa alla riga di adesso, e il vecchio indirizzo va in archivio, da dove si recupera.
 * La pulizia di `pulizia.ts` invece teneva per sempre una riga con qualcosa di legato.
 *
 * Gira ogni mezz'ora (cron in `server.ts`, lontano dai giri rapidi che tengono le reti) e nel giro notturno `pulizia_host`,
 * e solo se quel lavoro è acceso. Non sta in fondo alla Discovery: i giri rapidi non ci passano, e la rete in scansione è chiusa. Chi sono le righe
 * dello stesso oggetto lo dice il motore dei gruppi (`recomputeMultihomedLinks`); qui si decide solo quali sono indirizzi
 * passati, con prudenza: un server o un router ha più indirizzi insieme, non uno dopo l'altro.
 */
import type Database from "better-sqlite3";
import { parseDbDate } from "@/lib/db-date";
// Statico: mai db-tenant con un import dinamico (ADR 0002).
import { getActiveTenants } from "@/lib/db-hub";
import { getCurrentTenantCode, getTenantDb, recomputeMultihomedLinks, runInTenantTransaction, withTenant } from "@/lib/db-tenant";
import { seguiIpVivoPc } from "@/lib/devices/stesso-pc-apparati";
import { giroSullaRete } from "@/lib/scanner/network-scan-lock";
import { macPrivato } from "./cambio-inquilino";
import { dbCorrente } from "./db-corrente";
import { macOggetto, nomiPropri } from "./identita-computer";
import { archiviaHost } from "./pulizia-archivio";
import { creaHostDaAgenti, type Esito as EsitoAgenti } from "./da-agenti";
import { pulisciDatiOrfani } from "./dati-orfani";
import { recomputeAttributionForDb } from "@/lib/attribution/recompute";
import { ricollegaAgentiWazuh } from "@/lib/integrations/wazuh-aggancio";
import { riabbinaEset } from "@/lib/integrations/eset-abbina";

/** Di quanto la riga di adesso dev'essere stata vista dopo: un portatile passa dal cavo al Wi-Fi nello stesso giorno. */
export const ORE_DI_STACCO = 24;

export interface Passaggio { da: number; daIp: string; a: number; aIp: string; nome: string; prova: "agente o dominio" | "stesso MAC" | "stesso nome" }
export interface PianoAsset { passaggi: Passaggio[]; fermi: Array<{ id: number; ip: string; perche: string }> }

interface Riga {
  id: number; network_id: number; ip: string; mac: string | null; hostname: string | null; custom_name: string | null; status: string | null; last_seen: string | null;
  classe: string; gruppo: string; tipo: string; unione: number; recuperato: number; apparati: number; asset: number;
}

/** Una scheda asset creata dalla regola automatica e mai toccata da una persona: la sola che, doppia, si può unire all'altra. */
const ASSET_AUTOMATICO = `(COALESCE(ia.last_sync_source, '') = 'regola_apparati' AND COALESCE(ia.asset_tag, '') = '' AND ia.asset_assignee_id IS NULL
  AND ia.utente_assegnatario_id IS NULL AND ia.location_id IS NULL AND ia.business_owner_id IS NULL AND ia.technical_owner_id IS NULL
  AND COALESCE(ia.note_tecniche, '') = '' AND ia.prezzo_acquisto IS NULL AND ia.data_acquisto IS NULL)`;

const PERSONALI = new Set(["workstation", "notebook", "smartphone", "tablet"]);
const quando = (s: string | null): number => (s ? parseDbDate(s).getTime() : NaN);

function prova(vecchia: Riga, nuova: Riga): Passaggio["prova"] | null {
  if (vecchia.classe && !PERSONALI.has(vecchia.classe) && vecchia.network_id !== nuova.network_id) return null;
  const altro = vecchia.classe !== "" && !PERSONALI.has(vecchia.classe);
  if (vecchia.tipo === "ad_dns" && nuova.tipo === "ad_dns") return "agente o dominio";
  const na = nomiPropri([vecchia.hostname, vecchia.custom_name]), nb = nomiPropri([nuova.hostname, nuova.custom_name]);
  const stessoNome = na.some((n) => nb.includes(n));
  if (na.length > 0 && nb.length > 0 && !stessoNome) return null;
  const m = macOggetto(vecchia.mac);
  const personale = PERSONALI.has(vecchia.classe) || PERSONALI.has(nuova.classe);
  if (m && m === macOggetto(nuova.mac) && (vecchia.network_id === nuova.network_id || personale || stessoNome)) return "stesso MAC";
  // Un NAS o un server con due porte ha lo stesso nome su due MAC: lì il nome non basta.
  return !altro && stessoNome && macPrivato(vecchia.mac) ? "stesso nome" : null;
}

export function pianoAsset(db: Database.Database): PianoAsset {
  const righe = db.prepare(`
    SELECT h.id, h.network_id, h.ip, h.mac, h.hostname, h.custom_name, h.status, h.last_seen, COALESCE(NULLIF(h.classification, 'unknown'), '') AS classe,
      ml.group_id AS gruppo, ml.match_type AS tipo,
      EXISTS (SELECT 1 FROM topology_unioni tu WHERE tu.membro = 'host:' || h.id AND tu.tolto_il IS NULL) AS unione,
      EXISTS (SELECT 1 FROM hosts_archivio a WHERE a.nuovo_host_id = h.id) AS recuperato,
      (SELECT COUNT(*) FROM network_devices nd WHERE nd.host_id = h.id OR (nd.host_id IS NULL AND nd.host = h.ip)) AS apparati,
      (SELECT COUNT(*) FROM inventory_assets ia WHERE ia.host_id = h.id AND NOT ${ASSET_AUTOMATICO}) AS asset
    FROM hosts h JOIN multihomed_links ml ON ml.host_id = h.id`).all() as Riga[];
  const gruppi = new Map<string, Riga[]>();
  for (const r of righe) (gruppi.get(r.gruppo) ?? gruppi.set(r.gruppo, []).get(r.gruppo)!).push(r);
  const piano: PianoAsset = { passaggi: [], fermi: [] };
  for (const g of gruppi.values()) {
    // Lo stesso MAC su due indirizzi vivi è un router o un server con più indirizzi, non una macchina che si sposta.
    const vivi = g.filter((r) => r.status === "online").map((r) => macOggetto(r.mac));
    const condivisi = new Set(vivi.filter((m, i) => m && vivi.indexOf(m) !== i));
    const nuova = [...g].filter((r) => Number.isFinite(quando(r.last_seen)))
      .sort((a, b) => Number(b.status === "online") - Number(a.status === "online") || quando(b.last_seen) - quando(a.last_seen) || a.id - b.id)[0];
    if (!nuova) continue;
    let conApparato = nuova.apparati, conAsset = nuova.asset;
    for (const r of [...g].sort((a, b) => quando(b.last_seen) - quando(a.last_seen) || a.id - b.id)) {
      if (r.id === nuova.id || r.status === "online" || !(quando(nuova.last_seen) - quando(r.last_seen) >= ORE_DI_STACCO * 3_600_000)) continue;
      if (condivisi.has(macOggetto(r.mac))) continue;
      const p = prova(r, nuova);
      if (!p) continue;
      const perche = r.unione ? "unito a mano" : r.recuperato ? "recuperato a mano"
        : r.apparati > 0 && conApparato + r.apparati > 1 ? "due apparati per la stessa macchina"
          : r.asset > 0 && conAsset + r.asset > 1 ? "due asset compilati a mano per la stessa macchina" : null;
      if (perche) { piano.fermi.push({ id: r.id, ip: r.ip, perche }); continue; }
      conApparato += r.apparati;
      conAsset += r.asset;
      piano.passaggi.push({ da: r.id, daIp: r.ip, a: nuova.id, aIp: nuova.ip, nome: r.custom_name?.trim() || nuova.hostname?.trim() || r.hostname?.trim() || nuova.ip, prova: p });
    }
  }
  return piano;
}

/**
 * Copie di un indirizzo già archiviato: stessa rete, stesso IP, stesso MAC, mai più visto da allora, e niente di legato.
 * Le rifaceva il sensore trunk dalla sua memoria (corretto il 16/12/2026); qui si tolgono quelle rimaste.
 */
function copieDiArchiviati(db: Database.Database): Array<{ id: number; motivo: "assente" | "cambio_ip"; dettaglio: string | null }> {
  return db.prepare(`
    SELECT h.id, a.motivo, a.dettaglio FROM hosts h
    JOIN hosts_archivio a ON a.id = (SELECT MAX(x.id) FROM hosts_archivio x WHERE x.network_id = h.network_id AND x.ip = h.ip AND x.recuperato_il IS NULL
      AND x.mac_hex = upper(replace(h.mac, ':', '')) AND x.archiviato_il >= h.last_seen)
    WHERE h.status <> 'online' AND TRIM(COALESCE(h.custom_name, '')) = '' AND COALESCE(h.known_host, 0) = 0 AND COALESCE(h.classification_manual, 0) = 0
      AND NOT EXISTS (SELECT 1 FROM hosts_archivio r WHERE r.nuovo_host_id = h.id)
      AND NOT EXISTS (SELECT 1 FROM network_devices nd WHERE nd.host_id = h.id)
      AND NOT EXISTS (SELECT 1 FROM inventory_assets ia WHERE ia.host_id = h.id)
      AND NOT EXISTS (SELECT 1 FROM host_credentials hc WHERE hc.host_id = h.id)
      AND NOT EXISTS (SELECT 1 FROM topology_unioni tu WHERE tu.membro = 'host:' || h.id AND tu.tolto_il IS NULL)`).all() as ReturnType<typeof copieDiArchiviati>;
}

/**
 * Le tabelle che parlano della macchina e la seguono. Restano fuori, e se ne vanno con l'indirizzo, quelle che parlano
 * dell'indirizzo (stato, scansioni, porte, ARP, DHCP, prove della classificazione): sulla riga nuova direbbero il falso.
 */
const DELLA_MACCHINA = [
  "host_credentials", "host_accessi_utente", "host_funzioni", "host_profilo_rilievi", "accesso_windows_esiti", "software_scans", "patch_operations",
  "mc_node", "mc_remote_session", "mc_command_log", "mobile_devices", "inv_agent_report", "inv_agent_endpoint", "wazuh_agent",
] as const;

/** Ciò che dice quale scheda è, non com'è la macchina: non passa da una scheda all'altra. */
const PROPRIE_DELLA_SCHEDA = new Set(["id", "asset_id", "host_id", "ip_address", "created_at", "updated_at", "last_sync_at", "last_sync_source"]);

/**
 * Più schede asset sulla stessa macchina: ne resta una, la più vecchia fra quelle di una persona. Si tolgono quelle
 * automatiche, e quelle con lo stesso nome e senza un assegnatario o un'etichetta diversi; la copia intera va nel registro.
 */
function unisciAsset(db: Database.Database, hostId: number): void {
  const schede = db.prepare(`SELECT ia.*, ${ASSET_AUTOMATICO} AS automatico FROM inventory_assets ia WHERE ia.host_id = ? ORDER BY automatico, ia.id`).all(hostId) as Array<Record<string, unknown> & { id: number; automatico: number }>;
  const [resta, ...altre] = schede;
  const corto = (v: unknown) => String(v ?? "").trim().toLowerCase().split(".")[0];
  const pieno = (v: unknown) => v !== null && v !== undefined && v !== "";
  for (const { automatico, ...via } of altre) {
    // Su un indirizzo riusato la scheda automatica può essere di un'altra macchina: si toglie, ma i dati non passano.
    const stessoNome = corto(via.hostname) !== "" && corto(via.hostname) === corto(resta.hostname);
    const contrasto = ["asset_assignee_id", "asset_tag"].some((c) => pieno(via[c]) && pieno(resta[c]) && via[c] !== resta[c]);
    if (!automatico && (!stessoNome || contrasto)) continue;
    db.prepare("INSERT INTO inventory_audit_log (asset_id, user_id, action, field_name, old_value, new_value) VALUES (?, NULL, 'update', 'unione', ?, 'stessa macchina')").run(resta.id, JSON.stringify(via));
    for (const t of ["inventory_audit_log", "service_asset_dependencies"]) db.prepare(`UPDATE OR IGNORE ${t} SET asset_id = ? WHERE asset_id = ?`).run(resta.id, via.id);
    db.prepare("DELETE FROM inventory_assets WHERE id = ?").run(via.id);
    if (!stessoNome) continue;
    for (const [c, v] of Object.entries(via)) {
      if (PROPRIE_DELLA_SCHEDA.has(c) || !pieno(v) || pieno(resta[c])) continue;
      db.prepare(`UPDATE inventory_assets SET "${c}" = ? WHERE id = ?`).run(v, resta.id);
      resta[c] = v;
    }
  }
}

/** Dopo che l'apparato ha seguito il PC, la sua scheda può trovarsi accanto a quella che c'era già. */
export function unisciAssetDoppi(db: Database.Database): void {
  const ids = db.prepare("SELECT host_id FROM inventory_assets WHERE host_id IS NOT NULL GROUP BY host_id HAVING COUNT(*) > 1").pluck().all() as number[];
  for (const id of ids) db.transaction(() => unisciAsset(db, id))();
}

/** Porta sulla riga di adesso ciò che è della macchina. Dove la riga nuova ha già il suo, vince il suo. */
export function passaAllaRigaNuova(db: Database.Database, p: Pick<Passaggio, "da" | "a" | "daIp" | "aIp">): void {
  const presenti = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((r) => r.name));
  for (const t of DELLA_MACCHINA) if (presenti.has(t)) db.prepare(`UPDATE OR IGNORE "${t}" SET host_id = ? WHERE host_id = ?`).run(p.a, p.da);
  db.prepare("UPDATE inventory_assets SET host_id = ?, ip_address = ?, updated_at = datetime('now') WHERE host_id = ?").run(p.a, p.aIp, p.da);
  unisciAsset(db, p.a);
  db.prepare("UPDATE network_devices SET host_id = ?, host = ?, updated_at = datetime('now') WHERE host_id = ? OR (host_id IS NULL AND host = ?)").run(p.a, p.aIp, p.da, p.daIp);
  const colonne = new Set((db.prepare("PRAGMA table_info(hosts)").all() as Array<{ name: string }>).map((c) => c.name));
  const dai = (c: string) => `(SELECT v."${c}" FROM hosts v WHERE v.id = @da)`;
  for (const c of ["custom_name", "inventory_code", "physical_device_id"]) {
    if (colonne.has(c)) db.prepare(`UPDATE hosts SET "${c}" = ${dai(c)} WHERE id = @a AND COALESCE(TRIM("${c}"), '') = ''`).run({ da: p.da, a: p.a });
  }
  db.prepare(`UPDATE hosts SET known_host = 1 WHERE id = @a AND ${dai("known_host")} = 1`).run({ da: p.da, a: p.a });
  db.prepare(`UPDATE hosts SET classification = ${dai("classification")}, classification_manual = 1 WHERE id = @a AND COALESCE(classification_manual, 0) = 0 AND ${dai("classification_manual")} = 1`).run({ da: p.da, a: p.a });
}

export interface EsitoAsset { passati: Passaggio[]; fermi: PianoAsset["fermi"]; rinviati: number; copie: number; daAgenti: EsitoAgenti[] }

/** Il giro sul cliente del contesto. `null` = la pulizia è spenta: non si tocca niente. */
export function giroAsset(da = "job"): EsitoAsset | null {
  const db = dbCorrente();
  if (!db.prepare("SELECT 1 FROM scheduled_jobs WHERE job_type = 'pulizia_host' AND enabled = 1").get()) return null;
  // Prima gli agenti senza host (18/12): nascono qui, si agganciano, e il giro sotto li fonde con la scansione.
  const daAgenti = creaHostDaAgenti(db);
  if (daAgenti.some((x) => x.crea)) { ricollegaAgentiWazuh(db); riabbinaEset(db); }
  // Seriale e sistema di un altro PC rimasti su questa riga (18/12): via, poi la classificazione si rifà.
  for (const o of pulisciDatiOrfani(db)) recomputeAttributionForDb(db, o.host, "scan");
  recomputeMultihomedLinks();
  const tenant = getCurrentTenantCode();
  const { passaggi, fermi } = pianoAsset(db);
  const esito: EsitoAsset = { passati: [], fermi, rinviati: 0, copie: 0, daAgenti };
  // L'archivio vuole una riga spenta: «unknown» qui è un indirizzo mai provato, di una macchina vista altrove dopo.
  const spegni = db.prepare("UPDATE hosts SET status = 'offline' WHERE id = ? AND status = 'unknown'");
  const rete = db.prepare("SELECT network_id FROM hosts WHERE id = ?").pluck();
  for (const p of passaggi) {
    const n = rete.get(p.da) as number | undefined;
    if (n === undefined || (tenant !== null && giroSullaRete(tenant, n) !== undefined)) { esito.rinviati++; continue; }
    runInTenantTransaction(() => {
      // Nello stesso COMMIT, o tutto o niente. La riga vecchia resta com'era: l'archivio la fotografa intera.
      passaAllaRigaNuova(db, p);
      spegni.run(p.da);
      archiviaHost(p.da, "cambio_ip", `stessa macchina (${p.prova}), ora ${p.aIp}`, da);
    });
    esito.passati.push(p);
  }
  let copie = 0;
  for (const c of copieDiArchiviati(db)) {
    const n = rete.get(c.id) as number;
    if (tenant !== null && giroSullaRete(tenant, n) !== undefined) { esito.rinviati++; continue; }
    runInTenantTransaction(() => { spegni.run(c.id); archiviaHost(c.id, c.motivo, c.dettaglio ?? "", da); });
    copie++;
  }
  esito.copie = copie;
  if (esito.passati.length + copie > 0) recomputeMultihomedLinks();
  return esito;
}

/** Il giro della mezz'ora, cliente per cliente. Nel journal solo numeri: i nomi stanno nel registro della pulizia. */
export async function giroAssetTutti(): Promise<void> {
  for (const { codice_cliente: code } of getActiveTenants()) {
    try {
      const g = await withTenant(code, () => {
        const esito = giroAsset();
        if (esito) {
          seguiIpVivoPc(getTenantDb(code));
          unisciAssetDoppi(getTenantDb(code));
        }
        return esito;
      });
      const nati = g?.daAgenti.filter((x) => x.crea).length ?? 0;
      if (g && g.passati.length + g.copie + g.rinviati + nati > 0) console.info(`[asset] cliente ${code}: ${g.passati.length} macchine su un nuovo indirizzo, ${g.copie} copie di indirizzi già archiviati, ${g.rinviati} rinviate, ${nati} nate dagli agenti`);
    } catch (e) {
      console.error(`[asset] cliente ${code}:`, e instanceof Error ? e.message : "errore");
    }
  }
}
