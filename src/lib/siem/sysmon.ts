/**
 * «Attività dei computer» (Riccardo, 17/12/2026, tavola approvata, oggetti 8-10): gli eventi di Sysmon, letti dall'indice
 * che filebeat riempie sul server di Wazuh (solo quel canale, 30 giorni). Qui le domande e la lettura delle risposte,
 * senza rete né database.
 */
export const INDICE_SYSMON = "wazuh-archives-4.x-sysmon-*";
export const PER_PAGINA = 100;

export type TipoAttivita = "programmi" | "connessioni" | "nomi" | "avvio";
/** Numeri degli eventi di Sysmon per ogni voce. */
export const TIPI: ReadonlyArray<{ id: TipoAttivita; nome: string; eventi: readonly string[] }> = [
  { id: "programmi", nome: "Programmi avviati", eventi: ["1"] },
  { id: "connessioni", nome: "Connessioni", eventi: ["3"] },
  { id: "nomi", nome: "Nomi cercati", eventi: ["22"] },
  { id: "avvio", nome: "Avvio automatico", eventi: ["11", "12", "13", "14", "19", "20", "21"] },
];

export interface Attivita {
  id: string;
  quando: string;
  agenteId: string;
  agente: string;
  tipo: TipoAttivita;
  utente: string | null;
  /** Il programma, senza percorso, e il percorso intero. */
  programma: string | null;
  percorso: string | null;
  /** La riga di comando, l'indirizzo, il nome cercato o la chiave di avvio: dipende dal tipo. */
  cosa: string | null;
  avviatoDa: string | null;
  processo: string | null;
  padre: string | null;
  daGuardare: string | null;
}

