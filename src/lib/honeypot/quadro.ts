/** Quello che mostra la pagina «Honeypot distribuiti»: honeypot, reti scoperte, sonde e contatti degli ultimi 7 giorni. */
import { getHostByIp, getNetworks, getNomiHostPerIp, updateHost, upsertHost } from "@/lib/db-tenant";
import { leggiTentativi, type Tentativo } from "@/lib/protezione/tentativi";
import { leggiSoglie } from "@/lib/protezione/soglie-impostazioni";
import { preparazioniEsche } from "@/lib/traffico/inviti";
import { dbTraffico } from "@/lib/traffico/lettura";
import { privato } from "@/lib/traffico/oggetti";
import { GIORNI_RETI, vlanSenzaTag } from "@/lib/traffico/reti-collector";
import { indirizziPropri } from "@/lib/traffico/sonde";
import { elencoHoneypot } from "./archivio";
import { leggiCidr, proponiIndirizzo, soloIp, type Contatto, type Honeypot, type HoneypotVisto, type QuadroHoneypot, type ReteVista, type SondaVista, type StatoHoneypot } from "./forma";
import { allineaImpostazioni, guardaSonde, importaDaSonda, type Rete, type VistaSonda } from "./sonde";

export const GIORNI_CONTATTI = 7;
const VLAN_MUTA_DOPO_MS = 10 * 60_000;
const NOTA = "Honeypot di DA-IPAM";

/** Lo stato di un honeypot, da ciò che la sonda dice adesso. */
export function statoHoneypot(h: Honeypot, v: VistaSonda | undefined, adesso = new Date()): StatoHoneypot {
  if (!h.acceso) return "spento";
  if (!v || v.stato === "non_risponde") return "non_risponde";
  const ip = soloIp(h.indirizzo);
  if (v.conflitti.has(ip)) return "occupato";
  if (!v.indirizzi.some((r) => soloIp(r.indirizzo) === ip)) return "non_applicato";
  if (v.servizio === false) return "servizio_fermo";
  // In una rete viva passano sempre richieste ARP: zero pacchetti dopo dieci minuti vuol dire che la VLAN non arriva alla sonda.
  if (v.ricevuti.get(ip) === 0 && adesso.getTime() - Date.parse(h.creato_il) > VLAN_MUTA_DOPO_MS) return "vlan_muta";
  return "acceso";
}

const ipToccato = (t: Tentativo): string | null => (t.fonte === "esca" && t.dove?.startsWith("sonda ") ? t.dove.split(" · ").at(-1) ?? null : null);

/**
 * I contatti con gli honeypot degli ultimi 7 giorni, senza quelli partiti da questa macchina. La sonda li scarta dalla 0.8.4, ma il registro
 * tiene ancora quelli di prima: sull'hub erano 27.295 su 27.309 (28/12/2026), e la pagina dice che le scansioni di DA-IPAM non si contano.
 */
function contattiVeri(adesso: Date): Tentativo[] {
  const nostri = new Set(indirizziPropri());
  return leggiTentativi(GIORNI_CONTATTI, adesso, 500_000).filter((t) => ipToccato(t) !== null && !(t.indirizzo && nostri.has(t.indirizzo)));
}

/** Contatti per indirizzo di honeypot, negli ultimi 7 giorni. */
function contatti(adesso: Date): Map<string, { quanti: number; da: Set<string>; ultimo: string }> {
  const per = new Map<string, { quanti: number; da: Set<string>; ultimo: string }>();
  for (const t of contattiVeri(adesso)) {
    const ip = ipToccato(t);
    if (!ip) continue;
    const c = per.get(ip) ?? { quanti: 0, da: new Set<string>(), ultimo: t.il };
    c.quanti++;
    c.da.add(t.indirizzo ?? "");
    if (t.il > c.ultimo) c.ultimo = t.il;
    per.set(ip, c);
  }
  return per;
}

interface ReteCensita { id: number; name: string; cidr: string; vlan_id: number | null; gateway: string | null; total_hosts: number; c: NonNullable<ReturnType<typeof leggiCidr>> }
/** Le reti di DA-IPAM dove un honeypot ha senso: private, da /8 a /30. */
function reti(): ReteCensita[] {
  return getNetworks().flatMap((n) => {
    const c = leggiCidr(n.cidr);
    return c && privato(soloIp(n.cidr)) ? [{ id: n.id, name: n.name, cidr: n.cidr, vlan_id: n.vlan_id ?? null, gateway: n.gateway ?? null, total_hosts: n.total_hosts, c }] : [];
  });
}
/** La rete più stretta che contiene l'indirizzo. */
function reteDi(ip: string, tutte: ReteCensita[]): ReteCensita | null {
  const n = leggiCidr(`${ip}/30`)?.ip;
  if (n === undefined) return null;
  return tutte.filter((r) => n >= r.c.rete && n <= r.c.ultimo).sort((a, b) => b.c.bit - a.c.bit)[0] ?? null;
}

