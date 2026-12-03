/**
 * Gli apparati che mandano flussi ai collector (NetFlow, IPFIX, sFlow) — 01/12/2026.
 * Piano: `docs/superpowers/plans/2026-12-01-raccolta-flussi-netflow-sflow.md`, Task 3.
 *
 * Li dichiara il collector (`/v1/stato`), con i byte per coppia di interfacce (`/v1/apparati`).
 * Qui si legano all'inventario per indirizzo: chi non corrisponde a nessun apparato resta in elenco
 * come «non in inventario», mai scartato.
 */
import { getNetworkDevices } from "@/lib/db-tenant";
import type { NetworkDevice } from "@/types";
import { dbTraffico } from "./lettura";
import type { QuotaTipo } from "./tipi-traffico";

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
  /** Marca e tipo dall'inventario (`mikrotik`, `router`); null se non è in inventario. */
  marca: string | null;
  tipo_apparato: string | null;
  /** Fino a quando questa fonte non fa avvisi (14 giorni dal primo flusso); null = apprendimento chiuso. */
  apprendimento_fino_al: string | null;
}

/**
 * Gli apparati dell'inventario per ogni loro indirizzo: quello con cui sono registrati e quelli delle interfacce
 * già lette. Un router manda i flussi con l'indirizzo dell'interfaccia da cui escono, che spesso non è quello con
 * cui è in inventario (01/12: il router di core risultava «Non in inventario» per questo). Vince l'indirizzo di registrazione.
 */
export function apparatiPerIndirizzo(): Map<string, NetworkDevice> {
  const apparati = getNetworkDevices();
  const mappa = new Map<string, NetworkDevice>();
  const perFisico = new Map<number, NetworkDevice>();
  for (const n of apparati) {
    const fisico = n.physical_device_id;
    if (typeof fisico === "number" && !perFisico.has(fisico)) perFisico.set(fisico, n);
  }
  if (perFisico.size > 0) {
    try {
      const righe = dbTraffico().prepare(`
        SELECT a.ip, i.physical_device_id AS fisico FROM device_interface_addresses a
        JOIN device_interfaces i ON i.id = a.interface_id WHERE a.scope IS NULL OR a.scope IN ('global', 'unknown') LIMIT 20000`).all() as { ip: string; fisico: number }[];
      for (const r of righe) {
        const dev = perFisico.get(r.fisico);
        if (dev && !mappa.has(r.ip)) mappa.set(r.ip, dev);
      }
    } catch { /* installazione senza le interfacce lette: resta il solo indirizzo di registrazione */ }
  }
  for (const n of apparati) mappa.set(n.host, n);
  return mappa;
}

export function elencoApparati(): ApparatoFlussi[] {
  const d = dbTraffico();
  const righe = d.prepare(`
    SELECT a.collector_id, c.nome AS collector, a.indirizzo, a.fonte, a.primo_visto, a.ultimo_visto, a.versione, a.campionamento,
           a.ultimo_visto < datetime('now', ?) AS tace,
           (SELECT datetime(f.prima_vista, '+14 days') FROM traffico_fonti f
            WHERE f.collector_id = a.collector_id AND f.fonte = a.fonte AND datetime(f.prima_vista, '+14 days') > datetime('now')) AS apprendimento_fino_al,
           COALESCE((SELECT SUM(p.byte) FROM traffico_apparati_porte p
                     WHERE p.collector_id = a.collector_id AND p.indirizzo = a.indirizzo AND p.fonte = a.fonte AND p.giorno >= date('now', '-7 days')), 0) AS byte_7g
    FROM traffico_apparati a JOIN traffico_collector c ON c.id = a.collector_id
    ORDER BY c.nome, a.indirizzo, a.fonte LIMIT ?`).all(`-${TACE_DOPO_MINUTI} minutes`, MAX_APPARATI) as
    (Omit<ApparatoFlussi, "device_id" | "device_nome" | "in_inventario" | "tace" | "marca" | "tipo_apparato"> & { tace: number })[];
  // Un giro solo sull'inventario, poi per indirizzo.
  const perIndirizzo = apparatiPerIndirizzo();
  return righe.map((r) => {
    const dev = perIndirizzo.get(r.indirizzo);
    return { ...r, tace: r.tace === 1, device_id: dev?.id ?? null, device_nome: dev?.name ?? null, in_inventario: dev !== undefined, marca: dev?.vendor ?? null, tipo_apparato: dev?.device_type ?? null };
  });
}

