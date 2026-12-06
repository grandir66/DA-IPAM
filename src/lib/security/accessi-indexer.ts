/**
 * Accessi falliti della dashboard dagli istogrammi dell'indexer Wazuh (Riccardo, 20/10).
 *
 * La stima di `kpi-dashboard.ts` riparte ogni gruppo d'allarme sulla sua durata: i totali
 * reggono, ma ora per ora le barre escono tutte uguali e i picchi spariscono. L'indexer
 * conta le ore davvero, con le stesse esclusioni della pagina Alert (nostri account e IP,
 * regole degli apparati). Un'interrogazione oraria sui 14 giorni (più una sulle 24 ore per i
 * bersagliati del giorno): i bucket dell'indexer
 * sono in UTC, i giorni si sommano qui in ora italiana. Senza indexer la dashboard torna
 * alla stima e lo dice.
 */
import { FUSO_UTENTI } from "@/lib/db-date";
import { withTenant } from "@/lib/db-tenant";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";
import { collectSelfIdentity } from "@/lib/integrations/self-identity";
import { tenantDb } from "@/lib/integrations/wazuh-alerts-db";
import type { SeriesRow, TargetedAccount } from "@/lib/integrations/wazuh-alerts-stats";

/** Un account bersagliato nella dashboard: chi, da dove e quante volte. */
export interface Bersagliato {
  account: string;
  falliti: number;
  /** Postazione e/o IP da cui partono i tentativi; null se l'evento non lo dice. */
  origine: string | null;
  computer: boolean;
}

export interface SerieAccessi {
  fonte: "indexer" | "stima";
  /** Le 24 ore piene prima dell'ora in corso, ora italiana «HH», dalla più vecchia. */
  ore: { ora: string; falliti: number }[];
  /** Ultimi 14 giorni italiani «YYYY-MM-DD», dal più vecchio a oggi. */
  giorni: { giorno: string; falliti: number }[];
  totale24h: number;
  totale24hPrima: number;
  /** Le 24 ore piene contro le 24 prima. */
  tendenza: "su" | "giu" | "pari";
  /** Con la stima: perché l'indexer non è stato usato. */
  motivo?: string;
  /**
   * Account più bersagliati nello stesso periodo del grafico (25/10: un conteggio da solo
   * non dice cosa fare). Solo dall'indexer: la stima non sa chi né da dove.
   */
  bersagliati?: { ore: Bersagliato[]; giorni: Bersagliato[] };
  /**
   * Account bloccati (evento Windows 4740) negli ultimi 30 giorni, contati sull'indexer (Riccardo, 06/12/2026).
   * La stima dai gruppi contava due volte i blocchi dei domain controller (agente Wazuh + lettura diretta):
   * 96 sull'hub di Domarc. null = conteggio non riuscito.
   */
  bloccati30g?: number | null;
}

/** Corpo dell'interrogazione dei blocchi: solo il totale, nessun documento (pura, provata). */
export function corpoBloccati(dalle: string): Record<string, unknown> {
  return {
    size: 0,
    track_total_hits: true,
    query: { bool: { filter: [{ term: { "data.win.system.eventID": "4740" } }, { range: { timestamp: { gte: dalle } } }] } },
  };
}

/** Il totale della risposta; null se non c'è un numero. */
export function leggiBloccati(risposta: unknown): number | null {
  const t = (risposta as { hits?: { total?: number | { value?: unknown } } })?.hits?.total;
  const n = typeof t === "number" ? t : typeof t?.value === "number" ? t.value : null;
  return n != null && Number.isFinite(n) ? n : null;
}

/** Esito della lettura: la serie, oppure perché non c'è (si mostra accanto alla stima). */
export interface LetturaAccessi {
  serie: SerieAccessi | null;
  motivo: string | null;
}

