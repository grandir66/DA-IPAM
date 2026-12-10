/**
 * Il blocco automatico (Riccardo, 09/12/2026: «oltre un certo numero di tentativi quell'indirizzo IP viene
 * automaticamente bannato e va a finire in una lista di oggetti bannati. Solo manualmente potrò mettere quel device
 * in una whitelist»). Ritratta «il blocco lo decide una persona» del 25/11. Nasce spento (`soglie.ts`).
 *
 * Il blocco è lo stesso del pulsante «Blocca»: la tabella `inet daipam_blocco` scarta TUTTO ciò che arriva da
 * quell'indirizzo verso questa macchina (pagina, SSH, esche), non solo le esche. Gli elementi di nftables scadono al
 * più dopo 7 giorni e spariscono a un riavvio: per questo chi è bloccato da solo sta anche in un elenco nelle
 * impostazioni, e il giro dei tentativi lo rimette finché una persona non lo sblocca (o finché scade, se la durata
 * scelta non è «finché non lo sblocco io»).
 *
 * Non si blocca mai da solo: ciò che rifiuta già `motivoNonBloccabile` (NetBird, la macchina e i suoi container, i
 * «sempre ammessi», i fidati), il gateway (lo rifiuta lo script) e ogni indirizzo da cui qualcuno è entrato in
 * DA-IPAM negli ultimi 30 giorni: il blocco automatico non deve poter chiudere fuori chi amministra.
 */
import fs from "node:fs";
import { resolveDataDir } from "../data-dir";
import { getSetting, setSetting } from "../db-hub";
import { unisci } from "../percorsi";
import { nellaFinestra, type Tentativo } from "./tentativi";
import { COSA_SI_CONTA, sogliaDi, type Soglie, type StradaSoglia } from "./soglie";

export interface BloccatoAuto {
  indirizzo: string;
  dal: string;
  motivo: string;
  /** Quando scade; `null` = finché una persona non lo sblocca. */
  fino: string | null;
}

export interface StatoBloccoAuto {
  bloccati: BloccatoAuto[];
  /** Indirizzo → quando una persona l'ha sbloccato: i tentativi di prima non contano più per ribloccarlo. */
  sbloccati: Record<string, string>;
}

export const GIORNI_ACCESSI_PROTETTI = 30;
/** Quanti indirizzi al più si bloccano in un giro: un guasto nel conto non svuota la rete. */
export const MAX_BLOCCHI_PER_GIRO = 20;
/** L'elenco di nftables tiene 1024 indirizzi: ci si ferma molto prima. */
export const MAX_BLOCCATI_AUTO = 500;
/** nftables: un elemento dura al più 7 giorni (limite dello script). */
export const MAX_SECONDI_NFT = 604800;

export interface DaBloccare {
  indirizzo: string;
  motivo: string;
}

/**
 * Chi ha superato la soglia di blocco nella finestra che finisce `adesso`. Puro: chi non si può bloccare lo dice
 * `nonBloccabile` (il motivo, o `null`), chi è già bloccato sta in `gia`.
 */
export function daBloccare(tentativi: readonly Tentativo[], adesso: Date, soglie: Soglie, stato: StatoBloccoAuto, gia: ReadonlySet<string>, nonBloccabile: (indirizzo: string) => string | null): DaBloccare[] {
  if (!soglie.bloccoAuto) return [];
  const validi = tentativi.filter((t) => t.indirizzo && !(stato.sbloccati[t.indirizzo] && t.il <= stato.sbloccati[t.indirizzo]));
  const esito = new Map<string, string>();
  for (const a of nellaFinestra(validi, adesso, soglie.finestraMin)) {
    if (!a.indirizzo || esito.has(a.indirizzo) || gia.has(a.indirizzo)) continue;
    const quanti = a.fonte === "filtro" ? a.porte.length : a.quanti;
    if (quanti < sogliaDi(soglie.blocco, a.fonte)) continue;
    if (nonBloccabile(a.indirizzo) !== null) continue;
    const strada = (a.fonte === "archivio" ? "esca" : a.fonte) as StradaSoglia;
    esito.set(a.indirizzo, `${quanti} ${COSA_SI_CONTA[strada].conta} (${COSA_SI_CONTA[strada].nome}) in ${soglie.finestraMin} min`);
    if (esito.size >= MAX_BLOCCHI_PER_GIRO) break;
  }
  return [...esito].map(([indirizzo, motivo]) => ({ indirizzo, motivo }));
}

