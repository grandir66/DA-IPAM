/**
 * Le traduzioni NAT raccontate dagli apparati (01/12/2026; Riccardo: «Solo applicazione e NAT»). Le manda un
 * firewall nel suo modello IPFIX; il collector (dalla 0.4.0) le riassume e IPAM le tiene per giorno in `traffico_nat`.
 * - uscita: con quale indirizzo pubblico esce una macchina interna;
 * - entrata: una pubblicazione usata davvero, (indirizzo e porta pubblici) → (server e porta interni).
 */
import { quadroEsposizione } from "@/lib/esposizione/apparati";
import { intervallo } from "@/lib/esposizione/voto";
import { apparatiPerIndirizzo } from "./apparati";
import { dbTraffico } from "./lettura";
import { nomiDegliIp, type NomeDiIp } from "./quadro";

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

export const MAX_USCITE = 50;
export const MAX_MACCHINE = 30;
export const MAX_PUBBLICAZIONI = 200;

export interface UscitaNat {
  pubblico: string;
  macchine: number;
  byte: number;
  /** Le macchine interne che escono da quell'indirizzo, dalla più grossa (al più 30). */
  interne: { ip: string; byte: number }[];
}

export interface PubblicazioneNat {
  pubblico: string;
  proto: number;
  porta: number;
  interno: string;
  porta_interna: number;
  byte: number;
  /** Connessioni (flussi) arrivate da fuori. */
  flussi: number;
  ultima_vista: string;
  /** In Sicurezza › Esposizione c'è una pubblicazione su quella porta e protocollo? null = nessuna configurazione letta, non si sa. */
  dichiarata: boolean | null;
}

export interface QuadroNat {
  giorni: number;
  /** I nomi degli apparati che raccontano le traduzioni (da inventario, o l'indirizzo). */
  apparati: string[];
  uscite: UscitaNat[];
  pubblicazioni: PubblicazioneNat[];
  nomi: Record<string, NomeDiIp>;
}

export interface PortaDichiarata { da: number; a: number; proto: string | null }

/** Le porte pubblicate che Esposizione ha letto dalle configurazioni («443/tcp», «29810-29816/udp», elenchi con la virgola). */
export function porteDichiarate(voci: { tipo: string; porta: string | null }[]): PortaDichiarata[] {
  const porte: PortaDichiarata[] = [];
  for (const v of voci) {
    if (v.tipo !== "inoltro" || !v.porta) continue;
    for (const pezzo of v.porta.split(",")) {
      const i = intervallo(pezzo);
      if (i) porte.push({ da: i[0], a: i[1], proto: /\/(tcp|udp)\s*$/i.exec(pezzo)?.[1].toLowerCase() ?? null });
    }
  }
  return porte;
}

const NOME_PROTO: Record<number, string> = { 6: "tcp", 17: "udp" };

/** La pubblicazione vista (porta e protocollo pubblici) sta fra quelle dichiarate? Senza protocollo dichiarato vale la sola porta. */
export function eDichiarata(porte: PortaDichiarata[], proto: number, porta: number): boolean {
  return porte.some((p) => porta >= p.da && porta <= p.a && (p.proto === null || p.proto === NOME_PROTO[proto]));
}

/** Uscite e pubblicazioni usate negli ultimi `giorni`, coi nomi e l'incrocio con Esposizione. */
export function quadroNat(giorni = 7): QuadroNat {
  const d = dbTraffico();
  const da = `-${Math.max(0, Math.floor(giorni) - 1)} days`;
  const perPubblico = d.prepare(`
    SELECT pubblico, interno, SUM(byte) AS byte FROM traffico_nat WHERE verso = 'uscita' AND giorno >= date('now', ?)
    GROUP BY pubblico, interno ORDER BY byte DESC LIMIT 20000`).all(da) as { pubblico: string; interno: string; byte: number }[];
  const uscite = new Map<string, UscitaNat>();
  for (const r of perPubblico) {
    let u = uscite.get(r.pubblico);
    if (!u) { u = { pubblico: r.pubblico, macchine: 0, byte: 0, interne: [] }; uscite.set(r.pubblico, u); }
    u.macchine++;
    u.byte += r.byte;
    if (u.interne.length < MAX_MACCHINE) u.interne.push({ ip: r.interno, byte: r.byte });
  }
  const viste = d.prepare(`
    SELECT pubblico, proto, porta, interno, porta_interna, SUM(byte) AS byte, SUM(flussi) AS flussi, MAX(ultima_vista) AS ultima_vista
    FROM traffico_nat WHERE verso = 'entrata' AND giorno >= date('now', ?)
    GROUP BY pubblico, proto, porta, interno, porta_interna ORDER BY flussi DESC, byte DESC LIMIT ?`).all(da, MAX_PUBBLICAZIONI) as Omit<PubblicazioneNat, "dichiarata">[];
  // Esposizione: se non c'è nessuna configurazione letta non si può dire «non dichiarata».
  let porte: PortaDichiarata[] | null = null;
  try {
    const quadro = quadroEsposizione();
    if (quadro.apparati.some((a) => a.copiaDel !== null)) porte = porteDichiarate(quadro.righe.map((r) => r.voce));
  } catch (e) {
    console.warn("[traffico] nat: Esposizione non letta:", e instanceof Error ? e.message : e);
  }
  const pubblicazioni = viste.map((v) => ({ ...v, dichiarata: porte === null ? null : eDichiarata(porte, v.proto, v.porta) }));
  const elencoUscite = [...uscite.values()].sort((x, y) => y.byte - x.byte).slice(0, MAX_USCITE);
  const perIndirizzo = apparatiPerIndirizzo();
  const apparati = (d.prepare("SELECT DISTINCT apparato FROM traffico_nat WHERE giorno >= date('now', ?) LIMIT 50").all(da) as { apparato: string }[])
    .map((a) => perIndirizzo.get(a.apparato)?.name || a.apparato);
  return {
    giorni, apparati, uscite: elencoUscite, pubblicazioni,
    nomi: nomiDegliIp([...elencoUscite.flatMap((u) => u.interne.map((i) => i.ip)), ...pubblicazioni.map((p) => p.interno)]),
  };
}

/**
 * Per Sicurezza › Esposizione, al contrario del riquadro delle pubblicazioni: per ogni scritta di porte di una
 * pubblicazione dichiarata («443/tcp, 8443/tcp»), quante connessioni da fuori sono arrivate davvero negli ultimi `giorni`.
 * null = nessun apparato racconta le traduzioni: non si può dire «mai vista».
 */
export function usoDellePubblicazioni(voci: { tipo: string; porta: string | null }[], giorni = 7): Record<string, number> | null {
  const d = dbTraffico();
  const da = `-${Math.max(0, Math.floor(giorni) - 1)} days`;
  if (!d.prepare("SELECT 1 FROM traffico_nat WHERE giorno >= date('now', ?) LIMIT 1").get(da)) return null;
  const viste = d.prepare(`
    SELECT proto, porta, SUM(flussi) AS flussi FROM traffico_nat WHERE verso = 'entrata' AND giorno >= date('now', ?)
    GROUP BY proto, porta LIMIT 5000`).all(da) as { proto: number; porta: number; flussi: number }[];
  const uso: Record<string, number> = {};
  for (const v of voci) {
    if (v.tipo !== "inoltro" || !v.porta || v.porta in uso) continue;
    const porte = porteDichiarate([v]);
    uso[v.porta] = viste.filter((x) => eDichiarata(porte, x.proto, x.porta)).reduce((s, x) => s + x.flussi, 0);
  }
  return uso;
}
