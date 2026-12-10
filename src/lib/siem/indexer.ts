/**
 * Le domande del SIEM all'indexer di Wazuh e la lettura delle risposte. Modulo puro: corpo della query e parsing si
 * provano senza indexer. Le chiamate vere passano da `WazuhIndexerClient.aggregaAlert` (POST su `wazuh-alerts-*`).
 *
 * Panoramica: una sola aggregazione (size 0) con un filtro per area; nessun documento scaricato.
 * Area: gli eventi più recenti dell'area (o di una sua voce), con filtro di livello e ricerca, più i primi agenti.
 */
import { PREFISSO_TUNNEL_SDWAN, messaggioTunnel, riassuntoTunnel, type TunnelSdwan } from "./paloalto";
import { filtroNotevoliStormshield } from "./stormshield";
import { AREE_EVENTI, GRUPPI_STORMSHIELD, LIVELLO_NOTEVOLE, filtroNotevoli, type AreaSiem, type VoceArea } from "./aree";

type Agg = Record<string, unknown>;
interface Bucket { key: string | number; key_as_string?: string; doc_count: number; [k: string]: unknown }

const intervallo = (dalle: string) => ({ range: { timestamp: { gte: dalle } } });

/** La clausola che toglie il rumore dell'area: l'operazione di Office 365 o il nome della regola che la riporta. */
export function clausolaNascosti(area: Pick<AreaSiem, "nascosti">): unknown | null {
  const op = area.nascosti?.operazioni ?? [];
  if (op.length === 0) return null;
  return { bool: { should: [{ terms: { "data.office365.Operation": [...op] } }, ...op.map((o) => ({ wildcard: { "rule.description": { value: `*${o}*` } } }))], minimum_should_match: 1 } };
}

function filtroVoce(v: VoceArea): unknown {
  const t = { terms: { "rule.groups": [...v.gruppi] } };
  if (!v.escludi?.length && !v.filtro) return t;
  return { bool: { filter: [t, ...(v.filtro ? [v.filtro] : [])], ...(v.escludi?.length ? { must_not: [{ terms: { "rule.groups": [...v.escludi] } }] } : {}) } };
}

/** `nostri`: le clausole di `clausoleNostri`, gli eventi dei nostri sistemi da non contare. */
/** Gli eventi di un'area: i suoi gruppi, senza i nascosti e gli esclusi. */
function filtroArea(a: AreaSiem): unknown {
  const via = clausolaNascosti(a);
  const fuori = [...(via ? [via] : []), ...(a.escludi?.length ? [{ terms: { "rule.groups": [...a.escludi] } }] : [])];
  return fuori.length ? { bool: { filter: [{ terms: { "rule.groups": [...a.gruppi] } }], must_not: fuori } } : { terms: { "rule.groups": [...a.gruppi] } };
}

/**
 * Quali aree hanno eventi (09/12/2026, Riccardo: voci di menu delle aree senza dati «grigie col dato in memoria»).
 * Una sola lettura leggera, fatta in sottofondo dal preriscaldamento: il menu legge solo la memoria.
 */
export function corpoAreeConDati(dalle: string, nostri: readonly unknown[] = []): Agg {
  const filtri: Agg = {};
  for (const a of AREE_EVENTI) filtri[a.id] = filtroArea(a);
  return { size: 0, query: { bool: { filter: [intervallo(dalle)], must_not: [...nostri] } }, aggs: { aree: { filters: { filters: filtri } } } };
}

/** Gli id delle aree di eventi senza nemmeno un evento nel periodo. */
export function leggiAreeVuote(risposta: Agg): string[] {
  const b = (((risposta.aggregations as Agg | undefined)?.aree as { buckets?: Record<string, unknown> } | undefined)?.buckets ?? {}) as Record<string, unknown>;
  return AREE_EVENTI.filter((a) => conta(b[a.id]) === 0).map((a) => a.id);
}