const ORA_MS = 3_600_000;
const CATEGORIA = "auth_failure";
const DURATA_CACHE_MS = 5 * 60_000;
/** Un indexer spento non deve fermare la dashboard a ogni caricamento (revisione del 20/10). */
const DURATA_CACHE_ERRORE_MS = 2 * 60_000;
const ATTESA_MAX_MS = 5_000;
/** Quanti bersagliati mostra la dashboard: il resto sta nella pagina Alert. */
const QUANTI_BERSAGLIATI = 3;

const oraItaliana = new Intl.DateTimeFormat("en-GB", { timeZone: FUSO_UTENTI, hour: "2-digit", hourCycle: "h23" });
const giornoItaliano = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO_UTENTI, year: "numeric", month: "2-digit", day: "2-digit" });

/** Dalla serie oraria dell'indexer ai punti della dashboard (pura, provata). */
export function accessiDaSerie(serie: SeriesRow[], ora: Date): Omit<SerieAccessi, "fonte"> {
  const perOra = new Map<number, number>();
  for (const r of serie) {
    const t = Date.parse(r.bucket);
    const n = Number(r[CATEGORIA] ?? 0);
    if (Number.isFinite(t) && n > 0) perOra.set(t, (perOra.get(t) ?? 0) + n);
  }
  const inizioOra = Math.floor(ora.getTime() / ORA_MS) * ORA_MS;
  const quante = (t: number) => perOra.get(t) ?? 0;

  // Le 24 ore piene prima dell'ora in corso (Riccardo, 06/12/2026): con l'ora in corso dentro, le «24 ore»
  // erano 23 piene più qualche minuto, fino a un'ora in meno.
  const ore = Array.from({ length: 24 }, (_, i) => {
    const t = inizioOra - (24 - i) * ORA_MS;
    return { ora: oraItaliana.format(t), falliti: quante(t) };
  });
  let totale24hPrima = 0;
  for (let k = 25; k <= 48; k++) totale24hPrima += quante(inizioOra - k * ORA_MS);
  const piene = ore.reduce((s, o) => s + o.falliti, 0);
  const pienePrima = totale24hPrima;
  const tendenza = piene > pienePrima ? "su" : piene < pienePrima ? "giu" : "pari";

  const perGiorno = new Map<string, number>();
  for (const [t, n] of perOra) {
    const g = giornoItaliano.format(t);
    perGiorno.set(g, (perGiorno.get(g) ?? 0) + n);
  }
  // 14 giorni a ritroso da oggi: si scende di 24 ore alla volta da mezzogiorno,
  // lontano dai cambi d'ora che spostano la mezzanotte.
  const oggi = giornoItaliano.format(ora);
  const [y, m, d] = oggi.split("-").map(Number);
  const mezzogiorno = Date.UTC(y, m - 1, d, 12);
  const giorni = Array.from({ length: 14 }, (_, i) => {
    const g = giornoItaliano.format(mezzogiorno - (13 - i) * 24 * ORA_MS);
    return { giorno: g, falliti: perGiorno.get(g) ?? 0 };
  });

  return { ore, giorni, totale24h: ore.reduce((s, o) => s + o.falliti, 0), totale24hPrima, tendenza };
}

/**
 * Primi bersagliati di Windows e Linux, come il grafico (pura, provata): Microsoft 365 e
 * apparati stanno nella pagina Alert. Il loopback non è un'origine: dice solo «sulla
 * macchina stessa», e lo dice già la postazione.
 */
export function primiBersagliati(accounts: TargetedAccount[], quanti = QUANTI_BERSAGLIATI): Bersagliato[] {
  return accounts
    .filter((a) => (a.system === "windows" || a.system === "linux") && a.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, quanti)
    .map((a) => {
      const ip = a.sourceIp && a.sourceIp !== "127.0.0.1" && a.sourceIp !== "::1" ? a.sourceIp : null;
      const origine = a.workstation && ip ? `${a.workstation} · ${ip}` : (a.workstation ?? ip);
      return { account: a.account, falliti: a.count, origine, computer: a.kind === "computer" };
    });
}

/**
 * Inizio della finestra della serie: la mezzanotte italiana di 13 giorni fa (così i
 * bersagliati dei «14 giorni» sono quelli dei 14 giorni del grafico, non di 15), e mai
 * meno di 48 ore per la tendenza.
 */
