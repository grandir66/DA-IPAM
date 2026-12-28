/**
 * Le sonde che ospitano honeypot: stato (`GET /v1/esche/stato`), scelta mandata (`PUT /v1/esche/scelte`, gettone di scrittura) e
 * impostazioni (`PUT /v1/esche/impostazioni`: indirizzi di DA-IPAM da non contare e chiave pubblica per le password).
 *
 * Regole da non rompere:
 * - un cambio vale solo se la sonda l'ha applicato: se rifiuta o torna indietro, l'elenco torna com'era (`cambiaSullaSonda`);
 * - un cambio alla volta per sonda: due insieme si cancellerebbero a vicenda, perché si manda sempre l'elenco intero;
 * - una sonda sotto la forma 2 (prima della 0.9.0) non riceve niente: rifiuterebbe nome e servizi.
 */
import { CollectorErrore, collectorGet, collectorPut, type CollectorAccesso, type RispostaCollector } from "@/lib/traffico/collector-client";
import { accessoCollector, elencoCollector } from "@/lib/traffico/lettura";
import { accessoScritturaCollector } from "@/lib/traffico/regole";
import { indirizziPropri } from "@/lib/traffico/sonde";
import { validaScelteSonda, type IndirizzoEsca } from "@/lib/protezione/esche-sonde-forma";
import { leggiSoglie } from "@/lib/protezione/soglie-impostazioni";
import { creaRiga, elencoHoneypot, fotografa, scelteDi } from "./archivio";
import { chiavePubblica, improntaChiave } from "./chiave-password";
import { NOME_HONEYPOT, PROFILI, soloIp, type Profilo, type StatoSonda } from "./forma";

export interface Rete {
  get: <T>(c: CollectorAccesso, percorso: string) => Promise<T>;
  put: (c: CollectorAccesso, percorso: string, corpo: unknown) => Promise<RispostaCollector<{ errore?: string; motivi?: string[] }>>;
  attesa: (ms: number) => Promise<void>;
}
const VERA: Rete = { get: collectorGet, put: collectorPut, attesa: (ms) => new Promise((ok) => setTimeout(ok, ms)) };

/** Ciò che la sonda dice di sé, ripulito: arriva da fuori. */
export interface VistaSonda {
  stato: StatoSonda;
  versione: string | null;
  esche: string[];
  indirizzi: IndirizzoEsca[];
  servizio: boolean | null;
  conflitti: Set<string>;
  ricevuti: Map<string, number>;
  esclusi: string[] | null;
  chiave: string | null;
  applicazione: { esito: string | null; il: string | null; errore: string | null };
}
const testo = (v: unknown): string | null => (typeof v === "string" ? v.slice(0, 300) : null);
const testi = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);
const muta = (stato: StatoSonda, versione: string | null = null): VistaSonda => ({
  stato, versione, esche: [], indirizzi: [], servizio: null, conflitti: new Set(), ricevuti: new Map(), esclusi: null, chiave: null, applicazione: { esito: null, il: null, errore: null },
});

export async function guardaSonda(id: number, rete: Rete = VERA): Promise<VistaSonda> {
  const accesso = accessoCollector(id);
  if (!accesso) return muta("non_risponde");
  let s: Record<string, unknown>;
  let versione: string | null = null;
  try {
    versione = testo((await rete.get<{ versione?: unknown }>(accesso, "/v1/stato"))?.versione);
    s = await rete.get<Record<string, unknown>>(accesso, "/v1/esche/stato");
  } catch (e) {
    return muta(e instanceof CollectorErrore && e.stato === 404 ? "da_preparare" : "non_risponde", versione);
  }
  if (s?.installate !== true) return muta("da_preparare", versione);
  const a = (s.applicazione ?? {}) as Record<string, unknown>;
  const pronta = typeof s.forma === "number" && s.forma >= 2;
  return {
    stato: !pronta ? "da_aggiornare" : accessoScritturaCollector(id) ? "pronta" : "senza_scrittura",
    versione, esche: testi(s.esche),
    indirizzi: (Array.isArray(s.indirizzi) ? s.indirizzi : []).slice(0, 32)
      .filter((r): r is IndirizzoEsca => !!r && typeof (r as IndirizzoEsca).indirizzo === "string")
      .map((r) => ({ vlan: Number.isInteger(r.vlan) ? r.vlan : null, indirizzo: r.indirizzo.slice(0, 20), nome: testo(r.nome) ?? undefined, servizi: Array.isArray(r.servizi) ? r.servizi : undefined })),
    servizio: typeof s.servizio === "boolean" ? s.servizio : null,
    conflitti: new Set(testi(s.conflitti)),
    ricevuti: new Map(Object.entries((s.ricevuti ?? {}) as Record<string, unknown>).filter((x): x is [string, number] => typeof x[1] === "number")),
    esclusi: pronta ? testi(s.esclusi) : null,
    chiave: pronta ? testo(s.chiave) ?? "" : null,
    applicazione: { esito: testo(a.esito), il: testo(a.il), errore: testo(a.errore) },
  };
}

