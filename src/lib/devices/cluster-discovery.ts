/**
 * Un apparato, una riga in Discovery (Riccardo, 22/10): gli IP dello stesso cluster fisico (`hosts.physical_device_id`)
 * si accorpano sotto una riga principale. Principale = l'IP dell'apparato gestito se il cluster ne ha uno («è un
 * apparato» = `sqlApparatoDellHost`, la stessa nozione del blocco di «Rendi apparato»); con due
 * apparati il cluster è ambiguo e non si accorpa (tutte le righe restano visibili perché qualcuno lo sistemi); senza
 * apparato vale la scelta a mano (`physical_devices.primary_host_id`), poi l'IP numericamente più basso. Sola lettura.
 * Lo stato non entra nella scelta: se il principale è assente/offline e i secondari sono vivi, resta lui (la riga
 * mostra il suo stato, i secondari vivi si vedono in «+N IP»); l'apparato gestito è l'ancora, e cambiare riga con lo
 * stato farebbe ballare la riga di Discovery a ogni scansione.
 */
import type Database from "better-sqlite3";
import { ipToLong } from "@/lib/utils";
import { sqlApparatoDellHost } from "./apparato-del-cluster";
import { macAncora } from "@/lib/hosts/ancore-gruppo";
import { nomeGenerico } from "@/lib/hosts/nomi-generici";

export interface MembroCluster { host_id: number; ip: string; network_id: number; network_name: string; status: string; ha_apparato: boolean; nome?: string | null }

export interface InfoClusterDiscovery {
  /** `null` = accorpato dal gruppo di indirizzi (`multihomed_links`), senza apparato fisico censito. */
  physical_device_id: number | null;
  principale: boolean;
  principale_host_id: number;
  /** Solo sulla riga principale: gli altri IP, in ordine di IP. */
  altri: Array<Omit<MembroCluster, "ha_apparato" | "nome">>;
  /**
   * Il nome dell'apparato preso dalle sue righe (23/11/2026): quando la riga viva è un IP nuovo senza nome (le
   * telecamere passate dalla VLAN 15 alla 70), la pagina mostra questo invece dell'indirizzo.
   */
  nome?: string | null;
}

/** Il primo nome vero fra le righe: prima la principale, poi le altre; mai un nome che è solo un indirizzo. */
export function nomeDelGruppo(membri: readonly MembroCluster[], principale: number): string | null {
  const ordinati = [...membri].sort((a, b) => Number(b.host_id === principale) - Number(a.host_id === principale));
  const nomi = ordinati.map((m) => (m.nome ?? "").trim()).filter((n) => n && !/^\d{1,3}(\.\d{1,3}){3}$/.test(n) && !/^\d{1,3}$/.test(n.split(".")[0]));
  // «Mac» o «iPhone» solo se nessuna riga ha un nome che distingue.
  return nomi.find((n) => !nomeGenerico(n)) ?? nomi[0] ?? null;
}

const perIp = (a: { ip: string }, b: { ip: string }): number => ipToLong(a.ip) - ipToLong(b.ip);

/** Regola pura. null = il cluster non si accorpa (meno di 2 membri, o 2+ apparati: ambiguo). */
export function principaleDelCluster(membri: MembroCluster[], sceltoAMano: number | null): number | null {
  if (membri.length < 2) return null;
  const apparati = membri.filter((m) => m.ha_apparato);
  if (apparati.length === 1) return apparati[0].host_id;
  if (apparati.length > 1) return null;
  if (sceltoAMano != null && membri.some((m) => m.host_id === sceltoAMano)) return sceltoAMano;
  // Stesso ripiego deterministico di recomputeMultihomedLinks: l'IP più basso (a pari IP, l'id più basso).
  return [...membri].sort((a, b) => perIp(a, b) || a.host_id - b.host_id)[0].host_id;
}