/** Chi arriva dove, da ARP e DHCP visti dalle sonde: per ogni rete le sonde (chi vede più indirizzi per prima) e la VLAN vista. */
function sondePerRete(tutte: ReteCensita[]): Map<number, { sonde: Map<number, number>; tag: Map<number, number>; totale: number }> {
  const righe = dbTraffico().prepare(`SELECT collector_id, ip, vlan FROM traffico_identita
    WHERE fonte IN ('arp', 'dhcp') AND ip <> '' AND ultima_vista >= datetime('now', ?) GROUP BY collector_id, ip, vlan LIMIT 50000`)
    .all(`-${GIORNI_RETI} days`) as { collector_id: number; ip: string; vlan: number }[];
  const nota = new Map<string, ReteCensita | null>();
  const per = new Map<number, { sonde: Map<number, number>; tag: Map<number, number>; totale: number }>();
  for (const r of righe) {
    if (!nota.has(r.ip)) nota.set(r.ip, reteDi(r.ip, tutte));
    const n = nota.get(r.ip);
    if (!n) continue;
    const v = per.get(n.id) ?? { sonde: new Map<number, number>(), tag: new Map<number, number>(), totale: 0 };
    v.sonde.set(r.collector_id, (v.sonde.get(r.collector_id) ?? 0) + 1);
    if (r.vlan) v.tag.set(r.vlan, (v.tag.get(r.vlan) ?? 0) + 1);
    v.totale++;
    per.set(n.id, v);
  }
  return per;
}

export async function quadroHoneypot(rete?: Rete, adesso = new Date()): Promise<QuadroHoneypot> {
  const viste = await guardaSonde(rete);
  for (const s of viste) {
    if (importaDaSonda(s.id, s.vista) > 0) for (const h of elencoHoneypot(s.id)) segnaNellElenco(h, s.nome);
  }
  await Promise.all(viste.map((s) => allineaImpostazioni(s.id, s.vista, rete)));
  const tutti = elencoHoneypot();
  const perSonda = new Map(viste.map((s) => [s.id, s]));
  const tutte = reti();
  const visti = contatti(adesso);
  const honeypot: HoneypotVisto[] = tutti.map((h) => {
    const c = visti.get(soloIp(h.indirizzo));
    return {
      ...h, rete: reteDi(soloIp(h.indirizzo), tutte)?.name ?? null, sonda: perSonda.get(h.collector_id)?.nome ?? "sonda spenta",
      stato: statoHoneypot(h, perSonda.get(h.collector_id)?.vista, adesso),
      contatti: c?.quanti ?? 0, da_indirizzi: c?.da.size ?? 0, ultimo: c?.ultimo ?? null,
    };
  });
  const aperte = preparazioniEsche(adesso);
  const sonde: SondaVista[] = viste.map((s) => ({
    id: s.id, nome: s.nome, stato: s.vista.stato, versione: s.vista.versione, honeypot: tutti.filter((h) => h.collector_id === s.id).length,
    preparazione: s.vista.stato === "pronta" ? null : aperte.get(s.id) ?? null,
  }));
  const chiArriva = sondePerRete(tutte);
  const coperte = new Set(tutti.filter((h) => h.acceso).map((h) => reteDi(soloIp(h.indirizzo), tutte)?.id));
  const retiViste: ReteVista[] = tutte.map((r) => {
    const a = chiArriva.get(r.id);
    const vlan = r.vlan_id ?? (a ? vlanSenzaTag(a.tag, a.totale, null) || null : null);
    const conHoneypot = tutti.filter((h) => vlan !== null && h.vlan === vlan).map((h) => h.collector_id);
    const arrivano = [...(a?.sonde ?? [])].sort((x, y) => y[1] - x[1]).map(([id]) => id);
    return {
      id: r.id, nome: r.name, cidr: r.cidr, vlan, dispositivi: r.total_hosts, coperta: coperte.has(r.id),
      sonde: [...new Set([...conHoneypot, ...arrivano])].filter((id) => perSonda.has(id)),
    };
  });
  const da = new Set<string>();
  let quanti = 0;
  for (const h of tutti) {
    const c = visti.get(soloIp(h.indirizzo));
    if (!c) continue;
    quanti += c.quanti;
    for (const x of c.da) da.add(x);
  }
  return { sonde, honeypot, reti: retiViste, contatti: { quanti, indirizzi: da.size }, password: leggiSoglie().password };
}

