/**
 * La mappa delle subnet nella pagina Subnet (Riccardo, 01/12/2026: «una rappresentazione network per network…
 * se una rete sarà maggiore di /24 verrà spezzata nelle zone /24 popolate, nascondendo le altre»).
 *
 * Una casella = un indirizzo. Una rete fino a /24 è una zona sola, grande quanto la rete; una rete più grande
 * diventa una zona per ogni /24 che ha almeno un host, e le altre si contano senza disegnarle. Modulo puro:
 * la pagina legge gli host e disegna, qui si decide solo che cosa c'è in ogni casella.
 */
import { ipNumero, numeroIp } from "@/lib/trunk/reti";

/** Un host come serve alla mappa: niente di più di quello che dice il fumetto della casella. */
export interface HostMappa {
  id: number;
  network_id: number;
  ip: string;
  status: string;
  nome: string;
}

export type TipoCasella = "libero" | "online" | "offline" | "sconosciuto" | "gateway";

export interface Casella {
  ip: string;
  tipo: TipoCasella;
  host: HostMappa | null;
}

export interface ZonaMappa {
  /** Indirizzo della zona, es. «10.20.1.0/24» (per una rete fino a /24 è il CIDR della rete). */
  cidr: string;
  caselle: Casella[];
  host: number;
  online: number;
}

export interface MappaRete {
  zone: ZonaMappa[];
  /** Zone /24 senza host, non disegnate (0 per le reti fino a /24). */
  nascoste: number;
  /** Zone /24 con host lasciate fuori perché oltre il tetto: si vedono nella pagina della rete. */
  oltreTetto: number;
  /** Quante zone /24 ha la rete in tutto (1 per le reti fino a /24). */
  totali: number;
  piuDi24: boolean;
}

/** Oltre questo numero di zone popolate la mappa di una rete non cresce più: il resto si apre nella sua pagina. */
export const TETTO_ZONE = 32;

function parti(cidr: string): { base: number; prefisso: number; dim: number } {
  const [ip, p] = cidr.split("/");
  const n = Number(p);
  const prefisso = Number.isInteger(n) && n >= 0 && n <= 32 ? n : 32;
  const dim = 2 ** (32 - prefisso);
  return { base: Math.floor(ipNumero(ip ?? "") / dim) * dim, prefisso, dim };
}

function tipoDi(status: string): TipoCasella {
  return status === "online" ? "online" : status === "offline" ? "offline" : "sconosciuto";
}

function zona(base: number, dim: number, cidr: string, perIp: Map<number, HostMappa>, gateway: number | null): ZonaMappa {
  const caselle: Casella[] = [];
  let host = 0;
  let online = 0;
  for (let k = 0; k < dim; k++) {
    const n = base + k;
    const h = perIp.get(n) ?? null;
    if (h) {
      host++;
      if (h.status === "online") online++;
    }
    caselle.push({ ip: numeroIp(n), tipo: n === gateway ? "gateway" : h ? tipoDi(h.status) : "libero", host: h });
  }
  return { cidr, caselle, host, online };
}

/** Le zone da disegnare per una rete, coi suoi host (quelli fuori dal CIDR si ignorano). */
export function mappaDellaRete(cidr: string, gateway: string | null, host: HostMappa[]): MappaRete {
  const { base, prefisso, dim } = parti(cidr);
  const perIp = new Map<number, HostMappa>();
  for (const h of host) {
    const n = ipNumero(h.ip);
    if (n >= base && n < base + dim) perIp.set(n, h);
  }
  const gw = gateway ? ipNumero(gateway) : null;
  if (prefisso >= 24) {
    return { zone: [zona(base, dim, `${numeroIp(base)}/${prefisso}`, perIp, gw)], nascoste: 0, oltreTetto: 0, totali: 1, piuDi24: false };
  }
  const totali = 2 ** (24 - prefisso);
  const popolate = [...new Set([...perIp.keys()].map((n) => Math.floor(n / 256) * 256))].sort((a, b) => a - b);
  const disegnate = popolate.slice(0, TETTO_ZONE);
  return {
    zone: disegnate.map((b) => zona(b, 256, `${numeroIp(b)}/24`, perIp, gw)),
    nascoste: totali - popolate.length,
    oltreTetto: popolate.length - disegnate.length,
    totali,
    piuDi24: true,
  };
}