/** Per quanti secondi chiedere il blocco a nftables adesso: quello che resta, al più 7 giorni; 0 = è scaduto. */
export function secondiDaChiedere(b: BloccatoAuto, adesso: Date): number {
  if (b.fino === null) return MAX_SECONDI_NFT;
  const restano = Math.floor((new Date(b.fino).getTime() - adesso.getTime()) / 1000);
  return restano < 60 ? 0 : Math.min(restano, MAX_SECONDI_NFT);
}

// ── Impostazioni e file ──────────────────────────────────────────────────────

const CHIAVE = "protezione_blocco_auto";

export function leggiStatoBloccoAuto(): StatoBloccoAuto {
  try {
    const d = JSON.parse(getSetting(CHIAVE) ?? "{}") as Partial<StatoBloccoAuto>;
    const bloccati = Array.isArray(d.bloccati) ? d.bloccati.filter((b): b is BloccatoAuto => typeof b?.indirizzo === "string" && typeof b.dal === "string" && typeof b.motivo === "string" && (b.fino === null || typeof b.fino === "string")) : [];
    const sbloccati = d.sbloccati && typeof d.sbloccati === "object" ? Object.fromEntries(Object.entries(d.sbloccati).filter(([, v]) => typeof v === "string")) : {};
    return { bloccati, sbloccati };
  } catch {
    return { bloccati: [], sbloccati: {} };
  }
}

export function scriviStatoBloccoAuto(s: StatoBloccoAuto): void {
  // Gli sblocchi più vecchi di 8 giorni non servono più: i tentativi di prima sono fuori da ogni finestra.
  const limite = new Date(Date.now() - 8 * 86_400_000).toISOString();
  setSetting(CHIAVE, JSON.stringify({ bloccati: s.bloccati.slice(-MAX_BLOCCATI_AUTO), sbloccati: Object.fromEntries(Object.entries(s.sbloccati).filter(([, v]) => v > limite)) }));
}

/** Una persona ha sbloccato (o dichiarato fidato) questo indirizzo: esce dall'elenco e i tentativi di prima non lo ribloccano. */
export function segnaSbloccato(indirizzo: string, adesso = new Date()): void {
  const s = leggiStatoBloccoAuto();
  scriviStatoBloccoAuto({ bloccati: s.bloccati.filter((b) => b.indirizzo !== indirizzo), sbloccati: { ...s.sbloccati, [indirizzo]: adesso.toISOString() } });
}

/** Gli indirizzi da cui qualcuno è entrato in DA-IPAM negli ultimi `giorni` (dal registro degli accessi). */
export function indirizziEntrati(giorni = GIORNI_ACCESSI_PROTETTI, adesso = new Date()): Set<string> {
  const dir = unisci(resolveDataDir(), "audit");
  const soglia = new Date(adesso.getTime() - giorni * 86_400_000).toISOString().slice(0, 10);
  const esito = new Set<string>();
  let file: string[];
  try {
    file = fs.readdirSync(dir).filter((f) => /^accessi-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && f.slice(8, 18) >= soglia);
  } catch {
    return esito;
  }
  for (const f of file) {
    try {
      for (const r of fs.readFileSync(unisci(dir, f), "utf8").split("\n")) {
        if (!r.includes('"accesso_riuscito"')) continue;
        try {
          const riga = JSON.parse(r) as { azione?: string; ip?: unknown };
          if (riga.azione === "accesso_riuscito" && typeof riga.ip === "string") esito.add(riga.ip);
        } catch {
          // una riga rotta non ferma le altre
        }
      }
    } catch {
      // un file illeggibile non ferma gli altri
    }
  }
  return esito;
}
