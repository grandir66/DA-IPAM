/**
 * Le letture di «Macchine»: solo dati che IPAM ha già salvato, nessuna connessione agli hypervisor. Proxmox sta in
 * `network_devices.last_proxmox_scan_result`; VMware e Hyper-V solo negli snapshot dei collector (`acquisition_snapshots`).
 */
import { gunzipSync } from "node:zlib";
import type Database from "better-sqlite3";
import { z } from "zod";
import { vcenterSchema, virtualizationSchema } from "@/lib/acquisition/vmware-schema";
import { clusterNodesSchema, guestsSchema } from "@/lib/acquisition/sistema-schema";
import { etichettaFunzione } from "@/lib/classification/funzioni";
import { funzioniPerHost } from "@/lib/classification/funzioni-db";
import { usataAdessoDb } from "@/lib/credentials/apparato-archivio";
import { tipoScheda } from "@/lib/scheda/tipo-scheda";
import type { VmAbbinata } from "@/lib/scheda/abbinamento-proxmox";
import { vistaPerScheda } from "./scheda";
import { componi, type HypervisorNoto, type Pagina, type ServizioMacchina } from "./componi";
import { daHyperv, daProxmox, daVcenter, daVmware, type ExtraProxmox, type LetturaHypervisor } from "./modello";

