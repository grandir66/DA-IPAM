"use client";

/** Accendere o spegnere i valori riservati: chiede il motivo e dice cosa succede. L'errore del server (motivo troppo corto, già acceso…) sta sotto il campo. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { fetchJson } from "@/lib/fetch-json";
import { FRASI_RISERVATI } from "@/lib/traffico/frasi";

export function CambioDialog({ azione, onChiudi, onFatto }: { azione: "accendi" | "spegni"; onChiudi: () => void; onFatto: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [errore, setErrore] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);
  const accendi = azione === "accendi";

  const conferma = async () => {
    setOccupato(true);
    setErrore(null);
    const r = await fetchJson<{ ok: boolean }>("/api/traffico/riservati", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione, motivo }), cache: "no-store",
    });
    setOccupato(false);
    if (!r.ok) { setErrore(r.message); return; }
    onFatto();
  };

  return (
    <Dialog open onOpenChange={(aperta) => { if (!aperta) onChiudi(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{accendi ? "Accendere i valori riservati?" : "Spegnere e cancellare tutto?"}</DialogTitle>
          <DialogDescription>{accendi ? FRASI_RISERVATI.effettoAccendi : FRASI_RISERVATI.effettoSpegni}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor="motivo-cambio" className="text-sm font-semibold">Perché lo fai?</label>
          <Textarea id="motivo-cambio" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} autoFocus />
          {errore && <p className="text-sm font-semibold" role="alert">{errore}</p>}
          <p className="text-[13px] text-muted-foreground">{FRASI_RISERVATI.registro}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onChiudi}>Annulla</Button>
          <Button disabled={occupato} onClick={() => void conferma()}>{accendi ? FRASI_RISERVATI.accendi : FRASI_RISERVATI.spegni}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