const E = "data.win.eventdata.";
/** Wazuh scrive le barre raddoppiate, e le virgolette con la barra davanti. */
const pulisci = (v: unknown): string | null => (typeof v === "string" && v !== "" && v !== "-" ? v.replace(/\\\\/g, "\\").replace(/\\"/g, '"') : null);
const corto = (p: string | null): string | null => p?.split("\\").pop() ?? null;

const SHELL = /\\(cmd|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|certutil|bitsadmin)\.exe$/i;
const UFFICIO = /\\(winword|excel|powerpnt|outlook|msaccess|acrord32|acrobat)\.exe$/i;
/** Comandi che un utente normale non dà. Sono segnali da leggere, non verdetti. */
const COMANDI: ReadonlyArray<[RegExp, string]> = [
  [/(?:powershell|pwsh)[^|]*\s-(?:e|en|enc|enco\w*)\s+[A-Za-z0-9+/=]{8,}/i, "comando PowerShell nascosto in codice"],
  [/\b(?:downloadstring|downloadfile|invoke-expression|iex)\b.*https?:|https?:.*\b(?:iex|invoke-expression)\b/i, "scarica ed esegue"],
  [/certutil[^|]*(?:-|\/)(?:urlcache|decode)/i, "certutil usato per scaricare o decodificare"],
  [/bitsadmin[^|]*\/transfer/i, "bitsadmin usato per scaricare"],
  [/vssadmin[^|]*delete\s+shadows|wmic[^|]*shadowcopy\s+delete|wbadmin[^|]*delete/i, "cancella le copie di sicurezza di Windows"],
  [/bcdedit[^|]*recoveryenabled\s+no/i, "spegne il ripristino di Windows"],
  [/comsvcs\.dll[^|]*minidump|sekurlsa|mimikatz/i, "legge le password in memoria"],
  [/mshta(?:\.exe)?"?\s+(?:https?:|javascript:|vbscript:)/i, "mshta apre una pagina come programma"],
];

export function daGuardare(a: { tipo: TipoAttivita; percorso: string | null; cosa: string | null; padre: string | null }): string | null {
  if (a.tipo !== "programmi") return null;
  if (a.padre && a.percorso && UFFICIO.test(a.padre) && SHELL.test(a.percorso)) return "un documento ha avviato un interprete di comandi";
  return COMANDI.find(([r]) => r.test(a.cosa ?? ""))?.[1] ?? null;
}

interface Doc { _id?: string; _source?: { timestamp?: string; agent?: { id?: string; name?: string }; data?: { win?: { system?: { eventID?: string }; eventdata?: Record<string, unknown> } } } }

export function leggiAttivita(d: Doc): Attivita | null {
  const s = d._source;
  const n = s?.data?.win?.system?.eventID ?? "";
  const tipo = TIPI.find((t) => t.eventi.includes(n))?.id;
  if (!s?.timestamp || !tipo) return null;
  const e = s.data?.win?.eventdata ?? {};
  const v = (k: string) => pulisci(e[k]);
  const percorso = v("image");
  const padre = v("parentImage");
  const porta = v("destinationPort");
  const cosa = tipo === "programmi" ? v("commandLine")
    : tipo === "connessioni" ? [v("destinationHostname"), `${v("destinationIp") ?? "?"}${porta ? `:${porta}` : ""}`].filter(Boolean).join(" · ")
    : tipo === "nomi" ? v("queryName")
    : [v("targetObject") ?? v("targetFilename") ?? v("name") ?? v("consumer"), v("details")].filter(Boolean).join(" → ") || null;
  return {
    id: d._id ?? "", quando: s.timestamp, agenteId: s.agent?.id ?? "", agente: s.agent?.name ?? "", tipo, utente: v("user"),
    programma: corto(percorso), percorso, cosa, avviatoDa: corto(padre), processo: v("processGuid"), padre: v("parentProcessGuid"),
    daGuardare: daGuardare({ tipo, percorso, cosa, padre }),
  };
}

const CAMPI = ["image", "commandLine", "user", "parentImage", "queryName", "destinationIp", "destinationHostname", "targetObject", "targetFilename"].map((k) => E + k);
/** Le barre e i caratteri jolly di chi cerca non devono cambiare la domanda. */
export const modello = (q: string): string => `*${q.trim().slice(0, 100).replace(/[\\"*?]+/g, "*")}*`;

export interface Domanda { dalle: string; tipo: TipoAttivita; agenti: readonly string[] | null; cerca: string; pagina: number }

const diTipo = (t: (typeof TIPI)[number]) => ({ terms: { "data.win.system.eventID": t.eventi } });

/** Una lettura sola: le righe del tipo scelto, i conti di tutti i tipi e i computer che mandano eventi. */
export function corpoAttivita(d: Domanda): Record<string, unknown> {
  const tipo = TIPI.find((t) => t.id === d.tipo) ?? TIPI[0];
  const q = d.cerca.trim();
  const filtro: unknown[] = [{ range: { timestamp: { gte: d.dalle } } }];
  if (d.agenti) filtro.push({ terms: { "agent.id": d.agenti } });
  if (q) filtro.push({ bool: { minimum_should_match: 1, should: CAMPI.map((c) => ({ wildcard: { [c]: { value: modello(q), case_insensitive: true } } })) } });
  return {
    size: PER_PAGINA, from: Math.min(Math.max(0, Math.trunc(d.pagina)), 99) * PER_PAGINA, track_total_hits: true,
    query: { bool: { filter: filtro } }, post_filter: diTipo(tipo), sort: [{ timestamp: "desc" }],
    aggs: { tipi: { filters: { filters: Object.fromEntries(TIPI.map((t) => [t.id, diTipo(t)])) } } },
  };
}

type Risposta = Record<string, unknown>;
const righe = (r: Risposta): Attivita[] => ((r.hits as { hits?: Doc[] } | undefined)?.hits ?? []).map(leggiAttivita).filter((x): x is Attivita => x !== null);

export function leggiRisposta(r: Risposta): { righe: Attivita[]; conti: Record<TipoAttivita, number> } {
  const b = (r.aggregations as { tipi?: { buckets?: Record<string, { doc_count?: number }> } } | undefined)?.tipi?.buckets ?? {};
  return { righe: righe(r), conti: Object.fromEntries(TIPI.map((t) => [t.id, b[t.id]?.doc_count ?? 0])) as Record<TipoAttivita, number> };
}

/** Cosa ha fatto un programma dopo essere partito: ciò che ha avviato, dove si è collegato, cosa ha cercato. */
export function corpoProcesso(agente: string, processo: string, dalle: string): Record<string, unknown> {
  return {
    size: 200, sort: [{ timestamp: "asc" }],
    query: { bool: { filter: [{ range: { timestamp: { gte: dalle } } }, { term: { "agent.id": agente } }], minimum_should_match: 1,
      should: [{ term: { [`${E}parentProcessGuid`]: processo } }, { bool: { filter: [{ term: { [`${E}processGuid`]: processo } }], must_not: [{ term: { "data.win.system.eventID": "1" } }] } }] } },
  };
}
export const leggiProcesso = righe;

/** Per ogni computer: l'ultimo evento e quanti nelle ultime 24 ore. */
export function corpoUltimi(dalle: string, ieri: string): Record<string, unknown> {
  return {
    size: 0, query: { range: { timestamp: { gte: dalle } } },
    aggs: { agenti: { terms: { field: "agent.id", size: 2000 }, aggs: { ultimo: { max: { field: "timestamp" } }, ieri: { filter: { range: { timestamp: { gte: ieri } } } } } } },
  };
}
export interface Ultimo { agente: string; ultimo: string; in24h: number }
export function leggiUltimi(r: Risposta): Ultimo[] {
  const b = (r.aggregations as { agenti?: { buckets?: Array<{ key: string; ultimo?: { value?: number | null }; ieri?: { doc_count?: number } }> } } | undefined)?.agenti?.buckets ?? [];
  return b.flatMap((x) => (x.ultimo?.value ? [{ agente: x.key, ultimo: new Date(x.ultimo.value).toISOString(), in24h: x.ieri?.doc_count ?? 0 }] : []));
}