/** Gli abbinamenti a mano macchina → host. Nasce al primo uso, come `host_funzioni`. */
export function assicuraTabellaAbbinamenti(db: Database.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS macchina_host (
    chiave TEXT PRIMARY KEY,
    host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
    messo_il TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

/** `hostId` null = toglie l'abbinamento a mano. false se l'host non esiste. */
export function abbinaAMano(db: Database.Database, chiave: string, hostId: number | null): boolean {
  assicuraTabellaAbbinamenti(db);
  if (hostId === null) { db.prepare("DELETE FROM macchina_host WHERE chiave = ?").run(chiave); return true; }
  if (!db.prepare("SELECT 1 FROM hosts WHERE id = ?").get(hostId)) return false;
  db.prepare("INSERT INTO macchina_host (chiave, host_id) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET host_id = excluded.host_id, messo_il = datetime('now')").run(chiave, hostId);
  return true;
}

export interface Apparato { id: number; name: string; host: string; host_id: number | null; classification: string | null; device_type: string | null; vendor: string | null; scan_target: string | null; last_proxmox_scan_result: string | null }

const identita = z.object({ data: z.object({ firmware: z.string().nullable().optional() }).nullable().optional() });
const sezione = <T extends z.ZodType>(data: T) => z.object({ data });

/**
 * L'ultimo snapshot del collector in cui quella sezione si è letta. Si apre solo la parte che serve (gli altri dati di un
 * server Windows sono migliaia di righe). Un payload guasto è un errore, non «nessuna macchina».
 */
function ultimoSnapshot(db: Database.Database, deviceId: number, collector: string, nomeSezione: string): { lettoIl: string; json: Record<string, unknown> } | null {
  const r = db.prepare(
    `SELECT payload FROM acquisition_snapshots WHERE device_id = ? AND collector = ?
       AND json_extract(section_status, '$.' || ?) IN ('ok', 'partial') ORDER BY finished_at DESC, id DESC LIMIT 1`,
  ).get(deviceId, collector, nomeSezione) as { payload: Buffer } | undefined;
  if (!r) return null;
  const json = JSON.parse(gunzipSync(r.payload).toString("utf8")) as Record<string, unknown>;
  return { lettoIl: String(json.collected_at), json };
}

const versione = (json: Record<string, unknown>): string | null => identita.safeParse(json.identity).data?.data?.firmware ?? null;

/** Le letture di un apparato: più d'una solo per un vCenter (una per cluster). Lancia se il dato salvato è illeggibile. */
export function lettureApparato(db: Database.Database, a: Apparato): LetturaHypervisor[] {
  const vc = ultimoSnapshot(db, a.id, "vmware-vcenter", "vcenter");
  if (vc) return daVcenter(a.id, sezione(vcenterSchema).parse(vc.json.vcenter).data, vc.lettoIl, versione(vc.json));
  const l = letturaApparato(db, a);
  return l ? [l] : [];
}

/** La lettura di un apparato, o null se nessuna fonte ne ha una. Lancia se il dato salvato è illeggibile. */
export function letturaApparato(db: Database.Database, a: Apparato): LetturaHypervisor | null {
  if (a.last_proxmox_scan_result) {
    let extra: ExtraProxmox | null = null;
    const s = ultimoSnapshot(db, a.id, "proxmox-ve", "cluster_nodes");
    if (s) {
      const n = sezione(clusterNodesSchema).safeParse(s.json.cluster_nodes);
      const g = sezione(guestsSchema).safeParse(s.json.guests);
      extra = { lettoIl: s.lettoIl, nodi: n.data?.data ?? [], guests: g.data?.data ?? [] };
    }
    const px = daProxmox(a.id, a.last_proxmox_scan_result, extra);
    if (px) return px;
  }
  const v = virtualizzazione(db, a.id);
  if (v) return daVmware(a.id, a.name, v.dati, v.lettoIl, v.versione);
  const w = ultimoSnapshot(db, a.id, "windows", "guests");
  return w ? daHyperv(a.id, a.name, sezione(guestsSchema).parse(w.json.guests).data, w.lettoIl, versione(w.json)) : null;
}

export function virtualizzazione(db: Database.Database, deviceId: number) {
  const s = ultimoSnapshot(db, deviceId, "vmware-esxi", "virtualization");
  return s ? { dati: sezione(virtualizationSchema).parse(s.json.virtualization).data, lettoIl: s.lettoIl, versione: versione(s.json) } : null;
}

const COLONNE = "id, name, host, host_id, classification, device_type, vendor, scan_target, last_proxmox_scan_result";
export const apparato = (db: Database.Database, id: number): Apparato | null =>
  (db.prepare(`SELECT ${COLONNE} FROM network_devices WHERE id = ?`).get(id) as Apparato | undefined) ?? null;

function serviziPerHost(db: Database.Database): Map<number, ServizioMacchina[]> {
  const righe = db.prepare(
    `SELECT DISTINCT COALESCE(a.host_id, n.host_id) AS host_id, s.id, s.name AS nome
       FROM service_asset_dependencies d JOIN services s ON s.id = d.service_id JOIN inventory_assets a ON a.id = d.asset_id
       LEFT JOIN network_devices n ON n.id = a.network_device_id
      WHERE s.stato <> 'dismesso' AND COALESCE(a.host_id, n.host_id) IS NOT NULL`,
  ).all() as Array<{ host_id: number; id: number; nome: string }>;
  const out = new Map<number, ServizioMacchina[]>();
  for (const r of righe) out.set(r.host_id, [...(out.get(r.host_id) ?? []), { id: r.id, nome: r.nome }]);
  return out;
}

export function leggiMacchine(db: Database.Database): Pagina {
  assicuraTabellaAbbinamenti(db);
  const letture: LetturaHypervisor[] = [];
  const hypervisor: HypervisorNoto[] = [];
  const hosts = db.prepare("SELECT id, ip, mac, hostname, custom_name, classification, last_seen FROM hosts").all() as Array<{ id: number; ip: string; mac: string | null; hostname: string | null; custom_name: string | null; classification: string | null; last_seen: string | null }>;
  const perIp = new Map(hosts.map((h) => [h.ip, h.id]));
  for (const a of db.prepare(`SELECT ${COLONNE} FROM network_devices WHERE enabled = 1 ORDER BY id`).all() as Apparato[]) {
    let l: LetturaHypervisor | null = null;
    let guasto: string | undefined;
    try {
      const tutte = lettureApparato(db, a);
      letture.push(...tutte.slice(1));
      l = tutte[0] ?? null;
    } catch (e) {
      console.error(`[macchine] lettura salvata dell'apparato #${a.id} illeggibile:`, e instanceof Error ? e.message.slice(0, 200) : "errore sconosciuto");
      guasto = "l'ultima lettura salvata non si apre: rifalla con «Aggiorna» dalla scheda";
    }
    const tipo = tipoScheda({ gestito: true, classification: a.classification, device_type: a.device_type, vendor: a.vendor, scan_target: a.scan_target });
    if (l) letture.push(l);
    if (!l && !guasto && tipo !== "hypervisor") continue;
    const principale = l || guasto ? null : usataAdessoDb(db, a.id).find((u) => u.ruolo === "principale");
    hypervisor.push({ deviceId: a.id, hostId: a.host_id ?? perIp.get(a.host) ?? null, nome: a.name, ip: a.host, senzaCredenziale: !l && !guasto && !principale?.nome, ...(guasto ? { guasto } : {}) });
  }
  // Riconosciuti come hypervisor, ma mai diventati un apparato gestito.
  const gestiti = new Set(hypervisor.map((h) => h.hostId));
  const tuttiIp = new Set((db.prepare("SELECT host FROM network_devices").all() as Array<{ host: string }>).map((d) => d.host));
  for (const h of hosts) if (h.classification === "hypervisor" && !gestiti.has(h.id) && !tuttiIp.has(h.ip)) {
    hypervisor.push({ deviceId: null, hostId: h.id, nome: h.custom_name || h.hostname || h.ip, ip: h.ip, senzaCredenziale: true });
  }
  return componi({
    letture, hypervisor,
    hosts: hosts.map((h) => ({ id: h.id, ip: h.ip, mac: h.mac, nomi: [h.hostname, h.custom_name], visto: h.last_seen })),
    reti: (db.prepare("SELECT cidr, name AS nome, vlan_id AS vlan FROM networks").all() as Array<{ cidr: string; nome: string; vlan: number | null }>),
    funzioni: new Map(Object.entries(funzioniPerHost(db)).map(([id, f]) => [Number(id), f.map((x) => ({ slug: x.funzione, etichetta: etichettaFunzione(x.funzione) }))])),
    servizi: serviziPerHost(db),
    aMano: new Map((db.prepare("SELECT chiave, host_id FROM macchina_host").all() as Array<{ chiave: string; host_id: number }>).map((r) => [r.chiave, r.host_id])),
  });
}

/** Gli apparati fra cui scegliere per l'abbinamento a mano: per nome o indirizzo, i primi 20. */
export function cercaHost(db: Database.Database, q: string): Array<{ id: number; ip: string; nome: string | null }> {
  const t = `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db.prepare(
    `SELECT id, ip, COALESCE(NULLIF(custom_name, ''), hostname) AS nome FROM hosts
      WHERE ip LIKE @t ESCAPE '\\' OR hostname LIKE @t ESCAPE '\\' OR custom_name LIKE @t ESCAPE '\\' ORDER BY nome IS NULL, nome, ip LIMIT 20`,
  ).all({ t }) as Array<{ id: number; ip: string; nome: string | null }>;
}

/** VMware o Hyper-V nella forma della scheda; null per Proxmox (che ha la sua scansione) e per chi non ha letture. */
export function vistaSalvata(db: Database.Database, a: Apparato) {
  if (a.last_proxmox_scan_result) return null;
  // Un vCenter nella sua scheda: tutti gli host come nodi e tutte le macchine, in un elenco solo.
  const vc = lettureApparato(db, a);
  if (vc.length > 0 && vc[0].gestore) return vistaPerScheda({ ...vc[0], nodi: vc.flatMap((x) => x.nodi), macchine: vc.flatMap((x) => x.macchine) }, null);
  const l = letturaApparato(db, a);
  return l ? vistaPerScheda(l, l.piattaforma === "vmware" ? virtualizzazione(db, a.id)?.dati ?? null : null) : null;
}

/** Quale host è ogni macchina dell'apparato, con le stesse regole di «Macchine» (abbinamenti a mano compresi), per la tabella della scheda. */
export function abbinateDellApparato(db: Database.Database, a: Apparato): VmAbbinata[] {
  const l = letturaApparato(db, a);
  if (!l) return [];
  const px = l.piattaforma === "proxmox";
  const tutte = leggiMacchine(db).macchine;
  return l.macchine.flatMap((m, i) => {
    const p = tutte.find((x) => (px ? x.numero === m.numero && x.nodo === m.nodo && x.nome === m.nome : x.chiave === m.chiave));
    return p?.hostId != null ? [{ vmid: px ? (m.numero as number) : i + 1, node: m.nodo, host_id: p.hostId, hostname: null }] : [];
  });
}
