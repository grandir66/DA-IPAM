/**
 * I tentativi di accesso non riusciti, da tutte le strade, in un solo registro (Protezione, tappa 3; piano §4.7).
 * Una riga JSONL per tentativo in `<DATA_DIR>/audit/tentativi-YYYY-MM-DD.jsonl`. Mai una password QUI: solo quando,
 * da dove, su quale strada e il nome provato (tagliato). Le password provate sulle esche, se Riccardo le ha accese
 * (09/12/2026), stanno cifrate in un registro a parte: `password-esche.ts`. Le funzioni che aggregano e decidono gli
 * avvisi sono pure; scrivere e leggere i file sta in fondo.
 */
import fs from "node:fs";
import { resolveDataDir } from "../data-dir";
import { unisci } from "../percorsi";
import { SOGLIE_DI_SERIE, sogliaDi, type Soglie } from "./soglie";

export type Fonte = "pagina" | "ssh" | "filtro" | "esca" | "archivio";
export const NOME_FONTE: Readonly<Record<Fonte, string>> = { pagina: "Pagina web", ssh: "SSH", filtro: "Filtro di rete", esca: "Esca", archivio: "Archivio" };

export interface Tentativo {
  il: string;
  fonte: Fonte;
  /** `null` quando la strada non lo dice (un login arrivato senza l'indirizzo passato da nginx). */
  indirizzo: string | null;
  utente?: string;
  porta?: number;
  /** Con che programma ha provato, se l'esca lo dice: la versione del client SSH, lo User-Agent (09/12/2026). */
  cliente?: string;
  /** Dove è successo, se non su questa macchina: «sonda DA-COLLECTOR-PX01 · 192.0.2.50» (esche della sonda, 13/12/2026). */
  dove?: string;
  /** Cosa è successo, in due parole: «password sbagliata», «utente inesistente», «scartato». */
  cosa: string;
}

export const GIORNI_TENTATIVI = 90;

// ── SSH: le righe del journal di sshd ────────────────────────────────────────

/**
 * Le righe di sshd che dicono un tentativo con un nome. NON contano «Connection closed by IP [preauth]» senza
 * utente: sono le sonde che guardano se la porta risponde (sull'hub, migliaia a settimana dal monitoraggio), e
 * «…from invalid user X», che ripete la riga «Invalid user X from» dello stesso tentativo.
 */
const RIGHE_SSH: ReadonlyArray<readonly [RegExp, string]> = [
  [/Failed (?:password|publickey|keyboard-interactive\/pam|none) for (?:invalid user )?(\S*) from (\S+) port \d+/, "accesso rifiutato"],
  [/Invalid user (\S*) from (\S+) port \d+/, "utente inesistente"],
  [/(?:Disconnected from|Connection closed by) authenticating user (\S+) (\S+) port \d+/, "accesso non completato"],
];

/** Una riga del journal in forma `short-iso` (`2026-11-25T18:13:53+00:00 host sshd[1]: …`) → tentativo, o `null`. */
export function tentativoDaRigaSsh(riga: string): Tentativo | null {
  const m = /^(\d{4}-\d{2}-\d{2}T[\d:.]+(?:[+-]\d{2}:?\d{2}|Z)) \S+ sshd(?:-session)?\[\d+\]: (.*)$/.exec(riga);
  if (!m) return null;
  const quando = new Date(m[1]);
  if (Number.isNaN(quando.getTime())) return null;
  for (const [re, cosa] of RIGHE_SSH) {
    const t = re.exec(m[2]);
    if (t) return { il: quando.toISOString(), fonte: "ssh", indirizzo: t[2], utente: t[1].slice(0, 64), porta: 22, cosa };
  }
  return null;
}

// ── Esche: le righe scritte dal servizio ─────────────────────────────────────

