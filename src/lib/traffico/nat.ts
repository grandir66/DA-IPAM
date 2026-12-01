/**
 * Le traduzioni NAT raccontate dagli apparati (01/12/2026; Riccardo: «Solo applicazione e NAT»). Le manda un
 * firewall nel suo modello IPFIX; il collector (dalla 0.4.0) le riassume e IPAM le tiene per giorno in `traffico_nat`.
 * - uscita: con quale indirizzo pubblico esce una macchina interna;
 * - entrata: una pubblicazione usata davvero, (indirizzo e porta pubblici) → (server e porta interni).
 */
import { dbTraffico } from "./lettura";

export const MAX_NAT = 500;

export interface RigaNat {
  verso: "uscita" | "entrata";
  apparato: string;
  interno: string;
  pubblico: string;
  proto: number;
  porta: number;
  porta_interna: number;
  byte: number;
  pacchetti: number;
  flussi: number;
  prima_vista: string;
  ultima_vista: string;
}

/** Le traduzioni degli ultimi `giorni`, sommate, dalla più grossa. `verso` assente = tutte e due. */
export function elencoNat(giorni = 7, verso?: "uscita" | "entrata"): RigaNat[] {
  const da = `-${Math.max(0, Math.floor(giorni) - 1)} days`;
  return dbTraffico().prepare(`
    SELECT verso, apparato, interno, pubblico, proto, porta, porta_interna,
           SUM(byte) AS byte, SUM(pacchetti) AS pacchetti, SUM(flussi) AS flussi, MIN(prima_vista) AS prima_vista, MAX(ultima_vista) AS ultima_vista
    FROM traffico_nat WHERE giorno >= date('now', ?) AND (? IS NULL OR verso = ?)
    GROUP BY verso, apparato, interno, pubblico, proto, porta, porta_interna
    ORDER BY byte DESC LIMIT ?`).all(da, verso ?? null, verso ?? null, MAX_NAT) as RigaNat[];
}
