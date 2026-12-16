/**
 * A quale computer appartiene un agente (Wazuh, ESET): una regola sola.
 *
 * Riccardo, 16/12/2026: «il collegamento deve essere con l'oggetto, né con l'IP neppure col MAC address, che potrebbe
 * cambiare al cambiare del tipo di rete: Wi-Fi, cablata, docking, VPN», detto per Active Directory ed esteso lo stesso
 * giorno agli agenti. Supera l'ordine del 17/11 (MAC, seriale, nome). Adesso:
 *  1. il nome che la macchina dà di sé;
 *  2. il seriale dell'hardware, se l'host non porta già il nome di un'altra macchina (il seriale resta scritto
 *     sull'indirizzo anche quando ci arriva un altro PC);
 *  3. solo fra macchine virtuali, la scheda virtuale: fa parte della VM, non di un dock. Serve ai server che in IPAM portano
 *     il nome del servizio e non quello della macchina.
 * L'IP non aggancia mai. Più righe dello stesso computer non sono un'ambiguità: vale la principale.
 */
import type Database from "better-sqlite3";
import { NOME_GENERICO } from "./copertura";

export type MotivoAggancio = "nome" | "seriale" | "mac" | "nessuno" | "ambiguo";
export interface Aggancio { host_id: number | null; per: MotivoAggancio }
export interface Agente { nomi: Array<string | null | undefined>; seriale?: string | null; mac?: Array<string | null | undefined> }
export interface RigaComputer {
  id: number; mac: string | null; seriale: string | null;
  /** Nomi che la macchina o una persona danno alla riga; `dns` = DNS inverso, che segue l'indirizzo. */
  nomi: Array<string | null>; dns?: Array<string | null>;
  visto?: string | null; online?: boolean; principale?: boolean;
  /** Chiavi dell'oggetto: due righe con una chiave in comune sono lo stesso computer. */
  oggetto?: string[];
}

/** Seriali che non identificano niente: segnaposto dei produttori e valori troppo corti. */
const SERIALE_FINTO = /^(0+|none|n\/?a|default string|to be filled.*|system serial number|not specified|unknown|123456789|\.+)$/i;

export function serialeUtile(s: string | null | undefined): string | null {
  const v = (s ?? "").trim().toLowerCase();
  return v.length >= 5 && !SERIALE_FINTO.test(v) ? v : null;
}

/** «PC-01.dominio.lan» e «pc-01» sono lo stesso nome; un IP o un nome vuoto non lo sono di nessuno. */
export function nomeCorto(s: string | null | undefined): string | null {
  const v = (s ?? "").trim().toLowerCase();
  if (!v || /^[0-9.:]+$/.test(v)) return null;
  const corto = v.split(".")[0];
  return corto.length >= 2 ? corto : null;
}

/** Nome breve che distingue una macchina: «Mac», «localhost» e simili no. */
export function nomeUtile(s: string | null | undefined): string | null {
  const n = nomeCorto(s);
  return n && !NOME_GENERICO.test(n) ? n : null;
}

/** Schede create da un hypervisor (VMware, Proxmox, KVM, Hyper-V, Xen, VirtualBox). */
const SCHEDA_VIRTUALE = /^(005056|000c29|000569|001c14|bc2411|525400|00155d|00163e|080027)/;
export function macVirtualeDiVm(m: string | null | undefined): string | null {
  const v = (m ?? "").replace(/[^0-9a-f]/gi, "").toLowerCase();
  return v.length === 12 && SCHEDA_VIRTUALE.test(v) ? v : null;
}

export const utili = (nomi: Array<string | null | undefined>): string[] => [...new Set(nomi.map(nomeUtile))].filter((n): n is string => n !== null);

export interface IndiceComputer { perNome: Map<string, RigaComputer[]>; perSeriale: Map<string, RigaComputer[]>; perMac: Map<string, RigaComputer[]> }

export function indiceComputer(righe: RigaComputer[]): IndiceComputer {
  const i: IndiceComputer = { perNome: new Map(), perSeriale: new Map(), perMac: new Map() };
  const metti = (m: Map<string, RigaComputer[]>, k: string | null, r: RigaComputer): void => {
    if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(r);
  };
  for (const r of righe) {
    const propri = utili(r.nomi);
    // Il DNS inverso segue l'indirizzo: vale solo dove la macchina non dice come si chiama.
    for (const n of propri.length > 0 ? propri : utili(r.dns ?? [])) metti(i.perNome, n, r);
    metti(i.perSeriale, serialeUtile(r.seriale), r);
    metti(i.perMac, macVirtualeDiVm(r.mac), r);
  }
  return i;
}

const piuViva = (a: RigaComputer, b: RigaComputer): number =>
  Number(b.principale ?? false) - Number(a.principale ?? false) || Number(b.online ?? false) - Number(a.online ?? false)
  || (b.visto ?? "").replace(" ", "T").localeCompare((a.visto ?? "").replace(" ", "T")) || a.id - b.id;

