/**
 * Il traffico visto sulla rete intera (pagina `/traffico`, scheda «Chi parla con chi»): le coppie di un
 * periodo raggruppate fra reti, per host e per coppia. `calcolaInsieme` è pura (la provano i test);
 * `insiemeTraffico` la aggancia al database del tenant.
 *
 * Lo stesso flusso visto da due collector o da due fonti si prende al massimo, mai sommato (come in `lettura.ts`).
 */
import { getNetworks } from "@/lib/db-tenant";
import { isIpInCidr } from "@/lib/utils";
import { DIFFUSIONE, ESTERNO } from "./anomalie";
import { apparatiPerIndirizzo } from "./apparati";
import { dbTraffico, GIORNI_TENUTI } from "./lettura";
import { nomiDegliIp, type NomeDiIp } from "./quadro";
import { creaCercatore, elencoOggetti, PREFISSO_CHIAVE_OGGETTO } from "./oggetti";
import { creaNomeDestinazione } from "./esterno";
import { chiaveDestinazioni } from "./destinazioni-chiave";
import { eReteVideo, sommaPerTipo, tipoCoppia, type QuotaTipo } from "./tipi-traffico";

export const VISTE = ["reti", "host", "coppie"] as const;
export type Vista = (typeof VISTE)[number];
/** In giorni; 0 è «Ultima ora»: l'ora in corso e quella prima, lette da `traffico_ore`. */
export const PERIODI = [0, 1, 7, 30] as const;
/** Le ore dell'andamento. */
export const ORE_ANDAMENTO = 24;
export const PER_PAGINA = 50;
/** «Esporta» (08/12/2026) chiede l'elenco intero in una lettura sola, non una pagina alla volta: ogni pagina rifarebbe tutto il conto. */
export const MASSIMO_REPORT = 20_000;
/** Oltre questo numero di coppie si lavora sulle più grosse e la pagina lo dice. */
export const MASSIMO_COPPIE = 50000;

/** Chiave di una rete nella vista: l'id di una rete censita, oppure una delle tre parole. */
export const RETE_ESTERNO = "esterno";
export const RETE_DIFFUSIONE = "diffusione";
export const RETE_NON_CENSITA = "nessuna";

/** Un elenco di indirizzi separati da virgola, senza doppi e ordinato; null se vuoto. */
export function senzaDoppi(testo: string | null | undefined): string | null {
  if (!testo) return null;
  const unici = [...new Set(testo.split(",").filter(Boolean))].sort();
  return unici.length > 0 ? unici.join(",") : null;
}

export interface RigaCoppia { client: string; server: string; proto: number; porta: number; byte: number; pacchetti: number; flussi: number; esterni: number; ultima_vista: string; /** Le fonti che l'hanno vista, separate da virgola: `mirror`, `netflow`, `sflow`. */ fonti?: string; /** Gli apparati che l'hanno raccontata (indirizzi separati da virgola, senza doppi); assente = nessuno o collector prima della 0.4.0. */ apparati?: string | null; /** I collector che l'hanno vista dalla copia del traffico (id separati da virgola); assente = nessuno. */ collector_copia?: string | null; /** Il tipo di traffico, messo da `calcolaInsieme` (conta anche la rete di videosorveglianza). */ tipo?: string }
export interface Servizio { proto: number; porta: number; byte: number }
export interface RigaReti { da: string; a: string; host: number; coppie: number; byte: number; pacchetti: number; flussi: number; servizi: Servizio[]; /** I byte divisi per tipo di traffico, dal più grosso. */ tipi: QuotaTipo[] }
export interface RigaHost {
  ip: string; contatta: number; contattato_da: number; byte_client: number; byte_server: number; pacchetti: number; flussi: number;
  /** Indirizzi esterni diversi contattati: il collector li conta per servizio e per finestra, qui c'è il più alto (sono almeno tanti). */
  esterni: number;
  servizi: Servizio[];
}
export interface FiltroInsieme {
  vista: Vista;
  pagina?: number;
  /** Tutte le righe invece della pagina (fino a `MASSIMO_REPORT`): per il report. */
  tutte?: boolean;
  /** Una rete, da una parte o dall'altra. */
  rete?: string;
  /** Rete di chi apre il collegamento e rete di chi risponde (il dettaglio di una riga «fra reti»). */
  da?: string;
  a?: string;
  cerca?: string;
  /** Un tipo di traffico (`tipi-traffico.ts`). */
  tipo?: string;
  /** Chi l'ha visto: la copia del traffico o i flussi mandati dagli apparati. */
  fonte?: FonteVista;
  /** Chi l'ha raccolto, uno solo: `c:<id>` = quel collector dalla copia, `a:<indirizzo>` = quell'apparato coi flussi. */
  raccolto?: string;
}

