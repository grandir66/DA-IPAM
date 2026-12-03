/**
 * I riquadri della dashboard senza accesso (tappa 3, 02/12/2026; zona rossa). Riccardo: «senza accesso solo numeri e
 * grafici: niente nomi di macchine, utenti, indirizzi; niente collegamenti interni».
 *
 * Tre freni, uno sopra l'altro:
 * 1. un elenco chiuso di riquadri (`AMMESSI_SENZA_ACCESSO`, gli stessi segnati `senzaAccesso` nella libreria);
 * 2. etichette fisse, scritte qui: quelle che arrivano dalle fonti non si usano;
 * 3. valori che sono numeri, o testi fatti solo di cifre e segni (una data «28/11», «20/22», «96%»): un testo con
 *    lettere diventa «—».
 * Così un nome non può uscire nemmeno se una fonte, domani, lo mettesse fra i numeri. Pura.
 */
import type { VoceDisposizione } from "@/lib/cliente/casa";
import type { NumeriModulo } from "@/lib/dashboard/moduli";

export interface NumeroVetrina {
  etichetta: string;
  valore: number | string | null;
}

export interface RiquadroVetrina {
  id: string;
  titolo: string;
  l: number;
  a: number;
  numeri: NumeroVetrina[];
  /** DatIA Mon senza anomalie aperte. */
  regolare?: boolean;
}

/** Le fonti, nella forma più stretta che serve: solo i campi numerici. */
export interface FontiVetrina {
  dash: {
    healthPct: number;
    stats: { total_networks: number; total_hosts: number };
    offlineSplit: { recenti: number; assenti: number };
    monitorStats: { online: number; total: number };
    daSistemare: { critiche: number; alte: number; reti: number } | null;
    accessi: { totale24h: number } | null;
    sicurezza: { accessi: { bloccati30g: number; daGestire: number } | null };
  } | null;
  moduli: Record<string, NumeriModulo | null>;
}

/** Titolo ed etichette di ogni riquadro ammesso, nell'ordine dei numeri. */
const ELENCO: Readonly<Record<string, { titolo: string; etichette: readonly string[] }>> = {
  indicatori: { titolo: "Numeri della rete", etichette: ["health", "subnet", "host", "offline", "assenti", "monitorati online"] },
  sicurezza: { titolo: "Sicurezza", etichette: ["critiche da sistemare", "alte da sistemare", "accessi falliti 24 h", "account bloccati 30 g", "alert da gestire"] },
  "mod-eset": { titolo: "Endpoint Security", etichette: ["macchine", "incidenti aperti", "vulnerabilità alte"] },
  "mod-esva": { titolo: "Mail Security", etichette: ["messaggi 14 gg", "fermati", "in quarantena"] },
  "mod-aggiornamenti": { titolo: "Aggiornamenti", etichette: ["computer seguiti", "senza accesso", "fallite 7 gg"] },
  "mod-va": { titolo: "VA", etichette: ["ultima scansione", "critiche", "alte"] },
  "mod-dhcp": { titolo: "DHCP", etichette: ["ambiti", "indirizzi assegnati", "prenotazioni"] },
  "mod-datiamon": { titolo: "DatIA Mon", etichette: ["anomalie aperte", "gravi"] },
};

export const AMMESSI_SENZA_ACCESSO: readonly string[] = Object.keys(ELENCO);

/** Un numero, o un testo di sole cifre e segni; altrimenti «non si sa». */
export function soloNumero(v: unknown): number | string | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && /^[0-9.,:/%\s-]{1,12}$/.test(v)) return v;
  return null;
}

function valoriDi(id: string, f: FontiVetrina): { valori: unknown[]; regolare?: boolean } | null {
  const d = f.dash;
  if (id === "indicatori") {
    if (!d) return null;
    return { valori: [`${d.healthPct}%`, d.stats.total_networks, d.stats.total_hosts, d.offlineSplit.recenti, d.offlineSplit.assenti, `${d.monitorStats.online}/${d.monitorStats.total}`] };
  }
  if (id === "sicurezza") {
    if (!d) return null;
    return {
      valori: [d.daSistemare?.critiche ?? null, d.daSistemare?.alte ?? null, d.accessi?.totale24h ?? null, d.sicurezza.accessi?.bloccati30g ?? null, d.sicurezza.accessi?.daGestire ?? null],
    };
  }
  const m = f.moduli[id];
  if (!m) return null;
  return { valori: m.numeri.map((n) => n.valore), regolare: m.regolare === true };
}

export function costruisciVetrina(disposizione: readonly VoceDisposizione[], fonti: FontiVetrina): RiquadroVetrina[] {
  const out: RiquadroVetrina[] = [];
  for (const v of disposizione) {
    const voce = ELENCO[v.id];
    if (!voce || !v.visibile) continue;
    const dati = valoriDi(v.id, fonti);
    if (!dati) continue;
    out.push({
      id: v.id,
      titolo: voce.titolo,
      l: v.l,
      a: v.a,
      numeri: voce.etichette.map((etichetta, i) => ({ etichetta, valore: soloNumero(dati.valori[i]) })),
      ...(v.id === "mod-datiamon" ? { regolare: dati.regolare === true } : {}),
    });
  }
  return out;
}
