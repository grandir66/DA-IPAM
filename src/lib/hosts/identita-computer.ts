/**
 * Un asset resta tale quando cambia indirizzo (Riccardo, 16/12/2026: «ci sono pc… doppioni presentati perché hanno
 * cambiato IP, un asset deve rimanere tale»).
 *
 * Gli agenti (Wazuh, ESET, inventario) leggono da dentro la macchina il nome, il seriale e tutte le schede di rete: ne esce
 * una scheda d'identità per computer. Le righe degli host si attaccano alla scheda, e due identità diverse non si uniscono
 * mai, qualunque cosa abbiano in comune: il seriale e il nome restano scritti sull'indirizzo anche quando ci arriva un altro
 * PC, e il MAC di un dock passa da un PC all'altro. Modulo puro, salvo `leggiIdentita`.
 */
import type Database from "better-sqlite3";
import { nomeUtile, seCe, serialeUtile } from "@/lib/agenti/aggancio";
import { serialeAncora } from "./ancore-gruppo";
import { nomeGenerico } from "./nomi-generici";

export interface Lettura { nomi: Array<string | null | undefined>; seriali: Array<string | null | undefined>; mac: Array<string | null | undefined>; sistema: string | null }
export interface Identita { id: number; nomi: Set<string>; seriali: Set<string>; mac: Set<string>; server: boolean; mac_os: boolean; nome: string | null }
export interface RigaHost { mac: string | null; nomi: Array<string | null | undefined>; seriale: string | null }

/** Nomi che non dicono niente: «MAC-8638A7» e «Android_BH635ZGW» li inventa il DHCP, «none-4», il MAC o un codice esadecimale al posto del nome, «workgroup». */
const VUOTO = /^\(?(none|null|workgroup|android|localhost|unknown)\)?([-_]\d+)?$|^[0-9a-f]{12}$|^mac-[0-9a-f]{6}$|^android[-_][0-9a-z]{8,}$/i;

/** «MacBook-Air-di-Anna.local», «MB-Air-di-Anna» e «Air-di-Anna» sono lo stesso Mac: macOS accorcia il nome da sé. */
export function nomeProprio(s: string | null | undefined): string | null {
  const n = nomeUtile(s);
  if (!n || VUOTO.test(n) || nomeGenerico(n)) return null;
  return n.replace(/^(macbook|mb)-(?=(air|pro)-d)/, "");
}
export const nomiPropri = (nomi: Array<string | null | undefined>): string[] => [...new Set(nomi.map(nomeProprio))].filter((n): n is string => n !== null);

/**
 * Un MAC che identifica un oggetto quando compare su due righe. Anche quelli «privati» di telefoni e Mac: ogni rete ne ha
 * uno suo, ma è estratto a sorte su 46 bit, e trovarlo due volte vuol dire lo stesso apparecchio. Fuori quelli uguali per
 * costruzione: VRRP, HSRP, Docker, schede interne di VMware Workstation, multicast.
 */
export function macOggetto(m: string | null | undefined): string | null {
  const v = (m ?? "").replace(/[^0-9a-f]/gi, "").toLowerCase();
  if (v.length !== 12 || /^(0+|f+)$/.test(v) || parseInt(v[1], 16) % 2 === 1) return null;
  return /^(00005e00|00000c07ac|00000c9ff|0242|0200000000|005056c0)/.test(v) ? null : v;
}

const serialeDi = (s: string | null | undefined): string | null => (serialeUtile(s) ? serialeAncora(s) : null);
const VM = /^(005056|000c29|000569|001c14|bc2411|525400|00155d|00163e|080027)/;
const TELEFONO = /^(iphone|ipad|watch|apple-watch|android|galaxy|pixel)([-_ ]?\d{1,2})?$/i;

/** Letture dello stesso computer (stesso seriale, o stesso nome proprio) in una identità sola. */
export function componiIdentita(letture: readonly Lettura[]): Identita[] {
  let out: Array<Identita> = [];
  for (const l of letture) {
    const nuova: Identita = {
      id: 0, nomi: new Set(nomiPropri(l.nomi)), seriali: new Set(l.seriali.map(serialeDi).filter((s): s is string => s !== null)),
      mac: new Set(l.mac.map(macOggetto).filter((m): m is string => m !== null)),
      server: /server|linux|ubuntu|debian|red ?hat|centos|rocky|alma|suse|proxmox/i.test(l.sistema ?? ""), mac_os: /mac ?os|darwin/i.test(l.sistema ?? ""),
      nome: l.nomi.find((n) => nomeProprio(n))?.split(".")[0] ?? null,
    };
    if (nuova.nomi.size === 0 && nuova.seriali.size === 0) continue;
    const stessa = (i: Identita): boolean => [...nuova.seriali].some((s) => i.seriali.has(s)) || [...nuova.nomi].some((n) => i.nomi.has(n));
    for (const i of out.filter(stessa)) {
      for (const k of ["nomi", "seriali", "mac"] as const) for (const v of i[k]) nuova[k].add(v);
      nuova.server ||= i.server;
      nuova.mac_os ||= i.mac_os;
      nuova.nome = i.nome ?? nuova.nome;
    }
    out = [...out.filter((i) => !stessa(i)), nuova];
  }
  return out.map((i, n) => ({ ...i, id: n + 1 }));
}