/** `c:12` o `a:192.0.2.1`: la forma del filtro «Raccolto da». */
export const RACCOLTO = /^(c:\d{1,9}|a:[0-9a-fA-F.:]{2,45})$/;

/** Una scelta del filtro «Raccolto da»: un collector che ascolta la copia, o un apparato che manda i flussi. */
export interface Raccoglitore { chiave: string; tipo: "copia" | "flussi"; nome: string; /** Per un apparato: il collector a cui manda. */ via?: string }
export const FONTI_VISTA = ["copia", "flussi"] as const;
export type FonteVista = (typeof FONTI_VISTA)[number];

export interface Insieme {
  /** I tipi di traffico del periodo coi filtri scelti, tranne quello per tipo: così l'elenco serve a cambiare scelta. */
  tipi: QuotaTipo[];
  tessere: { host: number; coppie: number; byte: number; byte_esterno: number; pacchetti: number; flussi: number };
  totale: number;
  pagina: number;
  perPagina: number;
  reti: RigaReti[];
  host: RigaHost[];
  coppie: RigaCoppia[];
}

const interno = (ip: string): boolean => ip !== ESTERNO && ip !== DIFFUSIONE && ip !== "";

function serviziPrincipali(m: Map<string, Servizio>, quanti = 3): Servizio[] {
  return [...m.values()].sort((x, y) => y.byte - x.byte).slice(0, quanti);
}
function sommaServizio(m: Map<string, Servizio>, r: RigaCoppia): void {
  const k = `${r.proto}/${r.porta}`;
  const s = m.get(k);
  if (s) s.byte += r.byte;
  else m.set(k, { proto: r.proto, porta: r.porta, byte: r.byte });
}

/**
 * `reteDi`: la chiave della rete di un indirizzo. `nomeDi`: il nome dell'host, per la ricerca.
 * La ricerca di sole cifre è una porta; altrimenti un pezzo di indirizzo o di nome.
 */
