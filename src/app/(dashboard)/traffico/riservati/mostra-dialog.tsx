"use client";

/**
 * ZONA ROSSA (10/12/2026): la finestra «Mostra» dei valori riservati. Prima il motivo, poi il valore.
 * Il valore e l'utente vivono SOLO nello stato di questo componente: niente storage, URL, console, store o cache di fetch,
 * niente `title`/`aria-label`/`data-*`; si rende come testo. Coperto, il valore NON è nel DOM (si rendono pallini).
 * Si scopre solo mentre il pulsante è premuto; dopo 60 secondi la finestra si chiude da sola; alla chiusura (o allo smontaggio) lo stato si azzera.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { fraseMostraFatte, FRASI_RISERVATI, siglaTipoRiservato } from "@/lib/traffico/frasi";

export interface RigaPerMostra { id: number; tipo: string; client: string; server: string; porta: number }

const SECONDI_VISIBILE = 60;
const COPERTO = "•".repeat(12);

export function MostraDialog({ riga, fatte, massimo, onChiudi, onMostrato }: {
  riga: RigaPerMostra; fatte: number; massimo: number; onChiudi: () => void; onMostrato: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [errore, setErrore] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);
  const [risultato, setRisultato] = useState<{ utente: string; valore: string } | null>(null);
  const [scoperto, setScoperto] = useState(false);
  const [secondi, setSecondi] = useState(SECONDI_VISIBILE);
  const [copiato, setCopiato] = useState(false);
  const fine = useRef(0);
  const timerCopia = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chiudi = useCallback(() => {
    setRisultato(null);
    setScoperto(false);
    setCopiato(false);
    onChiudi();
  }, [onChiudi]);

  // il conto alla rovescia si calcola dall'orario di fine: regge anche se il browser rallenta i timer di una scheda in secondo piano
  useEffect(() => {
    if (!risultato) return;
    const t = setInterval(() => {
      const resto = Math.ceil((fine.current - Date.now()) / 1000);
      if (resto <= 0) chiudi(); else setSecondi(resto);
    }, 500);
    return () => clearInterval(t);
  }, [risultato, chiudi]);

  // se la finestra del browser perde il fuoco il valore si ricopre
  useEffect(() => {
    const copri = () => setScoperto(false);
    window.addEventListener("blur", copri);
    document.addEventListener("visibilitychange", copri);
    return () => { window.removeEventListener("blur", copri); document.removeEventListener("visibilitychange", copri); };
  }, []);

  // allo smontaggio (anche per navigazione) timer della copia fermo
  useEffect(() => () => { if (timerCopia.current) clearTimeout(timerCopia.current); }, []);

  const chiedi = async () => {
    setOccupato(true);
    setErrore(null);
    try {
      const res = await fetch(`/api/traffico/riservati/${riga.id}/mostra`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo }), cache: "no-store",
      });
      if (res.redirected) { setErrore("Sessione scaduta: rientra con le tue credenziali"); return; }
      let corpo: unknown = null;
      try { corpo = await res.json(); } catch { /* corpo assente */ }
      if (!res.ok) {
        const e = corpo && typeof corpo === "object" ? (corpo as { error?: unknown }).error : null;
        setErrore(typeof e === "string" ? e : `Richiesta non riuscita (HTTP ${res.status})`);
        return;
      }
      const c = corpo as { utente?: unknown; valore?: unknown } | null;
      if (!c || typeof c.utente !== "string" || typeof c.valore !== "string") { setErrore("Risposta non valida dal server"); return; }
      fine.current = Date.now() + SECONDI_VISIBILE * 1000;
      setSecondi(SECONDI_VISIBILE);
      setRisultato({ utente: c.utente, valore: c.valore });
    } catch {
      setErrore("Server non raggiungibile");
    } finally {
      setOccupato(false);
      onMostrato(); // il registro e il conto delle richieste si rileggono, in ogni caso: anche un rifiuto lascia una riga
    }
  };

  const copia = async () => {
    if (!risultato) return;
    try {
      await navigator.clipboard.writeText(risultato.valore);
      setCopiato(true);
      if (timerCopia.current) clearTimeout(timerCopia.current);
      timerCopia.current = setTimeout(() => setCopiato(false), 2000);
    } catch {
      setErrore("Non sono riuscito a copiare negli appunti");
    }
  };

  const intestazione = `${siglaTipoRiservato(riga.tipo)} · ${riga.client} → ${riga.server}:${riga.porta}`;

  return (
    <Dialog open onOpenChange={(aperta) => { if (!aperta) chiudi(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{risultato ? "Il valore" : "Mostra il valore"}</DialogTitle>
          <DialogDescription className="font-mono text-[13px]">{intestazione}</DialogDescription>
        </DialogHeader>
        {!risultato ? (
          <>
            <div className="space-y-2">
              <label htmlFor="motivo-mostra" className="text-sm font-semibold">Perché ti serve?</label>
              <Textarea id="motivo-mostra" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} autoFocus />
              {errore && <p className="text-sm font-semibold" role="alert">{errore}</p>}
              <p className="text-[13px] text-muted-foreground">{FRASI_RISERVATI.registro}</p>
              <p className="text-[13px] text-muted-foreground">{fraseMostraFatte(fatte, massimo)}</p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={chiudi}>Annulla</Button>
              <Button disabled={occupato} onClick={() => void chiedi()}>Mostra il valore</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <dl className="grid grid-cols-[5rem_1fr] gap-y-2 rounded-lg border px-3 py-2 text-sm">
              <dt className="text-muted-foreground">Utente</dt>
              <dd className="font-mono break-all">{risultato.utente || "—"}</dd>
              <dt className="text-muted-foreground">Valore</dt>
              <dd className="font-mono break-all">{scoperto ? risultato.valore : COPERTO}</dd>
            </dl>
            {errore && <p className="text-sm font-semibold" role="alert">{errore}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className="select-none"
                onPointerDown={(e) => { if (e.button === 0) setScoperto(true); }}
                onPointerUp={() => setScoperto(false)}
                onPointerLeave={() => setScoperto(false)}
                onPointerCancel={() => setScoperto(false)}
                onBlur={() => setScoperto(false)}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setScoperto(true); } }}
                onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); setScoperto(false); } }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <Eye aria-hidden className="size-4" />Tieni premuto per vedere
              </Button>
              <Button variant="outline" onClick={() => void copia()}>
                {copiato ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
                {copiato ? "Copiato" : "Copia"}
              </Button>
            </div>
            <DialogFooter className="items-center sm:justify-between">
              <span className="text-[13px] text-muted-foreground" role="timer">Si chiude da sola fra {secondi} secondi</span>
              <Button onClick={chiudi}>Chiudi</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
