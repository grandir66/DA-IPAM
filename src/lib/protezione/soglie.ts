/**
 * Le soglie di «Chi ha provato a entrare», regolabili dalla pagina (Riccardo, 09/12/2026: «la pagina deve prevedere
 * di abilitare le soglie che in questo momento non sono visibili»). Prima erano costanti nel codice e una riga di
 * testo in fondo alla pagina. Qui stanno anche il blocco automatico («oltre un certo numero di tentativi quell'IP
 * viene automaticamente bannato») e la conservazione delle password provate sulle esche: tutti e due nascono spenti.
 *
 * Modulo puro: va anche nel browser. Leggere e scrivere le impostazioni sta in `soglie-impostazioni.ts`.
 */
export const STRADE_SOGLIA = ["pagina", "ssh", "filtro", "esca"] as const;
export type StradaSoglia = (typeof STRADE_SOGLIA)[number];

export const COSA_SI_CONTA: Readonly<Record<StradaSoglia, { nome: string; conta: string }>> = {
  pagina: { nome: "Pagina web", conta: "login falliti" },
  ssh: { nome: "SSH", conta: "tentativi con un nome" },
  filtro: { nome: "Filtro di rete", conta: "porte diverse scartate" },
  esca: { nome: "Esche", conta: "contatti" },
};

/** Le durate del blocco automatico, in secondi; 0 = finché una persona non lo sblocca. Chiuse: la rotta non accetta altro. */
export const DURATE_BLOCCO_AUTO: Readonly<Record<string, number>> = { "finché non lo sblocco io": 0, "24 ore": 86400, "7 giorni": 604800 };

export interface Soglie {
  /** Minuti della finestra in cui si contano i tentativi. */
  finestraMin: number;
  /** Da quanti tentativi (per il filtro: porte diverse) parte l'avviso. */
  avviso: Record<StradaSoglia, number>;
  /** Gli avvisi dei tentativi partono (se in Impostazioni › Notifiche c'è un canale acceso). */
  avvisi: boolean;
  /** Blocco automatico: spento di serie. */
  bloccoAuto: boolean;
  blocco: Record<StradaSoglia, number>;
  /** Secondi; 0 = finché non lo sblocca una persona. */
  bloccoDurata: number;
  /** Le password provate sulle esche di OpenCanary si conservano cifrate: spento di serie. */
  password: boolean;
  /** Dopo quanti giorni si cancellano. */
  passwordGiorni: number;
}

export const SOGLIE_DI_SERIE: Soglie = {
  finestraMin: 10,
  avviso: { pagina: 5, ssh: 5, filtro: 3, esca: 3 },
  avvisi: true,
  bloccoAuto: false,
  blocco: { pagina: 20, ssh: 20, filtro: 10, esca: 20 },
  bloccoDurata: 0,
  password: false,
  passwordGiorni: 30,
};

const intero = (v: unknown, min: number, max: number, serie: number): number => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : serie);

function perStrada(v: unknown, serie: Record<StradaSoglia, number>): Record<StradaSoglia, number> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { pagina: intero(o.pagina, 1, 100000, serie.pagina), ssh: intero(o.ssh, 1, 100000, serie.ssh), filtro: intero(o.filtro, 1, 100000, serie.filtro), esca: intero(o.esca, 1, 100000, serie.esca) };
}

/** Da un oggetto qualunque (le impostazioni salvate, il corpo di una richiesta) alle soglie: ciò che non torna prende il valore di serie. */
export function normalizzaSoglie(dati: unknown): Soglie {
  const o = (dati && typeof dati === "object" ? dati : {}) as Record<string, unknown>;
  const s = SOGLIE_DI_SERIE;
  return {
    finestraMin: intero(o.finestraMin, 1, 1440, s.finestraMin),
    avviso: perStrada(o.avviso, s.avviso),
    avvisi: typeof o.avvisi === "boolean" ? o.avvisi : s.avvisi,
    bloccoAuto: o.bloccoAuto === true,
    blocco: perStrada(o.blocco, s.blocco),
    bloccoDurata: Object.values(DURATE_BLOCCO_AUTO).includes(o.bloccoDurata as number) ? (o.bloccoDurata as number) : s.bloccoDurata,
    password: o.password === true,
    passwordGiorni: intero(o.passwordGiorni, 1, 365, s.passwordGiorni),
  };
}

/** La soglia di una strada; «archivio» (i tentativi sull'archivio) segue le esche, come prima. */
export function sogliaDi(tabella: Record<StradaSoglia, number>, fonte: string): number {
  return fonte === "pagina" || fonte === "ssh" || fonte === "filtro" ? tabella[fonte] : tabella.esca;
}
