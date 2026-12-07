/**
 * Le anomalie del SIEM (Riccardo, 06/12/2026: «nella console siem dovremmo vedere più che altro informazioni
 * significative, le anomalie, nel tempo o le anomalie reali; gli aumenti dei logon falliti ad esempio, le negoziazioni
 * vpn fallite o l'aumento degli accessi»).
 *
 * Ogni misura confronta le ultime 24 ore con le 14 finestre di 24 ore prima, chiuse alla stessa ora: così l'ora del
 * giorno non sposta il confronto. È anomala quando è almeno il triplo della mediana E cresce di almeno `minimo`
 * eventi (una misura rara non si accende per tre eventi invece di uno). A Domarc i logon falliti sono ~600 al giorno,
 * con picchi di 6161 (26/11) e 9226 (03/12): sono questi che la panoramica deve far vedere.
 *
 * Modulo puro: corpo della query e lettura si provano senza indexer. Una sola aggregazione (size 0).
 */
import { AREE_EVENTI, filtroNotevoli } from "./aree";

type Agg = Record<string, unknown>;
interface Bucket { key: string | number; doc_count: number; [k: string]: unknown }

const gruppiVoce = (area: string, voce: string): string[] => [...(AREE_EVENTI.find((a) => a.id === area)?.voci.find((v) => v.id === voce)?.gruppi ?? [])];
const gruppiArea = (area: string): string[] => [...(AREE_EVENTI.find((a) => a.id === area)?.gruppi ?? [])];
const desc = (parole: string[]) => ({ bool: { should: parole.map((p) => ({ wildcard: { "rule.description": { value: `*${p}*` } } })), minimum_should_match: 1 } });

export interface MisuraAnomalia {
  id: string;
  nome: string;
  /** Una riga: cosa conta. */
  spiega: string;
  filtro: unknown;
  /** Crescita minima, in eventi, perché un triplo diventi anomalia. */
  minimo: number;
  /** Dove si guarda il dettaglio. */
  href: string;
}

export const MISURE_ANOMALIE: readonly MisuraAnomalia[] = [
  { id: "logon-falliti", nome: "Logon falliti", spiega: "Windows, Linux, Microsoft 365, apparati", filtro: { terms: { "rule.groups": gruppiVoce("accessi", "falliti") } }, minimo: 100, href: "/siem/accessi" },
  { id: "accessi", nome: "Accessi riusciti", spiega: "tutti i sistemi che scrivono a Wazuh", filtro: { terms: { "rule.groups": gruppiVoce("accessi", "riusciti") } }, minimo: 1000, href: "/siem/accessi" },
  { id: "fuori-orario", nome: "Accessi fuori orario", spiega: "di notte e nel fine settimana", filtro: { terms: { "rule.groups": [...gruppiVoce("accessi", "fuori-orario"), ...gruppiVoce("accessi", "fine-settimana")] } }, minimo: 20, href: "/siem/accessi" },
  {
    id: "vpn-cadute", nome: "VPN cadute o fallite", spiega: "tunnel caduti, negoziazioni e login VPN falliti",
    filtro: { bool: { filter: [{ terms: { "rule.groups": [...gruppiArea("vpn"), "netbird"] } }, desc(["dead", "fail", "Fail", "FAIL", "timeout", "refused", "rejected", "FALLITO"])], must_not: [{ terms: { "rule.groups": ["windows"] } }] } },
    minimo: 10, href: "/siem/vpn",
  },
  // Accessi NetBird: il codice 49 del management («User logged in peer», 27 in 15 giorni a Domarc) più la 110801 di
  // DA-Wazuh (peer connesso), che oggi non scatta: NetBird non scrive più lo stato dei peer nel suo archivio (06/12).
  { id: "netbird", nome: "Accessi NetBird", spiega: "utenti che entrano in NetBird da un device", filtro: { bool: { should: [{ term: { "data.netbird.codice_attivita": "49" } }, { terms: { "rule.id": ["110801"] } }], minimum_should_match: 1 } }, minimo: 20, href: "/siem/vpn" },
  { id: "firewall-critici", nome: "Allarmi critici del firewall", spiega: "livello 12 o più, senza gli allarmi di routine", filtro: { bool: { filter: [{ terms: { "rule.groups": gruppiArea("firewall") } }, filtroNotevoli(12)] } }, minimo: 100, href: "/siem/firewall" },
];

export const GIORNI_CONFRONTO = 14;
const GIORNO = 86_400_000;

/** Le 15 finestre di 24 ore: la 0 sono le ultime 24 ore, la 14 la più vecchia. */
export function finestre(ora: Date): Array<{ key: string; from: string; to: string }> {
  return Array.from({ length: GIORNI_CONFRONTO + 1 }, (_, i) => ({
    key: String(i),
    from: new Date(ora.getTime() - (i + 1) * GIORNO).toISOString(),
    to: new Date(ora.getTime() - i * GIORNO).toISOString(),
  }));
}

/** Campi di chi sbaglia: IP e account, nelle forme di Windows, Linux e Microsoft 365. */
const CAMPI_SORGENTE = { ip: ["data.win.eventdata.ipAddress", "data.srcip", "data.office365.ClientIP"], account: ["data.win.eventdata.targetUserName", "data.dstuser", "data.srcuser", "data.office365.UserId"] } as const;

