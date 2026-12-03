/**
 * La copia cifrata dell'archivio degli utenti (ADR 0043, decisioni del 26/11/2026: copia automatica verso una chiave
 * pubblica di recupero, la privata la tiene solo il cliente; più «Scarica una copia» a mano).
 *
 * - **Chiave di recupero**: una coppia age X25519. La pubblica sta accanto all'archivio (`recupero.pub`); la privata
 *   si mostra UNA volta, quando nasce, e non sta mai sul disco. Sulla macchina non c'è niente che apra le copie.
 * - **Copia automatica**: a ogni salvataggio e a ogni apertura, un file `utenti-<quando>.copia.age` nella cartella
 *   delle copie, cifrato verso la pubblica. Dentro c'è tutto ciò che serve a ripartire su un'altra macchina: le
 *   cassette, le serrature, le buste e le chiavi pubbliche (dal 30/11/2026, formato 2). Ripristinata la copia, ognuno
 *   riapre con la sua password; senza la chiave privata di recupero la copia non si apre.
 * - **Scarica una copia**: un file `.kdbx` standard, cifrato con una frase scelta in quel momento, che KeePassXC apre.
 *
 * `age-encryption` si carica solo quando serve (`await import`), come in `vault/archivio.ts`.
 */
import fs from "node:fs";
import * as kdbxweb from "kdbxweb";
import { resolveDataDir } from "../data-dir";
import { elencaCartella, unisci } from "../percorsi";
import { collegaArgon2 } from "../vault/keepass";
import { cartellaCassette, fileCassetta, fileIn } from "./cassette";
import { cartellaArchivio, scriviRegistroArchivio } from "./deposito";

const NOME = "utenti";
export const COPIE_TENUTE = 30;
export const FRASE_MINIMA = 14;

async function age(): Promise<typeof import("age-encryption")> {
  return import("age-encryption");
}

/** Dove stanno le copie: fuori dalla cartella dell'archivio; `DA_ARCHIVIO_COPIE_DIR` le porta su un altro disco o in rete. */
export function cartellaCopie(): string {
  return process.env.DA_ARCHIVIO_COPIE_DIR?.trim() || unisci(resolveDataDir(), "archivio-utenti-copie");
}
const filePubblica = (): string => unisci(cartellaArchivio(), "recupero.pub");

export async function nuovaChiaveRecupero(): Promise<{ privata: string; pubblica: string }> {
  const { generateIdentity, identityToRecipient } = await age();
  const privata = await generateIdentity();
  return { privata, pubblica: await identityToRecipient(privata) };
}

export function scriviChiavePubblicaRecupero(pubblica: string): void {
  if (!/^age1[02-9ac-hj-np-z]{58}$/.test(pubblica)) throw new Error("Chiave pubblica di recupero non valida");
  fs.mkdirSync(cartellaArchivio(), { recursive: true, mode: 0o700 });
  const tmp = `${filePubblica()}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${pubblica}\n`, { mode: 0o600 });
  fs.renameSync(tmp, filePubblica());
}

export function chiavePubblicaRecupero(): string | null {
  try {
    const p = fs.readFileSync(filePubblica(), "utf8").trim();
    return /^age1[02-9ac-hj-np-z]{58}$/.test(p) ? p : null;
  } catch {
    return null;
  }
}

interface Involto {
  /** 1 = prima delle cassette (un solo archivio e la sua chiave); 2 = cassette, buste e chiavi pubbliche. */
  formato: 1 | 2;
  il: string;
  /** I file dell'archivio, in base64, col percorso relativo alla cartella dell'archivio (`cassette/c-….kdbx`). */
  file: Record<string, string>;
  /** Solo formato 1: la chiave dell'archivio di allora. */
  chiave?: string;
}
/** I file che una copia porta: tutto ciò che serve a riaprire, niente lucchetti, provvisori o segni. */
const FILE_RADICE = [`${NOME}.kdbx`, "serrature.json", "amministratore.json", "cassette.json", "buste.json", "chiavi-pubbliche.json", "recupero.pub", "secondo-fattore.json"] as const;
function fileDaCopiare(): string[] {
  const fuori: string[] = FILE_RADICE.filter((f) => fs.existsSync(unisci(cartellaArchivio(), f)));
  for (const f of fileIn(cartellaCassette())) if (/^(p-\d{1,9}|c-[0-9a-f]{12})\.kdbx$/.test(f)) fuori.push(`cassette/${f}`);
  return fuori;
}
const NOME_VALIDO = /^(utenti\.kdbx|serrature\.json|amministratore\.json|cassette\.json|buste\.json|chiavi-pubbliche\.json|recupero\.pub|secondo-fattore\.json|cassette\/(p-\d{1,9}|c-[0-9a-f]{12})\.kdbx)$/;

