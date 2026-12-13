/**
 * Le esche delle sonde (13/12/2026, tavola approvata, oggetti 1-4; piano `2026-12-13-sonda-esche.md`): dove stanno,
 * quali indirizzi esca e quali esche ha ogni sonda, e la scelta mandata da qui con «Applica».
 *
 * Lo stato si chiede alla sonda (`GET /v1/esche/stato`, gettone di lettura): una sonda vecchia (404) o senza il
 * ruolo dice «assenti». La scelta va col gettone di SCRITTURA a `PUT /v1/esche/scelte`; la applica root sulla sonda.
 * Le regole sono le stesse del collector (`collector/esche.py`, `valida_scelte`): una prova le tiene allineate.
 */
import { CollectorErrore, collectorGet, collectorPut, type CollectorAccesso } from "@/lib/traffico/collector-client";
import { accessoCollector, elencoCollector } from "@/lib/traffico/lettura";
import { accessoScritturaCollector } from "@/lib/traffico/regole";
import { leggiTentativi } from "./tentativi";

import { ESCHE_SONDA, validaScelteSonda, type EscaSonda, type IndirizzoEsca, type PostoEsche, type ScelteSonda } from "./esche-sonde-forma";
export * from "./esche-sonde-forma";

function contattiPerSonda(adesso: Date): Map<string, number> {
  const da = new Date(adesso.getTime() - 86_400_000).toISOString();
  const conta = new Map<string, number>();
  for (const t of leggiTentativi(2, adesso)) {
    if (t.fonte !== "esca" || t.il < da || !t.dove?.startsWith("sonda ")) continue;
    const nome = t.dove.slice(6).split(" · ")[0];
    conta.set(nome, (conta.get(nome) ?? 0) + 1);
  }
  return conta;
}

interface StatoCollector { installate?: unknown; trunk?: unknown; esche?: unknown; indirizzi?: unknown; applicazione?: { esito?: unknown; il?: unknown; errore?: unknown } }
const testo = (v: unknown): string | null => (typeof v === "string" ? v.slice(0, 300) : null);

/** Ogni sonda attiva con le sue esche. Le chiamate vanno in parallelo; una sonda che non risponde non ferma le altre. */
export async function postiEsche(leggi: <T>(c: CollectorAccesso, p: string) => Promise<T> = collectorGet, adesso = new Date()): Promise<PostoEsche[]> {
  const contatti = contattiPerSonda(adesso);
  const sonde = elencoCollector().filter((c) => c.attivo);
  return Promise.all(sonde.map(async (c): Promise<PostoEsche> => {
    const base: PostoEsche = { id: c.id, nome: c.nome, stato: "assenti", trunk: "", esche: [], indirizzi: [], applicazione: { esito: null, il: null, errore: null }, contatti24h: contatti.get(c.nome) ?? 0 };
    const accesso = accessoCollector(c.id);
    if (!accesso) return { ...base, stato: "non_raggiungibile" };
    let s: StatoCollector;
    try {
      s = await leggi<StatoCollector>(accesso, "/v1/esche/stato");
    } catch (e) {
      return e instanceof CollectorErrore && e.stato === 404 ? base : { ...base, stato: "non_raggiungibile" };
    }
    if (s.installate !== true) return base;
    const esche = Array.isArray(s.esche) ? s.esche.filter((e): e is EscaSonda => (ESCHE_SONDA as readonly unknown[]).includes(e)) : [];
    const indirizzi = Array.isArray(s.indirizzi)
      ? s.indirizzi.filter((r): r is IndirizzoEsca => !!r && typeof (r as IndirizzoEsca).indirizzo === "string").map((r) => ({ vlan: Number.isInteger(r.vlan) ? r.vlan : null, indirizzo: r.indirizzo.slice(0, 20) }))
      : [];
    return {
      ...base, trunk: testo(s.trunk) ?? "", esche, indirizzi,
      stato: esche.length > 0 && indirizzi.length > 0 ? "accese" : "spente",
      applicazione: { esito: testo(s.applicazione?.esito), il: testo(s.applicazione?.il), errore: testo(s.applicazione?.errore) },
    };
  }));
}

export type EsitoInvioEsche = { ok: true } | { ok: false; errore: string; motivi?: string[] };

/** Manda la scelta alla sonda. Gli esiti attesi (401, 409, 422) tornano come errore leggibile, mai un'eccezione. */
export async function inviaEscheSonda(id: number, scelte: ScelteSonda, put: typeof collectorPut = collectorPut): Promise<EsitoInvioEsche> {
  const motivi = validaScelteSonda(scelte);
  if (motivi.length) return { ok: false, errore: "Scelte non valide", motivi };
  const accesso = accessoScritturaCollector(id);
  if (!accesso) return { ok: false, errore: "Questa sonda non ha il gettone di scrittura: si reinstalla con l'invito." };
  try {
    const r = await put<{ errore?: string; motivi?: string[] }>(accesso, "/v1/esche/scelte", scelte);
    if (r.stato === 202) return { ok: true };
    if (r.stato === 404) return { ok: false, errore: "La sonda è di una versione senza esche: va aggiornata." };
    if (r.stato === 409) return { ok: false, errore: "Sulla sonda le esche non sono installate (installa-esche.sh)." };
    if (r.stato === 401) return { ok: false, errore: "La sonda rifiuta il gettone di scrittura." };
    return { ok: false, errore: `La sonda risponde ${r.stato}`, motivi: Array.isArray(r.corpo?.motivi) ? r.corpo.motivi.slice(0, 10).map(String) : undefined };
  } catch (e) {
    console.error("[protezione] esche della sonda non mandate:", e instanceof Error ? e.name : "sconosciuto");
    return { ok: false, errore: "Sonda non raggiungibile" };
  }
}
