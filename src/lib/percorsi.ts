import fs from "node:fs";
import path from "node:path";

/**
 * `path.join` e `path.resolve` per il codice del server, in un modulo a parte.
 *
 * Perché (27/10/2026): Turbopack 16.4 legge ogni `path.join(…)`/`path.resolve(…)`
 * scritto direttamente in un modulo e ne fa un riferimento a file da tracciare: con
 * un pezzo fisso e uno variabile (`path.join(dir, "tenants", `${codice}.db`)`, ma
 * anche `path.join(os.tmpdir(), `${x}.db`)`) diventa un glob su tutto il progetto, che
 * prende `data/` con i database dei clienti e le copie. La build li legge: sull'hub,
 * con 54 GB di dati, è morta per memoria anche con 20 GB di RAM. `turbopackIgnore`
 * su `process.cwd()` non basta, perché il glob nasce anche da un prefisso ignoto.
 * Passando dagli argomenti di una funzione di un altro modulo l'analisi non vede
 * i pezzi e non crea riferimenti (prova in docs/proposte/2026-10-27-next-16-4-build-memoria.md).
 *
 * Regola: nel codice di `src/` niente `path.join`/`path.resolve` diretti, si usano
 * queste due (la ferma ESLint, `no-restricted-syntax` in eslint.config.mjs).
 */
export function unisci(...parti: string[]): string {
  return path.join(...parti);
}

export function risolvi(...parti: string[]): string {
  return path.resolve(...parti);
}

/**
 * `fs.existsSync` per lo stesso motivo (28/10): `existsSync(ambiente || "/run/…")` scritto
 * nel modulo diventava un glob e la build tracciava `data/` (sonda trunk del wizard).
 */
export function esiste(percorso: string): boolean {
  return fs.existsSync(percorso);
}

/**
 * `fs.readdirSync` di una cartella che arriva da un argomento, per lo stesso motivo (26/11/2026): scritto nel modulo
 * con un percorso variabile, Turbopack tracciava tutto il progetto e `controlla-tracciamento` fermava la build
 * (lettura degli eventi delle esche). Lancia come `readdirSync` se la cartella non c'è.
 */
export function elencaCartella(percorso: string): string[] {
  return fs.readdirSync(percorso);
}

/**
 * `fs.readFileSync` di un percorso che arriva da un argomento, per lo stesso motivo (10/12/2026): letto nel modulo con
 * un percorso variabile (il certificato di IPAM, lo script della sonda) la build dell'hub è salita a 14 GB ed è stata
 * uccisa per memoria. Lancia come `readFileSync` se il file non c'è.
 */
export function leggiFile(percorso: string): Buffer {
  return fs.readFileSync(percorso);
}
