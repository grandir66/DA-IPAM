import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { indirizzoDaIntestazioni } from "@/lib/accesso/registro-accessi";
import { leggiCredenziali, passwordInChiaro } from "@/lib/protezione/password-esche";
import { scriviRegistroProtezione } from "@/lib/protezione/registro-protezione";
import { leggiSoglie } from "@/lib/protezione/soglie-impostazioni";

export const dynamic = "force-dynamic";

/**
 * Le password provate sulle esche, in chiaro: solo un amministratore, e ogni apertura va nel registro della
 * protezione (Riccardo, 09/12/2026). `POST` perché non è una lettura qualunque: lascia traccia.
 */
export async function POST(request: Request) {
  const sessione = await requireAdmin();
  if (isAuthError(sessione)) return sessione;
  try {
    const righe = leggiCredenziali(leggiSoglie().passwordGiorni);
    // Prima la traccia, poi le password: se il registro non si scrive, non si mostrano.
    scriviRegistroProtezione({ azione: "password_viste", utente: (sessione.user as { name?: string | null }).name ?? "sconosciuto", da: indirizzoDaIntestazioni(request.headers), esito: "riuscita", dettaglio: `${righe.filter((r) => r.segreto).length} password provate sulle esche` });
    return NextResponse.json({ password: righe.map((r) => (r.segreto ? passwordInChiaro(r) : null)) });
  } catch (e) {
    console.error("[protezione] password delle esche:", e);
    return NextResponse.json({ error: "Password non lette: guarda il registro di sistema" }, { status: 500 });
  }
}
