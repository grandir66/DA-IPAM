/**
 * L'elenco unico della pagina «Apparati» di DatIA Mon (Riccardo, 13/11/2026: «gestire in modo accorpato i
 * device, il template o i template associati, e per Windows e Linux la modalità di installazione dell'agente»).
 *
 * Mette insieme gli apparati che il centro ha già in Zabbix (con modelli, stato e agente) e quelli che DA-IPAM
 * conosce e Zabbix no. «Già in Zabbix» si decide come fa il centro prima di aggiungere: stesso IP, un altro IP
 * dello stesso apparato fisico, o lo stesso nome. Pura: la rotta le passa le righe di DA-IPAM.
 */
import type { HostDelCentro, OggettoDiFamiglia, ProblemaDelCentro } from "./api";
import { statoOggetto, type StatoOggetto } from "@/lib/cliente/monitoring";

/**
 * Il nome che il centro scrive nel campo `host` di Zabbix: copia di `nome_tecnico` di DA-Zabbix
 * (`zbximport/zabbix.py`). I caratteri fuori da lettere, cifre, spazio, punto, trattino e sottolineato diventano «-».
 */
export function nomeTecnico(nome: string): string {
  const pulito = nome.replace(/[^A-Za-z0-9 ._-]+/g, "-").replace(/^[ \-_]+|[ \-_]+$/g, "");
  return pulito.replace(/[ -]{2,}/g, " ").replace(/^[ \-_]+|[ \-_]+$/g, "");
}

/** «sospeso» (26/11/2026): in Zabbix ma disabilitato, niente raccolta e niente allarmi. */
export type StatoApparato = StatoOggetto | "da_aggiungere" | "sospeso";
export type StatoAgente = "si" | "no" | "non_so" | "non_serve" | "da_installare";

export interface ApparatoElenco {
  /** `z:<hostid>` per quelli in Zabbix, `i:<id>` per quelli solo in DA-IPAM. */
  chiave: string;
  hostid: string | null;
  hostIdIpam: number | null;
  nome: string;
  /** Il nome tecnico in Zabbix: è quello che l'agente deve dichiarare. null per chi non è in Zabbix. */
  hostTecnico: string | null;
  ip: string | null;
  famiglia: string;
  stato: StatoApparato;
  motivo: string | null;
  modelli: string[];
  agente: StatoAgente;
  /** Per l'agente: che sistema è, se si sa. */
  sistema: "windows" | "linux" | null;
  /**
   * Quello che DA-IPAM sa dell'apparato (26/11/2026, tabella nuova): serve a filtrare e raggruppare. Per chi è in
   * Zabbix si prende dalla riga di DA-IPAM con lo stesso IP; null quando DA-IPAM non lo conosce.
   */
  schedaIpam: number | null;
  rete: string | null;
  vlan: number | null;
  marca: string | null;
  modello: string | null;
  mac: string | null;
  /** I protocolli con una credenziale provata valida in DA-IPAM, in ordine alfabetico. */
  credenziali: string[];
  /** Il proxy che lo interroga, e i problemi aperti: solo per chi è in Zabbix. */
  proxy: string | null;
  problemi: number;
  /**
   * Da quanti giorni DA-IPAM non lo vede rispondere, per chi è in Zabbix (26/11/2026: gli apparati spariti restano
   * in Zabbix a dare errori). null = DA-IPAM non lo conosce o non ha la data.
   */
  nonVistoGiorni: number | null;
  /** Il nome di DA-IPAM per chi è in Zabbix (null se DA-IPAM non lo conosce o ha solo l'IP): serve a «Rinomina». */
  nomeIpam?: string | null;
  /** 26/11/2026: la famiglia è stata scelta a mano (tag), e la versione dell'agente installato, se il centro la dà. */
  famigliaForzata?: boolean;
  agenteVersione?: string | null;
  /**
   * Stato provvisorio dichiarato (26/11/2026): l'apparato è stato appena scritto in Zabbix e la lettura del centro
   * non lo contiene ancora. Il testo dice cosa si sa; sparisce con la prima lettura che lo contiene.
   */
  provvisorio?: string;
}

