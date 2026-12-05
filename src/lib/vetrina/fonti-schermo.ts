/**
 * Le letture dello schermo in ufficio (dashboard senza accesso, tavola del 05/12/2026). Solo sul server: la pagina le
 * chiama dopo aver trovato il cliente dalla chiave, l'anteprima di «Componi» le chiama per il cliente in sessione.
 * Tutto ciò che esce passa da `costruisciSchermo` (solo numeri). Nessun nome lascia questo file: le query contano.
 *
 * Tenute un minuto in memoria breve, come la Dashboard (`memoria-breve.ts`); il preriscaldamento le rifà ogni
 * 3 minuti per i clienti con la pagina accesa (`dashboard/precarica.ts`). Il conto pesante, i dati della Dashboard,
 * ha già la sua memoria di 5 minuti.
 *
 * `db-tenant` si importa solo staticamente (regola 14, ADR 0002).
 */
import type Database from "better-sqlite3";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { memoriaBreve, rinfresca } from "@/lib/memoria-breve";
import { resolveModules } from "@/lib/modules/registry";
import { datiDashboard } from "@/lib/dashboard/dati";
import { moduliAccesi } from "@/lib/dashboard/moduli";
import { panoramicaEset, andamentoEset } from "@/lib/integrations/eset-pannello";
import { panoramicaEsva } from "@/lib/integrations/esva-dalink";
import type { ContestoCliente } from "@/lib/cliente/contesto";
import { leggiNumeriVetrina } from "./chiave";
import { CATEGORIE_TIPI, costruisciSchermo, valoriCandidati, type FontiSchermo, type SchermoVetrina } from "./schermo";
import { perSettimana, registraGiorno, valoriDiIeri } from "./storico";

const DURATA = 60_000;
const chiave = (codice: string) => `vetrina-schermo:${codice}`;

export function schermoVetrina(codice: string): Promise<SchermoVetrina> {
  return memoriaBreve(chiave(codice), DURATA, () => calcolaSchermo(codice));
}

/** Preriscaldamento. */
export function precaricaSchermoVetrina(codice: string): Promise<void> {
  return rinfresca(chiave(codice), DURATA, () => calcolaSchermo(codice));
}

/** «AAAA-MM-GG HH» in UTC, come `strftime('%Y-%m-%d %H', checked_at)`. */
const oraUtc = (d: Date) => d.toISOString().slice(0, 13).replace("T", " ");

/** Apparati diversi visti accesi in ognuna delle ultime 24 ore; un'ora senza controlli è `null`, non zero. */
export function accesiPerOra(db: Database.Database, ora: Date): (number | null)[] {
  const ore = Array.from({ length: 24 }, (_, i) => new Date(ora.getTime() - (23 - i) * 3_600_000));
  const dal = `${oraUtc(ore[0])}:00:00`;
  const righe = db
    .prepare(
      `SELECT strftime('%Y-%m-%d %H', checked_at) AS h, COUNT(DISTINCT host_id) AS n
         FROM status_history WHERE status = 'online' AND checked_at >= ? GROUP BY h`,
    )
    .all(dal) as Array<{ h: string; n: number }>;
  const perOra = new Map(righe.map((r) => [r.h, r.n]));
  return ore.map((o) => perOra.get(oraUtc(o)) ?? null);
}

/** Apparati per categoria: le classificazioni si contano, non si mostrano. */
export function apparatiPerTipo(db: Database.Database): { computer: number; server: number; rete: number; altro: number } {
  const righe = db.prepare("SELECT COALESCE(classification, '') AS c, COUNT(*) AS n FROM hosts GROUP BY 1").all() as Array<{ c: string; n: number }>;
  const out = { computer: 0, server: 0, rete: 0, altro: 0 };
  for (const r of righe) {
    const cat = (Object.keys(CATEGORIE_TIPI) as Array<keyof typeof CATEGORIE_TIPI>).find((k) => CATEGORIE_TIPI[k].includes(r.c.toLowerCase()));
    out[cat ?? "altro"] += r.n;
  }
  return out;
}

function prova<T>(cosa: string, fn: () => T): T | null {
  try {
    return fn();
  } catch (e) {
    console.error(`[vetrina] ${cosa} non leggibile:`, e instanceof Error ? e.message : "errore");
    return null;
  }
}

async function calcolaSchermo(codice: string): Promise<SchermoVetrina> {
  const ora = new Date();
  // Il ruolo più basso: i moduli che vede chiunque.
  const moduli = await withTenant(codice, () => resolveModules(codice, "viewer"));
  const c: ContestoCliente = { tenantCode: codice, nomeCliente: codice, moduli, ora, amministratore: false, vistaCliente: false };
  const accesi = moduliAccesi(c);
  let dash: Awaited<ReturnType<typeof datiDashboard>> | null = null;
  try {
    dash = await datiDashboard(codice, moduli);
  } catch (e) {
    console.error("[vetrina] numeri della rete non leggibili:", e instanceof Error ? e.message : "errore");
  }
  return withTenant(codice, () => {
    const db = getTenantDb(codice);
    const eset = accesi.has("eset")
      ? prova("Endpoint Security", () => {
          const p = panoramicaEset(db, ora);
          return {
            macchine: p.copertura.macchine,
            conProblemi: p.protezione.conProblemi,
            incidentiAperti: p.incidenti.aperti,
            incidentiAlti: p.incidenti.alti,
            serie30: andamentoEset(db, ora, 30).map((g) => g.incidenti_aperti),
          };
        })
      : null;
    const esva = accesi.has("esva")
      ? prova("Mail Security", () => {
          const p = panoramicaEsva(db, ora, 14);
          return { andamento: p.andamento, inQuarantena: p.inQuarantena };
        })
      : null;
    const fonti: FontiSchermo = {
      dash,
      oreAccese: prova("apparati per ora", () => accesiPerOra(db, ora)),
      tipi: prova("apparati per tipo", () => apparatiPerTipo(db)),
      esva,
      eset,
      settimane: { gravi: [], alti: [] },
      ieri: prova("storico di ieri", () => valoriDiIeri(db, ora)) ?? {},
      scelti: prova("numeri scelti", () => leggiNumeriVetrina(db)) ?? [],
      ora,
    };
    // Si registra oggi prima di leggere le settimane: la settimana in corso ha già il suo valore.
    const oggi = Object.fromEntries(Object.entries(valoriCandidati(fonti)).map(([id, v]) => [id, v.valore]));
    prova("storico di oggi", () => registraGiorno(db, oggi, ora));
    fonti.settimane = prova("storico per settimana", () => ({ gravi: perSettimana(db, "gravi", ora), alti: perSettimana(db, "alti", ora) })) ?? { gravi: [], alti: [] };
    return costruisciSchermo(fonti);
  });
}
