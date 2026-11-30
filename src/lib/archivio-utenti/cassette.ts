/**
 * Le cassette dell'archivio degli utenti (Riccardo, 30/11/2026: «gestire le password per utente e condividere quelle
 * che si decide di condividere con uno o più utenti»; piano §14). Una cassetta è un file KDBX con la sua chiave:
 *
 * - **Comune**: il file `utenti.kdbx` di prima, con la sua chiave di prima;
 * - **Personale**: una per persona, `cassette/p-<id>.kdbx`;
 * - **Condivise**: create da chi ha l'accesso, `cassette/c-<casuale>.kdbx`, con i loro membri.
 *
 * Ogni persona ha una coppia di chiavi age (X25519): la pubblica sta in `chiavi-pubbliche.json`, la privata dentro la
 * sua serratura (cifrata con la password principale). La chiave di ogni cassetta è chiusa in una **busta** per ogni
 * membro (`buste.json`): la apre solo la sua privata. Chi non ha la busta non ha la chiave, qualunque cosa faccia la
 * pagina. Il codice dell'amministratore dell'archivio ha anche lui una coppia (id 0) ed è destinatario di ogni cassetta,
 * personali comprese (scelta 1 di Riccardo: può ridare l'accesso, e con questo potrebbe anche leggerle).
 *
 * «Lettura» e «scrittura» le decide il server, l'unico che scrive i file; l'appartenenza la decide la crittografia.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import * as kdbxweb from "kdbxweb";
import { elencaCartella, unisci } from "../percorsi";
import { ArchivioKdbx, creaArchivioKdbx, nuovoKeyfile } from "../vault/kdbx";
import { collegaArgon2 } from "../vault/keepass";
import { cartellaArchivio } from "./deposito";

export const COMUNE = "comune";
export const ID_AMMINISTRATORE = 0;
export type Livello = "lettura" | "scrittura";
export type Genere = "comune" | "personale" | "condivisa";

export interface Cassetta {
  id: string;
  nome: string;
  genere: Genere;
  /** Per la personale: di chi è. */
  proprietario: number | null;
  /** Chi decide i membri (oltre a chi ha il codice dell'amministratore). */
  responsabili: number[];
  creata: string;
}

export interface Busta {
  cassetta: string;
  /** 0 = il codice dell'amministratore dell'archivio. */
  utenteId: number;
  livello: Livello;
  /** La chiave della cassetta cifrata con age verso la chiave pubblica di quella persona, in base64. */
  busta: string;
}

export interface ChiavePubblica {
  utenteId: number;
  utente: string;
  pubblica: string;
}

const fileCassette = (): string => unisci(cartellaArchivio(), "cassette.json");
const fileBuste = (): string => unisci(cartellaArchivio(), "buste.json");
const fileChiavi = (): string => unisci(cartellaArchivio(), "chiavi-pubbliche.json");
export const cartellaCassette = (): string => unisci(cartellaArchivio(), "cassette");
/** I file di una cartella; una cartella che non c'è ancora non ne ha. */
export function fileIn(cartella: string): string[] {
  return fs.existsSync(cartella) ? elencaCartella(cartella) : [];
}
const ID = /^(comune|p-\d{1,9}|c-[0-9a-f]{12})$/;
const PUBBLICA = /^age1[02-9ac-hj-np-z]{58}$/;

const ab = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function age(): Promise<typeof import("age-encryption")> {
  return import("age-encryption");
}

/** Dove sta il file di una cassetta. */
export function fileCassetta(id: string): { cartella: string; nome: string } {
  if (!ID.test(id)) throw new Error("Cassetta non valida");
  return id === COMUNE ? { cartella: cartellaArchivio(), nome: "utenti" } : { cartella: cartellaCassette(), nome: id };
}

// ── Disco ────────────────────────────────────────────────────────────────────

function leggiJson<T>(percorso: string, valido: (x: unknown) => x is T): T[] {
  try {
    const dati = JSON.parse(fs.readFileSync(percorso, "utf8")) as unknown;
    return Array.isArray(dati) ? dati.filter(valido) : [];
  } catch {
    return [];
  }
}

