/**
 * La pagina «Macchine» dalle letture degli hypervisor: un riquadro per hypervisor, i nodi di un cluster insieme, e per ogni
 * macchina l'apparato di IPAM che è. Logica pura. Ogni scansione Proxmox vede tutto il cluster: si conta una volta.
 *
 * Quale apparato è una macchina, nell'ordine: abbinamento a mano, indirizzo, scheda di rete, nome. L'indirizzo vale solo se
 * lo ha una macchina sola (i ponti Docker si ripetono), il nome solo se non è ambiguo da nessuna delle due parti; col nome o
 * con la scheda di rete l'indirizzo mostrato è quello di IPAM e porta «≈».
 */
import { ipInCidr } from "@/lib/integrations/ip-range";
import type { LetturaHypervisor, MacchinaLetta, NodoLetto, Piattaforma } from "./modello";

export interface HostNoto { id: number; ip: string; mac: string | null; nomi: Array<string | null>; visto: string | null }
export interface ReteNota { cidr: string; nome: string; vlan: number | null }
export interface FunzioneMacchina { slug: string; etichetta: string }
export interface ServizioMacchina { id: number; nome: string }
/** Un apparato riconosciuto come hypervisor. `senzaCredenziale`: il motivo del motore, o null se una credenziale c'è. */
export interface HypervisorNoto { deviceId: number | null; hostId: number | null; nome: string; ip: string | null; senzaCredenziale: boolean; guasto?: string }

export interface Ingresso {
  letture: LetturaHypervisor[];
  hypervisor: HypervisorNoto[];
  hosts: HostNoto[];
  reti: ReteNota[];
  funzioni: Map<number, FunzioneMacchina[]>;
  servizi: Map<number, ServizioMacchina[]>;
  aMano: Map<string, number>;
}

export type Motivo = "senza-agente" | "rete-isolata" | "da-abbinare";
export type Come = "a mano" | "indirizzo" | "scheda di rete" | "nome";

export interface Macchina extends MacchinaLetta {
  nodoId: string;
  hostId: number | null;
  come: Come | null;
  indirizzo: string | null;
  /** L'indirizzo viene dall'apparato di IPAM abbinato, non dall'hypervisor. */
  dedotto: boolean;
  reti: string[];
  funzioni: FunzioneMacchina[];
  servizi: ServizioMacchina[];
  motivo: Motivo | null;
}
export interface Nodo extends NodoLetto { id: string; piattaforma: Piattaforma; lettoIl: string | null; hostId: number | null; servizi: ServizioMacchina[] }
export interface Gruppo { id: string; piattaforma: Piattaforma; nodi: Nodo[] }
export interface Pagina { gruppi: Gruppo[]; macchine: Macchina[]; nonLetti: HypervisorNoto[] }

const corto = (n: string | null | undefined): string => {
  const t = (n ?? "").trim().toLowerCase();
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(t) ? "" : t.split(".")[0];
};
const nudo = (m: string | null): string => (m ?? "").toLowerCase().replace(/[^0-9a-f]/g, "");

const recente = (a: string | null, b: string | null): number => (Date.parse(b ?? "") || 0) - (Date.parse(a ?? "") || 0);

/** Due scansioni dello stesso cluster: un nodo con lo stesso nome E un suo indirizzo o una sua VM in comune («pve» è il nome di tutti). */
function stessoCluster(a: LetturaHypervisor, b: LetturaHypervisor): boolean {
  return a.nodi.some((x) => {
    const y = b.nodi.find((n) => n.nome === x.nome);
    if (!y) return false;
    if (x.ips.some((ip) => y.ips.includes(ip))) return true;
    const sue = new Set(a.macchine.filter((m) => m.nodo === x.nome).map((m) => `${m.numero}|${m.nome}`));
    return b.macchine.some((m) => m.nodo === y.nome && sue.has(`${m.numero}|${m.nome}`));
  });
}

