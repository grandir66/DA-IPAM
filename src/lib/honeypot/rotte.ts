/** Ciò che le rotte degli honeypot hanno in comune: forma del corpo, risposta a un cambio rifiutato, riga nel registro della protezione. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { indirizzoDaIntestazioni } from "@/lib/accesso/registro-accessi";
import { scriviRegistroProtezione } from "@/lib/protezione/registro-protezione";
import { ORDINE_SERVIZI, PROFILI, type Profilo } from "./forma";
import type { EsitoCambio } from "./sonde";

export const Dati = z.object({
  nome: z.string().trim().max(60),
  profilo: z.enum(Object.keys(PROFILI) as [Profilo, ...Profilo[]]),
  servizi: z.array(z.enum(ORDINE_SERVIZI as [(typeof ORDINE_SERVIZI)[number], ...typeof ORDINE_SERVIZI])).max(ORDINE_SERVIZI.length),
  vlan: z.number().int().nullable(),
  indirizzo: z.string().trim().max(20),
});

export function rifiuto(errore: string, motivi?: string[], stato = 409): NextResponse {
  return NextResponse.json({ error: [errore, ...(motivi ?? [])].join(" ") }, { status: stato });
}

/** Un cambio alla protezione non passa senza traccia: riuscito o no, una riga nel registro. */
export function annota(req: Request, utente: string, esito: EsitoCambio<unknown>, dettaglio: string): void {
  scriviRegistroProtezione({
    azione: "esche", utente, da: indirizzoDaIntestazioni(req.headers), esito: esito.ok ? "riuscita" : "fallita",
    dettaglio: `honeypot ${dettaglio}${esito.ok ? "" : ` — ${esito.errore}`}`,
  });
}