function scriviAtomico(percorso: string, testo: string): void {
  fs.mkdirSync(cartellaArchivio(), { recursive: true, mode: 0o700 });
  const tmp = `${percorso}.tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try {
    fs.writeSync(fd, testo);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, percorso);
}

const eCassetta = (x: unknown): x is Cassetta => typeof x === "object" && x !== null && ID.test(String((x as Cassetta).id)) && typeof (x as Cassetta).nome === "string";
const eBusta = (x: unknown): x is Busta => typeof x === "object" && x !== null && ID.test(String((x as Busta).cassetta)) && Number.isInteger((x as Busta).utenteId) && ((x as Busta).livello === "lettura" || (x as Busta).livello === "scrittura") && typeof (x as Busta).busta === "string";
const eChiave = (x: unknown): x is ChiavePubblica => typeof x === "object" && x !== null && Number.isInteger((x as ChiavePubblica).utenteId) && PUBBLICA.test(String((x as ChiavePubblica).pubblica));

/** Le cassette. Un archivio di prima delle cassette ha solo la Comune: si legge così anche senza `cassette.json`. */
export function leggiCassette(): Cassetta[] {
  const c = leggiJson(fileCassette(), eCassetta);
  if (!c.some((x) => x.id === COMUNE) && fs.existsSync(unisci(cartellaArchivio(), "utenti.kdbx"))) c.unshift({ id: COMUNE, nome: "Comune", genere: "comune", proprietario: null, responsabili: [], creata: "" });
  return c;
}
export function scriviCassette(c: Cassetta[]): void {
  scriviAtomico(fileCassette(), JSON.stringify(c, null, 1));
}
export function leggiBuste(): Busta[] {
  return leggiJson(fileBuste(), eBusta);
}
export function scriviBuste(b: Busta[]): void {
  scriviAtomico(fileBuste(), JSON.stringify(b, null, 1));
}
export function leggiChiaviPubbliche(): ChiavePubblica[] {
  return leggiJson(fileChiavi(), eChiave);
}
export function scriviChiavePubblica(utenteId: number, utente: string, pubblica: string | null): void {
  const altre = leggiChiaviPubbliche().filter((x) => x.utenteId !== utenteId);
  scriviAtomico(fileChiavi(), JSON.stringify(pubblica ? [...altre, { utenteId, utente: utente.slice(0, 64), pubblica }] : altre, null, 1));
}
export function chiavePubblicaDi(utenteId: number): string | null {
  return leggiChiaviPubbliche().find((x) => x.utenteId === utenteId)?.pubblica ?? null;
}

// ── Chiavi e buste ───────────────────────────────────────────────────────────

/** Una coppia di chiavi nuova. La privata non va mai su disco in chiaro: finisce in una serratura. */
export async function nuovaIdentita(): Promise<{ privata: string; pubblica: string }> {
  const { generateIdentity, identityToRecipient } = await age();
  const privata = await generateIdentity();
  return { privata, pubblica: await identityToRecipient(privata) };
}

export async function incarta(chiave: Uint8Array, pubblica: string): Promise<string> {
  if (!PUBBLICA.test(pubblica)) throw new Error("Chiave pubblica non valida");
  const { Encrypter } = await age();
  const e = new Encrypter();
  e.addRecipient(pubblica);
  return Buffer.from(await e.encrypt(chiave)).toString("base64");
}

/** La chiave nella busta, o `null` se questa privata non la apre. */
export async function apriBusta(busta: string, privata: string): Promise<Uint8Array | null> {
  try {
    const { Decrypter } = await age();
    const d = new Decrypter();
    d.addIdentity(privata);
    return await d.decrypt(Buffer.from(busta, "base64"));
  } catch {
    return null;
  }
}

export function bustaDi(utenteId: number, cassetta: string): Busta | null {
  return leggiBuste().find((b) => b.cassetta === cassetta && b.utenteId === utenteId) ?? null;
}

/** La chiave di una cassetta per chi ha questa privata, col suo livello; `null` se non è membro. */
export async function chiaveDi(utenteId: number, privata: string, cassetta: string): Promise<{ chiave: Uint8Array; livello: Livello } | null> {
  const b = bustaDi(utenteId, cassetta);
  if (!b) return null;
  const chiave = await apriBusta(b.busta, privata);
  return chiave ? { chiave, livello: b.livello } : null;
}

/** Scrive (o riscrive) le buste di una cassetta per queste persone; le altre buste restano. */
export async function mettiBuste(cassetta: string, chiave: Uint8Array, membri: ReadonlyArray<{ utenteId: number; livello: Livello }>): Promise<void> {
  const nuove: Busta[] = [];
  for (const m of membri) {
    const pubblica = chiavePubblicaDi(m.utenteId);
    if (!pubblica) throw new Error(m.utenteId === ID_AMMINISTRATORE ? "Manca la chiave del codice dell'amministratore" : "Questa persona non ha ancora aperto l'archivio una volta: non ha una chiave");
    nuove.push({ cassetta, utenteId: m.utenteId, livello: m.livello, busta: await incarta(chiave, pubblica) });
  }
  const id = new Set(nuove.map((b) => b.utenteId));
  scriviBuste([...leggiBuste().filter((b) => !(b.cassetta === cassetta && id.has(b.utenteId))), ...nuove]);
}

export function togliBuste(filtro: (b: Busta) => boolean): void {
  scriviBuste(leggiBuste().filter((b) => !filtro(b)));
}

// ── Cassette ─────────────────────────────────────────────────────────────────

/** Crea una cassetta vuota con le buste dei membri e del codice dell'amministratore. Dà il suo id. */
export async function creaCassetta(op: { nome: string; genere: Exclude<Genere, "comune">; proprietario?: number; responsabili: number[]; membri: ReadonlyArray<{ utenteId: number; livello: Livello }>; adesso?: Date }): Promise<string> {
  const id = op.genere === "personale" ? `p-${op.proprietario}` : `c-${crypto.randomBytes(6).toString("hex")}`;
  if (leggiCassette().some((c) => c.id === id)) return id;
  const { cartella, nome } = fileCassetta(id);
  // Un file rimasto da un tentativo andato a metà (senza la sua riga in cassette.json) non ha buste: si rifà.
  for (const f of fileIn(cartella)) if (f === `${nome}.kdbx` || f.startsWith(`${nome}.kdbx.`)) fs.rmSync(unisci(cartella, f), { force: true });
  const chiave = await creaArchivioKdbx(cartella, nome, { scriviKeyfile: false });
  try {
    // La busta del codice dell'amministratore c'è se il codice ha già la sua chiave (un archivio di prima delle
    // cassette la riceve al primo uso del codice); altrimenti la aggiunge la prima apertura di un membro.
    const membri = [...op.membri, ...(chiavePubblicaDi(ID_AMMINISTRATORE) ? [{ utenteId: ID_AMMINISTRATORE, livello: "scrittura" as const }] : [])];
    await mettiBuste(id, chiave, membri);
    scriviCassette([...leggiCassette(), { id, nome: op.nome.trim().slice(0, 60) || "Cassetta", genere: op.genere, proprietario: op.proprietario ?? null, responsabili: op.responsabili, creata: (op.adesso ?? new Date()).toISOString() }]);
  } catch (e) {
    togliBuste((b) => b.cassetta === id);
    for (const f of fileIn(cartella)) if (f === `${nome}.kdbx` || f.startsWith(`${nome}.kdbx.`)) fs.rmSync(unisci(cartella, f), { force: true });
    throw e;
  } finally {
    chiave.fill(0);
  }
  return id;
}

/**
 * Rifà la chiave di una cassetta (quando si toglie un membro): il file si risalva con una chiave nuova e le buste si
 * rifanno solo per chi resta e per il codice dell'amministratore. La busta di chi è uscito non apre più niente.
 */
export async function rifaiChiave(cassetta: string, vecchia: Uint8Array): Promise<void> {
  const { cartella, nome } = fileCassetta(cassetta);
  const restano = leggiBuste().filter((b) => b.cassetta === cassetta).map((b) => ({ utenteId: b.utenteId, livello: b.livello }));
  // Il lucchetto del file: nessun salvataggio di voci si infila mentre la chiave cambia.
  const lucchetto = await ArchivioKdbx.apri(cartella, nome, vecchia, { scrittura: true });
  const nuova = await nuovoKeyfile();
  try {
    collegaArgon2();
    const percorso = unisci(cartella, `${nome}.kdbx`);
    const db = await kdbxweb.Kdbx.load(ab(new Uint8Array(fs.readFileSync(percorso))), new kdbxweb.Credentials(null, ab(vecchia)));
    await db.credentials.setKeyFile(ab(nuova));
    const dati = new Uint8Array(await db.save());
    togliBuste((b) => b.cassetta === cassetta);
    await mettiBuste(cassetta, nuova, restano);
    const tmp = `${percorso}.chiave-${process.pid}`;
    fs.writeFileSync(tmp, dati, { mode: 0o600 });
    fs.renameSync(tmp, percorso);
  } finally {
    lucchetto.chiudi();
    nuova.fill(0);
  }
}

/** Toglie il file di una cassetta vuota e la sua riga; le buste vanno via con lei. */
export function eliminaFileCassetta(id: string): void {
  const { cartella, nome } = fileCassetta(id);
  for (const f of fileIn(cartella)) if (f === `${nome}.kdbx` || f.startsWith(`${nome}.kdbx.`)) fs.rmSync(unisci(cartella, f), { force: true });
  togliBuste((b) => b.cassetta === id);
  scriviCassette(leggiCassette().filter((c) => c.id !== id));
}