function nomiCopie(): string[] {
  try {
    return elencaCartella(cartellaCopie()).filter((f) => /^utenti-\d{8}-\d{6}\.copia\.age$/.test(f)).sort();
  } catch {
    return [];
  }
}

/**
 * Fa una copia adesso. Senza chiave pubblica di recupero non fa niente e dà `null` (lo dice lo stato). Non lancia:
 * una copia che non riesce non deve far fallire il salvataggio che l'ha chiesta, ma finisce nel journal.
 */
export async function faiCopia(op: { adesso?: Date; chi?: { id: number; nome: string }; indirizzo?: string | null } = {}): Promise<string | null> {
  const pubblica = chiavePubblicaRecupero();
  if (!pubblica) return null;
  const adesso = op.adesso ?? new Date();
  try {
    const file: Record<string, string> = {};
    for (const f of fileDaCopiare()) file[f] = fs.readFileSync(unisci(cartellaArchivio(), ...f.split("/"))).toString("base64");
    if (!file[`${NOME}.kdbx`]) return null;
    const involto: Involto = { formato: 2, il: adesso.toISOString(), file };
    const { Encrypter } = await age();
    const e = new Encrypter();
    e.addRecipient(pubblica);
    const cifrato = await e.encrypt(new TextEncoder().encode(JSON.stringify(involto)));
    fs.mkdirSync(cartellaCopie(), { recursive: true, mode: 0o700 });
    const nome = `utenti-${adesso.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}.copia.age`;
    const tmp = unisci(cartellaCopie(), `.${nome}.tmp-${process.pid}`);
    fs.writeFileSync(tmp, cifrato, { mode: 0o600 });
    fs.renameSync(tmp, unisci(cartellaCopie(), nome));
    const tutte = nomiCopie();
    for (const vecchia of tutte.slice(0, Math.max(0, tutte.length - COPIE_TENUTE))) fs.rmSync(unisci(cartellaCopie(), vecchia), { force: true });
    if (op.chi) scriviRegistroArchivio({ azione: "copia_fatta", utente: op.chi.nome, utenteId: op.chi.id, da: op.indirizzo ?? null, dettaglio: nome }, adesso);
    return nome;
  } catch (e) {
    console.error("[archivio] copia cifrata non riuscita:", e instanceof Error ? e.name : "errore");
    return null;
  }
}

export interface StatoCopie {
  /** C'è una chiave pubblica di recupero: senza, le copie automatiche non si fanno. */
  chiave: boolean;
  quante: number;
  /** Quando è stata fatta l'ultima (dal nome del file), ISO; `null` = mai. */
  ultima: string | null;
}

export function statoCopie(): StatoCopie {
  const tutte = nomiCopie();
  const m = tutte.length ? /^utenti-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(tutte[tutte.length - 1]) : null;
  return { chiave: chiavePubblicaRecupero() !== null, quante: tutte.length, ultima: m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null };
}

/** Apre una copia con la chiave privata di recupero. Lancia se la chiave non è quella o il file non è una copia. */
export async function apriCopia(cifrato: Uint8Array, privata: string): Promise<Involto> {
  const { Decrypter } = await age();
  const d = new Decrypter();
  let testo: string;
  try {
    d.addIdentity(privata.trim());
    testo = new TextDecoder().decode(await d.decrypt(cifrato));
  } catch {
    throw new Error("La chiave di recupero non apre questa copia");
  }
  let involto: Involto;
  try {
    involto = JSON.parse(testo) as Involto;
  } catch {
    throw new Error("Il file non è una copia dell'archivio");
  }
  const forma = involto && typeof involto.file === "object" && involto.file !== null && Boolean(involto.file[`${NOME}.kdbx`]) && Object.keys(involto.file).every((f) => NOME_VALIDO.test(f));
  if (!forma || !((involto.formato === 1 && involto.chiave) || involto.formato === 2)) throw new Error("Il file non è una copia dell'archivio");
  return involto;
}