/** Una lettura per cluster, la più recente; la chiave delle macchine viene dall'apparato con l'id più basso, così non cambia con l'ultima lettura. */
export function unisciLetture(letture: readonly LetturaHypervisor[]): LetturaHypervisor[] {
  const gruppi: LetturaHypervisor[][] = [];
  const altre: LetturaHypervisor[] = [];
  for (const l of letture) {
    if (l.piattaforma !== "proxmox") { altre.push(l); continue; }
    const suoi = gruppi.filter((g) => g.some((x) => stessoCluster(x, l)));
    const unito = [l, ...suoi.flat()];
    for (const g of suoi) gruppi.splice(gruppi.indexOf(g), 1);
    gruppi.push(unito);
  }
  const cluster = gruppi.map((g) => {
    const capo = Math.min(...g.map((l) => l.deviceId));
    // A pari ora vale quella che sa anche la CPU in uso (l'ha solo l'apparato letto dal collector).
    const cpu = (l: LetturaHypervisor) => l.nodi.filter((n) => n.cpuPct !== null).length;
    const ultima = [...g].sort((a, b) => recente(a.lettoIl, b.lettoIl) || cpu(b) - cpu(a))[0];
    // Gli indirizzi dei nodi si sommano: la lettura del collector può non averli.
    const nodi = ultima.nodi.map((n) => ({ ...n, ips: [...new Set([...n.ips, ...g.flatMap((l) => l.nodi.filter((x) => x.nome === n.nome).flatMap((x) => x.ips))])] }));
    return { ...ultima, deviceId: capo, nodi, macchine: ultima.macchine.map((m) => ({ ...m, chiave: `px|${capo}|${m.numero}` })) };
  });
  // Lo stesso host letto due volte (dall'host diretto e dal vCenter): vale la lettura più recente, l'altra perde quel
  // nodo e le sue macchine. Stesso host = stesso nome, o un indirizzo in comune; solo se una delle due letture è del vCenter
  // (due ESXi letti diretti restano due anche con un indirizzo di storage uguale).
  const visti: Array<{ n: NodoLetto; gestore: boolean }> = [];
  const pulite: LetturaHypervisor[] = [];
  for (const l of [...altre].sort((a, b) => recente(a.lettoIl, b.lettoIl))) {
    const doppio = (n: NodoLetto) => visti.some((v) => (v.gestore || !!l.gestore) && (corto(v.n.nome) === corto(n.nome) || v.n.ips.some((ip) => n.ips.includes(ip))));
    const via = new Set(l.nodi.filter(doppio).map((n) => n.nome));
    const nodi = l.nodi.filter((n) => !via.has(n.nome));
    visti.push(...nodi.map((n) => ({ n, gestore: !!l.gestore })));
    if (nodi.length > 0) pulite.push(via.size ? { ...l, nodi, macchine: l.macchine.filter((m) => !via.has(m.nodo)) } : l);
  }
  altre.splice(0, altre.length, ...pulite);
  // VMware e Hyper-V: una macchina spostata si legge su due host finché il vecchio non si rilegge. Vale dov'è accesa, poi la più recente.
  const vista = new Map<string, { l: LetturaHypervisor; m: MacchinaLetta }>();
  for (const l of altre) for (const m of l.macchine) {
    const c = vista.get(m.chiave);
    if (!c || (m.accesa && !c.m.accesa) || (m.accesa === c.m.accesa && recente(l.lettoIl, c.l.lettoIl) < 0)) vista.set(m.chiave, { l, m });
  }
  return [...cluster, ...altre.map((l) => ({ ...l, macchine: l.macchine.filter((m) => vista.get(m.chiave)?.m === m) }))];
}

function conta<T>(v: Iterable<T>): Map<T, number> {
  const n = new Map<T, number>();
  for (const x of v) n.set(x, (n.get(x) ?? 0) + 1);
  return n;
}

/** Il valore → l'host, solo dove è di un host solo. */
function indice(hosts: readonly HostNoto[], di: (h: HostNoto) => string[], ambiguo: "nessuno" | "ultimo visto"): Map<string, HostNoto> {
  const out = new Map<string, HostNoto>();
  const doppi = new Set<string>();
  for (const h of [...hosts].sort((a, b) => recente(a.visto, b.visto))) for (const v of new Set(di(h))) {
    if (v === "") continue;
    if (!out.has(v)) out.set(v, h);
    else doppi.add(v);
  }
  if (ambiguo === "nessuno") for (const d of doppi) out.delete(d);
  return out;
}