export function calcolaInsieme(
  righe: RigaCoppia[],
  reteDi: (ip: string) => string,
  nomeDi: (ip: string) => string | null,
  filtro: FiltroInsieme,
  /** Le chiavi delle reti di videosorveglianza (`eReteVideo`): il traffico «Altro» che le tocca è delle telecamere. */
  retiVideo: ReadonlySet<string> = new Set(),
): Insieme {
  const cerca = (filtro.cerca ?? "").trim().toLowerCase();
  const porta = /^\d{1,5}$/.test(cerca) ? Number(cerca) : null;
  const corrisponde = (ip: string): boolean => ip.includes(cerca) || (nomeDi(ip) ?? "").toLowerCase().includes(cerca);
  const vistaDa = (r: RigaCoppia): boolean => {
    if (!filtro.fonte) return true;
    const fonti = (r.fonti ?? "mirror").split(",");
    return filtro.fonte === "copia" ? fonti.includes("mirror") : fonti.some((f) => f !== "mirror");
  };
  const raccoltoDa = (r: RigaCoppia): boolean => {
    if (!filtro.raccolto) return true;
    const cosa = filtro.raccolto.slice(2);
    return (filtro.raccolto.startsWith("c:") ? r.collector_copia ?? "" : r.apparati ?? "").split(",").includes(cosa);
  };
  const senzaTipo = righe.filter((r) => {
    if (!vistaDa(r) || !raccoltoDa(r)) return false;
    const rc = reteDi(r.client);
    const rs = reteDi(r.server);
    if (filtro.rete && rc !== filtro.rete && rs !== filtro.rete) return false;
    if (filtro.da && rc !== filtro.da) return false;
    if (filtro.a && rs !== filtro.a) return false;
    if (porta !== null) return r.porta === porta;
    return !cerca || corrisponde(r.client) || corrisponde(r.server);
  });
  for (const r of senzaTipo) r.tipo = tipoCoppia(r.proto, r.porta, retiVideo.has(reteDi(r.client)) || retiVideo.has(reteDi(r.server)));
  const tenute = filtro.tipo ? senzaTipo.filter((r) => r.tipo === filtro.tipo) : senzaTipo;

  const host = new Set<string>();
  const coppie = new Set<string>();
  let byte = 0;
  let byteEsterno = 0;
  let pacchetti = 0;
  let flussi = 0;
  for (const r of tenute) {
    pacchetti += r.pacchetti;
    flussi += r.flussi;
    if (interno(r.client)) host.add(r.client);
    if (interno(r.server)) host.add(r.server);
    coppie.add(`${r.client}>${r.server}`);
    byte += r.byte;
    if (r.client === ESTERNO || r.server === ESTERNO) byteEsterno += r.byte;
  }
  const pagina = Math.max(1, Math.trunc(filtro.pagina ?? 1));
  const taglio = <T,>(tutte: T[]): T[] => (filtro.tutte ? tutte.slice(0, MASSIMO_REPORT) : tutte.slice((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA));
  const esito: Insieme = {
    tessere: { host: host.size, coppie: coppie.size, byte, byte_esterno: byteEsterno, pacchetti, flussi },
    tipi: sommaPerTipo(senzaTipo),
    totale: 0, pagina, perPagina: PER_PAGINA, reti: [], host: [], coppie: [],
  };

  if (filtro.vista === "reti") {
    const gruppi = new Map<string, { da: string; a: string; host: Set<string>; coppie: Set<string>; byte: number; pacchetti: number; flussi: number; servizi: Map<string, Servizio>; righe: RigaCoppia[] }>();
    for (const r of tenute) {
      const da = reteDi(r.client);
      const a = reteDi(r.server);
      const k = `${da}>${a}`;
      let g = gruppi.get(k);
      if (!g) { g = { da, a, host: new Set(), coppie: new Set(), byte: 0, pacchetti: 0, flussi: 0, servizi: new Map(), righe: [] }; gruppi.set(k, g); }
      g.righe.push(r);
      if (interno(r.client)) g.host.add(r.client);
      if (interno(r.server)) g.host.add(r.server);
      g.coppie.add(`${r.client}>${r.server}`);
      g.byte += r.byte;
      g.pacchetti += r.pacchetti;
      g.flussi += r.flussi;
      sommaServizio(g.servizi, r);
    }
    const tutte = [...gruppi.values()].sort((x, y) => y.byte - x.byte)
      .map((g) => ({ da: g.da, a: g.a, host: g.host.size, coppie: g.coppie.size, byte: g.byte, pacchetti: g.pacchetti, flussi: g.flussi, servizi: serviziPrincipali(g.servizi), tipi: sommaPerTipo(g.righe) }));
    esito.totale = tutte.length;
    esito.reti = taglio(tutte);
  } else if (filtro.vista === "host") {
    const per = new Map<string, { contatta: Set<string>; da: Set<string>; byteClient: number; byteServer: number; pacchetti: number; flussi: number; esterni: number; servizi: Map<string, Servizio> }>();
    const di = (ip: string) => {
      let h = per.get(ip);
      if (!h) { h = { contatta: new Set(), da: new Set(), byteClient: 0, byteServer: 0, pacchetti: 0, flussi: 0, esterni: 0, servizi: new Map() }; per.set(ip, h); }
      return h;
    };
    for (const r of tenute) {
      if (interno(r.client)) {
        const h = di(r.client);
        h.contatta.add(r.server); h.byteClient += r.byte; h.pacchetti += r.pacchetti; h.flussi += r.flussi;
        if (r.server === ESTERNO) h.esterni = Math.max(h.esterni, r.esterni);
      }
      if (interno(r.server)) {
        const h = di(r.server);
        h.da.add(r.client); h.byteServer += r.byte; h.pacchetti += r.pacchetti; h.flussi += r.flussi;
        sommaServizio(h.servizi, r);
      }
    }
    const tutte = [...per.entries()]
      .map(([ip, h]) => ({ ip, contatta: h.contatta.size, contattato_da: h.da.size, byte_client: h.byteClient, byte_server: h.byteServer, pacchetti: h.pacchetti, flussi: h.flussi, esterni: h.esterni, servizi: serviziPrincipali(h.servizi) }))
      .sort((x, y) => (y.byte_client + y.byte_server) - (x.byte_client + x.byte_server));
    esito.totale = tutte.length;
    esito.host = taglio(tutte);
  } else {
    esito.totale = tenute.length;
    esito.coppie = taglio(tenute);
  }
  return esito;
}

export interface ReteVista { chiave: string; nome: string; cidr: string; /** Non è una rete censita: è un oggetto con nome (`traffico_oggetti`). */ oggetto?: boolean }
export interface NomeChiesto { tipo: string; nome: string; conteggio: number; host: number }
export interface InsiemeTraffico extends Insieme {
  giorni: number;
  /** Solo per «Ultima ora» (giorni 0): da quando si conta, in UTC. */
  dalle: string | null;
  /** Le reti censite, per il filtro e per dare un nome alle chiavi. */
  reti_censite: ReteVista[];
  nomi: Record<string, NomeDiIp>;
  nomi_chiesti: NomeChiesto[];
  /** Chi raccoglie il traffico: i collector attivi e gli apparati che mandano flussi. Serve al filtro e a dare i nomi nella colonna. */
  raccoglitori: Raccoglitore[];
  /** Per le coppie della pagina con un capo «fuori dalla rete»: quante destinazioni vere e la più grossa.
   * Chiave `interno|proto|porta` (`chiaveDestinazioni`). Manca = il collector non ha mandato le destinazioni. */
  destinazioni: Record<string, RiassuntoDestinazioni>;
  troncato: boolean;
}
export interface RiassuntoDestinazioni { n: number; ip: string; nome: string | null }

/** La chiave della rete di un indirizzo, con le reti censite lette una volta. */
export function creaReteDi(): { reti: ReteVista[]; reteDi: (ip: string) => string; retiVideo: Set<string> } {
  const reti: ReteVista[] = getNetworks().map((n) => ({ chiave: String(n.id), nome: n.name, cidr: n.cidr }));
  // Gli oggetti con nome (tappa 3): un indirizzo fuori dal censimento prende il nome della rete che gli è stata data.
  const oggetti = elencoOggetti();
  const diOggetto = creaCercatore(oggetti.map((o) => o.chiave));
  const memo = new Map<string, string>();
  const reteDi = (ip: string): string => {
    if (ip === ESTERNO) return RETE_ESTERNO;
    if (ip === DIFFUSIONE || ip === "") return RETE_DIFFUSIONE;
    let r = memo.get(ip);
    if (r === undefined) {
      const censita = reti.find((n) => isIpInCidr(ip, n.cidr))?.chiave;
      const oggetto = censita ? null : diOggetto(ip);
      r = censita ?? (oggetto ? `${PREFISSO_CHIAVE_OGGETTO}${oggetto}` : RETE_NON_CENSITA);
      memo.set(ip, r);
    }
    return r;
  };
  const tutte = [...reti, ...oggetti.map((o) => ({ chiave: `${PREFISSO_CHIAVE_OGGETTO}${o.chiave}`, nome: o.nome, cidr: o.chiave, oggetto: true }))];
  return { reti: tutte, reteDi, retiVideo: new Set(tutte.filter((r) => eReteVideo(r.nome)).map((r) => r.chiave)) };
}

/** L'inizio dell'ora di `quando`, spostato di `ore`, come sta in `traffico_ore` (UTC). */
export function inizioOra(quando: Date, ore = 0): string {
  const t = new Date(Math.floor(quando.getTime() / 3_600_000) * 3_600_000 + ore * 3_600_000);
  return `${t.toISOString().slice(0, 13).replace("T", " ")}:00:00`;
}

export function insiemeTraffico(filtro: FiltroInsieme & { giorni?: number }): InsiemeTraffico {
  const d = dbTraffico();
  const giorni = Math.max(0, Math.min(GIORNI_TENUTI, Math.trunc(filtro.giorni ?? 1)));
  // «oggi» è il giorno in corso: la tabella tiene una riga per giorno. «Ultima ora» legge le coppie per ora.
  const da = `-${Math.max(0, giorni - 1)} days`;
  const dalle = giorni === 0 ? inizioOra(new Date(), -1) : null;
  const righe = (dalle
    ? d.prepare(`
      SELECT client, server, proto, porta, MAX(byte) AS byte, MAX(pacchetti) AS pacchetti, MAX(flussi) AS flussi, MAX(esterni) AS esterni, MAX(ultima_vista) AS ultima_vista, GROUP_CONCAT(DISTINCT fonte) AS fonti, GROUP_CONCAT(DISTINCT apparati) AS apparati,
             GROUP_CONCAT(DISTINCT CASE WHEN fonte = 'mirror' THEN collector_id END) AS collector_copia
      FROM (
        SELECT collector_id, fonte, client, server, proto, porta, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi,
               MAX(esterni) AS esterni, MAX(ora) AS ultima_vista, GROUP_CONCAT(DISTINCT apparati) AS apparati
        FROM traffico_ore WHERE ora >= ?
        GROUP BY collector_id, fonte, client, server, proto, porta)
      GROUP BY client, server, proto, porta ORDER BY byte DESC LIMIT ${MASSIMO_COPPIE + 1}`).all(dalle)
    : d.prepare(`
      SELECT client, server, proto, porta, MAX(byte) AS byte, MAX(pacchetti) AS pacchetti, MAX(flussi) AS flussi, MAX(esterni) AS esterni, MAX(ultima_vista) AS ultima_vista, GROUP_CONCAT(DISTINCT fonte) AS fonti, GROUP_CONCAT(DISTINCT apparati) AS apparati,
             GROUP_CONCAT(DISTINCT CASE WHEN fonte = 'mirror' THEN collector_id END) AS collector_copia
      FROM (
        SELECT collector_id, fonte, client, server, proto, porta, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi,
               MAX(esterni) AS esterni, MAX(ultima_vista) AS ultima_vista, GROUP_CONCAT(DISTINCT apparati) AS apparati
        FROM traffico_coppie WHERE giorno >= date('now', ?)
        GROUP BY collector_id, fonte, client, server, proto, porta)
      GROUP BY client, server, proto, porta ORDER BY byte DESC LIMIT ${MASSIMO_COPPIE + 1}`).all(da)) as RigaCoppia[];
  for (const r of righe) r.apparati = senzaDoppi(r.apparati);
  const troncato = righe.length > MASSIMO_COPPIE;
  if (troncato) righe.length = MASSIMO_COPPIE;

  const { reti, reteDi, retiVideo } = creaReteDi();
  // i nomi servono a tutta la ricerca, non solo alla pagina mostrata: si leggono una volta
  const nomiTutti = new Map<string, string>();
  if ((filtro.cerca ?? "").trim() && !/^\d{1,5}$/.test((filtro.cerca ?? "").trim())) {
    for (const h of d.prepare("SELECT ip, COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, '')) AS nome FROM hosts WHERE COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, '')) IS NOT NULL").all() as { ip: string; nome: string }[]) {
      nomiTutti.set(h.ip, h.nome);
    }
  }
  const esito = calcolaInsieme(righe, reteDi, (ip) => nomiTutti.get(ip) ?? null, filtro, retiVideo);
  const ipDellaPagina = [...esito.host.map((h) => h.ip), ...esito.coppie.flatMap((c) => [c.client, c.server])];
  const nomiChiesti = d.prepare(`
    SELECT tipo, nome, SUM(conteggio) AS conteggio, COUNT(DISTINCT client) AS host FROM traffico_nomi
    WHERE tipo IN ('dns', 'sni') AND giorno >= date('now', ?) AND ultima_vista >= ? GROUP BY tipo, nome ORDER BY conteggio DESC LIMIT 15`).all(da, dalle ?? "") as NomeChiesto[];
  return { ...esito, giorni, dalle, reti_censite: reti, nomi: nomiDegliIp(ipDellaPagina), nomi_chiesti: nomiChiesti, raccoglitori: raccoglitori(), destinazioni: filtro.tutte ? {} : riassuntoDestinazioni(esito.coppie, giorni), troncato };
}

/** Le destinazioni vere dietro «fuori dalla rete», per le coppie della pagina (05/12/2026, Riccardo: «fuori dalla rete
 * non vuol dire assolutamente niente se non posso vedere le destinazioni»). Copia e flussi: vale il massimo. */
function riassuntoDestinazioni(coppie: RigaCoppia[], giorni: number): Record<string, RiassuntoDestinazioni> {
  const interni = [...new Set(coppie.flatMap((c) => (c.server === ESTERNO ? [c.client] : c.client === ESTERNO ? [c.server] : [])))];
  if (interni.length === 0) return {};
  const d = dbTraffico();
  const righe = d.prepare(`
    SELECT interno, proto, porta, ip, MAX(byte) AS byte FROM (
      SELECT collector_id, fonte, interno, proto, porta, ip, SUM(byte) AS byte FROM traffico_esterni
      WHERE giorno >= date('now', ?) AND ip <> 'altri' AND interno IN (${interni.map(() => "?").join(",")})
      GROUP BY collector_id, fonte, interno, proto, porta, ip)
    GROUP BY interno, proto, porta, ip`).all(`-${Math.max(0, giorni - 1)} days`, ...interni) as { interno: string; proto: number; porta: number; ip: string; byte: number }[];
  const per = new Map<string, { n: number; ip: string; byte: number }>();
  for (const r of righe) {
    const k = chiaveDestinazioni(r.interno, r.proto, r.porta);
    const g = per.get(k);
    if (!g) per.set(k, { n: 1, ip: r.ip, byte: r.byte });
    else { g.n += 1; if (r.byte > g.byte) { g.ip = r.ip; g.byte = r.byte; } }
  }
  const nomeDi = creaNomeDestinazione(d);
  const esito: Record<string, RiassuntoDestinazioni> = {};
  for (const [k, g] of per) esito[k] = { n: g.n, ip: g.ip, nome: nomeDi(g.ip).nome };
  return esito;
}

/** I collector registrati (copia) e gli apparati che mandano flussi, coi nomi dell'inventario. */
export function raccoglitori(): Raccoglitore[] {
  const d = dbTraffico();
  const collector = d.prepare("SELECT id, nome FROM traffico_collector ORDER BY nome, id LIMIT 200").all() as { id: number; nome: string }[];
  const perIndirizzo = apparatiPerIndirizzo();
  const visti = new Map<string, Raccoglitore>();
  for (const a of d.prepare(`
    SELECT a.indirizzo, c.nome AS collector FROM traffico_apparati a JOIN traffico_collector c ON c.id = a.collector_id
    ORDER BY a.indirizzo LIMIT 500`).all() as { indirizzo: string; collector: string }[]) {
    if (!visti.has(a.indirizzo)) visti.set(a.indirizzo, { chiave: `a:${a.indirizzo}`, tipo: "flussi", nome: perIndirizzo.get(a.indirizzo)?.name || a.indirizzo, via: a.collector });
  }
  return [...collector.map((c): Raccoglitore => ({ chiave: `c:${c.id}`, tipo: "copia", nome: c.nome })), ...visti.values()];
}

export interface PuntoAndamento { ora: string; byte: number; byte_esterno: number; pacchetti: number; flussi: number }
export interface RigaOra { ora: string; client: string; server: string; byte: number; pacchetti: number; flussi: number }

/** Le righe per ora messe sulle `ore` chieste (anche quelle vuote, a zero). `tiene` sceglie le coppie: una rete, un host, tutto. */
export function calcolaAndamento(righe: RigaOra[], ore: string[], tiene: (r: RigaOra) => boolean): PuntoAndamento[] {
  const per = new Map<string, PuntoAndamento>(ore.map((ora) => [ora, { ora, byte: 0, byte_esterno: 0, pacchetti: 0, flussi: 0 }]));
  for (const r of righe) {
    const p = per.get(r.ora);
    if (!p || !tiene(r)) continue;
    p.byte += r.byte;
    p.pacchetti += r.pacchetti;
    p.flussi += r.flussi;
    if (r.client === ESTERNO || r.server === ESTERNO) p.byte_esterno += r.byte;
  }
  return ore.map((ora) => per.get(ora)!);
}

export interface AndamentoTraffico {
  punti: PuntoAndamento[]; rete: string | null; host: string | null;
  /** La prima ora che la tabella ha: finché è più recente di 24 ore fa, il grafico è ancora corto. */
  prima_ora: string | null;
}

/**
 * L'andamento delle ultime 24 ore, un punto per ora (UTC): tutta la rete, una rete o un host.
 * Come altrove, la stessa coppia vista da più collector o fonti si prende al massimo, ora per ora.
 */
export function andamentoTraffico(filtro: { rete?: string; host?: string }): AndamentoTraffico {
  const d = dbTraffico();
  const adesso = new Date();
  const ore = Array.from({ length: ORE_ANDAMENTO }, (_, i) => inizioOra(adesso, i - (ORE_ANDAMENTO - 1)));
  const host = filtro.host || null;
  const righe = d.prepare(`
    SELECT ora, client, server, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi
    FROM (
      SELECT ora, client, server, proto, porta, MAX(byte) AS byte, MAX(pacchetti) AS pacchetti, MAX(flussi) AS flussi
      FROM traffico_ore WHERE ora >= ? ${host ? "AND (client = ? OR server = ?)" : ""}
      GROUP BY ora, client, server, proto, porta)
    GROUP BY ora, client, server`).all(...(host ? [ore[0], host, host] : [ore[0]])) as RigaOra[];
  let tiene: (r: RigaOra) => boolean = () => true;
  if (!host && filtro.rete) {
    const { reteDi } = creaReteDi();
    tiene = (r) => reteDi(r.client) === filtro.rete || reteDi(r.server) === filtro.rete;
  }
  const prima = (d.prepare("SELECT MIN(ora) AS ora FROM traffico_ore").get() as { ora: string | null }).ora;
  return { punti: calcolaAndamento(righe, ore, tiene), rete: host ? null : filtro.rete ?? null, host, prima_ora: prima };
}
