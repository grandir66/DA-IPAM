/**
 * Da dove arrivano i dati del traffico (10/12/2026, tavola approvata da Riccardo: «nella pagina del traffico capire da dove
 * arrivano i dati, sonde, ipfix/netflow»): una riga per sonda (copia del traffico) e una per apparato che manda flussi.
 *
 * Il totale è quello della pagina: lo stesso tratto visto da due fonti si prende al massimo, mai sommato. Per questo le
 * quote delle singole fonti possono superare il 100% in somma.
 */
import { elencoApparati } from "./apparati";
import { inizioOra } from "./insieme";
import { dbTraffico } from "./lettura";

export const PERIODI_FONTI = [0, 1, 7, 30];
/** Una sonda è «indietro» se IPAM non la legge da più di tre giri (il giro è ogni 5 minuti). */
const INDIETRO_MINUTI = 15;

export interface FonteDati {
  /** Come la vuole il filtro «Raccolto da»: `c:<id collector>` o `a:<indirizzo dell'apparato>`. */
  chiave: string;
  tipo: "copia" | "flussi";
  nome: string;
  collector_id: number;
  collector: string;
  /** Solo per i flussi. */
  indirizzo: string | null;
  fonte: string;
  versione: number;
  campionamento: number;
  /** Solo per la copia: Suricata attivo, quindi porta anche gli avvisi di rete. */
  avvisi: boolean;
  attivo: boolean;
  /** Byte nel periodo; null = non si sa (un apparato nell'ultima ora: i suoi byte si tengono per giorno). */
  byte: number | null;
  ultimo: string | null;
  indietro: boolean;
}
export interface FontiDati { giorni: number; totale: number; fonti: FonteDati[] }

export function fontiDati(giorniChiesti: number): FontiDati {
  const d = dbTraffico();
  const giorni = PERIODI_FONTI.includes(giorniChiesti) ? giorniChiesti : 1;
  const ora = giorni === 0;
  const tabella = ora ? "traffico_ore" : "traffico_coppie";
  const dove = ora ? "ora >= ?" : "giorno >= date('now', ?)";
  const dal = ora ? inizioOra(new Date(), -1) : `-${Math.max(0, giorni - 1)} days`;
  const copia = new Map((d.prepare(`SELECT collector_id AS id, SUM(byte) AS byte FROM ${tabella} WHERE fonte = 'mirror' AND ${dove} GROUP BY collector_id`)
    .all(dal) as { id: number; byte: number }[]).map((r) => [r.id, r.byte]));
  const totale = (d.prepare(`
    SELECT COALESCE(SUM(m), 0) AS t FROM (
      SELECT MAX(b) AS m FROM (
        SELECT client, server, proto, porta, SUM(byte) AS b FROM ${tabella} WHERE ${dove} GROUP BY collector_id, fonte, client, server, proto, porta)
      GROUP BY client, server, proto, porta)`).get(dal) as { t: number }).t;
  const collector = d.prepare(`
    SELECT id, nome, attivo, ultimo_contatto, ultimo_errore, suricata,
           (ultimo_contatto IS NULL OR ultimo_contatto < datetime('now', ?)) AS vecchio
    FROM traffico_collector ORDER BY nome`).all(`-${INDIETRO_MINUTI} minutes`) as
    { id: number; nome: string; attivo: number; ultimo_contatto: string | null; ultimo_errore: string | null; suricata: string | null; vecchio: number }[];
  const perApparato = ora ? new Map<string, number>() : new Map((d.prepare(`
    SELECT collector_id || '|' || indirizzo || '|' || fonte AS k, SUM(byte) AS byte FROM traffico_apparati_porte WHERE giorno >= date('now', ?) GROUP BY 1`)
    .all(dal) as { k: string; byte: number }[]).map((r) => [r.k, r.byte]));
  const apparati = elencoApparati();
  const fonti: FonteDati[] = [];
  for (const c of collector) {
    fonti.push({
      chiave: `c:${c.id}`, tipo: "copia", nome: c.nome, collector_id: c.id, collector: c.nome, indirizzo: null, fonte: "mirror", versione: 0, campionamento: 0,
      avvisi: c.suricata === "attivo", attivo: c.attivo === 1, byte: copia.get(c.id) ?? 0, ultimo: c.ultimo_contatto,
      indietro: c.attivo === 1 && (c.ultimo_errore !== null || c.vecchio === 1),
    });
  }
  for (const a of apparati) {
    fonti.push({
      chiave: `a:${a.indirizzo}`, tipo: "flussi", nome: a.device_nome ?? a.indirizzo, collector_id: a.collector_id, collector: a.collector, indirizzo: a.indirizzo,
      fonte: a.fonte, versione: a.versione, campionamento: a.campionamento, avvisi: false, attivo: true,
      byte: ora ? null : perApparato.get(`${a.collector_id}|${a.indirizzo}|${a.fonte}`) ?? 0, ultimo: a.ultimo_visto, indietro: a.tace,
    });
  }
  // Le sonde per volume; ogni apparato subito sotto la sonda che lo riceve.
  const sonde = fonti.filter((f) => f.tipo === "copia").sort((x, y) => (y.byte ?? 0) - (x.byte ?? 0) || x.nome.localeCompare(y.nome, "it"));
  const ordinate = sonde.flatMap((s) => [s, ...fonti.filter((f) => f.tipo === "flussi" && f.collector_id === s.collector_id).sort((x, y) => (y.byte ?? 0) - (x.byte ?? 0))]);
  return { giorni, totale, fonti: ordinate };
}
