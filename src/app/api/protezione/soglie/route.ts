import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { indirizzoDaIntestazioni } from "@/lib/accesso/registro-accessi";
import { applicaEsche, escheInVigore, statoFiltro } from "@/lib/protezione/esecutore";
import { divisioneEsche } from "@/lib/protezione/esche-elenco";
import { scriviRegistroProtezione } from "@/lib/protezione/registro-protezione";
import { normalizzaSoglie } from "@/lib/protezione/soglie";
import { leggiSoglie, scriviSoglie } from "@/lib/protezione/soglie-impostazioni";

export const dynamic = "force-dynamic";

/** Le soglie di «Chi ha provato a entrare» (Riccardo, 09/12/2026). */
export async function GET() {
  const sessione = await requireAdmin();
  if (isAuthError(sessione)) return sessione;
  return NextResponse.json({ soglie: leggiSoglie() });
}

/** Salva soglie, avvisi, blocco automatico e conservazione delle password. Ciò che non torna prende il valore di serie. */
export async function POST(request: Request) {
  const sessione = await requireAdmin();
  if (isAuthError(sessione)) return sessione;
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
  }
  if (!corpo || typeof corpo !== "object") return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
  const utente = (sessione.user as { name?: string | null }).name ?? "sconosciuto";
  const da = indirizzoDaIntestazioni(request.headers);
  try {
    const prima = leggiSoglie();
    const dopo = normalizzaSoglie(corpo);
    scriviSoglie(dopo);
    scriviRegistroProtezione({ azione: "soglie", utente, da, esito: "riuscita", prima: JSON.stringify(prima), dopo: JSON.stringify(dopo) });
    let nota = "";
    // La conservazione delle password la fa OpenCanary: cambia la sua configurazione, quindi le esche si riapplicano.
    if (prima.password !== dopo.password) {
      const esche = escheInVigore();
      if (divisioneEsche(esche).opencanary.length > 0 && (await statoFiltro()).disponibile) {
        const esito = await applicaEsche({ ...esche, password: dopo.password });
        scriviRegistroProtezione({ azione: "esche", utente, da, esito: esito.ok ? "riuscita" : "fallita", dettaglio: `password ${dopo.password ? "conservate" : "non conservate"}: ${esito.messaggio}`, prima: esito.prima, dopo: esito.dopo });
        nota = esito.ok ? " OpenCanary è ripartito con la scelta nuova." : ` Ma OpenCanary non è ripartito: ${esito.messaggio}`;
      } else if (dopo.password) {
        nota = " Vale quando OpenCanary fa le esche: sceglilo nella scheda Esche.";
      }
    }
    return NextResponse.json({ ok: true, messaggio: `Soglie salvate: valgono dal prossimo giro.${nota}`, soglie: dopo });
  } catch (e) {
    console.error("[protezione] soglie:", e);
    return NextResponse.json({ error: "Soglie non salvate: guarda il registro di sistema" }, { status: 500 });
  }
}