/**
 * Le zone /24 vuote di una rete più grande di /24, come intervalli («10.20.2.0 – 10.20.9.0»): si elencano,
 * non si disegnano. `tetto` limita le righe; `altri` dice quanti intervalli restano fuori.
 */
export function intervalliVuoti(cidr: string, host: HostMappa[], tetto = 24): { intervalli: string[]; altri: number } {
  const { base, prefisso, dim } = parti(cidr);
  if (prefisso >= 24) return { intervalli: [], altri: 0 };
  const piene = [...new Set(host.map((h) => Math.floor(ipNumero(h.ip) / 256) * 256).filter((n) => n >= base && n < base + dim))].sort((a, b) => a - b);
  const tutti: string[] = [];
  const aggiungi = (da: number, a: number) => {
    if (a < da) return;
    tutti.push(da === a ? `${numeroIp(da)}/24` : `${numeroIp(da)} – ${numeroIp(a)}`);
  };
  let inizio = base;
  for (const p of piene) {
    aggiungi(inizio, p - 256);
    inizio = p + 256;
  }
  aggiungi(inizio, base + dim - 256);
  return { intervalli: tutti.slice(0, tetto), altri: Math.max(0, tutti.length - tetto) };
}

export type OrdineMappa = "nome" | "vlan" | "cidr" | "host" | "offline" | "scansione";

interface ReteOrdinabile {
  name: string;
  cidr: string;
  vlan_id: number | null;
  location?: string | null;
  total_hosts: number;
  offline_count: number;
  last_scan: string | null;
}

/** Ordinamento della mappa: i «più» vanno dal maggiore, il resto in ordine naturale; a parità, per nome. */
export function ordinaReti<T extends ReteOrdinabile>(reti: T[], ordine: OrdineMappa): T[] {
  const perNome = (a: T, b: T) => a.name.localeCompare(b.name, "it", { numeric: true });
  const confronto: Record<OrdineMappa, (a: T, b: T) => number> = {
    nome: perNome,
    vlan: (a, b) => (a.vlan_id ?? Infinity) - (b.vlan_id ?? Infinity),
    cidr: (a, b) => ipNumero(a.cidr.split("/")[0] ?? "") - ipNumero(b.cidr.split("/")[0] ?? ""),
    host: (a, b) => b.total_hosts - a.total_hosts,
    offline: (a, b) => b.offline_count - a.offline_count,
    scansione: (a, b) => (b.last_scan ?? "").localeCompare(a.last_scan ?? ""),
  };
  return [...reti].sort((a, b) => confronto[ordine](a, b) || perNome(a, b));
}

/**
 * La ricerca della mappa: nome, CIDR, VLAN, posizione; e un indirizzo (anche solo l'inizio, «192.168.4.»)
 * trova la rete che lo contiene o che ha un host che comincia così.
 */
export function reteTrovata(rete: ReteOrdinabile & { id: number }, testo: string, host: HostMappa[]): boolean {
  const t = testo.trim().toLowerCase();
  if (!t) return true;
  if ([rete.name, rete.cidr, rete.location ?? "", rete.vlan_id != null ? `vlan ${rete.vlan_id}` : ""].some((v) => v.toLowerCase().includes(t))) return true;
  if (!/^[\d.]+$/.test(t)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) {
    const { base, dim } = parti(rete.cidr);
    const n = ipNumero(t);
    if (n >= base && n < base + dim) return true;
  }
  return host.some((h) => h.network_id === rete.id && h.ip.startsWith(t));
}
