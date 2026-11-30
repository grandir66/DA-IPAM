/**
 * Esposizione di tutta l'installazione (01/12/2026, Riccardo: «una voce dedicata di security, non collegata a un singolo
 * apparato… collassare quelli che hanno queste impostazioni in una voce»). Le voci uguali su più apparati (stesso tipo,
 * cosa, porta, destinazione, voto e motivo) diventano una riga sola con l'elenco degli apparati. Modulo puro.
 */
import { ORDINE_VOTO, conteggi, type Esposizione, type VoceEsposizione, type Voto } from "./tipi";

export interface ApparatoEsposto {
  id: number;
  nome: string;
  /** Scheda dell'apparato (`/objects/<host_id>`); null se non è collegato a un host. */
  hostId: number | null;
  marca: string;
  /** Data della copia della configurazione da cui è letto; null se non c'è ancora una copia. */
  copiaDel: string | null;
  esposizione: Esposizione | null;
}

export interface RigaRaccolta {
  voce: VoceEsposizione;
  /** Un apparato una volta sola: se pubblica la stessa cosa su più linee, le linee e le note stanno insieme. */
  apparati: Array<{ id: number; nome: string; hostId: number | null; ingressi: string[]; note: string[] }>;
}

export interface QuadroEsposizione {
  apparati: Array<Omit<ApparatoEsposto, "esposizione"> & { suInternet: Esposizione["suInternet"] | null; perche: string | null; conteggi: Record<Voto, number> | null; spente: number; avvertenze: string[] }>;
  righe: RigaRaccolta[];
  totali: Record<Voto, number>;
}

/** La chiave di raggruppamento: ingresso e nota restano per apparato (cambiano nome da un apparato all'altro). */
const chiave = (v: VoceEsposizione) => [v.tipo, v.cosa, v.porta ?? "", v.verso ?? "", v.voto, v.motivo].join("\u0001");

export function raccogli(apparati: ApparatoEsposto[]): QuadroEsposizione {
  const gruppi = new Map<string, RigaRaccolta>();
  for (const a of apparati) {
    for (const v of a.esposizione?.voci ?? []) {
      const k = chiave(v);
      let g = gruppi.get(k);
      if (!g) { g = { voce: v, apparati: [] }; gruppi.set(k, g); }
      let ap = g.apparati.find((x) => x.id === a.id);
      if (!ap) { ap = { id: a.id, nome: a.nome, hostId: a.hostId, ingressi: [], note: [] }; g.apparati.push(ap); }
      if (v.ingresso && !ap.ingressi.includes(v.ingresso)) ap.ingressi.push(v.ingresso);
      if (v.nota && !ap.note.includes(v.nota)) ap.note.push(v.nota);
    }
  }
  const righe = [...gruppi.values()].sort((x, y) => ORDINE_VOTO[x.voce.voto] - ORDINE_VOTO[y.voce.voto] || y.apparati.length - x.apparati.length);
  const totali: Record<Voto, number> = { pericolo: 0, attenzione: 0, ok: 0 };
  for (const r of righe) totali[r.voce.voto]++;
  return {
    apparati: apparati.map(({ esposizione: e, ...a }) => ({
      ...a, suInternet: e?.suInternet ?? null, perche: e?.perche ?? null, conteggi: e ? conteggi(e) : null, spente: e?.spente ?? 0, avvertenze: e?.avvertenze ?? [],
    })),
    righe,
    totali,
  };
}