/** I MikroTik in inventario: per loro IPAM sa leggere Traffic Flow e proporre i comandi. */
export function mikrotikInInventario(): { id: number; nome: string; indirizzo: string }[] {
  return getNetworkDevices().filter((n) => n.vendor === "mikrotik").map((n) => ({ id: n.id, nome: n.name || n.host, indirizzo: n.host }))
    .sort((x, y) => x.nome.localeCompare(y.nome, "it"));
}

export interface PortaApparato {
  /** ifIndex SNMP; 0 = il router stesso (traffico che parte da lui o arriva a lui). */
  if_in: number;
  if_out: number;
  /** Nome dell'interfaccia dalle porte già lette dell'apparato; null = resta il numero. */
  nome_in: string | null;
  nome_out: string | null;
  byte: number;
  pacchetti: number;
  flussi: number;
  /** Che traffico è passato, dal più grosso. Vuoto = il collector non manda ancora protocollo e porta (prima della 0.3.0). */
  tipi: QuotaTipo[];
}

/** Quanto è passato da ogni coppia di interfacce di un apparato negli ultimi `giorni`. */
export function porteApparato(collectorId: number, indirizzo: string, giorni = 7): PortaApparato[] {
  const d = dbTraffico();
  const da = `-${Math.max(0, Math.floor(giorni) - 1)} days`;
  const righe = d.prepare(`
    SELECT if_in, if_out, SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi
    FROM traffico_apparati_porte WHERE collector_id = ? AND indirizzo = ? AND giorno >= date('now', ?)
    GROUP BY if_in, if_out ORDER BY byte DESC LIMIT ?`).all(collectorId, indirizzo, da, MAX_PORTE) as Omit<PortaApparato, "nome_in" | "nome_out" | "tipi">[];
  const tipi = new Map<string, QuotaTipo[]>();
  for (const t of d.prepare(`
    SELECT if_in, if_out, tipo, SUM(byte) AS byte FROM traffico_apparati_tipi
    WHERE collector_id = ? AND indirizzo = ? AND giorno >= date('now', ?)
    GROUP BY if_in, if_out, tipo ORDER BY byte DESC`).all(collectorId, indirizzo, da) as { if_in: number; if_out: number; tipo: string; byte: number }[]) {
    const k = `${t.if_in}>${t.if_out}`;
    tipi.set(k, [...(tipi.get(k) ?? []), { tipo: t.tipo, byte: t.byte }]);
  }
  // I nomi: dalle porte già lette di quell'apparato (`mappa_porte_fonti`, indice = ifIndex). Se la tabella o l'apparato mancano, resta il numero.
  const nomi = new Map<number, string>();
  const dev = apparatiPerIndirizzo().get(indirizzo);
  if (dev) {
    try {
      for (const p of d.prepare("SELECT port_index, port_name FROM mappa_porte_fonti WHERE device_id = ? ORDER BY letto_il").all(dev.id) as { port_index: number; port_name: string }[]) {
        if (p.port_name) nomi.set(p.port_index, p.port_name);
      }
    } catch { /* installazione senza la mappa delle porte: si mostrano i numeri */ }
  }
  return righe.map((r) => ({ ...r, nome_in: nomi.get(r.if_in) ?? null, nome_out: nomi.get(r.if_out) ?? null, tipi: tipi.get(`${r.if_in}>${r.if_out}`) ?? [] }));
}