export function componi(i: Ingresso): Pagina {
  const letture = unisciLetture(i.letture);
  const perId = new Map(i.hosts.map((h) => [h.id, h]));
  const perIp = indice(i.hosts, (h) => [h.ip], "ultimo visto");
  const perMac = indice(i.hosts, (h) => [nudo(h.mac)], "ultimo visto");
  const perNome = indice(i.hosts, (h) => h.nomi.map(corto), "nessuno");

  const tutte = letture.flatMap((l) => l.macchine);
  // Accese e spente a parte: una copia spenta con l'indirizzo dell'originale non deve nascondere l'originale.
  const ipDi = { true: conta(tutte.filter((m) => m.accesa).flatMap((m) => [...new Set(m.ips)])), false: conta(tutte.flatMap((m) => [...new Set(m.ips)])) };
  const nomiDi = { true: conta(tutte.filter((m) => m.accesa).map((m) => corto(m.nome))), false: conta(tutte.map((m) => corto(m.nome))) };

  const presi = new Set<number>(i.aMano.values());
  const abbina = (m: MacchinaLetta): { host: HostNoto; come: Come } | null => {
    const mano = perId.get(i.aMano.get(m.chiave) ?? -1);
    if (mano) return { host: mano, come: "a mano" };
    const k = String(m.accesa) as "true" | "false";
    for (const ip of m.ips) { const h = ipDi[k].get(ip) === 1 ? perIp.get(ip) : undefined; if (h) return { host: h, come: "indirizzo" }; }
    for (const mac of m.macs) { const h = perMac.get(nudo(mac)); if (h) return { host: h, come: "scheda di rete" }; }
    for (const n of [m.nomeInterno, m.nome]) {
      const h = perNome.get(corto(n));
      if (h && !presi.has(h.id) && (nomiDi[k].get(corto(m.nome)) ?? 0) <= 1) return { host: h, come: "nome" };
    }
    return null;
  };

  const macchine: Macchina[] = [];
  const gruppi: Gruppo[] = [];
  const coperti = new Set<string>();
  for (const l of letture) {
    const nodi = l.nodi.map((n): Nodo => {
      // Un nodo solo è l'apparato che l'ha letto; in un cluster prima l'indirizzo, poi il nome.
      const suo = (l.nodi.length === 1 && !l.gestore ? i.hypervisor.find((h) => h.deviceId === l.deviceId) : undefined)
        ?? i.hypervisor.find((h) => h.ip !== null && n.ips.includes(h.ip)) ?? i.hypervisor.find((h) => corto(h.nome) !== "" && corto(h.nome) === corto(n.nome));
      const hostId = suo?.hostId ?? n.ips.map((ip) => perIp.get(ip)?.id).find((x) => x !== undefined) ?? perNome.get(corto(n.nome))?.id ?? null;
      if (hostId !== null) coperti.add(`h${hostId}`);
      if (suo?.deviceId != null) coperti.add(`d${suo.deviceId}`);
      return { ...n, id: `${l.piattaforma}|${l.deviceId}|${n.nome}`, piattaforma: l.piattaforma, lettoIl: l.lettoIl, hostId, servizi: hostId === null ? [] : i.servizi.get(hostId) ?? [] };
    });
    gruppi.push({ id: l.gruppo ?? `${l.piattaforma}|${l.deviceId}`, piattaforma: l.piattaforma, nodi });
  }
  // Le letture assorbite da un cluster coprono anche il loro apparato.
  for (const l of i.letture) coperti.add(`d${l.deviceId}`);

  for (const accese of [true, false]) for (const l of letture) for (const m of l.macchine) {
    if (m.accesa !== accese) continue;
    const a = abbina(m);
    if (a) presi.add(a.host.id);
    const propri = m.ips.filter((ip) => ipDi[String(m.accesa) as "true" | "false"].get(ip) === 1);
    const note = propri.filter((ip) => i.reti.some((r) => ipInCidr(ip, r.cidr)));
    const indirizzo = a?.come === "indirizzo" ? a.host.ip : note[0] ?? propri[0] ?? a?.host.ip ?? null;
    const motivo: Motivo | null = !m.accesa || a ? null
      : propri.length > 0 ? (note.length === 0 ? "rete-isolata" : "da-abbinare")
      : m.agente === false ? "senza-agente" : "da-abbinare";
    macchine.push({
      ...m, nodoId: `${l.piattaforma}|${l.deviceId}|${m.nodo}`, hostId: a?.host.id ?? null, come: a?.come ?? null, indirizzo,
      dedotto: indirizzo !== null && !m.ips.includes(indirizzo),
      reti: indirizzo === null ? [] : i.reti.filter((r) => ipInCidr(indirizzo, r.cidr)).map((r) => r.nome),
      // La VLAN di una macchina senza etichetta sua è quella della rete in cui sta.
      vlan: m.vlan.length > 0 || indirizzo === null ? m.vlan : [...new Set(i.reti.filter((r) => r.vlan !== null && ipInCidr(indirizzo, r.cidr)).map((r) => String(r.vlan)))],
      funzioni: a ? i.funzioni.get(a.host.id) ?? [] : [], servizi: a ? i.servizi.get(a.host.id) ?? [] : [], motivo,
    });
  }
  macchine.sort((a, b) => Number(a.motivo !== null) - Number(b.motivo !== null) || a.nome.localeCompare(b.nome, "it", { numeric: true }));
  gruppi.sort((a, b) => b.nodi.length - a.nodi.length || (a.nodi[0]?.nome ?? "").localeCompare(b.nodi[0]?.nome ?? "", "it", { numeric: true }));
  const nonLetti = i.hypervisor.filter((h) => !(h.deviceId !== null && coperti.has(`d${h.deviceId}`)) && !(h.hostId !== null && coperti.has(`h${h.hostId}`)));
  return { gruppi, macchine, nonLetti };
}

/** Cosa si ferma con il nodo: le altre macchine accese e i servizi che poggiano su di lui o su una di loro. */
export function seSiFerma(p: Pagina, nodoId: string, esclusa?: string): { altre: number; servizi: ServizioMacchina[]; altriNodi: string[] } {
  const accese = p.macchine.filter((m) => m.nodoId === nodoId && m.accesa);
  const gruppo = p.gruppi.find((g) => g.nodi.some((n) => n.id === nodoId));
  const servizi = new Map<number, ServizioMacchina>();
  for (const s of [...(gruppo?.nodi.find((n) => n.id === nodoId)?.servizi ?? []), ...accese.flatMap((m) => m.servizi)]) servizi.set(s.id, s);
  return {
    altre: accese.filter((m) => m.chiave !== esclusa).length,
    servizi: [...servizi.values()].sort((a, b) => a.nome.localeCompare(b.nome, "it")),
    altriNodi: (gruppo?.nodi ?? []).filter((n) => n.id !== nodoId).map((n) => n.nome),
  };
}