export function corpoAnomalie(ora: Date, nostri: readonly unknown[] = []): Agg {
  const f = finestre(ora);
  const inizio = f[f.length - 1].from;
  const ultime = f[0].from;
  const aggs: Agg = {};
  for (const m of MISURE_ANOMALIE) {
    aggs[m.id] = {
      filter: m.filtro,
      aggs: {
        finestre: { range: { field: "timestamp", ranges: f.map(({ key, from, to }) => ({ key, from, to })) } },
        dove: { filter: { range: { timestamp: { gte: ultime } } }, aggs: { agenti: { terms: { field: "agent.name", size: 3 } } } },
      },
    };
  }
  // Sorgenti nuove: chi ha sbagliato nelle ultime 24 ore e non era mai comparso nei 14 giorni prima. Ordinate per
  // primo errore, dal più recente: quelle nuove stanno in cima anche se hanno pochi eventi.
  const sorgenti: Agg = {};
  for (const [tipo, campi] of Object.entries(CAMPI_SORGENTE)) {
    for (const campo of campi) {
      sorgenti[`${tipo}|${campo}`] = { terms: { field: campo, size: 40, order: { primo: "desc" }, exclude: ["-", "::1", "127.0.0.1", "", "N/A"] }, aggs: { primo: { min: { field: "timestamp" } }, agenti: { terms: { field: "agent.name", size: 2 } } } };
    }
  }
  aggs.sorgenti = { filter: MISURE_ANOMALIE[0].filtro, aggs: sorgenti };
  return { size: 0, track_total_hits: false, query: { bool: { filter: [{ range: { timestamp: { gte: inizio, lt: ora.toISOString() } } }], must_not: [...nostri] } }, aggs };
}

export function mediana(valori: number[]): number {
  if (valori.length === 0) return 0;
  const v = [...valori].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

export function valuta(n: number, solito: number, minimo: number): boolean {
  return n >= solito * 3 && n - solito >= minimo;
}

export interface Anomalia {
  id: string;
  nome: string;
  spiega: string;
  href: string;
  /** Ultime 24 ore. */
  ora: number;
  /** Mediana delle 14 finestre prima. */
  solito: number;
  /** Le 15 finestre, dalla più vecchia alle ultime 24 ore. */
  giorni: number[];
  /** Quante volte il solito (null se il solito è 0). */
  volte: number | null;
  anomala: boolean;
  dove: Array<{ nome: string; n: number }>;
}

export interface SorgenteNuova { tipo: "ip" | "account"; valore: string; eventi: number; primo: string; agenti: string[] }

export interface RisultatoAnomalie { calcolateAlle: string; misure: Anomalia[]; sorgentiNuove: SorgenteNuova[] }

const secchi = (x: unknown): Bucket[] => ((x as { buckets?: unknown } | undefined)?.buckets as Bucket[] | undefined) ?? [];

export function leggiAnomalie(risposta: Agg, ora: Date): RisultatoAnomalie {
  const ag = (risposta.aggregations ?? {}) as Agg;
  const misure = MISURE_ANOMALIE.map((m): Anomalia => {
    const x = (ag[m.id] ?? {}) as Agg;
    const perChiave = new Map(secchi(x.finestre).map((b) => [String(b.key), b.doc_count]));
    const giorni = Array.from({ length: GIORNI_CONFRONTO + 1 }, (_, i) => perChiave.get(String(GIORNI_CONFRONTO - i)) ?? 0);
    const n = giorni[giorni.length - 1];
    const solito = mediana(giorni.slice(0, -1));
    const dove = secchi(((x.dove ?? {}) as Agg).agenti).map((b) => ({ nome: String(b.key), n: b.doc_count }));
    return { id: m.id, nome: m.nome, spiega: m.spiega, href: m.href, ora: n, solito, giorni, volte: solito > 0 ? Math.round((n / solito) * 10) / 10 : null, anomala: valuta(n, solito, m.minimo), dove };
  });
  const dalle = ora.getTime() - GIORNO;
  const s = (ag.sorgenti ?? {}) as Agg;
  const viste = new Map<string, SorgenteNuova>();
  for (const [chiave, v] of Object.entries(s)) {
    const [tipo] = chiave.split("|");
    if (tipo !== "ip" && tipo !== "account") continue;
    for (const b of secchi(v)) {
      const primo = (b.primo as { value?: number } | undefined) ?? {};
      if (typeof primo.value !== "number" || primo.value < dalle) continue;
      const valore = String(b.key);
      const id = `${tipo}|${valore.toLowerCase()}`;
      const agenti = secchi(b.agenti).map((a) => String(a.key));
      const prima = viste.get(id);
      if (!prima) viste.set(id, { tipo, valore, eventi: b.doc_count, primo: new Date(primo.value).toISOString(), agenti });
      else prima.eventi = Math.max(prima.eventi, b.doc_count);
    }
  }
  const sorgentiNuove = [...viste.values()].sort((a, b) => b.eventi - a.eventi).slice(0, 15);
  return { calcolateAlle: ora.toISOString(), misure, sorgentiNuove };
}