export function corpoPanoramica(dalle: string, passo: "hour" | "day", nostri: readonly unknown[] = []): Agg {
  const aree: Agg = {};
  for (const a of AREE_EVENTI) {
    const voci: Agg = {};
    for (const v of a.voci) voci[v.id] = filtroVoce(v);
    aree[a.id] = {
      filter: filtroArea(a),
      aggs: {
        notevoli: { filter: a.importanti?.filtro ?? filtroNotevoli() },
        tempo: { date_histogram: { field: "timestamp", fixed_interval: passo === "hour" ? "1h" : "1d", min_doc_count: 0, extended_bounds: { min: dalle, max: "now" } } },
        voci: { filters: { filters: voci } },
        regole: { terms: { field: "rule.description", size: 3 } },
      },
    };
  }
  return {
    size: 0,
    track_total_hits: true,
    query: { bool: { filter: [intervallo(dalle)], must_not: [...nostri] } },
    aggs: {
      // Stormshield ha il suo conto (09/12): i notevoli della panoramica sono quelli degli altri sistemi.
      notevoli: { filter: { bool: { filter: [filtroNotevoli()], must_not: [{ terms: { "rule.groups": [...GRUPPI_STORMSHIELD] } }] } } },
      // Per significato, a qualunque livello (09/12): le famiglie «Da guardare» e «Accessi al firewall».
      notevoliStormshield: { filter: { bool: { filter: [filtroNotevoliStormshield(), { terms: { "rule.groups": [...GRUPPI_STORMSHIELD] } }] } } },
      agenti: { cardinality: { field: "agent.id" } },
      ...aree,
    },
  };
}

export interface RiepilogoArea {
  id: string;
  eventi: number;
  notevoli: number;
  andamento: Array<{ t: string; n: number }>;
  voci: Array<{ id: string; n: number }>;
  regole: Array<{ nome: string; n: number }>;
}

export interface RisultatoPanoramica {
  eventi: number;
  /** Senza Stormshield, che ha il suo conto in `notevoliStormshield`. */
  notevoli: number;
  notevoliStormshield: number;
  agenti: number;
  aree: RiepilogoArea[];
}

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const conta = (x: unknown): number => num((x as { doc_count?: unknown } | undefined)?.doc_count);
const secchi = (x: unknown): Bucket[] => ((x as { buckets?: unknown } | undefined)?.buckets as Bucket[] | undefined) ?? [];

export function leggiPanoramica(risposta: Agg): RisultatoPanoramica {
  const hits = risposta.hits as { total?: { value?: unknown } | number } | undefined;
  const totale = typeof hits?.total === "number" ? hits.total : num(hits?.total?.value);
  const ag = (risposta.aggregations ?? {}) as Agg;
  const aree = AREE_EVENTI.map((a): RiepilogoArea => {
    const x = (ag[a.id] ?? {}) as Agg;
    const voci = ((x.voci as { buckets?: Record<string, unknown> } | undefined)?.buckets ?? {}) as Record<string, unknown>;
    return {
      id: a.id,
      eventi: conta(x),
      notevoli: conta(x.notevoli),
      andamento: secchi(x.tempo).map((b) => ({ t: String(b.key_as_string ?? b.key), n: b.doc_count })),
      voci: a.voci.map((v) => ({ id: v.id, n: conta(voci[v.id]) })),
      regole: secchi(x.regole).map((b) => ({ nome: String(b.key), n: b.doc_count })),
    };
  });
  return { eventi: totale, notevoli: conta(ag.notevoli), notevoliStormshield: conta(ag.notevoliStormshield), agenti: num((ag.agenti as { value?: unknown } | undefined)?.value), aree };
}

/** Campi letti di ogni evento: solo quelli che la tabella mostra (mai `full_log` intero, che può essere enorme). */
export const CAMPI_EVENTO = [
  "timestamp", "rule.id", "rule.level", "rule.description", "rule.groups", "rule.mitre.tactic",
  "agent.id", "agent.name", "agent.ip", "location", "predecoder.hostname",
  "data.srcip", "data.srcuser", "data.dstuser", "data.dstip", "data.url",
  "data.win.eventdata.targetUserName", "data.win.eventdata.subjectUserName", "data.win.eventdata.ipAddress",
  "data.win.eventdata.shareName", "data.win.eventdata.relativeTargetName", "data.win.eventdata.objectName",
  "data.office365.UserId", "data.office365.ClientIP", "data.office365.ObjectId", "data.office365.Operation",
  "syscheck.path", "syscheck.event",
  // NDR ed EDR (07/12): LECS ed ESET arrivano dal manager con i loro campi; sonda, IP e oggetto stanno lì.
  "data.lecs.sonda", "data.lecs.src_ip", "data.lecs.dest_ip", "data.lecs.dest_port", "data.lecs.dest_hostname", "data.lecs.host", "data.lecs.entity", "data.lecs.entity_hostname",
  "data.eset.deviceDisplayName", "data.eset.networkCommunication.remoteIpAddress", "data.eset.objectName", "data.eset.displayName",
  // File server Synology (DTS, 05/12): utente, IP e percorso stanno sotto data.synology.
  "data.synology.user", "data.synology.srcip", "data.synology.path", "data.synology.action",
  // Palo Alto (10/12): il testo vero sta nei campi del decoder, la descrizione della regola di serie è «critical event.».
  "data.type", "data.description", "data.module", "data.event_id", "data.device_name", "data.fw_name",
  "data.object", "data.command", "data.configuration_path", "data.result", "data.admin", "data.client",
];

