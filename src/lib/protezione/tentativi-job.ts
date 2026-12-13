/**
 * Il giro che raccoglie i tentativi e manda gli avvisi (Protezione, tappa 3). Ogni due minuti: legge le righe
 * nuove di sshd dal journal, gli indirizzi nuovi scartati dal filtro (solo a filtro acceso), poi guarda chi ha
 * superato la soglia negli ultimi dieci minuti e avvisa con le notifiche già configurate (email, webhook).
 * I login falliti della pagina li scrive `registraAccesso` nel momento in cui succedono.
 *
 * Lo stato (fin dove si è letto, chi è già stato avvisato) sta in un file, così un riavvio non rimanda gli avvisi
 * né rilegge una settimana di journal. Sola lettura sul sistema: `journalctl` e `nft list`.
 */
import { nostriDalleSchede, type IndirizziNostri } from "./nostri";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { resolveDataDir } from "../data-dir";
import { elencaCartella, unisci } from "../percorsi";
import { dispatchNotification } from "../notifications/notifier";
import type { NotifiableEvent } from "../notifications/policy";
import { blocca, bloccati, politicaInVigore, statoFiltro, vistiFuori } from "./esecutore";
import { motivoNonBloccabile } from "./blocco";
import { daBloccare, indirizziEntrati, leggiStatoBloccoAuto, scriviStatoBloccoAuto, secondiDaChiedere, type StatoBloccoAuto } from "./blocco-auto";
import { maiBloccati } from "./mai-bloccati";
import { conPasswordCifrata, pulisciCredenziali, scriviCredenziali, type CredenzialeEsca } from "./password-esche";
import { scriviRegistroProtezione } from "./registro-protezione";
import type { Soglie } from "./soglie";
import { leggiSoglie } from "./soglie-impostazioni";
import { attesaDaEvento, daAvvisare, leggiTentativi, pulisciTentativi, scriviTentativi, tentativoDaEvento, tentativoDaRigaSsh, type Aggregato, type Avviso, type Tentativo } from "./tentativi";

export const OGNI_MS = 2 * 60_000;
const PRIMO_MS = 90_000;

interface StatoGiro {
  /** Fin dove si è letto il journal di sshd (ISO). */
  sshFino: string | null;
  /** Coppie indirizzo|porta del filtro già registrate. */
  filtroVisti: string[];
  /** Fin dove si è letto ogni file degli eventi delle esche: nome del file → byte. */
  escheLetti: Record<string, number>;
  avvisati: Record<string, string>;
}

const fileStato = (): string => unisci(resolveDataDir(), "audit", "tentativi-stato.json");

function leggiStato(): StatoGiro {
  try {
    const s = JSON.parse(fs.readFileSync(fileStato(), "utf8")) as Partial<StatoGiro>;
    return { sshFino: typeof s.sshFino === "string" ? s.sshFino : null, filtroVisti: Array.isArray(s.filtroVisti) ? s.filtroVisti.filter((x) => typeof x === "string") : [], avvisati: s.avvisati && typeof s.avvisati === "object" ? s.avvisati : {}, escheLetti: s.escheLetti && typeof s.escheLetti === "object" ? s.escheLetti : {} };
  } catch {
    return { sshFino: null, filtroVisti: [], avvisati: {}, escheLetti: {} };
  }
}

function scriviStato(s: StatoGiro): void {
  try {
    fs.mkdirSync(unisci(resolveDataDir(), "audit"), { recursive: true });
    fs.writeFileSync(fileStato(), JSON.stringify(s));
  } catch (e) {
    console.error("[tentativi] stato del giro non scritto:", e);
  }
}

function esegui(comando: string, argomenti: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(comando, argomenti, { timeout: 15000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : stdout));
  });
}

/** Dove systemd tiene lo stato del servizio delle esche (`StateDirectory`, con utenza effimera sta sotto `private`). */
export const DIR_EVENTI_ESCHE = "/var/lib/private/da-ipam-esche";
/** Lo stesso per OpenCanary come motore delle esche (08/12/2026): il gestore nostro ci scrive righe della stessa forma. */
export const DIR_EVENTI_OPENCANARY = "/var/lib/private/da-ipam-opencanary";
/** Prefisso delle sue chiavi in `escheLetti`: i nomi dei file sono uguali a quelli del servizio nostro. */
export const PREFISSO_OPENCANARY = "opencanary/";

/**
 * Le righe nuove di ogni file `eventi-*.jsonl`, e aggiorna `letti` (nome → byte). Al più 2000 righe per giro: un
 * visitatore che martella le esche non riempie la memoria; il resto si legge al giro dopo.
 */
