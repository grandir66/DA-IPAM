/**
 * Esche della sonda (ruolo «esche», 13/12/2026, piano `2026-12-13-sonda-esche.md`): le righe di `GET /v1/esche` del
 * collector diventano tentativi del registro di Protezione, con la stessa traduzione delle esche dell'appliance
 * (`tentativoDaEvento`) più `dove`: la sonda e l'indirizzo esca toccato.
 */
import { tentativoDaEvento, type Tentativo } from "@/lib/protezione/tentativi";

export interface EscaSonda {
  seq: number; il: string; esca: string; porta: number; indirizzo: string; locale: string;
  utente: string; password: string; tentativi: number; segno: string; cliente: string; nota: string;
}

const INDIRIZZO = /^[0-9a-fA-F:.]{3,45}$/;

export function tentativiDaSonda(righe: readonly EscaSonda[], sonda: string): Tentativo[] {
  const nome = sonda.replace(/[^\x20-\x7e]/g, "").slice(0, 64);
  const fuori: Tentativo[] = [];
  for (const r of righe) {
    // La password non passa: il registro dei tentativi non la tiene (quello delle password ha la sua strada).
    const t = tentativoDaEvento(JSON.stringify({ il: r.il, esca: r.esca, porta: r.porta, indirizzo: r.indirizzo, utente: r.utente || undefined, cliente: r.cliente || undefined, segno: r.segno || undefined }));
    if (!t) continue;
    fuori.push({ ...t, dove: `sonda ${nome}${typeof r.locale === "string" && INDIRIZZO.test(r.locale) ? ` · ${r.locale}` : ""}` });
  }
  return fuori;
}