export const EVENTI_PER_PAGINA = 100;

export function corpoEventiArea(args: {
  gruppi: readonly string[];
  dalle: string;
  livelloMin?: number;
  cerca?: string;
  pagina?: number;
  /** Clausola del rumore da togliere (da `clausolaNascosti`); assente = si vede tutto. */
  nascondi?: unknown | null;
  /** Gruppi da togliere (voce «Altre VPN»). */
  escludiGruppi?: readonly string[];
  /** Gli eventi dei nostri sistemi (`clausoleNostri`): non si mostrano mai. */
  nostri?: readonly unknown[];
  /** Le voci dell'area: per ognuna l'andamento nel tempo (07/12, Riccardo: «l'andamento nel tempo dei vari tipi»). */
  voci?: readonly VoceArea[];
  passo?: "hour" | "day";
  /** Livello dei «rilievi importanti» (di serie LIVELLO_NOTEVOLE). */
  soglia?: number;
  /** Clausola della voce scelta (famiglie Stormshield, 09/12). */
  filtroVoce?: unknown | null;
  /** Rilievi importanti per significato: vince su `soglia` (Firewall, 09/12). */
  importanti?: unknown | null;
  /** Conta per messaggio del firewall Stormshield (tabella dei tipi della famiglia, 09/12). */
  tipiStormshield?: boolean;
  /** Coppie giù→su dei tunnel SD-WAN Palo Alto (area Firewall, 10/12). */
  tunnelSdwan?: boolean;
}): Agg {
  const filtri: unknown[] = [intervallo(args.dalle), { terms: { "rule.groups": [...args.gruppi] } }];
  if (args.filtroVoce) filtri.push(args.filtroVoce);
  if (args.livelloMin && args.livelloMin > 0) filtri.push({ range: { "rule.level": { gte: args.livelloMin } } });
  const must: unknown[] = [];
  const testo = (args.cerca ?? "").trim();
  if (testo) {
    // simple_query_string non dà errore sulla sintassi sbagliata: una ricerca con un apice non rompe la pagina.
    must.push({ simple_query_string: { query: testo, default_operator: "and", lenient: true, fields: ["rule.description", "agent.name", "predecoder.hostname", "data.lecs.sonda", "data.lecs.src_ip", "data.lecs.dest_ip", "data.lecs.entity.id", "data.lecs.entity_hostname", "data.srcip", "data.srcuser", "data.dstuser", "data.win.eventdata.targetUserName", "data.office365.UserId", "syscheck.path", "location", "data.synology.user", "data.synology.path", "data.synology.srcip", "data.stormshield.msg", "data.stormshield.srcip", "data.stormshield.srcname"] } });
  }
  const pagina = Math.max(0, Math.min(args.pagina ?? 0, 49));
  return {
    size: EVENTI_PER_PAGINA,
    from: pagina * EVENTI_PER_PAGINA,
    track_total_hits: true,
    sort: [{ timestamp: { order: "desc" } }],
    _source: CAMPI_EVENTO,
    query: { bool: { filter: filtri, must, must_not: [
      ...(args.nascondi ? [args.nascondi] : []),
      ...(args.escludiGruppi?.length ? [{ terms: { "rule.groups": [...args.escludiGruppi] } }] : []),
      ...(args.nostri ?? []),
    ] } },
    aggs: {
      // Il manager (agente 000) raccoglie anche il syslog degli apparati (ESVA…): lì si conta per apparato.
      agenti: { terms: { field: "agent.name", size: 10 }, aggs: { id: { terms: { field: "agent.id", size: 1 } } } },
      ...(args.tipiStormshield ? { messaggi: { filter: { exists: { field: "data.stormshield.msg" } }, aggs: { tipo: { terms: { field: "data.stormshield.msg", size: 25 }, aggs: {
        sorgenti: { cardinality: { field: "data.stormshield.srcip" } },
        esito: { terms: { field: "data.stormshield.action", size: 3 } },
      } } } } } : {}),
      ...(args.tunnelSdwan ? { tunnel: { filter: { prefix: { "data.event_id": PREFISSO_TUNNEL_SDWAN } }, aggs: { per: { terms: { field: "data.object", size: 40 }, aggs: {
        righe: { top_hits: { size: 100, sort: [{ timestamp: { order: "desc" } }], _source: ["timestamp", "data.event_id", "data.description", "data.device_name"] } },
      } } } } } : {}),
      importanti: { filter: args.importanti ?? { range: { "rule.level": { gte: args.soglia ?? LIVELLO_NOTEVOLE } } }, aggs: { ultimi: { top_hits: { size: 8, sort: [{ timestamp: { order: "desc" } }], _source: CAMPI_EVENTO } } } },
      ...(args.voci?.length ? { tipi: { filters: { filters: Object.fromEntries(args.voci.map((v) => [v.id, filtroVoce(v)])) }, aggs: {
        tempo: { date_histogram: { field: "timestamp", fixed_interval: args.passo === "hour" ? "1h" : "1d", min_doc_count: 0, extended_bounds: { min: args.dalle, max: "now" } } },
      } } } : {}),
      apparati: { filter: { term: { "agent.id": "000" } }, aggs: {
        nomi: { terms: { field: "predecoder.hostname", size: 10 } },
        sonde: { terms: { field: "data.lecs.sonda", size: 10 } },
        eset: { filter: { exists: { field: "data.eset.providerName" } } },
      } },
      regole: { terms: { field: "rule.description", size: 10 } },
      livelli: { range: { field: "rule.level", ranges: [{ key: "basso", to: 7 }, { key: "medio", from: 7, to: 10 }, { key: "alto", from: 10, to: 12 }, { key: "grave", from: 12 }] } },
    },
  };
}

