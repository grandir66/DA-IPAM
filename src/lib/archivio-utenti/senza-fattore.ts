/**
 * Archivio senza secondo fattore, per provare l'interfaccia (Riccardo, 30/11/2026: «per poter testare la UI dovresti
 * abilitare una opzione per utilizzare l'archivio della password senza 2fa»).
 *
 * Spento di serie. Si accende per installazione, solo da chi amministra la macchina: la riga
 * `DA_ARCHIVIO_SENZA_SECONDO_FATTORE=1` nel file d'ambiente del servizio, poi un riavvio. Dal browser non si accende,
 * nemmeno da amministratore. Toglie SOLO il codice a sei cifre: restano il login di DA-IPAM, la password principale
 * personale, il codice dell'amministratore dell'archivio, i tentativi contati e il registro.
 *
 * Quando è acceso si vede: avviso fisso nella pagina Archivio, riga «da sistemare» nello Stato della protezione,
 * e una riga nel registro dell'archivio quando viene acceso o spento (al riavvio che lo applica).
 */
import fs from "node:fs";
import { unisci } from "../percorsi";
import { cartellaArchivio, scriviRegistroArchivio } from "./deposito";

export const VARIABILE_SENZA_FATTORE = "DA_ARCHIVIO_SENZA_SECONDO_FATTORE";

/** Vale solo il valore esatto `1`: un refuso lascia il secondo fattore dov'è. */
export function senzaSecondoFattore(): boolean {
  return process.env[VARIABILE_SENZA_FATTORE] === "1";
}

const SEGNO = "senza-secondo-fattore.segno";

/**
 * Da chiamare all'avvio del servizio: se lo stato è cambiato dall'ultima volta, lo scrive nel registro dell'archivio.
 * Chi lo ha cambiato è chi amministra la macchina (il file d'ambiente): dalla pagina non si può.
 */
export function allineaSegnoSenzaFattore(adesso: Date = new Date()): "acceso" | "spento" | "invariato" {
  const file = unisci(cartellaArchivio(), SEGNO);
  const era = fs.existsSync(file);
  const ora = senzaSecondoFattore();
  if (era === ora) return "invariato";
  const riga = { utente: "amministratore della macchina (file d'ambiente)", utenteId: 0, da: null };
  if (ora) {
    scriviRegistroArchivio({ ...riga, azione: "secondo_fattore_tolto", dettaglio: `${VARIABILE_SENZA_FATTORE}=1: l'archivio si apre senza il codice a sei cifre` }, adesso);
    fs.mkdirSync(cartellaArchivio(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, `${adesso.toISOString()}\n`, { mode: 0o600 });
    return "acceso";
  }
  scriviRegistroArchivio({ ...riga, azione: "secondo_fattore_rimesso", dettaglio: "il codice a sei cifre serve di nuovo" }, adesso);
  fs.rmSync(file, { force: true });
  return "spento";
}
