/**
 * Una scansione definita non si perde (Riccardo, 03/12/2026: «se si verifica un blocco deve essere chiaramente
 * indicato cosa è successo... non si possono perdere scansioni così a caso»; «un attaccante potrebbe usare il
 * sistema per nascondere le vulnerabilità»).
 *
 * Qui IPAM decide DA SÉ se una rete ha la scansione che doveva avere: conosce la cadenza (l'ha salvata lui) e
 * guarda l'ultima scansione finita bene. Non chiede alla sonda «è andato tutto bene?»: una sonda ferma, spenta o
 * manomessa risponderebbe di sì o non risponderebbe. Modulo puro: lo provano le prove.
 */
import { FUSO_UTENTI, parseDbDate } from "@/lib/db-date";

export interface Cadenza {
  frequency: "daily" | "weekly" | "monthly";
  /** HH:MM in ora italiana. */
  at: string;
  /** 0 = domenica … 6 = sabato, come nel cron. */
  daysOfWeek?: number[];
  dayOfMonth?: number;
}

/** `bloccata` = la sonda rifiuta ogni scansione · `scaduta` = il giro previsto non c'è stato · `fallita` = l'ultima non è finita bene. */
export type StatoCopertura = "bloccata" | "scaduta" | "fallita" | "ok" | "mai" | "non_si_sa";

export interface Copertura {
  stato: StatoCopertura;
  /** Ultima scansione finita bene (UTC, come nel database); null = nessuna. */
  ultimaBuona: string | null;
  giorniDallaBuona: number | null;
  /** L'ultimo giro che doveva esserci prima di adesso, e il prossimo (ISO). Null senza cadenza leggibile. */
  ultimoPrevisto: string | null;
  prossimoPrevisto: string | null;
}

const GIORNO_MS = 86_400_000;
const NON_BUONI = new Set(["error", "failed", "stopped", "cancelled", "parziale"]);

/** Tolleranza prima di «scaduta» (Riccardo, 03/12/2026): 2 giorni per giornaliere e settimanali, 7 per le mensili. */
export function tolleranzaGiorni(f: Cadenza["frequency"]): number {
  return f === "monthly" ? 7 : 2;
}

function partiRoma(t: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_UTENTI, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute) };
}

/** L'istante in cui a Roma sono le h:mi di quel giorno. */
function istanteRoma(y: number, m: number, d: number, h: number, mi: number): number {
  const comeUtc = Date.UTC(y, m - 1, d, h, mi);
  const r = partiRoma(comeUtc);
  return comeUtc - (Date.UTC(r.y, r.m - 1, r.d, r.h, r.mi) - comeUtc);
}

function cadeIl(c: Cadenza, y: number, m: number, d: number): boolean {
  if (c.frequency === "daily") return true;
  if (c.frequency === "weekly") {
    const giorni = c.daysOfWeek?.length ? c.daysOfWeek : [1];
    return giorni.includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay());
  }
  return d === (c.dayOfMonth && c.dayOfMonth >= 1 && c.dayOfMonth <= 28 ? c.dayOfMonth : 1);
}

function cerca(c: Cadenza, adesso: Date, verso: -1 | 1): Date | null {
  const [h, mi] = c.at.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(mi)) return null;
  const oggi = partiRoma(adesso.getTime());
  for (let i = 0; i <= 62; i++) {
    const g = new Date(Date.UTC(oggi.y, oggi.m - 1, oggi.d) + verso * i * GIORNO_MS);
    const [y, m, d] = [g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate()];
    if (!cadeIl(c, y, m, d)) continue;
    const t = istanteRoma(y, m, d, h, mi);
    if (verso === -1 ? t <= adesso.getTime() : t > adesso.getTime()) return new Date(t);
  }
  return null;
}

/** L'ultimo giro che doveva partire prima di `adesso`. */
export function ultimoPrevisto(c: Cadenza, adesso: Date): Date | null {
  return cerca(c, adesso, -1);
}

export function prossimoPrevisto(c: Cadenza, adesso: Date): Date | null {
  return cerca(c, adesso, 1);
}

export function esitoNonBuono(stato: string | null | undefined): boolean {
  return !!stato && NON_BUONI.has(stato.toLowerCase());
}

/**
 * Lo stato di una rete. L'ordine conta: il blocco prima di tutto (finché c'è non parte niente), poi il giro
 * mancato, poi l'ultima fallita. Una rete senza cadenza non scade: non le è stato promesso niente.
 */
export function copertura(a: {
  cadenza: Cadenza | null;
  ultimaBuona: string | null;
  bloccata: boolean;
  ultimaStato: string | null;
  sondaErrore?: boolean;
  adesso: Date;
}): Copertura {
  const buona = a.ultimaBuona ? parseDbDate(a.ultimaBuona) : null;
  const previsto = a.cadenza ? ultimoPrevisto(a.cadenza, a.adesso) : null;
  const prossimo = a.cadenza ? prossimoPrevisto(a.cadenza, a.adesso) : null;
  const base = {
    ultimaBuona: a.ultimaBuona,
    giorniDallaBuona: buona ? Math.floor((a.adesso.getTime() - buona.getTime()) / GIORNO_MS) : null,
    ultimoPrevisto: previsto?.toISOString() ?? null,
    prossimoPrevisto: prossimo?.toISOString() ?? null,
  };
  if (a.bloccata) return { ...base, stato: "bloccata" };
  if (a.cadenza && previsto && buona && buona.getTime() < previsto.getTime()
    && a.adesso.getTime() > previsto.getTime() + tolleranzaGiorni(a.cadenza.frequency) * GIORNO_MS) {
    return { ...base, stato: "scaduta" };
  }
  if (esitoNonBuono(a.ultimaStato)) return { ...base, stato: "fallita" };
  if (a.sondaErrore) return { ...base, stato: "non_si_sa" };
  return { ...base, stato: buona ? "ok" : "mai" };
}

const PAROLE: Record<StatoCopertura, string> = {
  bloccata: "bloccata", scaduta: "scaduta", fallita: "ultima scansione fallita", ok: "a posto", mai: "mai scansionata", non_si_sa: "non si sa",
};

export function parolaCopertura(s: StatoCopertura): string {
  return PAROLE[s];
}

/** Gli stati che una persona deve guardare. */
export function daGuardare(s: StatoCopertura | undefined): boolean {
  return s === "bloccata" || s === "scaduta" || s === "fallita";
}
