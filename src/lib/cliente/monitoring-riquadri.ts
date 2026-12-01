/**
 * I riquadri della pagina DATIA MONITORING (Riccardo, 13/11/2026: «la dashboard dovrebbe essere organizzabile
 * con possibilità di nascondere/visualizzare oggetti; servirebbero anche KPI con grafici statistici»).
 *
 * Stesso meccanismo della casa (`casa.ts`): una libreria, una disposizione per cliente in `tenant_settings`,
 * composta dall'amministratore; il cliente la vede in sola lettura. Un riquadro nuovo si aggiunge qui e compare
 * da solo fra quelli disponibili. Sotto la griglia restano le tabelle per famiglia, ma solo in stampa.
 */
import type { RiquadroCasa } from "./casa";

/**
 * `.2` dal 01/12/2026: la pagina è stata ridisegnata più corta (Riccardo: «troppo lunga e dispersiva») e i
 * riquadri non sono più gli stessi (i quattro numeri stanno nella fascia, i 30 giorni dentro le famiglie, le
 * tabelle per famiglia sono diventate il riquadro «Apparati»). Una disposizione salvata prima non si adatta:
 * con la chiave nuova tutti partono dalla disposizione di serie. Famiglie e apparati nascosti non c'entrano.
 */
export const CHIAVE_MONITORING = "cliente.monitoring.2";

export const RIQUADRI_MONITORING: readonly RiquadroCasa[] = [
  { id: "fascia", titolo: "Stato e numeri del mese", cosa: "Quanti apparati sono fermi o da tenere d'occhio, e i numeri degli ultimi 30 giorni", l: 12, a: 1, inTesta: true },
  { id: "famiglie", titolo: "Famiglie", cosa: "Un riquadro per famiglia di apparati, con le sue misure e i suoi 30 giorni", l: 12, a: 3 },
  { id: "apparati", titolo: "Apparati", cosa: "Fermi e da tenere d'occhio; le linguette aprono una famiglia alla volta", l: 8, a: 6 },
  { id: "problemi", titolo: "Problemi aperti", cosa: "Quelli che contano, con chi ci sta lavorando", l: 4, a: 6 },
  { id: "grafico-disponibilita", titolo: "Disponibilità per giorno", cosa: "Gli ultimi 30 giorni, in percentuale", l: 3, a: 2 },
  { id: "grafico-incidenti", titolo: "Incidenti per settimana", cosa: "Le ultime 4 settimane, gravi e medi", l: 3, a: 2 },
  { id: "stati", titolo: "Apparati per stato", cosa: "Quanti funzionano, quanti da tenere d'occhio, quanti fermi", l: 3, a: 2 },
  { id: "spazio", titolo: "Spazio più pieno", cosa: "I dischi e i volumi più pieni", l: 3, a: 2 },
];