/** `7.0.4` più vecchio di `7.2.1`? Si confrontano maggiore e minore; senza una delle due versioni, no. */
export function piuVecchioDelCentro(agente: string | null | undefined, centro: string | null | undefined): boolean {
  const leggi = (v: string | null | undefined): [number, number] | null => {
    const m = /^\s*v?(\d+)\.(\d+)/.exec(v ?? "");
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  const a = leggi(agente);
  const c = leggi(centro);
  if (!a || !c) return false;
  return a[0] < c[0] || (a[0] === c[0] && a[1] < c[1]);
}

/**
 * Le macchine con un agente già installato e più vecchio del centro (07/12/2026, Riccardo: «deve esserci un pulsante
 * per poter fare l'upgrade dell'agent dopo averne rilevato la presenza»). Lo script d'installazione aggiorna anche.
 */
export function agentiDaAggiornare(lista: ApparatoElenco[], centro: string | null | undefined): ApparatoElenco[] {
  return lista.filter((a) => a.sistema && a.hostid && piuVecchioDelCentro(a.agenteVersione, centro));
}

/**
 * Ha già un modello di database dell'agente 2: l'aggiornamento deve rimettere anche i componenti per i database,
 * altrimenti restano della serie vecchia accanto all'agente nuovo (DA-SEVEN, 07/12/2026).
 */
export function haModelloDatabase(a: ApparatoElenco): boolean {
  return a.modelli.some((m) => /(MSSQL|PostgreSQL|MongoDB)/i.test(m) && /agent 2/i.test(m));
}

/** Oltre questi giorni senza risposta in DA-IPAM un apparato ancora in Zabbix si segnala (proposta del 26/11). */
export const GIORNI_NON_VISTO = 14;

/** I giorni interi passati da una data di SQLite (UTC, senza fuso); null se manca o non si legge. */
export function giorniDa(dataSqlite: string | null | undefined, adesso: Date): number | null {
  if (!dataSqlite) return null;
  const t = Date.parse(`${dataSqlite.trim().replace(" ", "T")}Z`);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((adesso.getTime() - t) / 86_400_000));
}

export interface RigaIpam {
  id: number;
  ip: string;
  nome: string;
  classificazione: string | null;
  /** Gli altri IP dello stesso apparato fisico, separati da virgola. */
  altri: string | null;
  rete?: string | null;
  vlan?: number | null;
  marca?: string | null;
  modello?: string | null;
  mac?: string | null;
  /** Protocolli con credenziale valida, separati da virgola. */
  credenziali?: string | null;
  /** `hosts.last_seen`, data di SQLite in UTC. */
  vistoIl?: string | null;
  /** I due nomi grezzi, prima del COALESCE di `nome`: il centro cerca i doppioni con tutti e due. */
  hostname?: string | null;
  nomePersonale?: string | null;
}

function datiIpam(r: RigaIpam | undefined): Pick<ApparatoElenco, "schedaIpam" | "rete" | "vlan" | "marca" | "modello" | "mac" | "credenziali"> {
  return {
    schedaIpam: r?.id ?? null,
    rete: r?.rete ?? null,
    vlan: r?.vlan ?? null,
    marca: r?.marca ?? null,
    modello: r?.modello ?? null,
    mac: r?.mac ?? null,
    credenziali: [...new Set((r?.credenziali ?? "").split(",").filter(Boolean))].sort(),
  };
}

/** La famiglia di un apparato di DA-IPAM, dalla sua classificazione (stessi nomi delle famiglie del centro). */
export function famigliaDaClassificazione(c: string | null): string {
  const v = (c ?? "").toLowerCase();
  if (v.includes("windows")) return "windows";
  if (["server_linux", "server", "linux", "dhcp_server", "dns_server", "nfs_server", "mail_server", "web_server",
    "database_server", "backup_server"].includes(v)) return "linux";
  if (v === "vm") return "vm";
  if (v === "firewall" || v === "vpn_gateway") return "firewall";
  if (["switch", "bridge", "rete_ot"].includes(v)) return "switch";
  if (["router", "modem", "ont", "load_balancer"].includes(v)) return "router";
  if (["access_point", "controller_wifi", "network_controller", "repeater"].includes(v)) return "wifi";
  if (v.startsWith("nas") || v === "storage") return "storage";
  if (v === "ups" || v === "pdu") return "ups";
  if (v === "hypervisor") return "virtualizzazione";
  if (v === "centralino" || v === "gateway_voip") return "centralino";
  if (v === "telecamera" || v === "nvr") return "videosorveglianza";
  return "altro";
}

function sistemaDi(famiglia: string, modelli: readonly string[]): "windows" | "linux" | null {
  if (famiglia === "windows" || modelli.some((m) => /^windows /i.test(m))) return "windows";
  if (famiglia === "linux" || modelli.some((m) => /^linux /i.test(m))) return "linux";
  return null;
}

