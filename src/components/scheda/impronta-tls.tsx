"use client";
/**
 * Impronta del certificato (17/12/2026): ESXi, vCenter, ONTAP e Infoblox autofirmati si leggono solo con l'impronta
 * confermata qui (ADR 0025, niente «ignora TLS»). «Leggi» fa solo la stretta di mano TLS, senza login; «Conferma» salva.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface Letta { impronta: string; soggetto: string | null; scade: string | null; autofirmato: boolean }

export function ImprontaTls({ deviceId, salvata, isAdmin, onCambia }: { deviceId: number; salvata: string | null; isAdmin: boolean; onCambia: () => void }) {
  const [letta, setLetta] = useState<Letta | null>(null);
  const [occupato, setOccupato] = useState(false);

  const leggi = async () => {
    setOccupato(true);
    try {
      const r = await fetch(`/api/devices/${deviceId}/impronta`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) { toast.error(d.error ?? "Impronta non letta"); setLetta(null); return; }
      setLetta(d);
    } finally { setOccupato(false); }
  };
  const salva = async (valore: string | null) => {
    setOccupato(true);
    try {
      const r = await fetch(`/api/devices/${deviceId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tls_sha256: valore }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d.error ?? "Impronta non salvata"); return; }
      toast.success(valore ? "Impronta confermata" : "Impronta tolta: si verifica la catena del certificato");
      setLetta(null); onCambia();
    } finally { setOccupato(false); }
  };

  const uguale = letta && salvata && letta.impronta === salvata;
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Impronta del certificato</p>
      <p className="font-mono text-xs break-all">{salvata ?? "nessuna: si verifica la catena del certificato"}</p>
      {letta && (
        <div className="rounded-md border p-2 space-y-1">
          <p className="font-mono text-xs break-all">{letta.impronta}</p>
          <p className="text-xs text-muted-foreground">
            {letta.soggetto ?? "certificato senza nome"}{letta.scade ? ` · scade il ${new Date(letta.scade).toLocaleDateString("it-IT")}` : ""}
            {letta.autofirmato ? " · autofirmato" : " · firmato da un'autorità riconosciuta"}
          </p>
          {uguale ? <p className="text-xs font-semibold">✓ Uguale a quella confermata</p>
            : salvata ? <p className="text-xs font-semibold">▲ Diversa da quella confermata: il certificato è cambiato, o non è l&apos;apparato giusto</p> : null}
        </div>
      )}
      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={occupato} onClick={() => void leggi()}>Leggi l&apos;impronta</Button>
          {letta && !uguale && <Button size="sm" disabled={occupato} onClick={() => void salva(letta.impronta)}>Conferma questa impronta</Button>}
          {salvata && <Button size="sm" variant="ghost" disabled={occupato} onClick={() => void salva(null)}>Togli</Button>}
        </div>
      )}
    </div>
  );
}