/** Tutte le sonde attive, in parallelo: una che non risponde non ferma le altre. */
export async function guardaSonde(rete: Rete = VERA): Promise<{ id: number; nome: string; vista: VistaSonda }[]> {
  return Promise.all(elencoCollector().filter((c) => c.attivo).map(async (c) => ({ id: c.id, nome: c.nome, vista: await guardaSonda(c.id, rete) })));
}

// ── Un cambio alla volta per sonda ──────────────────────────────────────────

const g = globalThis as typeof globalThis & { __honeypotCode?: Map<number, Promise<unknown>> };
const code = (): Map<number, Promise<unknown>> => (g.__honeypotCode ??= new Map());
async function inCoda<T>(id: number, fai: () => Promise<T>): Promise<T> {
  const prima = code().get(id) ?? Promise.resolve();
  const mia = prima.catch(() => undefined).then(fai);
  code().set(id, mia);
  try {
    return await mia;
  } finally {
    if (code().get(id) === mia) code().delete(id);
  }
}

export type EsitoCambio<T> = { ok: true; valore: T; applicato: boolean } | { ok: false; errore: string; motivi?: string[] };
const PERCHE_NO: Partial<Record<StatoSonda, string>> = {
  da_preparare: "La sonda non è pronta a ospitare honeypot: premi «Prepara» sulla sua riga.",
  da_aggiornare: "La sonda è di una versione vecchia: premi «Prepara» sulla sua riga, la aggiorna.",
  non_risponde: "La sonda non risponde: niente è cambiato.",
  senza_scrittura: "DA-IPAM non ha il gettone di scrittura di questa sonda: va registrata di nuovo dalla pagina Traffico.",
};
const PASSO_MS = 1500;
/** La sonda controlla ogni indirizzo per due secondi prima di accenderlo, e riavvia i finti servizi. */
const ATTESA_MS = 45_000;

/**
 * Cambia l'elenco di una sonda e lo fa valere: `modifica` scrive nel database, poi la scelta va alla sonda e si aspetta che la
 * applichi. Se non riesce l'elenco torna com'era. Un cambio che la sonda non deve sapere (il solo «Sembra») non si manda.
 */
export function cambiaSullaSonda<T>(id: number, modifica: () => T, rete: Rete = VERA): Promise<EsitoCambio<T>> {
  return inCoda(id, async () => {
    const prima = JSON.stringify(scelteDi(id));
    const indietro = fotografa(id);
    const valore = modifica();
    const scelte = scelteDi(id);
    if (JSON.stringify(scelte) === prima) return { ok: true, valore, applicato: true };
    const no = (errore: string, motivi?: string[]): EsitoCambio<T> => { indietro(); return { ok: false, errore, ...(motivi?.length ? { motivi } : {}) }; };
    try {
      const motivi = validaScelteSonda(scelte);
      if (motivi.length) return no("Scelta non valida.", motivi);
      const vista = await guardaSonda(id, rete);
      if (vista.stato !== "pronta") return no(PERCHE_NO[vista.stato] ?? "La sonda non è pronta.");
      const accesso = accessoScritturaCollector(id);
      if (!accesso) return no(PERCHE_NO.senza_scrittura!);
      const r = await rete.put(accesso, "/v1/esche/scelte", scelte);
      if (r.stato === 401) return no("La sonda rifiuta il gettone di scrittura.");
      if (r.stato !== 202) return no(`La sonda non accetta la scelta (risposta ${r.stato}).`, testi(r.corpo?.motivi).slice(0, 10));
      for (let ms = 0; ms < ATTESA_MS; ms += PASSO_MS) {
        await rete.attesa(PASSO_MS);
        const a = (await guardaSonda(id, rete)).applicazione;
        if (!a.il || a.il === vista.applicazione.il) continue;
        return a.esito === "applicata" ? { ok: true, valore, applicato: true } : no(`La sonda è tornata com'era: ${a.errore ?? "scelta non applicata"}.`);
      }
      return { ok: true, valore, applicato: false }; // presa in carico, ancora in lavorazione: lo stato lo dice la riga
    } catch (e) {
      console.error("[honeypot] scelta non mandata alla sonda", id, e instanceof Error ? e.name : "sconosciuto");
      return no("La sonda non risponde: niente è cambiato.");
    }
  });
}

