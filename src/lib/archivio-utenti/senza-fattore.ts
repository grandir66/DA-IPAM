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

/** Il file d'ambiente toglie il secondo fattore e la pagina non lo rimette. Vale solo il valore esatto `1`. */
export function forzatoDaAmbiente(): boolean {
  return process.env[VARIABILE_SENZA_FATTORE] === "1";
}

/**
 * L'opzione nella pagina (Riccardo, 01/12/2026: «per la scelta se usare la 2fa vorrei una opzione da attivare, così
 * sarò autosufficiente»). La cambia solo chi presenta il codice dell'amministratore dell'archivio; sta accanto
 * all'archivio, va nelle copie. Senza file, o con un file che non si legge, il secondo fattore è richiesto.
 */
const fileImpostazione = (): string => unisci(cartellaArchivio(), "secondo-fattore.json");
export interface ImpostazioneSecondoFattore {
  richiesto: boolean;
  il: string | null;
  da: string | null;
}
export function leggiImpostazione(): ImpostazioneSecondoFattore {
  try {
    const d = JSON.parse(fs.readFileSync(fileImpostazione(), "utf8")) as Partial<ImpostazioneSecondoFattore>;
    return { richiesto: d.richiesto !== false, il: typeof d.il === "string" ? d.il : null, da: typeof d.da === "string" ? d.da : null };
  } catch {
    return { richiesto: true, il: null, da: null };
  }
}

/** Si apre senza il codice a sei cifre: dal file d'ambiente, o dall'opzione della pagina. */
export function senzaSecondoFattore(): boolean {
  return forzatoDaAmbiente() || !leggiImpostazione().richiesto;
}

/** Cambia l'opzione. Chi chiama ha già verificato il codice dell'amministratore dell'archivio. */
export function impostaSecondoFattore(op: { richiesto: boolean; chi: { id: number; nome: string }; indirizzo?: string | null; adesso?: Date }): void {
  const adesso = op.adesso ?? new Date();
  const prima = leggiImpostazione().richiesto;
  fs.mkdirSync(cartellaArchivio(), { recursive: true, mode: 0o700 });
  const tmp = `${fileImpostazione()}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ richiesto: op.richiesto, il: adesso.toISOString(), da: op.chi.nome.slice(0, 64) }), { mode: 0o600 });
  fs.renameSync(tmp, fileImpostazione());
  if (prima === op.richiesto) return;
  scriviRegistroArchivio({ azione: op.richiesto ? "secondo_fattore_rimesso" : "secondo_fattore_tolto", utente: op.chi.nome, utenteId: op.chi.id, da: op.indirizzo ?? null, dettaglio: op.richiesto ? "dalla pagina, col codice dell'amministratore: il codice a sei cifre serve di nuovo" : "dalla pagina, col codice dell'amministratore: l'archivio si apre senza il codice a sei cifre" }, adesso);
}

const SEGNO = "senza-secondo-fattore.segno";

/**
 * Da chiamare all'avvio del servizio: se lo stato è cambiato dall'ultima volta, lo scrive nel registro dell'archivio.
 * Chi lo ha cambiato è chi amministra la macchina (il file d'ambiente): dalla pagina non si può.
 */
export function allineaSegnoSenzaFattore(adesso: Date = new Date()): "acceso" | "spento" | "invariato" {
  const file = unisci(cartellaArchivio(), SEGNO);
  const era = fs.existsSync(file);
  const ora = forzatoDaAmbiente();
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
