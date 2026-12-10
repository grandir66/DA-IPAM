"use client";

/**
 * Pastiglia «persona» nella testata della scheda apparato (08/12/2026, tavola «Abbinamento da Apparati», punto 1): chi
 * usa l'apparato, con gli stessi segni della colonna di Apparati (lucchetto = a mano, «auto» = calcolato). Un clic
 * apre la stessa finestra di scelta; la scelta scrive host e asset insieme (`impostaUtenteAbituale`).
 */
import { useCallback, useEffect, useState } from "react";
import { Lock, User } from "lucide-react";
import type { UtenteAbituale } from "@/lib/assegnatari/abituale";
import { FinestraUtenteAbituale, titoloUtenteAbituale } from "@/components/discovery/utente-abituale";
import { cn } from "@/lib/utils";

export function PersonaScheda({ hostId, etichetta, isAdmin, classe }: { hostId: number; etichetta: string; isAdmin: boolean; classe: string }) {
  const [dato, setDato] = useState<{ valore: UtenteAbituale | null; giorni: number | null } | null>(null);
  const [aperta, setAperta] = useState(false);

  const carica = useCallback(async () => {
    try {
      const r = await fetch(`/api/hosts/utente-abituale?host=${hostId}`, { cache: "no-store" });
      // Schema non aggiornato o errore: la pastiglia non si mostra (la scheda resta utilizzabile).
      setDato(r.ok ? ((await r.json()) as { valore: UtenteAbituale | null; giorni: number | null }) : null);
    } catch {
      setDato(null);
    }
  }, [hostId]);

  useEffect(() => {
    void carica();
  }, [carica]);

  if (!dato) return null;
  const v = dato.valore;
  if (!v && !isAdmin) return null;
  const testo = !v ? "nessuna persona" : v.origine === "condiviso" ? "condiviso" : (v.nome ?? v.account ?? "");
  const corpo = (
    <>
      {v?.aMano ? <Lock className="h-3.5 w-3.5" aria-label="scelto a mano" /> : <User className="h-3.5 w-3.5" aria-hidden />}
      <span className={cn(v?.disattivato && "line-through", !v && "font-normal italic")}>{testo}</span>
      {v?.origine === "calcolato" && <span className="rounded border border-dashed px-1 font-normal">auto</span>}
    </>
  );
  const titolo = v ? titoloUtenteAbituale(v, dato.giorni) : "Nessuna persona: clic per sceglierla";
  return (
    <>
      {isAdmin ? (
        <button type="button" className={cn(classe, "hover:underline")} title={titolo} onClick={() => setAperta(true)}>{corpo}</button>
      ) : (
        <span className={classe} title={titolo}>{corpo}</span>
      )}
      <FinestraUtenteAbituale
        bersaglio={aperta ? { hostIds: [hostId], etichetta, attuale: v } : null}
        onChiudi={() => setAperta(false)}
        onSalvato={() => { setAperta(false); void carica(); }}
      />
    </>
  );
}