/**
 * Ripristina una copia in una cartella dati: rimette archivio e serrature com'erano. Non sovrascrive mai un archivio
 * che c'è già. Prima di scrivere prova che la chiave dentro la copia apra davvero l'archivio dentro la copia.
 */
export async function ripristinaCopia(cifrato: Uint8Array, privata: string, destinazione: string = cartellaArchivio()): Promise<{ il: string; file: string[] }> {
  const involto = await apriCopia(cifrato, privata);
  if (fs.existsSync(unisci(destinazione, `${NOME}.kdbx`))) throw new Error("Qui c'è già un archivio: non lo sovrascrivo");
  if (involto.formato === 1 && involto.chiave) {
    // Formato di prima: la chiave dentro la copia deve aprire l'archivio dentro la copia.
    collegaArgon2();
    const chiave = Buffer.from(involto.chiave, "base64");
    const dati = Buffer.from(involto.file[`${NOME}.kdbx`], "base64");
    await kdbxweb.Kdbx.load(dati.buffer.slice(dati.byteOffset, dati.byteOffset + dati.byteLength) as ArrayBuffer, new kdbxweb.Credentials(null, chiave.buffer.slice(chiave.byteOffset, chiave.byteOffset + chiave.byteLength) as ArrayBuffer));
    chiave.fill(0);
  }
  fs.mkdirSync(destinazione, { recursive: true, mode: 0o700 });
  const scritti: string[] = [];
  for (const [f, v] of Object.entries(involto.file)) {
    const pezzi = f.split("/");
    if (pezzi.length > 1) fs.mkdirSync(unisci(destinazione, ...pezzi.slice(0, -1)), { recursive: true, mode: 0o700 });
    fs.writeFileSync(unisci(destinazione, ...pezzi), Buffer.from(v, "base64"), { mode: 0o600 });
    scritti.push(f);
  }
  return { il: involto.il, file: scritti.sort() };
}

/** Perché una frase per la copia a mano non va bene; `null` = va bene. */
export function difettoFrase(frase: string): string | null {
  if (frase.length < FRASE_MINIMA) return `La frase deve avere almeno ${FRASE_MINIMA} caratteri`;
  if (frase !== frase.trim()) return "La frase non può cominciare o finire con uno spazio";
  if (new Set(frase).size < 6) return "La frase è troppo ripetitiva";
  return null;
}

/**
 * «Scarica una copia»: lo stesso archivio, ma cifrato con una frase al posto della chiave interna. È un file KDBX 4
 * standard: lo apre KeePassXC con la sola frase, senza DA-IPAM.
 */
export async function copiaConFrase(cassette: ReadonlyArray<{ id: string; nome: string; chiave: Uint8Array }>, frase: string): Promise<Uint8Array> {
  const difetto = difettoFrase(frase);
  if (difetto) throw new Error(difetto);
  collegaArgon2();
  const ab = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  const fuori = kdbxweb.Kdbx.create(new kdbxweb.Credentials(kdbxweb.ProtectedValue.fromString(frase)), "Archivio");
  fuori.setVersion(4);
  fuori.setKdf(kdbxweb.Consts.KdfId.Argon2id);
  // Un gruppo per cassetta, coi gruppi e le voci di dentro (e il loro storico): il file lo apre KeePassXC con la sola frase.
  for (const c of cassette) {
    const { cartella, nome } = fileCassetta(c.id);
    const dentro = await kdbxweb.Kdbx.load(ab(new Uint8Array(fs.readFileSync(unisci(cartella, `${nome}.kdbx`)))), new kdbxweb.Credentials(null, ab(c.chiave)));
    const g = fuori.createGroup(fuori.getDefaultGroup(), c.nome);
    const copiaGruppo = (da: kdbxweb.KdbxGroup, a: kdbxweb.KdbxGroup): void => {
      for (const e of da.entries) fuori.importEntry(e, a, dentro);
      for (const figlio of da.groups) copiaGruppo(figlio, fuori.createGroup(a, figlio.name ?? "gruppo"));
    };
    copiaGruppo(dentro.getDefaultGroup(), g);
  }
  return new Uint8Array(await fuori.save());
}