/** A quale computer appartiene una riga: il nome che dà di sé, poi una scheda di rete di quella macchina, poi il seriale. */
export function trovaIdentita(tutte: readonly Identita[]): (r: RigaHost) => Identita | null {
  const perMac = new Map<string, Identita[]>();
  for (const i of tutte) for (const m of i.mac) (perMac.get(m) ?? perMac.set(m, []).get(m)!).push(i);
  return (r) => {
    const propri = nomiPropri(r.nomi);
    const perNome = tutte.filter((i) => propri.some((n) => i.nomi.has(n)));
    if (perNome.length > 0) return perNome.length === 1 ? perNome[0] : null;
    // Un dock passato fra due computer ha lo stesso MAC in due identità: non dice niente.
    const m = macOggetto(r.mac);
    const s = serialeDi(r.seriale);
    const conMac = m ? perMac.get(m) ?? [] : [];
    const conSeriale = s ? tutte.filter((i) => i.seriali.has(s)) : [];
    if (conMac.length === 1) {
      // Con un nome che la macchina non conosce, la scheda vale solo se è di una VM (il nome del servizio) o se torna anche il seriale.
      return propri.length === 0 || VM.test(m!) || conSeriale[0] === conMac[0] ? conMac[0] : null;
    }
    if (conSeriale.length !== 1 || propri.length > 0) return null;
    const i = conSeriale[0];
    const generici = r.nomi.filter((n): n is string => !!n?.trim()).map((n) => n.trim().split(".")[0]);
    if (generici.some((n) => TELEFONO.test(n)) || (!i.mac_os && generici.some((n) => /^(i?mac|macbook)/i.test(n)))) return null;
    return m && VM.test(m) && i.mac.size > 0 && ![...i.mac].every((x) => VM.test(x)) ? null : i;
  };
}

const elenco = (json: string | null): string[] => {
  try {
    const v: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Ciò che gli agenti hanno già letto: nessuna connessione ai computer. Una fonte che non c'è non dice niente. */
export function leggiIdentita(db: Database.Database): Identita[] {
  const letture: Lettura[] = [];
  const schede = new Map<string, string[]>();
  for (const r of seCe<{ a: string; mac: string }>(db, "SELECT agent_id AS a, mac FROM wazuh_netiface WHERE mac IS NOT NULL")) (schede.get(r.a) ?? schede.set(r.a, []).get(r.a)!).push(r.mac);
  const seriali = new Map(seCe<{ a: string; s: string | null }>(db, "SELECT agent_id AS a, board_serial AS s FROM wazuh_hw").map((r) => [r.a, r.s]));
  for (const r of seCe<{ a: string; nome: string | null; mac: string | null; sistema: string | null }>(db, "SELECT agent_id AS a, name AS nome, mac, COALESCE(os_name, os_platform) AS sistema FROM wazuh_agent WHERE agent_id <> '000'")) {
    letture.push({ nomi: [r.nome], seriali: [seriali.get(r.a)], mac: [r.mac, ...(schede.get(r.a) ?? [])], sistema: r.sistema });
  }
  for (const r of seCe<{ nome: string | null; mac: string | null; seriale: string | null; sistema: string | null }>(db, "SELECT COALESCE(NULLIF(hostname, ''), nome) AS nome, mac, seriale, sistema FROM eset_macchina")) {
    letture.push({ nomi: [r.nome], seriali: [r.seriale], mac: elenco(r.mac), sistema: r.sistema });
  }
  for (const r of seCe<{ nome: string | null; mac: string | null; sistema: string | null; seriale: string | null; schede: string | null }>(db,
    `SELECT hostname AS nome, primary_mac AS mac, COALESCE(os_name, os_family) AS sistema,
            CASE WHEN json_valid(inventory_json) THEN COALESCE(json_extract(inventory_json, '$.hardware.serial'), json_extract(inventory_json, '$.bios.system_serial')) END AS seriale,
            CASE WHEN json_valid(inventory_json) THEN (SELECT json_group_array(json_extract(value, '$.mac')) FROM json_each(inventory_json, '$.networks')) END AS schede
     FROM inv_agent_endpoint`)) {
    letture.push({ nomi: [r.nome], seriali: [r.seriale], mac: [r.mac, ...elenco(r.schede)], sistema: r.sistema });
  }
  return componiIdentita(letture);
}