export function stessoComputer(righe: RigaComputer[]): boolean {
  const chiavi = new Set(righe[0].oggetto ?? []);
  let resto = righe.slice(1);
  for (let prima = -1; prima !== resto.length; ) {
    prima = resto.length;
    resto = resto.filter((r) => {
      if (!(r.oggetto ?? []).some((k) => chiavi.has(k))) return true;
      for (const k of r.oggetto ?? []) chiavi.add(k);
      return false;
    });
  }
  return resto.length === 0;
}

/** Funzione pura: a quale host va l'agente, e per cosa. */
export function aggancia(a: Agente, i: IndiceComputer): Aggancio {
  const nomi = utili(a.nomi);
  const trova = (m: Map<string, RigaComputer[]>, chiavi: Array<string | null>): RigaComputer[] =>
    [...new Set(chiavi.flatMap((k) => (k ? m.get(k) ?? [] : [])))].sort(piuViva);
  const perNome = trova(i.perNome, nomi);
  if (perNome.length > 0) return stessoComputer(perNome) ? { host_id: perNome[0].id, per: "nome" } : { host_id: null, per: "ambiguo" };
  const passi: Array<["seriale" | "mac", RigaComputer[]]> = [
    ["seriale", trova(i.perSeriale, [serialeUtile(a.seriale)]).filter((r) => utili(r.nomi).length === 0)],
    ["mac", trova(i.perMac, (a.mac ?? []).map(macVirtualeDiVm))],
  ];
  for (const [per, righe] of passi) {
    if (righe.length === 0) continue;
    // Stesso seriale o stessa scheda = stessa macchina: la riga vista più di recente (Riccardo, 17/11/2026). Senza date, no.
    if (righe.length > 1 && !stessoComputer(righe) && !righe.some((r) => r.visto)) return { host_id: null, per: "ambiguo" };
    return { host_id: righe[0].id, per };
  }
  return { host_id: null, per: "nessuno" };
}

/** Una fonte che su questa installazione non c'è (tabella assente) non conferma niente. Ogni altro errore si vede. */
export function seCe<T>(db: Database.Database, sql: string): T[] {
  try {
    return db.prepare(sql).all() as T[];
  } catch (e) {
    if (e instanceof Error && /no such table/i.test(e.message)) return [];
    throw e;
  }
}

/** Le righe degli host col loro computer: gruppo di indirizzi, apparato fisico e account di AD dicono quali vanno insieme. */
export function leggiRigheComputer(db: Database.Database): RigaComputer[] {
  const ad = new Map<number, string[]>();
  for (const r of seCe<{ host_id: number; ad: number }>(db, "SELECT host_id, ad_computer_id AS ad FROM ad_computer_host")) {
    (ad.get(r.host_id) ?? ad.set(r.host_id, []).get(r.host_id)!).push(`ad:${r.ad}`);
  }
  const gruppi = new Map(seCe<{ host_id: number; gruppo: string; principale: number }>(db, "SELECT host_id, group_id AS gruppo, is_primary AS principale FROM multihomed_links").map((r) => [r.host_id, r]));
  // Solo le colonne che servono: gli host portano con sé JSON grandi. Una colonna che manca su un archivio vecchio vale NULL.
  const ci = new Set((db.prepare("PRAGMA table_info(hosts)").all() as Array<{ name: string }>).map((c) => c.name));
  const colonne = ["id", "mac", "serial_number", "hostname", "hostname_source", "custom_name", "dns_reverse", "dns_forward", "last_seen", "status", "physical_device_id"] as const;
  type Host = Record<Exclude<(typeof colonne)[number], "id" | "physical_device_id">, string | null> & { id: number; physical_device_id: number | null };
  const righe = db.prepare(`SELECT ${colonne.map((c) => (ci.has(c) ? c : `NULL AS ${c}`)).join(", ")} FROM hosts`).all() as Host[];
  return righe.map((h) => {
    // Un nome scritto da AD vale se il collegamento con AD regge ancora (lib/ad/collegamenti.ts lo ricontrolla a ogni giro).
    const suoAd = ad.get(h.id) ?? [];
    return {
      id: h.id, mac: h.mac, seriale: h.serial_number, visto: h.last_seen, online: h.status === "online", principale: gruppi.get(h.id)?.principale === 1,
      nomi: [h.hostname_source === "ad" && suoAd.length === 0 ? null : h.hostname, h.custom_name], dns: [h.dns_reverse, h.dns_forward],
      oggetto: [...suoAd, ...(gruppi.has(h.id) ? [`g:${gruppi.get(h.id)!.gruppo}`] : []), ...(h.physical_device_id ? [`p:${h.physical_device_id}`] : [])],
    };
  });
}