/** La colonna la crea la migrazione `cluster_principale_v21`: se è fallita, si legge NULL e vale la regola senza scelta a mano. */
export function haColonnaPrincipale(db: Database.Database): boolean {
  return (db.prepare("PRAGMA table_info(physical_devices)").all() as Array<{ name: string }>).some((c) => c.name === "primary_host_id");
}

interface RigaCluster { id: number; ip: string; network_id: number; network_name: string; status: string; pd: number; scelto: number | null; ha_apparato: number | null; nome: string | null }

/** Una query sola su tutti i cluster con 2+ host; mappa host_id → info. Gli host fuori da un cluster accorpato non ci sono. */
export function leggiClusterDiscovery(db: Database.Database): Map<number, InfoClusterDiscovery> {
  const scelto = haColonnaPrincipale(db) ? "pd.primary_host_id" : "NULL";
  const righe = db.prepare(
    `SELECT h.id, h.ip, h.network_id, n.name AS network_name, h.status, h.physical_device_id AS pd, ${scelto} AS scelto,
            COALESCE(NULLIF(TRIM(h.custom_name), ''), NULLIF(TRIM(h.hostname), '')) AS nome,
            (SELECT 1 FROM network_devices nd WHERE ${sqlApparatoDellHost("nd", "h")} LIMIT 1) AS ha_apparato
       FROM hosts h
       JOIN networks n ON n.id = h.network_id
       JOIN physical_devices pd ON pd.id = h.physical_device_id
      WHERE h.physical_device_id IN (
        SELECT physical_device_id FROM hosts WHERE physical_device_id IS NOT NULL GROUP BY physical_device_id HAVING COUNT(*) > 1)`,
  ).all() as RigaCluster[];

  const perCluster = new Map<number, { scelto: number | null; membri: MembroCluster[] }>();
  for (const r of righe) {
    let g = perCluster.get(r.pd);
    if (!g) {
      g = { scelto: r.scelto, membri: [] };
      perCluster.set(r.pd, g);
    }
    g.membri.push({ host_id: r.id, ip: r.ip, network_id: r.network_id, network_name: r.network_name, status: r.status, ha_apparato: r.ha_apparato === 1, nome: r.nome });
  }

  const mappa = new Map<number, InfoClusterDiscovery>();
  for (const [pd, { scelto: s, membri }] of perCluster) {
    const p = principaleDelCluster(membri, s);
    if (p == null) continue;
    const altri = membri
      .filter((m) => m.host_id !== p)
      .sort(perIp)
      .map((m) => ({ host_id: m.host_id, ip: m.ip, network_id: m.network_id, network_name: m.network_name, status: m.status }));
    for (const m of membri) {
      const principale = m.host_id === p;
      mappa.set(m.host_id, { physical_device_id: pd, principale, principale_host_id: p, altri: principale ? altri : [], nome: nomeDelGruppo(membri, p) });
    }
  }
  aggiungiGruppiDiIndirizzi(db, mappa);
  return mappa;
}

/**
 * I gruppi di indirizzi (`multihomed_links`: stesso seriale, nome o MAC su reti diverse) accorpano anche loro
 * (Riccardo, 12/11/2026: «molti dei router mikrotik erano semplicemente degli ip aggiuntivi rispetto al principale…
 * nella vista discovery contano gli oggetti non gli ip»). Su DTS i MikroTik non avevano un apparato fisico censito,
 * quindi restavano una riga per indirizzo. Un gruppo che tocca un cluster fisico già accorpato si lascia a quello.
 * Prudenza: un gruppo con più di due MAC veri diversi non si accorpa. I gruppi nascono anche da seriali ereditati e
 * da nomi di modello, e nascondere una riga è peggio che mostrarne una di troppo.
 */
