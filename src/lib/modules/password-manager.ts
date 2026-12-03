/**
 * Il Password manager come modulo (Riccardo, 01/12/2026: «potrebbe stare completamente fuori come VA e altri moduli»;
 * 02/12/2026: «è opzione»). L'archivio in sé è quello dell'ADR 0043 e non cambia: qui c'è solo l'interruttore per
 * cliente, che decide se la voce «Password manager» sta nel menu.
 *
 * Senza una scelta scritta vale ACCESO: la voce c'era per tutti prima del 02/12, e un modulo nuovo non deve far
 * sparire dal menu un archivio che qualcuno usa già. Spegnerlo toglie solo la voce: le password restano.
 */
import type Database from "better-sqlite3";

export const CHIAVE_PASSWORD_MANAGER = "archivio.modulo";

export function passwordManagerAcceso(db: Database.Database): boolean {
  const r = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(CHIAVE_PASSWORD_MANAGER) as { value: string } | undefined;
  return r?.value !== "0";
}

export function impostaPasswordManager(db: Database.Database, acceso: boolean): void {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(CHIAVE_PASSWORD_MANAGER, acceso ? "1" : "0");
}
