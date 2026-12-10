import { joinCsvRow } from "@/lib/csv-utils";
import type { CellaReport, ColonnaReport } from "./tipi";

/**
 * CSV di un elenco: separatore `;`, BOM UTF-8 e righe CRLF, perché si apra con un doppio clic
 * nell'Excel italiano. Solo intestazioni e dati: filtri e data stanno nel nome del file e nel PDF,
 * una riga di commento in cima romperebbe filtri e tabelle pivot.
 */
export function csvReport(colonne: ColonnaReport[], righe: CellaReport[][]): string {
  const n = colonne.length;
  const out: string[] = [joinCsvRow(colonne.map((c) => c.titolo))];
  for (const r of righe) {
    const celle: CellaReport[] = [];
    for (let i = 0; i < n; i++) celle.push(r[i] ?? null);
    out.push(joinCsvRow(celle));
  }
  return "﻿" + out.join("\r\n") + "\r\n";
}
