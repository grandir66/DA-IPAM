/**
 * Registro delle azioni sulla dashboard senza accesso (tappa 3, 3.6): chi, quando, da dove, quale cliente, cosa.
 * Una riga JSONL per azione in `<DATA_DIR>/audit/vetrina-YYYY-MM-DD.jsonl`, come il registro della protezione.
 * MAI la chiave: né intera né in parte.
 */
import fs from "node:fs";
import { resolveDataDir } from "../data-dir";
import { unisci } from "../percorsi";

export interface RigaRegistroVetrina {
  azione: "accendi" | "spegni" | "cambia_chiave" | "disposizione" | "numeri";
  cliente: string;
  utente: string;
  da: string | null;
}

/** Scrive una riga; lancia se non ci riesce: un'azione sulla pagina senza accesso non passa senza traccia. */
export function scriviRegistroVetrina(riga: RigaRegistroVetrina, adesso = new Date()): void {
  const dir = unisci(resolveDataDir(), "audit");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(unisci(dir, `vetrina-${adesso.toISOString().slice(0, 10)}.jsonl`), `${JSON.stringify({ il: adesso.toISOString(), ...riga })}\n`);
}