export interface EventoSiem {
  quando: string;
  livello: number;
  regola: string;
  descrizione: string;
  agenteId: string | null;
  agente: string | null;
  /** IP di provenienza: quello del dato, o la sorgente syslog (`location`) per gli apparati. */
  ip: string | null;
  utente: string | null;
  oggetto: string | null;
  tattiche: string[];
  /** Testo vero dell'evento quando la descrizione della regola non lo dice (Palo Alto, 10/12). */
  messaggio: string | null;
  /** `_id` del documento nell'indexer, per il dettaglio al clic (10/12). */
  id: string | null;
}

// ESET e LECS scrivono «null» come testo vero (08/12: «null» nella colonna Host): vale come campo vuoto.
const testo = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" && x.trim() !== "null" ? x : null);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Una sorgente syslog «127.0.0.1» è il manager stesso (integrazioni locali): non dice da dove viene l'evento. */
const LOCALE = /^127\./;

function scendi(o: unknown, percorso: string): unknown {
  let cur = o;
  for (const p of percorso.split(".")) {
    if (cur && typeof cur === "object" && p in (cur as Agg)) cur = (cur as Agg)[p];
    else return undefined;
  }
  return cur;
}

/**
 * Il testo vero di un evento Palo Alto (10/12/2026): SYSTEM porta la descrizione del firewall, CONFIG il comando, il
 * percorso e l'esito. Se coincide con la descrizione della regola non si ripete.
 */
function messaggioDi(s: (p: string) => string | null): string | null {
  const tipo = s("data.type");
  let m: string | null;
  if (tipo === "CONFIG") m = [s("data.command"), s("data.configuration_path"), s("data.result") && `→ ${s("data.result")}`].filter(Boolean).join(" ") || null;
  else m = s("data.description");
  if (m) m = m.replace(/^"(.*)"$/, "$1").trim();
  const evento = s("data.event_id");
  if (tipo === "SYSTEM" && evento?.startsWith(PREFISSO_TUNNEL_SDWAN)) return messaggioTunnel(evento, s("data.description"), s("data.object"));
  if (!m || m === s("rule.description")) return null;
  const prima = [s("data.module"), s("data.event_id")].filter((x) => x && x !== "general").join(" · ");
  return prima && tipo !== "CONFIG" ? `${prima}: ${m}` : m;
}

