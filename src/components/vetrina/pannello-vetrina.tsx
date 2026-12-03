"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Pannello } from "@/components/shared/console";
import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import type { StatoVetrina } from "@/lib/vetrina/chiave";
import { FUSO_UTENTI } from "@/lib/db-date";

type Azione = "accendi" | "spegni" | "cambia_chiave";

/**
 * Gestione della dashboard senza accesso (tappa 3, 3.6; solo amministratori): interruttore, indirizzo con la chiave,
 * «Copia», «Apri», «Cambia chiave», ultima apertura. Nel database c'è solo l'hash della chiave: l'indirizzo intero si
 * vede una volta, subito dopo averla creata o cambiata; per riaverlo si cambia la chiave (ADR 0045).
 */
export function PannelloVetrina({ iniziale }: { iniziale: StatoVetrina }) {
  const router = useRouter();
  const [stato, setStato] = useState<StatoVetrina>(iniziale);
  const [indirizzo, setIndirizzo] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [copiato, setCopiato] = useState(false);

  async function esegui(azione: Azione) {
    if (azione === "cambia_chiave" && stato.haChiave && !window.confirm("L'indirizzo di prima smette di funzionare subito. Cambio la chiave?")) return;
    setOccupato(true);
    setErrore(null);
    try {
      const res = await fetch("/api/vista-cliente/vetrina", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ azione }),
      });
      const dati = (await res.json().catch(() => null)) as { stato?: StatoVetrina; chiave?: string; error?: string } | null;
      if (!res.ok || !dati?.stato) {
        setErrore(dati?.error ?? "Azione non riuscita");
        return;
      }
      setStato(dati.stato);
      if (dati.chiave) {
        setIndirizzo(`${window.location.origin}/vetrina/${dati.chiave}`);
        setCopiato(false);
      }
      router.refresh();
    } catch {
      setErrore("Azione non riuscita: il server non risponde");
    } finally {
      setOccupato(false);
    }
  }

  async function copia() {
    if (!indirizzo) return;
    try {
      await navigator.clipboard.writeText(indirizzo);
      setCopiato(true);
    } catch {
      setErrore("Copia non riuscita: seleziona l'indirizzo e copialo a mano");
    }
  }

  const tono = stato.accesa ? STILE_STATO.ok : STILE_STATO.da_verificare;
  const aperta = stato.apertaIl ? new Date(stato.apertaIl).toLocaleString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "mai";
  const senzaIndirizzo = "La chiave si vede una volta sola, quando si crea o si cambia: per avere di nuovo l'indirizzo, cambia la chiave.";

  return (
    <Pannello
      titolo="Dashboard senza accesso"
      sottotitolo="Chi ha l'indirizzo la vede senza nome e password: solo numeri, nessun nome di macchina, utente o indirizzo."
      azioni={
        <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[13px] font-semibold ${tono.classi}`}>
          {tono.segno} {stato.accesa ? "Accesa" : "Spenta"}
        </span>
      }
      className="nascosto-stampa"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant={stato.accesa ? "outline" : "default"} disabled={occupato} onClick={() => void esegui(stato.accesa ? "spegni" : "accendi")}>
            {stato.accesa ? "Spegni" : "Accendi"}
          </Button>
          <Button type="button" variant="outline" disabled={occupato} onClick={() => void esegui("cambia_chiave")}>
            <RefreshCw aria-hidden />
            {stato.haChiave ? "Cambia chiave" : "Crea la chiave"}
          </Button>
          <span className="text-[13px] text-muted-foreground">aperta l&apos;ultima volta: {aperta}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted-foreground">Indirizzo</span>
          {indirizzo ? (
            <code className="min-w-0 flex-1 break-all rounded-md border bg-background px-2 py-1 font-mono text-[13px]">{indirizzo}</code>
          ) : (
            <span className="min-w-0 flex-1 text-[13px] text-muted-foreground">{stato.haChiave ? senzaIndirizzo : "Ancora nessuna chiave: si crea con «Crea la chiave» o accendendo."}</span>
          )}
          <Button type="button" variant="outline" disabled={!indirizzo} title={indirizzo ? "Copia l'indirizzo" : senzaIndirizzo} onClick={() => void copia()}>
            <Copy aria-hidden />
            {copiato ? "Copiato" : "Copia"}
          </Button>
          {indirizzo && stato.accesa ? (
            <a href={indirizzo} target="_blank" rel="noreferrer noopener" className={buttonVariants({ variant: "outline" })}>
              <ExternalLink aria-hidden />
              Apri
            </a>
          ) : (
            <Button type="button" variant="outline" disabled title={!indirizzo ? senzaIndirizzo : "È spenta: accendila per aprirla"}>
              <ExternalLink aria-hidden />
              Apri
            </Button>
          )}
        </div>
        {indirizzo && <p className="text-[13px] font-semibold">Copialo adesso: lasciata questa pagina l&apos;indirizzo non si rivede più.</p>}
        {errore && <p role="alert" className="text-sm font-semibold">{errore}</p>}
      </div>
    </Pannello>
  );
}