export function elencoApparati(i: {
  host: readonly HostDelCentro[];
  famiglie: readonly OggettoDiFamiglia[];
  problemi: readonly ProblemaDelCentro[];
  vecchio: boolean;
  ipam: readonly RigaIpam[];
  adesso?: Date;
}): ApparatoElenco[] {
  const adesso = i.adesso ?? new Date();
  const ipDi = new Map(i.host.map((h) => [h.hostid, h.ip]));
  const tecnicoDi = new Map(i.host.map((h) => [h.hostid, h.host]));
  const proxyDi = new Map(i.host.map((h) => [h.hostid, h.proxy ?? null]));
  // La riga di DA-IPAM di un IP: anche gli altri IP dello stesso apparato fisico portano alla stessa riga.
  const rigaDi = new Map<string, RigaIpam>();
  for (const r of i.ipam) {
    if (!rigaDi.has(r.ip)) rigaDi.set(r.ip, r);
    for (const x of (r.altri ?? "").split(",").filter(Boolean)) if (!rigaDi.has(x)) rigaDi.set(x, r);
  }
  const problemiDi = new Map<string, ProblemaDelCentro[]>();
  for (const p of i.problemi) problemiDi.set(p.hostid, [...(problemiDi.get(p.hostid) ?? []), p]);
  // Le righe ricavate (VM del Proxmox, dominio, database, datastore) non sono host di Zabbix:
  // qui non hanno modelli né agente da gestire.
  const elenco: ApparatoElenco[] = i.famiglie.filter((o) => !o.derivata).map((o) => {
    const letto = statoOggetto(o, problemiDi.get(o.hostid) ?? [], i.vecchio);
    // Un host sospeso non è «fermo»: è spento apposta, e lo si dice con uno stato suo.
    const stato: StatoApparato = o.sospeso ? "sospeso" : letto.stato;
    const motivo = o.sospeso ? "sospeso in Zabbix: niente raccolta, niente allarmi" : letto.motivo;
    const riga = (ipDi.get(o.hostid) ?? []).map((x) => rigaDi.get(x)).find(Boolean);
    return {
      chiave: `z:${o.hostid}`,
      hostid: o.hostid,
      hostIdIpam: null,
      nome: o.nome,
      hostTecnico: tecnicoDi.get(o.hostid) || null,
      ip: ipDi.get(o.hostid)?.[0] ?? null,
      famiglia: o.famiglia,
      stato,
      motivo,
      modelli: o.modelli,
      agente: o.agente,
      sistema: sistemaDi(o.famiglia, o.modelli),
      ...datiIpam(riga),
      proxy: proxyDi.get(o.hostid) ?? null,
      problemi: (problemiDi.get(o.hostid) ?? []).length,
      nonVistoGiorni: giorniDa(riga?.vistoIl, adesso),
      nomeIpam: riga && riga.nome && riga.nome !== riga.ip ? riga.nome : null,
      // Il centro dice «forzata» per ogni host col tag `famiglia`, anche quelli a cui il tag l'ha messo DA-IPAM
      // all'aggiunta. «A mano» è quindi solo la famiglia diversa da quella che DA-IPAM darebbe da sé.
      famigliaForzata: o.famiglia_forzata && (!riga || famigliaDaClassificazione(riga.classificazione ?? null) !== o.famiglia),
      agenteVersione: o.agente_versione,
    };
  });
  const ipZbx = new Set(i.host.flatMap((h) => h.ip));
  const nomiZbx = new Set(i.host.flatMap((h) => [h.nome.toLowerCase(), h.host.toLowerCase()]));
  for (const r of i.ipam) {
    const altri = (r.altri ?? "").split(",").filter(Boolean);
    // Il centro cerca i doppioni con il nome mostrato e con il nome dell'apparato (`hostname` e `custom_name`):
    // qui si provano tutti, non solo quello che DA-IPAM mostra (se `custom_name` c'è, `hostname` non si guardava).
    // E come il centro prova anche il nome ripulito per il campo `host` (03/12/2026: un firewall che il centro dava
    // «c'è già» col suo nome restava fra i «Da aggiungere»: il nome di DA-IPAM aveva caratteri che Zabbix non ammette).
    const nomiIpam = [r.nome, r.hostname, r.nomePersonale]
      .flatMap((n) => [n ?? "", nomeTecnico(n ?? "")])
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean);
    if (ipZbx.has(r.ip) || altri.some((x) => ipZbx.has(x)) || nomiIpam.some((n) => nomiZbx.has(n))) continue;
    const famiglia = famigliaDaClassificazione(r.classificazione);
    const sistema = sistemaDi(famiglia, []);
    elenco.push({
      chiave: `i:${r.id}`,
      hostid: null,
      hostIdIpam: r.id,
      nome: r.nome,
      hostTecnico: null,
      ip: r.ip,
      famiglia,
      stato: "da_aggiungere",
      motivo: null,
      modelli: [],
      agente: sistema ? "da_installare" : "non_serve",
      sistema,
      ...datiIpam(r),
      proxy: null,
      problemi: 0,
      nonVistoGiorni: null,
    });
  }
  return elenco;
}