export function eventoDaDocumento(src: Agg, id: string | null = null): EventoSiem {
  const s = (p: string) => testo(scendi(src, p));
  const location = s("location");
  const cartella = [s("data.win.eventdata.shareName"), s("data.win.eventdata.relativeTargetName")].filter(Boolean).join("\\");
  const tattiche = scendi(src, "rule.mitre.tactic");
  // Un syslog ricevuto dal manager (agente 000) è dell'apparato che l'ha mandato: si mostra il suo nome
  // (07/12, Riccardo: «metti esva.domarc.it nella colonna host» al posto di «da-wazuh»).
  // LECS ed ESET non hanno un hostname syslog: l'apparato è la sonda LECS o il dispositivo ESET (07/12).
  const sonda = s("data.lecs.sonda");
  const eset = scendi(src, "data.eset") ? (s("data.eset.deviceDisplayName") ?? "ESET") : null;
  const apparato = s("agent.id") === "000" ? (sonda ? `LECS ${sonda}` : eset ?? s("predecoder.hostname")) : null;
  // Le anomalie LECS (08/12) non hanno src_ip/host: l'indirizzo sta in entity.id (tipo src_ip o dst_ip, a volte src_mac)
  // e il nome DNS in entity_hostname.
  const entita = s("data.lecs.entity.id");
  const ipEntita = entita && /_ip$/.test(s("data.lecs.entity.type") ?? "") ? entita : null;
  const destinazione = s("data.lecs.dest_ip") ? [s("data.lecs.dest_hostname") ?? s("data.lecs.dest_ip"), s("data.lecs.dest_port")].filter(Boolean).join(":") : null;
  return {
    quando: s("timestamp") ?? "",
    livello: num(scendi(src, "rule.level")),
    regola: s("rule.id") ?? "",
    descrizione: s("rule.description") ?? "",
    agenteId: apparato ? null : s("agent.id"),
    agente: apparato ?? s("agent.name"),
    ip: s("data.srcip") ?? s("data.lecs.src_ip") ?? s("data.lecs.host") ?? ipEntita ?? s("data.eset.networkCommunication.remoteIpAddress") ?? s("data.synology.srcip") ?? s("data.win.eventdata.ipAddress") ?? s("data.office365.ClientIP") ?? (location && IPV4.test(location) && !LOCALE.test(location) ? location : null),
    utente: s("data.srcuser") ?? s("data.dstuser") ?? s("data.synology.user") ?? s("data.win.eventdata.targetUserName") ?? s("data.office365.UserId") ?? s("data.win.eventdata.subjectUserName") ?? s("data.admin"),
    oggetto: destinazione ?? s("data.lecs.entity_hostname") ?? (entita && !ipEntita ? entita : null) ?? s("data.eset.objectName") ?? s("data.eset.displayName") ?? s("syscheck.path") ?? s("data.synology.path") ?? (cartella || null) ?? s("data.win.eventdata.objectName") ?? s("data.office365.ObjectId") ?? s("data.url") ?? s("data.device_name") ?? s("data.fw_name"),
    tattiche: Array.isArray(tattiche) ? tattiche.filter((t): t is string => typeof t === "string") : [],
    messaggio: messaggioDi(s),
    id,
  };
}

export interface RisultatoEventi {
  totale: number;
  eventi: EventoSiem[];
  agenti: Array<{ nome: string; n: number }>;
  regole: Array<{ nome: string; n: number }>;
  livelli: Array<{ id: string; n: number }>;
  /** Eventi dalla soglia dell'area in su: quanti e gli ultimi 8. */
  importanti: { n: number; eventi: EventoSiem[] };
  /** Per voce dell'area: totale e andamento nel tempo. */
  tipi: Array<{ id: string; n: number; andamento: number[] }>;
  /** Per messaggio Stormshield (solo area Firewall): eventi, sorgenti distinte, passati e bloccati. */
  messaggi: Array<{ tipo: string; n: number; sorgenti: number; passati: number; bloccati: number }>;
  /** Tunnel SD-WAN Palo Alto (solo area Firewall): prima quelli ancora giù, poi per cadute. */
  tunnel: TunnelSdwan[];
}