/** Gli ultimi contatti ricevuti da un honeypot, il più recente in cima. */
export function contattiDi(h: Honeypot, adesso = new Date(), tetto = 100): Contatto[] {
  const ip = soloIp(h.indirizzo);
  const suoi = contattiVeri(adesso).filter((t) => ipToccato(t) === ip).sort((a, b) => b.il.localeCompare(a.il)).slice(0, tetto);
  const nomi = new Map(getNomiHostPerIp([...new Set(suoi.map((t) => t.indirizzo).filter((x): x is string => Boolean(x)))]).map((n) => [n.ip, n.nome]));
  return suoi.map((t) => {
    const [, servizio, resto] = /^esca ([a-z]+)(?:: (.*))?$/.exec(t.cosa) ?? [null, "", t.cosa];
    return { il: t.il, indirizzo: t.indirizzo, chi: t.indirizzo && nomi.has(t.indirizzo) ? nomi.get(t.indirizzo) ?? "in elenco, senza nome" : null, servizio: servizio ?? "", porta: t.porta ?? null, utente: t.utente ?? null, cosa: resto ?? "" };
  });
}

/** Tutti gli indirizzi di una rete che DA-IPAM conosce come usati, prenotati o esclusi. */
function occupati(networkId: number, gateway: string | null): Set<string> {
  const d = dbTraffico();
  const ip = (sql: string, ...v: unknown[]): string[] => (d.prepare(sql).all(...v) as { ip: string }[]).map((r) => r.ip);
  return new Set([
    ...ip("SELECT ip FROM hosts WHERE network_id = ?", networkId),
    ...ip("SELECT ip FROM excluded_ips WHERE network_id = ?", networkId),
    ...ip("SELECT DISTINCT ip_address AS ip FROM dhcp_leases"),
    ...ip("SELECT DISTINCT ip FROM traffico_identita WHERE ip <> '' AND ultima_vista >= datetime('now', '-30 days')"),
    ...elencoHoneypot().map((h) => soloIp(h.indirizzo)),
    ...indirizziPropri(), ...(gateway ? [gateway] : []),
  ]);
}
export function indirizzoLibero(networkId: number): string | null {
  const r = reti().find((x) => x.id === networkId);
  return r ? proponiIndirizzo(r.cidr, occupati(r.id, r.gateway)) : null;
}

/** Perché quell'indirizzo non si può dare a un honeypot, o `null`. `mio` = l'honeypot che ce l'ha già. */
export function indirizzoNonLibero(indirizzo: string, mio: number | null = null): string | null {
  const ip = soloIp(indirizzo);
  const altro = elencoHoneypot().find((h) => soloIp(h.indirizzo) === ip && h.id !== mio);
  if (altro) return `${ip} è già dell'honeypot ${altro.nome}.`;
  if (mio !== null && elencoHoneypot().some((h) => h.id === mio && soloIp(h.indirizzo) === ip)) return null;
  if (indirizziPropri().includes(ip)) return `${ip} è l'indirizzo di DA-IPAM.`;
  const c = leggiCidr(indirizzo);
  const r = reteDi(ip, reti());
  if (!r || !c) return `${ip} non sta in nessuna rete privata di DA-IPAM: aggiungi prima la rete.`;
  if (r.c.bit !== c.bit) return `La rete ${r.name} è ${r.cidr}: l'indirizzo va scritto ${ip}/${r.c.bit}.`;
  if (r.gateway === ip) return `${ip} è il gateway della rete ${r.name}.`;
  const h = getHostByIp(ip);
  if (h && !(h.notes ?? "").startsWith(NOTA)) return `${ip} è già di ${h.custom_name || h.hostname || "una macchina"} nell'elenco degli IP.`;
  return null;
}

/** L'indirizzo resta segnato come honeypot nell'elenco degli IP. Un nome scritto a mano su quell'indirizzo non si tocca. */
export function segnaNellElenco(h: Honeypot, sonda: string): void {
  try {
    const ip = soloIp(h.indirizzo);
    const r = reteDi(ip, reti());
    if (!r) return;
    const c = getHostByIp(ip);
    if (c && c.custom_name && !(c.notes ?? "").startsWith(NOTA)) return;
    const host = c ?? upsertHost({ network_id: r.id, ip });
    if (!host) return;
    updateHost(host.id, { custom_name: h.nome, notes: `${NOTA}, sulla sonda ${sonda}` });
  } catch (e) {
    console.warn("[honeypot] indirizzo non segnato nell'elenco degli IP:", e instanceof Error ? e.message : e);
  }
}
export function togliDallElenco(indirizzo: string): void {
  const c = getHostByIp(soloIp(indirizzo));
  if (c && (c.notes ?? "").startsWith(NOTA)) updateHost(c.id, { custom_name: null, notes: "" });
}