const MAX_MAC_VERI_PER_ACCORPARE = 2;
/** Un PC di AD (nome unico nel dominio) ha spesso Wi-Fi, cavo e dock: tre MAC veri sono normali (SURFACE-ALAIN, 23/11). */
const MAX_MAC_VERI_PC_AD = 4;
function aggiungiGruppiDiIndirizzi(db: Database.Database, mappa: Map<number, InfoClusterDiscovery>): void {
  let righe: Array<{ group_id: string; match_type: string; is_primary: number; id: number; ip: string; nome: string | null; mac: string | null; network_id: number; network_name: string; status: string; ha_apparato: number | null }>;
  try {
    righe = db.prepare(
      `SELECT ml.group_id, ml.match_type, ml.is_primary, h.id, h.ip, COALESCE(NULLIF(TRIM(h.custom_name), ''), NULLIF(TRIM(h.hostname), '')) AS nome, h.mac, h.network_id, n.name AS network_name, h.status,
              (SELECT 1 FROM network_devices nd WHERE ${sqlApparatoDellHost("nd", "h")} LIMIT 1) AS ha_apparato
         FROM multihomed_links ml
         JOIN hosts h ON h.id = ml.host_id
         JOIN networks n ON n.id = h.network_id`,
    ).all() as typeof righe;
  } catch {
    return; // tabella assente su un archivio vecchio: restano i soli cluster fisici
  }
  // I nomi dei PC di AD (non server, abilitati): un gruppo che ne contiene uno è un PC, comunque sia stato salvato
  // (PC-LasagniF era «seriale» e restava su due righe, 23/11/2026).
  const nomiPcAd = new Set<string>();
  try {
    for (const r of db.prepare("SELECT lower(replace(sam_account_name, '$', '')) AS n FROM ad_computers WHERE enabled = 1 AND COALESCE(operating_system, '') NOT LIKE '%Server%'").all() as Array<{ n: string }>) nomiPcAd.add(r.n);
  } catch { /* ad_computers assente: nessun PC di AD */ }
  const perGruppo = new Map<string, { primario: number | null; membri: MembroCluster[]; mac: Set<string>; pcAd: boolean }>();
  for (const r of righe) {
    let g = perGruppo.get(r.group_id);
    if (!g) {
      g = { primario: null, membri: [], mac: new Set(), pcAd: false };
      perGruppo.set(r.group_id, g);
    }
    const vero = macAncora(r.mac);
    if (vero) g.mac.add(vero);
    if (r.is_primary === 1) g.primario = r.id;
    if (r.match_type === "ad_dns" || nomiPcAd.has((r.nome ?? "").trim().toLowerCase().split(".")[0])) g.pcAd = true;
    g.membri.push({ host_id: r.id, ip: r.ip, network_id: r.network_id, network_name: r.network_name, status: r.status, ha_apparato: r.ha_apparato === 1, nome: r.nome });
  }
  for (const { primario, membri, mac, pcAd } of perGruppo.values()) {
    if (mac.size > (pcAd ? MAX_MAC_VERI_PC_AD : MAX_MAC_VERI_PER_ACCORPARE)) continue;
    if (membri.some((m) => mappa.has(m.host_id))) continue;
    // PC di AD: la principale la sceglie il motore dei gruppi (la riga viva), anche con più apparati gestiti, che lì
    // sono lo stesso PC a indirizzi diversi e non rendono il gruppo ambiguo (23/11/2026).
    const p = pcAd && primario != null && membri.some((m) => m.host_id === primario) ? primario : principaleDelCluster(membri, primario);
    if (p == null) continue;
    const altri = membri
      .filter((m) => m.host_id !== p)
      .sort(perIp)
      .map((m) => ({ host_id: m.host_id, ip: m.ip, network_id: m.network_id, network_name: m.network_name, status: m.status }));
    for (const m of membri) {
      const principale = m.host_id === p;
      mappa.set(m.host_id, { physical_device_id: null, principale, principale_host_id: p, altri: principale ? altri : [], nome: nomeDelGruppo(membri, p) });
    }
  }
}