export function inizioFinestra(ora: Date): number {
  const [y, m, d] = giornoItaliano.format(ora).split("-").map(Number);
  const mezzanotteUtc = Date.UTC(y, m - 1, d) - 13 * 24 * ORA_MS;
  // L'ora italiana alla mezzanotte UTC (1 o 2) è quanto la mezzanotte italiana la precede.
  const anticipo = Number(oraItaliana.format(mezzanotteUtc)) * ORA_MS;
  return Math.min(mezzanotteUtc - anticipo, ora.getTime() - 48 * ORA_MS);
}

const cache = new Map<string, { quando: number; valore: LetturaAccessi }>();

/**
 * Serie degli accessi falliti dall'indexer del tenant, 5 minuti in memoria (un errore 2
 * minuti). `serie: null` = indexer non configurato o non raggiungibile, col motivo: la
 * dashboard usa la stima e lo dice. Oltre 5 secondi d'attesa si rinuncia.
 */
export async function leggiAccessiIndexer(tenantCode: string): Promise<LetturaAccessi> {
  const inCache = cache.get(tenantCode);
  if (inCache && Date.now() - inCache.quando < (inCache.valore.serie ? DURATA_CACHE_MS : DURATA_CACHE_ERRORE_MS)) {
    return inCache.valore;
  }
  const ricorda = (valore: LetturaAccessi) => {
    cache.set(tenantCode, { quando: Date.now(), valore });
    return valore;
  };
  try {
    const { cfg, self } = withTenant(tenantCode, () => ({
      cfg: getWazuhConfig(),
      self: collectSelfIdentity(tenantDb()),
    }));
    if (!cfg.enabled || !cfg.indexerUrl) return ricorda({ serie: null, motivo: "indexer di Wazuh non configurato" });
    const client = createWazuhIndexerClient({
      url: cfg.indexerUrl,
      username: cfg.indexerUsername,
      password: cfg.indexerPassword,
      verifyTls: cfg.indexerVerifyTls,
    });
    if (!client) return ricorda({ serie: null, motivo: "indexer di Wazuh non configurato" });
    const ora = new Date();
    const filtri = { excludeAccounts: self.accounts, excludeIps: self.ips, extraRuleIds: cfg.deviceRuleIds };
    let scaduto: ReturnType<typeof setTimeout> | undefined;
    // Due interrogazioni insieme: la serie oraria dei 14 giorni e le sole ultime 24 ore,
    // che servono per i bersagliati del giorno (quelli dei 14 giorni li dà la prima).
    const [stats, ultime24, bloccati] = await Promise.race([
      Promise.all([
        client.alertStats({ since: new Date(inizioFinestra(ora)).toISOString(), interval: "1h", ...filtri }),
        client.alertStats({ since: new Date(ora.getTime() - 24 * ORA_MS).toISOString(), interval: "1h", ...filtri }),
        client.aggregaAlert(corpoBloccati(new Date(ora.getTime() - 30 * 24 * ORA_MS).toISOString()))
          .then(leggiBloccati)
          .catch(() => null),
      ]),
      new Promise<never>((_, rifiuta) => {
        scaduto = setTimeout(() => rifiuta(new Error("attesa oltre 5 secondi")), ATTESA_MAX_MS);
      }),
    ]).finally(() => clearTimeout(scaduto));
    return ricorda({
      serie: {
        fonte: "indexer",
        ...accessiDaSerie(stats.series, ora),
        bersagliati: { ore: primiBersagliati(ultime24.topAccounts), giorni: primiBersagliati(stats.topAccounts) },
        bloccati30g: bloccati,
      },
      motivo: null,
    });
  } catch (e) {
    console.warn(`[dashboard] indexer non leggibile, uso la stima: ${(e as Error).name}: ${(e as Error).message}`);
    return ricorda({ serie: null, motivo: "indexer di Wazuh non raggiungibile" });
  }
}
