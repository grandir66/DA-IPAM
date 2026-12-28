/**
 * Esche della sonda (ruolo «esche», 13/12/2026, piano `2026-12-13-sonda-esche.md`): le righe di `GET /v1/esche` del
 * collector diventano tentativi del registro di Protezione, con la stessa traduzione delle esche dell'appliance
 * (`tentativoDaEvento`) più `dove`: la sonda e l'indirizzo esca toccato.
 */
import { SERVIZI_FINTI } from "@/lib/honeypot/forma";
import { conPasswordCifrata, type CredenzialeEsca } from "@/lib/protezione/password-esche";
import { tentativoDaEvento, type Tentativo } from "@/lib/protezione/tentativi";

export interface EscaSonda {
  seq: number; il: string; esca: string; porta: number; indirizzo: string; locale: string;
  utente: string; password: string; tentativi: number; segno: string; cliente: string; nota: string;
  /** Dalla 0.9.0: lunghezza della password e password cifrata con la chiave di questa installazione. */
  lunga?: number | null; segreto?: string;
}
/** La porta che chi si collega ha visto davvero (445), non quella su cui ascolta il servizio della sonda (20445). */
const portaVista = (r: EscaSonda): number => (Object.hasOwn(SERVIZI_FINTI, r.esca) ? SERVIZI_FINTI[r.esca as keyof typeof SERVIZI_FINTI].porta : r.porta);

const INDIRIZZO = /^[0-9a-fA-F:.]{3,45}$/;

export function tentativiDaSonda(righe: readonly EscaSonda[], sonda: string): Tentativo[] {
  const nome = sonda.replace(/[^\x20-\x7e]/g, "").slice(0, 64);
  const fuori: Tentativo[] = [];
  for (const r of righe) {
    // La password non passa: il registro dei tentativi non la tiene (quello delle password ha la sua strada).
    const t = tentativoDaEvento(JSON.stringify({ il: r.il, esca: r.esca, porta: portaVista(r), indirizzo: r.indirizzo, utente: r.utente || undefined, cliente: r.cliente || undefined, segno: r.segno || undefined }));
    if (!t) continue;
    fuori.push({ ...t, dove: `sonda ${nome}${typeof r.locale === "string" && INDIRIZZO.test(r.locale) ? ` · ${r.locale}` : ""}` });
  }
  return fuori;
}

/**
 * Le password provate sugli honeypot, per il registro delle credenziali (ADR 0046: cifrate, solo amministratori, a scadenza).
 * `apri` decifra ciò che la sonda ha cifrato; qui si ricifra subito. Una password che non si apre lascia solo la lunghezza.
 */
export function credenzialiDaSonda(righe: readonly EscaSonda[], apri: (segreto: unknown) => string | null): CredenzialeEsca[] {
  return righe.flatMap((r) => {
    if (!r.segreto && !(typeof r.lunga === "number" && r.lunga > 0)) return [];
    const [t] = tentativiDaSonda([r], "");
    if (!t) return [];
    return [conPasswordCifrata({
      il: t.il, indirizzo: t.indirizzo, esca: r.esca, porta: portaVista(r), lunga: typeof r.lunga === "number" ? r.lunga : null,
      ...(typeof r.locale === "string" && INDIRIZZO.test(r.locale) ? { dove: r.locale } : {}),
      ...(t.utente ? { utente: t.utente } : {}), ...(t.cliente ? { cliente: t.cliente } : {}),
    }, r.segreto ? apri(r.segreto) : null)];
  });
}