/**
 * Una sonda che ha già indirizzi (messi a mano o dalla pagina di prima) e nessuna riga qui: si importano, o il primo cambio li
 * spegnerebbe. Non parte mentre un cambio è in corso su quella sonda.
 */
export function importaDaSonda(id: number, vista: VistaSonda): number {
  if (code().has(id) || vista.indirizzi.length === 0 || elencoHoneypot(id).length > 0) return 0;
  const gia = new Set(elencoHoneypot().map((h) => soloIp(h.indirizzo)));
  let n = 0;
  for (const r of vista.indirizzi) {
    const ip = soloIp(r.indirizzo);
    if (gia.has(ip)) continue;
    const servizi = scelteValide(r.servizi ?? vista.esche);
    if (servizi.length === 0) continue;
    creaRiga(id, {
      nome: r.nome && NOME_HONEYPOT.test(r.nome) ? r.nome : `HONEYPOT-${r.vlan ?? "LAN"}-${ip.split(".")[3]}`,
      profilo: profiloDi(servizi), servizi, vlan: r.vlan, indirizzo: r.indirizzo,
    }, "importato dalla sonda");
    n++;
  }
  return n;
}
/** «Sembra» di un honeypot importato: il profilo coi suoi stessi servizi, se c'è. */
const profiloDi = (servizi: readonly string[]): Profilo =>
  (Object.keys(PROFILI) as Profilo[]).find((p) => [...PROFILI[p].servizi].sort().join() === [...servizi].sort().join()) ?? "su_misura";
const scelteValide = (v: readonly string[]) => validaScelteSonda({ esche: v, indirizzi: [] }).length ? [] : (v as IndirizzoEsca["servizi"])!;

// ── Impostazioni: indirizzi di DA-IPAM e chiave delle password ──────────────

/** Manda alla sonda ciò che le manca. `true` se ha scritto. Non lancia: si riprova al giro dopo. */
export async function allineaImpostazioni(id: number, vista: VistaSonda, rete: Rete = VERA): Promise<boolean> {
  if (vista.stato !== "pronta" || vista.esclusi === null) return false;
  const accesso = accessoScritturaCollector(id);
  if (!accesso) return false;
  try {
    const esclusi = indirizziPropri().slice(0, 100);
    const chiave = leggiSoglie().password ? chiavePubblica() : null;
    if ([...vista.esclusi].sort().join() === [...esclusi].sort().join() && vista.chiave === (chiave ? improntaChiave(chiave) : "")) return false;
    const r = await rete.put(accesso, "/v1/esche/impostazioni", { esclusi, chiave_password: chiave });
    if (r.stato !== 200) console.warn(`[honeypot] impostazioni non accettate dalla sonda ${id}: risposta ${r.stato}`);
    return r.stato === 200;
  } catch (e) {
    console.warn("[honeypot] impostazioni non mandate alla sonda", id, e instanceof Error ? e.name : "sconosciuto");
    return false;
  }
}

/** Dal giro ogni 5 minuti: ogni sonda che ospita honeypot ha gli indirizzi giusti da non contare e la chiave giusta (o nessuna). */
export async function allineaSonde(rete: Rete = VERA): Promise<void> {
  for (const s of await guardaSonde(rete)) await allineaImpostazioni(s.id, s.vista, rete);
}