export function leggiEventiEsche(letti: Record<string, number>, dir = DIR_EVENTI_ESCHE, prefisso = ""): Map<string, string[]> {
  const esito = new Map<string, string[]>();
  let file: string[];
  try {
    file = elencaCartella(dir).filter((f) => /^eventi-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort();
  } catch {
    return esito;
  }
  let tetto = 2000;
  for (const f of file) {
    if (tetto <= 0) break;
    const percorso = unisci(dir, f);
    try {
      const lungo = fs.statSync(percorso).size;
      const da = Math.min(letti[prefisso + f] ?? 0, lungo);
      if (lungo === da) continue;
      const fd = fs.openSync(percorso, "r");
      const blocco = Buffer.alloc(Math.min(lungo - da, 2 * 1024 * 1024));
      fs.readSync(fd, blocco, 0, blocco.length, da);
      fs.closeSync(fd);
      // Solo righe intere: l'ultima può essere a metà scrittura.
      const fine = blocco.lastIndexOf(10);
      if (fine < 0) continue;
      const righe = blocco.subarray(0, fine).toString("utf8").split("\n").filter(Boolean).slice(0, tetto);
      tetto -= righe.length;
      esito.set(prefisso + f, righe);
      letti[prefisso + f] = da + fine + 1;
    } catch (e) {
      console.error("[tentativi] eventi delle esche non letti:", e instanceof Error ? e.message : e);
    }
  }
  // Si dimenticano solo i file spariti di QUESTA cartella: le chiavi dell'altra hanno il loro prefisso.
  for (const k of Object.keys(letti)) {
    const mia = prefisso ? k.startsWith(prefisso) : !k.includes("/");
    if (mia && !file.includes(k.slice(prefisso.length))) delete letti[k];
  }
  return esito;
}

/** Gli indirizzi di questa macchina e dei suoi container (`nostri.ts`): i tentativi che partono da lì (lo Scanner-Edge) non sono intrusi. */
export function indirizziNostri(): IndirizziNostri {
  return nostriDalleSchede(os.networkInterfaces());
}

export interface EsitoGiroTentativi {
  nuovi: number;
  avvisi: number;
  bloccati: number;
}

/** Dove OpenCanary lascia le password in attesa di essere cifrate (`daipam_opencanary.Gestore`): un file per evento. */
const dirAttesa = (dir: string): string => unisci(dir, "attesa");

/**
 * La password lasciata in attesa da OpenCanary: la legge e CANCELLA il file, sempre (anche se non si conserva).
 * `null` se il file non c'è più.
 */
export function prendiPasswordInAttesa(nome: string, dir = DIR_EVENTI_OPENCANARY): string | null {
  if (!/^[0-9a-f]{32}$/.test(nome)) return null;
  const percorso = unisci(dirAttesa(dir), nome);
  try {
    const testo = fs.readFileSync(percorso, "utf8");
    return testo.slice(0, 256) || null;
  } catch {
    return null;
  } finally {
    fs.rmSync(percorso, { force: true });
  }
}

/** Toglie le password in attesa da più di un'ora: righe che il giro non ha letto (tetto per giro, conservazione spenta). */
export function pulisciAttesa(adesso = new Date(), dir = DIR_EVENTI_OPENCANARY): void {
  try {
    for (const f of elencaCartella(dirAttesa(dir)).slice(0, 20000)) {
      const p = unisci(dirAttesa(dir), f);
      if (adesso.getTime() - fs.statSync(p).mtimeMs > 3_600_000) fs.rmSync(p, { force: true });
    }
  } catch {
    // la cartella nasce al primo evento con una password
  }
}

/**
 * Il blocco automatico e l'elenco di chi resta bloccato. Prima rimette in nftables chi è nell'elenco e non c'è più
 * (riavvio, scadenza dei 7 giorni), poi blocca chi ha superato la soglia. Solo dove l'esecutore può lavorare.
 */
async function giroBlocco(soglie: Soglie, tentativi: readonly Tentativo[], adesso: Date): Promise<Array<{ indirizzo: string; motivo: string }>> {
  const stato: StatoBloccoAuto = leggiStatoBloccoAuto();
  if (!soglie.bloccoAuto && stato.bloccati.length === 0) return [];
  const filtro = await statoFiltro();
  if (!filtro.disponibile) return [];
  const ora = await bloccati();
  const restano = new Map(ora.map((b) => [b.indirizzo, b.restano]));
  const tenuti = [];
  for (const b of stato.bloccati) {
    const secondi = secondiDaChiedere(b, adesso);
    if (secondi === 0) continue;
    tenuti.push(b);
    const r = restano.get(b.indirizzo);
    // Manca (riavvio) o sta per scadere mentre deve restare: si rimette.
    if (r === undefined || (r !== null && r < 2 * 86400 && secondi > r + 3600)) await blocca(b.indirizzo, secondi);
  }
  const nuovi: Array<{ indirizzo: string; motivo: string }> = [];
  if (soglie.bloccoAuto) {
    const contesto = { sempre: politicaInVigore().sempre, mai: maiBloccati(), nostri: indirizziNostri(), chiamante: null };
    const entrati = indirizziEntrati(undefined, adesso);
    const gia = new Set([...ora.map((b) => b.indirizzo), ...tenuti.map((b) => b.indirizzo)]);
    const candidati = daBloccare(tentativi, adesso, soglie, stato, gia, (ip) => motivoNonBloccabile(ip, contesto) ?? (entrati.has(ip) ? "Da qui qualcuno è entrato in DA-IPAM negli ultimi 30 giorni." : null));
    for (const c of candidati) {
      const fino = soglie.bloccoDurata === 0 ? null : new Date(adesso.getTime() + soglie.bloccoDurata * 1000).toISOString();
      const voce = { indirizzo: c.indirizzo, dal: adesso.toISOString(), motivo: c.motivo, fino };
      const esito = await blocca(c.indirizzo, secondiDaChiedere(voce, adesso));
      try {
        scriviRegistroProtezione({ azione: "blocca", utente: "blocco automatico", da: null, esito: esito.ok ? "riuscita" : "fallita", dettaglio: `${c.indirizzo}: ${c.motivo}. ${esito.messaggio}` });
      } catch (e) {
        console.error("[tentativi] blocco automatico non registrato:", e);
      }
      // Lo script può rifiutare (il gateway): allora non entra nell'elenco, e si riprova solo se continua.
      if (esito.ok) {
        tenuti.push(voce);
        nuovi.push(c);
      }
    }
  }
  if (nuovi.length > 0 || tenuti.length !== stato.bloccati.length) scriviStatoBloccoAuto({ bloccati: tenuti, sbloccati: stato.sbloccati });
  return nuovi;
}

export async function giroTentativi(adesso = new Date()): Promise<EsitoGiroTentativi> {
  const stato = leggiStato();
  const nuovi: Tentativo[] = [];

  // SSH: dal punto in cui si era arrivati; la prima volta solo l'ultima ora, non la storia intera.
  const da = stato.sshFino ?? new Date(adesso.getTime() - 3_600_000).toISOString();
  const journal = await esegui("journalctl", ["-u", "ssh", "-u", "sshd", "--since", `@${Math.floor(new Date(da).getTime() / 1000)}`, "--no-pager", "-o", "short-iso"]);
  if (journal !== null) {
    for (const riga of journal.split("\n")) {
      const t = tentativoDaRigaSsh(riga);
      if (t && t.il > da) nuovi.push(t);
    }
    stato.sshFino = nuovi.filter((t) => t.fonte === "ssh").reduce((m, t) => (t.il > m ? t.il : m), da);
  }

  // Filtro: solo quando chiude davvero; in osservazione chi compare «resterebbe fuori», non ha tentato niente.
  const filtro = await statoFiltro();
  if (filtro.disponibile && filtro.tabella === "acceso" && !filtro.provaInCorso) {
    const visti = await vistiFuori();
    const gia = new Set(stato.filtroVisti);
    for (const v of visti) {
      const k = `${v.indirizzo}|${v.porta}`;
      if (!gia.has(k)) nuovi.push({ il: adesso.toISOString(), fonte: "filtro", indirizzo: v.indirizzo, porta: v.porta, cosa: "scartato" });
    }
    // Si ricordano solo quelli ancora nel set: quando scadono là (7 giorni) un ritorno conta di nuovo.
    stato.filtroVisti = visti.map((v) => `${v.indirizzo}|${v.porta}`);
  } else if (filtro.tabella !== "acceso") {
    stato.filtroVisti = [];
  }

  // Esche: le righe nuove dei file scritti dal servizio (cartella di systemd, leggibile solo da root).
  const soglie = leggiSoglie();
  const nostri = indirizziNostri();
  for (const righe of leggiEventiEsche(stato.escheLetti).values()) {
    for (const r of righe) {
      const t = tentativoDaEvento(r);
      // I contatti che partono da questa macchina (lo Scanner-Edge che scansiona se stesso) non sono tentativi.
      if (t && !(t.indirizzo && nostri.has(t.indirizzo))) nuovi.push(t);
    }
  }
  // OpenCanary: le stesse righe, più la password in attesa di essere cifrata (se Riccardo l'ha accesa, 09/12/2026).
  const credenziali: CredenzialeEsca[] = [];
  for (const righe of leggiEventiEsche(stato.escheLetti, DIR_EVENTI_OPENCANARY, PREFISSO_OPENCANARY).values()) {
    for (const r of righe) {
      const t = tentativoDaEvento(r);
      const attesa = attesaDaEvento(r);
      // Il file in attesa si legge e si cancella SEMPRE: una password in chiaro non resta sul disco.
      const password = attesa ? prendiPasswordInAttesa(attesa.attesa) : null;
      if (!t || (t.indirizzo && nostri.has(t.indirizzo))) continue;
      nuovi.push(t);
      if (soglie.password && (t.utente || password)) {
        credenziali.push(conPasswordCifrata({ il: t.il, indirizzo: t.indirizzo, esca: t.cosa.replace(/^esca /, ""), ...(t.porta !== undefined ? { porta: t.porta } : {}), ...(t.utente ? { utente: t.utente } : {}), ...(t.cliente ? { cliente: t.cliente } : {}), lunga: attesa?.lunga ?? null }, password));
      }
    }
  }
  scriviCredenziali(credenziali);
  pulisciAttesa(adesso);
  pulisciCredenziali(soglie.passwordGiorni, adesso);

  scriviTentativi(nuovi);

  const recenti = leggiTentativi(2, adesso);
  const avvisi = daAvvisare(recenti, adesso, stato.avvisati, nostri, soglie);
  let mandati = 0;
  for (const a of avvisi) {
    if (soglie.avvisi && (await manda(a, adesso))) mandati += 1;
    // Anche se le notifiche sono spente si segna: quando le accendono non parte la coda dell'ultima ora.
    stato.avvisati[a.chiave] = adesso.toISOString();
  }
  for (const [k, v] of Object.entries(stato.avvisati)) if (adesso.getTime() - new Date(v).getTime() > 7 * 86_400_000) delete stato.avvisati[k];

  // Blocco automatico (spento di serie). Un guasto qui non deve fermare la raccolta.
  let bloccatiOra: Array<{ indirizzo: string; motivo: string }> = [];
  try {
    bloccatiOra = await giroBlocco(soglie, recenti, adesso);
  } catch (e) {
    console.error("[tentativi] blocco automatico fallito:", e instanceof Error ? e.message : e);
  }
  for (const b of bloccatiOra) {
    const aggregato: Aggregato = { fonte: "esca", indirizzo: b.indirizzo, quanti: 1, primo: adesso.toISOString(), ultimo: adesso.toISOString(), utenti: [], porte: [], dove: [] };
    if (soglie.avvisi) await manda({ chiave: `blocco|${b.indirizzo}`, aggregato, testo: `${b.indirizzo} è stato bloccato da solo: ${b.motivo}. Resta bloccato ${soglie.bloccoDurata === 0 ? "finché non lo sblocchi" : "fino alla scadenza"} (Honeypot › Chi ha provato a entrare).` }, adesso);
  }
  scriviStato(stato);
  pulisciTentativi(adesso);
  return { nuovi: nuovi.length, avvisi: mandati, bloccati: bloccatiOra.length };
}

async function manda(a: Avviso, adesso: Date): Promise<boolean> {
  const nome = os.hostname();
  const evento: NotifiableEvent = {
    id: 0,
    category: `protezione_${a.aggregato.fonte}`,
    diagnostic: 0,
    rule_level: 10,
    rule_description: a.testo,
    agent_name: nome,
    event_id: null,
    target_user: a.aggregato.utenti[0] ?? null,
    source_ip: a.aggregato.indirizzo,
    occurrence_count: a.aggregato.quanti,
    first_seen_at: a.aggregato.primo,
    last_seen_at: a.aggregato.ultimo,
  };
  try {
    const esiti = await dispatchNotification({
      kind: "immediate",
      tenant: nome,
      events: [evento],
      message: { subject: `[${nome}] DA-IPAM: tentativi di accesso`, text: `${a.testo}\n\nMacchina: ${nome}\nQuando: ${adesso.toISOString()}\nDettaglio: DA-IPAM › Sicurezza › Protezione › Tentativi.` },
    });
    return esiti.some((e) => e.ok);
  } catch (e) {
    console.error("[tentativi] avviso non mandato:", e instanceof Error ? e.message : e);
    return false;
  }
}

const CHIAVE = Symbol.for("da-ipam.protezione.tentativi-job");

/** Avvia il giro periodico (una volta sola per processo). Solo su Linux: altrove non c'è niente da leggere. */
export function avviaGiroTentativi(): void {
  const g = globalThis as unknown as Record<symbol, boolean | undefined>;
  if (g[CHIAVE] || os.platform() !== "linux") return;
  g[CHIAVE] = true;
  let inCorso = false;
  const tic = () => {
    if (inCorso) return;
    inCorso = true;
    giroTentativi()
      .catch((e: unknown) => console.error("[tentativi] giro fallito:", e instanceof Error ? e.message : e))
      .finally(() => { inCorso = false; });
  };
  setTimeout(tic, PRIMO_MS).unref?.();
  setInterval(tic, OGNI_MS).unref?.();
}
