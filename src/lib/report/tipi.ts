/**
 * Report esportabili dagli elenchi (Riccardo, 08/12/2026): un meccanismo solo per tutte le pagine.
 *
 * La pagina manda le righe che ha già filtrato e ordinato, con le colonne che ha scelto una per una;
 * il server le impagina in CSV o in PDF. Nessuna lettura del database qui: l'esportazione non tiene
 * fermo SQLite e non può far uscire una colonna che la pagina non mostra (password, community, chiavi).
 */
import { z } from "zod";

/** Oltre questa soglia un PDF non si legge più (≈ 200 pagine): si scarica il CSV. */
export const MAX_RIGHE_PDF = 5000;
export const MAX_RIGHE_CSV = 200_000;
export const MAX_COLONNE = 40;

export const ColonnaReportSchema = z.object({
  titolo: z.string().min(1).max(80),
  /** Numeri e conteggi a destra. */
  allinea: z.enum(["sx", "dx"]).optional(),
  /** Valori tecnici (IP, MAC, CIDR, porte) in monospazio, come a schermo. */
  mono: z.boolean().optional(),
});

const Cella = z.union([z.string().max(4000), z.number(), z.null()]);

export const RichiestaReportSchema = z.object({
  formato: z.enum(["csv", "pdf"]),
  titolo: z.string().min(1).max(120),
  /** Base del nome del file, senza estensione: `apparati` → `apparati-2026-12-08.pdf`. */
  nomeFile: z.string().regex(/^[a-z0-9-]{1,60}$/, "Nome del file non valido"),
  /** Filtri attivi, già scritti come si leggono: «Stato: in linea». */
  filtri: z.array(z.string().max(200)).max(20).default([]),
  /** Ordinamento attivo, come si legge: «Nome, crescente». */
  ordinamento: z.string().max(120).optional(),
  colonne: z.array(ColonnaReportSchema).min(1).max(MAX_COLONNE),
  righe: z.array(z.array(Cella).max(MAX_COLONNE)).max(MAX_RIGHE_CSV),
});

export type ColonnaReport = z.infer<typeof ColonnaReportSchema>;
export type CellaReport = string | number | null;
export type RichiestaReport = z.infer<typeof RichiestaReportSchema>;

/** Data e ora italiane per l'intestazione: «08/12/2026 14:35». */
export function dataOraItaliana(d: Date): string {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d).replace(",", "");
}

/** Giorno per il nome del file, in ora italiana: `2026-12-08`. */
export function giornoPerFile(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);
}