/** Una riga del registro del servizio delle esche → tentativo, o `null` se non è una riga buona. La password non c'è già più. */
export function tentativoDaEvento(riga: string): Tentativo | null {
  let e: { il?: unknown; esca?: unknown; porta?: unknown; indirizzo?: unknown; utente?: unknown; cliente?: unknown; segno?: unknown };
  try {
    e = JSON.parse(riga) as typeof e;
  } catch {
    return null;
  }
  if (typeof e.il !== "string" || Number.isNaN(new Date(e.il).getTime()) || typeof e.esca !== "string" || !/^[a-z]{2,12}$/.test(e.esca)) return null;
  const indirizzo = typeof e.indirizzo === "string" && /^[0-9a-fA-F:.]{3,45}$/.test(e.indirizzo) ? e.indirizzo : null;
  return {
    il: new Date(e.il).toISOString(),
    fonte: "esca",
    indirizzo,
    ...(typeof e.utente === "string" && e.utente ? { utente: e.utente.slice(0, 64) } : {}),
    ...(typeof e.porta === "number" ? { porta: e.porta } : {}),
    ...(typeof e.cliente === "string" && e.cliente ? { cliente: e.cliente.slice(0, 64) } : {}),
    // Le esche mirate (13/12/2026) dicono quale vulnerabilità cercava la richiesta.
    cosa: typeof e.segno === "string" && e.segno ? `esca ${e.esca}: ${e.segno.replace(/[^\x20-\x7e]/g, "").slice(0, 120)}` : `esca ${e.esca}`,
  };
}

/**
 * Dalla stessa riga, ciò che serve al registro delle password: il nome del file in cui OpenCanary ha lasciato la
 * password in attesa di essere cifrata (`attesa`, 32 cifre esadecimali) e quanto è lunga. `null` se la riga non ne porta.
 */
export function attesaDaEvento(riga: string): { attesa: string; lunga: number | null } | null {
  try {
    const e = JSON.parse(riga) as { attesa?: unknown; password?: { lunga?: unknown } };
    if (typeof e.attesa !== "string" || !/^[0-9a-f]{32}$/.test(e.attesa)) return null;
    return { attesa: e.attesa, lunga: typeof e.password?.lunga === "number" ? e.password.lunga : null };
  } catch {
    return null;
  }
}

// ── Aggregazione e soglie ────────────────────────────────────────────────────

export interface Aggregato {
  fonte: Fonte;
  indirizzo: string | null;
  quanti: number;
  primo: string;
  ultimo: string;
  /** I nomi provati, al più cinque. */
  utenti: string[];
  porte: number[];
  /** Dove ha provato: «questa appliance» o «sonda X · indirizzo esca» (13/12/2026); al più quattro. */
  dove: string[];
}

/** Una riga per strada e indirizzo, la più recente in cima. */
export function aggrega(tentativi: readonly Tentativo[]): Aggregato[] {
  const mappa = new Map<string, Aggregato>();
  for (const t of tentativi) {
    const k = `${t.fonte}|${t.indirizzo ?? ""}`;
    let a = mappa.get(k);
    if (!a) {
      a = { fonte: t.fonte, indirizzo: t.indirizzo, quanti: 0, primo: t.il, ultimo: t.il, utenti: [], porte: [], dove: [] };
      mappa.set(k, a);
    }
    a.quanti += 1;
    if (t.il < a.primo) a.primo = t.il;
    if (t.il > a.ultimo) a.ultimo = t.il;
    if (t.utente && !a.utenti.includes(t.utente) && a.utenti.length < 5) a.utenti.push(t.utente);
    if (t.porta !== undefined && !a.porte.includes(t.porta)) a.porte.push(t.porta);
    const dove = t.dove ? t.dove.replace(/^sonda /, "") : "questa appliance";
    if (!a.dove.includes(dove) && a.dove.length < 4) a.dove.push(dove);
  }
  return [...mappa.values()].sort((a, b) => b.ultimo.localeCompare(a.ultimo));
}

/** I valori di serie, per chi non ha le soglie sotto mano (dal 09/12/2026 si regolano dalla pagina: `soglie.ts`). */
export const FINESTRA_MS = SOGLIE_DI_SERIE.finestraMin * 60_000;
/** Dopo un avviso, per quanto non se ne manda un altro per la stessa strada e lo stesso indirizzo. */
export const SILENZIO_MS = 60 * 60_000;

