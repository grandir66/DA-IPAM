/**
 * Dashboard senza accesso («vetrina», Riccardo 02/12/2026: «visualizzabili da tutti e se necessario anche senza
 * autenticazione»). Zona rossa: autenticazione. ADR 0045.
 *
 * - Lo stato sta in `tenant_settings` del cliente: `casa.vetrina.accesa` (assente = spenta),
 *   `casa.vetrina.disposizione` (assente = vuota), `casa.vetrina.chiave_hash`, `casa.vetrina.aperta_il`.
 * - La chiave è di 32 byte casuali in base64url (43 caratteri). Nel database sta solo il suo SHA-256: la chiave
 *   intera si vede una volta, quando si crea o si cambia; per riaverla si cambia.
 * - Il confronto è a tempo costante (`timingSafeEqual` sui due SHA-256, sempre lunghi uguali).
 * - Il cliente si ricava dalla chiave, mai da un parametro: `trovaTenant` guarda tutti i candidati.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";
import { RIQUADRI_CASA, normalizza, type VoceDisposizione } from "@/lib/cliente/casa";
import { normalizzaNumeri, type IdNumero } from "./schermo";

export const CHIAVI_VETRINA = {
  accesa: "casa.vetrina.accesa",
  disposizione: "casa.vetrina.disposizione",
  hash: "casa.vetrina.chiave_hash",
  apertaIl: "casa.vetrina.aperta_il",
} as const;

export interface StatoVetrina {
  accesa: boolean;
  haChiave: boolean;
  /** Ultima apertura riuscita della pagina (ISO, UTC); null = mai. */
  apertaIl: string | null;
}

export interface CandidatoVetrina {
  codice: string;
  accesa: boolean;
  hash: string | null;
}

const FORMA = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;

export function hashChiave(chiave: string): string {
  return createHash("sha256").update(chiave).digest("hex");
}

export function generaChiave(): { chiave: string; hash: string } {
  const chiave = randomBytes(32).toString("base64url");
  return { chiave, hash: hashChiave(chiave) };
}

/** Solo 43 caratteri base64url: tutto il resto non arriva nemmeno al database. */
export function formaValida(chiave: string): boolean {
  return FORMA.test(chiave);
}

/** A tempo costante: si confrontano i due SHA-256, lunghi uguali comunque sia la chiave. */
export function chiaveCorrisponde(chiave: string, hash: string | null): boolean {
  if (!hash || !HASH.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hashChiave(chiave), "hex"), Buffer.from(hash, "hex"));
}

function leggi(db: Database.Database, chiave: string): string | null {
  const r = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(chiave) as { value: string | null } | undefined;
  return r?.value ?? null;
}

function scrivi(db: Database.Database, chiave: string, valore: string): void {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(chiave, valore);
}

export function leggiStatoVetrina(db: Database.Database): StatoVetrina {
  return {
    accesa: leggi(db, CHIAVI_VETRINA.accesa) === "1",
    haChiave: HASH.test(leggi(db, CHIAVI_VETRINA.hash) ?? ""),
    apertaIl: leggi(db, CHIAVI_VETRINA.apertaIl),
  };
}

export function impostaAccesa(db: Database.Database, accesa: boolean): void {
  scrivi(db, CHIAVI_VETRINA.accesa, accesa ? "1" : "0");
}

/** Crea o cambia la chiave: quella di prima smette di valere subito. Rende la chiave intera, l'unica volta. */
export function cambiaChiave(db: Database.Database): string {
  const { chiave, hash } = generaChiave();
  scrivi(db, CHIAVI_VETRINA.hash, hash);
  return chiave;
}

export function segnaApertura(db: Database.Database, ora: Date = new Date()): void {
  scrivi(db, CHIAVI_VETRINA.apertaIl, ora.toISOString());
}

/** I riquadri che possono stare senza accesso: solo quelli fatti di soli numeri (`senzaAccesso`). */
export const LIBRERIA_VETRINA = RIQUADRI_CASA.filter((r) => r.senzaAccesso === true);

/** Pura. Solo i riquadri ammessi e solo quelli dati: niente si aggiunge da solo (nasce vuota). */
export function normalizzaVetrina(salvata: unknown): VoceDisposizione[] {
  if (!Array.isArray(salvata)) return [];
  const dati = new Set(salvata.map((v) => (v && typeof v === "object" ? (v as { id?: unknown }).id : null)).filter((id): id is string => typeof id === "string"));
  return normalizza(salvata, LIBRERIA_VETRINA).filter((v) => dati.has(v.id));
}

export function leggiDisposizioneVetrina(db: Database.Database): VoceDisposizione[] {
  const v = leggi(db, CHIAVI_VETRINA.disposizione);
  if (!v) return [];
  try {
    return normalizzaVetrina(JSON.parse(v));
  } catch {
    return [];
  }
}

export function salvaDisposizioneVetrina(db: Database.Database, voci: unknown): VoceDisposizione[] {
  const pulite = normalizzaVetrina(voci);
  scrivi(db, CHIAVI_VETRINA.disposizione, JSON.stringify(pulite));
  return pulite;
}

export function candidatoDa(db: Database.Database, codice: string): CandidatoVetrina {
  const s = leggiStatoVetrina(db);
  return { codice, accesa: s.accesa, hash: s.haChiave ? leggi(db, CHIAVI_VETRINA.hash) : null };
}

/**
 * Pura. Il cliente della chiave, solo se la sua vetrina è accesa. Spenta, chiave sbagliata e chiave di prima del
 * cambio danno tutte `null`: la pagina risponde con lo stesso 404. Si guardano sempre tutti i candidati.
 */
export function trovaTenant(chiave: string, candidati: readonly CandidatoVetrina[]): string | null {
  if (!formaValida(chiave)) return null;
  let trovato: string | null = null;
  for (const c of candidati) {
    const giusta = chiaveCorrisponde(chiave, c.hash);
    if (giusta && c.accesa && trovato === null) trovato = c.codice;
  }
  return trovato;
}

/** I cinque numeri grandi dello schermo (oggetto 2 della tavola del 05/12). Assente → quelli di serie. */
export const CHIAVE_NUMERI_VETRINA = "casa.vetrina.numeri";

export function leggiNumeriVetrina(db: Database.Database): IdNumero[] {
  const v = leggi(db, CHIAVE_NUMERI_VETRINA);
  if (!v) return normalizzaNumeri(null);
  try {
    return normalizzaNumeri(JSON.parse(v));
  } catch {
    return normalizzaNumeri(null);
  }
}

export function salvaNumeriVetrina(db: Database.Database, numeri: unknown): IdNumero[] {
  const puliti = normalizzaNumeri(numeri);
  scrivi(db, CHIAVE_NUMERI_VETRINA, JSON.stringify(puliti));
  return puliti;
}
