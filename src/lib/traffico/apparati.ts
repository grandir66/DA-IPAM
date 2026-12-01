/**
 * Gli apparati che mandano flussi ai collector (NetFlow, IPFIX, sFlow) — 01/12/2026.
 * Piano: `docs/superpowers/plans/2026-12-01-raccolta-flussi-netflow-sflow.md`, Task 3.
 *
 * Li dichiara il collector (`/v1/stato`), con i byte per coppia di interfacce (`/v1/apparati`).
 * Qui si legano all'inventario per indirizzo: chi non corrisponde a nessun apparato resta in elenco
 * come «non in inventario», mai scartato.
 */
import { getNetworkDevices } from "@/lib/db-tenant";
import { dbTraffico } from "./lettura";

/** Un apparato dichiarato che non manda da più di così «tace»: è un fatto da mostrare, non zero traffico. */
export const TACE_DOPO_MINUTI = 15;
export const MAX_APPARATI = 500;
export const MAX_PORTE = 200;

export interface ApparatoFlussi {
  collector_id: number;
  collector: string;
  indirizzo: string;
  fonte: string;
  primo_visto: string;
  ultimo_visto: string;
  /** 5, 9 o 10 (IPFIX); 0 = il collector non lo sa. */
  versione: number;
  /** 1 pacchetto su N; 0 o 1 = non campionato. */
  campionamento: number;
  device_id: number | null;
  device_nome: string | null;
  in_inventario: boolean;
  tace: boolean;
  /** Byte degli ultimi 7 giorni, sommati sulle interfacce d'ingresso. */
  byte_7g: number;
}

export function elencoApparati(): ApparatoFlussi[] {
  const d = dbTraffico();
  const righe = d.prepare(`
    SELECT a.collector_id, c.nome AS collector, a.indirizzo, a.fonte, a.primo_visto, a.ultimo_visto, a.versione, a.campionamento,
           a.ultimo_visto < datetime('now', ?) AS tace,
           COALESCE((SELECT SUM(p.byte) FROM traffico_apparati_porte p
                     WHERE p.collector_id = a.collector_id AND p.indirizzo = a.indirizzo AND p.fonte = a.fonte AND p.giorno >= date('now', '-7 days')), 0) AS byte_7g
    FROM traffico_apparati a JOIN traffico_collector c ON c.id = a.collector_id
    ORDER BY c.nome, a.indirizzo, a.fonte LIMIT ?`).all(`-${TACE_DOPO_MINUTI} minutes`, MAX_APPARATI) as
    (Omit<ApparatoFlussi, "device_id" | "device_nome" | "in_inventario" | "tace"> & { tace: number })[];
  // Un giro solo sull'inventario, poi per indirizzo.
  const perIndirizzo = new Map(getNetworkDevices().map((n) => [n.host, n]));
  return righe.map((r) => {
    const dev = perIndirizzo.get(r.indirizzo);
    return { ...r, tace: r.tace === 1, device_id: dev?.id ?? null, device_nome: dev?.name ?? null, in_inventario: dev !== undefined };
  });
}

export interface PortaApparato {
  /** ifIndex SNMP; 0 = il router stesso (traffico che parte da lui o arriva a lui). */
  if_in: number;
  if_out: number;
  byte: number;
  pacchetti: number;
  flussi: number;
}

/** Quanto è passato da ogni coppia di interfacce di un apparato negli ultimi `giorni`. */
export function porteApparato(collectorId: number, indirizzo: string, giorni = 7): PortaApparato[] {
  return dbTraffico().prepare(`
    SELECT if_in, if_out, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi
    FROM traffico_apparati_porte WHERE collector_id = ? AND indirizzo = ? AND giorno >= date('now', ?)
    GROUP BY if_in, if_out ORDER BY byte DESC LIMIT ?`).all(collectorId, indirizzo, `-${Math.max(1, Math.floor(giorni))} days`, MAX_PORTE) as PortaApparato[];
}
