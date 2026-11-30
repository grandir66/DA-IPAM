/**
 * Esposizione verso internet vista dal router (01/12/2026): cosa l'apparato apre verso l'esterno, letto dall'ultima copia
 * della configurazione (`config-versioni`), senza nuovi accessi all'apparato. Modulo puro, entra anche nel browser.
 */

export type Voto = "pericolo" | "attenzione" | "ok";

export type TipoVoce = "inoltro" | "upnp" | "gestione" | "vpn" | "dns" | "proxy";

export interface VoceEsposizione {
  tipo: TipoVoce;
  /** Cosa è, in parole: «Port forward», «Winbox», «VPN SSL». */
  cosa: string;
  /** Porte e protocollo come si leggono: «443/tcp», «29810-29816/udp»; null se non c'entra. */
  porta: string | null;
  /** Verso dove va il traffico (macchina interna) per un inoltro; null per un servizio dell'apparato. */
  verso: string | null;
  /** Da dove si entra: interfaccia, lista, «internet»; null se la configurazione non lo dice. */
  ingresso: string | null;
  voto: Voto;
  /** Il perché del voto, una frase. */
  motivo: string;
  /** Il commento o il nome della regola sull'apparato, se c'è. */
  nota: string | null;
}

export interface Esposizione {
  /** L'apparato ha un indirizzo su internet? «no» = sta dietro un altro apparato; «non_so» = la configurazione non basta. */
  suInternet: "si" | "no" | "non_so";
  /** Perché si è deciso `suInternet`. */
  perche: string;
  voci: VoceEsposizione[];
  /** Regole spente lette ma non contate. */
  spente: number;
  /** Cose che la lettura non ha potuto stabilire. */
  avvertenze: string[];
}

export const ORDINE_VOTO: Record<Voto, number> = { pericolo: 0, attenzione: 1, ok: 2 };

export function ordina(voci: VoceEsposizione[]): VoceEsposizione[] {
  return [...voci].sort((a, b) => ORDINE_VOTO[a.voto] - ORDINE_VOTO[b.voto]);
}

export function conteggi(e: Esposizione): Record<Voto, number> {
  const c: Record<Voto, number> = { pericolo: 0, attenzione: 0, ok: 0 };
  for (const v of e.voci) c[v.voto]++;
  return c;
}
