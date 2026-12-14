"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** Destinatari e «Invia adesso» della pagina Rapporto settimanale. */
export function ComandiRapporto({ destinatari, daNotifiche }: { destinatari: string; daNotifiche: boolean }) {
  const router = useRouter();
  const [testo, setTesto] = useState(daNotifiche ? "" : destinatari);
  const [occupato, setOccupato] = useState(false);
  async function manda(corpo: object, ok: string) {
    setOccupato(true);
    try {
      const r = await fetch("/api/rapporto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; esito?: string };
      if (!r.ok) throw new Error(j.error ?? j.esito ?? String(r.status));
      toast.success(ok);
      router.refresh();
    } catch (e) {
      toast.error(`Non riuscito: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setOccupato(false);
    }
  }
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex min-w-[360px] flex-1 flex-col gap-1 text-[13px]">
        <span className="text-muted-foreground">
          Destinatari (separati da virgola){daNotifiche && destinatari ? ` — ora: quelli delle notifiche, ${destinatari}` : ""}
        </span>
        <input value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="sicurezza@esempio.it" className="rounded-md border px-2 py-1.5 font-mono text-[13px]" />
      </label>
      <button type="button" disabled={occupato} onClick={() => manda({ azione: "destinatari", destinatari: testo }, "Destinatari salvati")} className="rounded-md border px-3 py-1.5 text-[13px] hover:bg-muted disabled:opacity-60">
        Salva destinatari
      </button>
      <button type="button" disabled={occupato} onClick={() => manda({ azione: "invia" }, "Rapporto inviato")} className="rounded-md bg-primary px-3 py-1.5 text-[13px] text-primary-foreground disabled:opacity-60">
        {occupato ? "Un momento…" : "Invia adesso"}
      </button>
    </div>
  );
}