export interface Avviso {
  chiave: string;
  aggregato: Aggregato;
  testo: string;
}

const misura = (a: Aggregato): number => (a.fonte === "filtro" ? a.porte.length : a.quanti);

/** Una riga per strada e indirizzo con i soli tentativi della finestra che finisce `adesso`. */
export function nellaFinestra(tentativi: readonly Tentativo[], adesso: Date, finestraMin: number): Aggregato[] {
  const da = new Date(adesso.getTime() - finestraMin * 60_000).toISOString();
  const fino = adesso.toISOString();
  return aggrega(tentativi.filter((t) => t.il >= da && t.il <= fino));
}

/**
 * Chi ha superato la soglia nella finestra che finisce `adesso`, tolti quelli già avvisati di recente e gli
 * indirizzi nostri (la macchina stessa: lo Scanner-Edge prova le credenziali anche su di lei).
 */
export function daAvvisare(tentativi: readonly Tentativo[], adesso: Date, avvisati: Readonly<Record<string, string>>, nostri: ReadonlySet<string>, soglie: Soglie = SOGLIE_DI_SERIE): Avviso[] {
  const avvisi: Avviso[] = [];
  const min = soglie.finestraMin === 1 ? "un minuto" : `${soglie.finestraMin} minuti`;
  for (const a of nellaFinestra(tentativi, adesso, soglie.finestraMin)) {
    if (a.indirizzo && nostri.has(a.indirizzo)) continue;
    if (misura(a) < sogliaDi(soglie.avviso, a.fonte)) continue;
    const chiave = `${a.fonte}|${a.indirizzo ?? ""}`;
    const ultimo = avvisati[chiave];
    if (ultimo && adesso.getTime() - new Date(ultimo).getTime() < SILENZIO_MS) continue;
    const da_dove = a.indirizzo ?? "indirizzo non noto";
    const testo =
      a.fonte === "filtro"
        ? `${da_dove} ha provato ${a.porte.length} porte chiuse dal filtro in ${min} (${a.porte.slice(0, 8).join(", ")}).`
        : a.fonte === "esca"
          ? `${da_dove} ha toccato ${a.quanti} volte le esche in ${min} (porte ${a.porte.slice(0, 8).join(", ")})${a.utenti.length ? `, provando i nomi: ${a.utenti.join(", ")}` : ""}.`
          : `${a.quanti} tentativi falliti su ${NOME_FONTE[a.fonte]} da ${da_dove} in ${min}${a.utenti.length ? ` (nomi provati: ${a.utenti.join(", ")})` : ""}.`;
    avvisi.push({ chiave, aggregato: a, testo });
  }
  return avvisi;
}

export interface Picco {
  /** Il numero più alto raggiunto dentro una finestra (per il filtro: porte diverse). */
  quanti: number;
  /** Quando quella finestra si è chiusa. */
  quando: string;
}

/**
 * Per ogni strada e indirizzo, il momento peggiore: quanti tentativi nella finestra più piena del periodo letto.
 * Riccardo, 09/12/2026: un indirizzo con migliaia di contatti di due giorni prima risultava «sotto soglia», perché lo
 * stato guardava solo gli ultimi dieci minuti. Con il picco la pagina dice anche chi la soglia l'HA superata.
 */
export function picchi(tentativi: readonly Tentativo[], finestraMin: number): Map<string, Picco> {
  const perChiave = new Map<string, Tentativo[]>();
  for (const t of tentativi) {
    const k = `${t.fonte}|${t.indirizzo ?? ""}`;
    const lista = perChiave.get(k);
    if (lista) lista.push(t);
    else perChiave.set(k, [t]);
  }
  const ms = finestraMin * 60_000;
  const esito = new Map<string, Picco>();
  for (const [k, lista] of perChiave) {
    lista.sort((a, b) => a.il.localeCompare(b.il));
    const tempi = lista.map((t) => new Date(t.il).getTime());
    const filtro = lista[0].fonte === "filtro";
    let i = 0;
    let meglio: Picco = { quanti: 0, quando: lista[0].il };
    for (let j = 0; j < lista.length; j += 1) {
      while (tempi[j] - tempi[i] > ms) i += 1;
      const q = filtro ? new Set(lista.slice(i, j + 1).map((t) => t.porta)).size : j - i + 1;
      if (q > meglio.quanti) meglio = { quanti: q, quando: lista[j].il };
    }
    esito.set(k, meglio);
  }
  return esito;
}