export function leggiEventi(risposta: Agg): RisultatoEventi {
  const hits = (risposta.hits ?? {}) as { total?: { value?: unknown } | number; hits?: Array<{ _id?: string; _source?: Agg }> };
  const ag = (risposta.aggregations ?? {}) as Agg;
  return {
    totale: typeof hits.total === "number" ? hits.total : num(hits.total?.value),
    eventi: (hits.hits ?? []).map((h) => eventoDaDocumento(h._source ?? {}, h._id ?? null)),
    agenti: agentiEApparati(ag),
    regole: secchi(ag.regole).map((b) => ({ nome: String(b.key), n: b.doc_count })),
    livelli: secchi(ag.livelli).map((b) => ({ id: String(b.key), n: b.doc_count })),
    importanti: {
      n: num((ag.importanti as Agg | undefined)?.doc_count),
      eventi: ((((ag.importanti as Agg | undefined)?.ultimi as Agg | undefined)?.hits as { hits?: Array<{ _id?: string; _source?: Agg }> } | undefined)?.hits ?? []).map((h) => eventoDaDocumento(h._source ?? {}, h._id ?? null)),
    },
    tipi: Object.entries((((ag.tipi as Agg | undefined)?.buckets) ?? {}) as Record<string, Agg>).map(([id, b]) => ({
      id, n: num(b.doc_count), andamento: secchi(b.tempo).map((x) => x.doc_count),
    })),
    messaggi: secchi(((ag.messaggi ?? {}) as Agg).tipo).map((b) => {
      const x = b as unknown as Agg;
      const esito = (k: string) => secchi(x.esito).find((e) => String(e.key) === k)?.doc_count ?? 0;
      return { tipo: String(b.key), n: b.doc_count, sorgenti: num((x.sorgenti as { value?: unknown } | undefined)?.value), passati: esito("pass"), bloccati: esito("block") };
    }),
    tunnel: secchi(((ag.tunnel ?? {}) as Agg).per)
      .map((b) => riassuntoTunnel(String(b.key), (((((b as unknown as Agg).righe as Agg | undefined)?.hits as { hits?: Array<{ _source?: Agg }> } | undefined)?.hits) ?? []).map((h) => (h._source ?? {}) as Parameters<typeof riassuntoTunnel>[1][number])))
      .sort((a, b) => Number(!!b.giuDa) - Number(!!a.giuDa) || b.cadute - a.cadute),
  };
}

/** Agenti con più eventi; al posto del manager (000) gli apparati che gli mandano il syslog, il resto al manager. */
function agentiEApparati(ag: Agg): Array<{ nome: string; n: number }> {
  const voci: Array<{ nome: string; n: number }> = [];
  const app = (ag.apparati ?? {}) as Agg;
  const nEset = num((app.eset as Agg | undefined)?.doc_count);
  const apparati = [
    ...secchi(app.nomi).map((b) => ({ nome: String(b.key), n: b.doc_count })),
    ...secchi(app.sonde).map((b) => ({ nome: `LECS ${String(b.key)}`, n: b.doc_count })),
    ...(nEset ? [{ nome: "ESET", n: nEset }] : []),
  ];
  for (const b of secchi(ag.agenti)) {
    const nome = String(b.key);
    const manager = secchi((b as unknown as Agg).id).some((x) => String(x.key) === "000");
    if (!manager || !apparati.length) { voci.push({ nome, n: b.doc_count }); continue; }
    const altrove = apparati.filter((a) => a.nome !== nome);
    const resto = b.doc_count - altrove.reduce((t, a) => t + a.n, 0);
    voci.push(...altrove);
    if (resto > 0) voci.push({ nome, n: resto });
  }
  return voci.sort((a, b) => b.n - a.n).slice(0, 10);
}

export function areaHaDati(r: RiepilogoArea | undefined): boolean {
  return !!r && r.eventi > 0;
}

export type { AreaSiem };

export interface DettaglioEvento {
  testo: string | null;
  decoder: string | null;
  gruppi: string[];
  campi: Array<[string, string]>;
}

/** Il dettaglio di un evento: testo ricevuto (al più 20.000 caratteri) e campi di `data` in piano (al più 200). */
export function dettaglioEvento(doc: Agg): DettaglioEvento {
  const campi: Array<[string, string]> = [];
  const scorri = (o: unknown, prefisso: string) => {
    if (campi.length >= 200 || o === null || o === undefined) return;
    if (Array.isArray(o)) { campi.push([prefisso, o.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ").slice(0, 2000)]); return; }
    if (typeof o === "object") { for (const [k, v] of Object.entries(o as Agg)) scorri(v, prefisso ? `${prefisso}.${k}` : k); return; }
    const v = String(o);
    if (v.trim() !== "") campi.push([prefisso, v.slice(0, 2000)]);
  };
  scorri(doc.data, "");
  const testoRicevuto = testo(doc.full_log);
  const gruppi = scendi(doc, "rule.groups");
  return {
    testo: testoRicevuto ? testoRicevuto.slice(0, 20_000) : null,
    decoder: testo(scendi(doc, "decoder.name")),
    gruppi: Array.isArray(gruppi) ? gruppi.filter((g): g is string => typeof g === "string") : [],
    campi,
  };
}