// ── File ─────────────────────────────────────────────────────────────────────

const dirAudit = (): string => unisci(resolveDataDir(), "audit");

/** Non lancia: un disco pieno non deve far fallire un login o un giro. Si vede nel journal. */
export function scriviTentativi(tentativi: readonly Tentativo[]): void {
  if (tentativi.length === 0) return;
  try {
    const dir = dirAudit();
    fs.mkdirSync(dir, { recursive: true });
    const perGiorno = new Map<string, string[]>();
    for (const t of tentativi) perGiorno.set(t.il.slice(0, 10), [...(perGiorno.get(t.il.slice(0, 10)) ?? []), JSON.stringify(t)]);
    for (const [giorno, righe] of perGiorno) fs.appendFileSync(unisci(dir, `tentativi-${giorno}.jsonl`), `${righe.join("\n")}\n`);
  } catch (e) {
    console.error("[tentativi] registro non scritto:", e);
  }
}

/** I tentativi degli ultimi `giorni`, dal più vecchio; al più `tetto` righe (le più recenti). */
export function leggiTentativi(giorni: number, adesso = new Date(), tetto = 20000): Tentativo[] {
  const dir = dirAudit();
  const soglia = new Date(adesso.getTime() - giorni * 86_400_000).toISOString().slice(0, 10);
  let file: string[];
  try {
    file = fs.readdirSync(dir).filter((f) => /^tentativi-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && f.slice(10, 20) >= soglia).sort();
  } catch {
    return [];
  }
  const righe: Tentativo[] = [];
  for (const f of file) {
    for (const r of fs.readFileSync(unisci(dir, f), "utf8").split("\n")) {
      if (!r) continue;
      try {
        const t = JSON.parse(r) as Tentativo;
        if (typeof t.il === "string" && (t.fonte === "pagina" || t.fonte === "ssh" || t.fonte === "filtro" || t.fonte === "esca" || t.fonte === "archivio")) righe.push(t);
      } catch {
        // una riga rotta non ferma la lettura delle altre
      }
    }
  }
  return righe.slice(-tetto);
}

/** Toglie i file più vecchi di `GIORNI_TENTATIVI`. */
export function pulisciTentativi(adesso = new Date()): void {
  try {
    const soglia = new Date(adesso.getTime() - GIORNI_TENTATIVI * 86_400_000).toISOString().slice(0, 10);
    for (const f of fs.readdirSync(dirAudit())) {
      const m = /^tentativi-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(f);
      if (m && m[1] < soglia) fs.rmSync(unisci(dirAudit(), f), { force: true });
    }
  } catch {
    // la cartella può non esserci ancora
  }
}

/** Contatti con le esche nelle ultime 24 ore, per porta finta: quanti e da quanti indirizzi (scheda «Esche»). */
export function contattiEsche(adesso = new Date()): Record<number, { quanti: number; indirizzi: number }> {
  const da = new Date(adesso.getTime() - 86_400_000).toISOString();
  const perPorta = new Map<number, { quanti: number; indirizzi: Set<string> }>();
  for (const t of leggiTentativi(2, adesso)) {
    if (t.fonte !== "esca" || t.dove || t.il < da || t.porta === undefined) continue; // le sonde (con `dove`) hanno il loro conto
    const v = perPorta.get(t.porta) ?? { quanti: 0, indirizzi: new Set<string>() };
    v.quanti += 1;
    v.indirizzi.add(t.indirizzo ?? "?");
    perPorta.set(t.porta, v);
  }
  return Object.fromEntries([...perPorta].map(([porta, v]) => [porta, { quanti: v.quanti, indirizzi: v.indirizzi.size }]));
}
