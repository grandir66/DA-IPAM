"use client";

/**
 * I pulsanti di un problema nella pagina del monitoraggio, solo per l'amministratore (06/12/2026, Riccardo: «allarmi
 * vecchi che non posso gestire o prendere in carico»). Prendi in carico, Commenta (col testo) e Chiudi (con conferma:
 * vale solo dove Zabbix lo permette, e se il guasto c'è ancora il problema si riapre). Chi entra come cliente non li vede.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Azione = "prendi" | "commenta" | "chiudi";

export function AzioniProblema({ eventids, presoInCarico }: { eventids: string[]; presoInCarico: boolean }) {
  const router = useRouter();
  const [aperto, setAperto] = useState<null | "commenta" | "chiudi">(null);
  const [testo, setTesto] = useState("");
  const [lavoro, setLavoro] = useState(false);

  async function fai(azione: Azione) {
    setLavoro(true);
    try {
      const r = await fetch("/api/zabbix/problemi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventids, azione, ...(testo.trim() ? { messaggio: testo.trim() } : {}) }),
      });
      const j = (await r.json().catch(() => ({}))) as { error?: string; fatti?: number };
      if (!r.ok) {
        toast.error(j.fatti ? `${j.error ?? "Non riuscito"} (fatto su ${j.fatti} di ${eventids.length})` : (j.error ?? "Non riuscito"));
        if (j.fatti) router.refresh();
        return;
      }
      toast.success(azione === "prendi" ? "Preso in carico" : azione === "commenta" ? "Commento scritto in Zabbix" : "Chiuso in Zabbix");
      setAperto(null);
      setTesto("");
      router.refresh();
    } catch {
      toast.error("Il server non risponde");
    } finally {
      setLavoro(false);
    }
  }

  if (aperto === "commenta") {
    return (
      <span className="mt-1 flex w-full items-center gap-1.5">
        <Input aria-label="Commento" className="h-7 max-w-80 text-[13px]" value={testo} maxLength={500} autoFocus onChange={(e) => setTesto(e.target.value)} placeholder="Cosa si sta facendo" />
        <Button size="sm" variant="outline" className="h-7" disabled={lavoro || !testo.trim()} onClick={() => void fai("commenta")}>Scrivi</Button>
        <Button size="sm" variant="ghost" className="h-7" disabled={lavoro} onClick={() => setAperto(null)}>Annulla</Button>
      </span>
    );
  }
  if (aperto === "chiudi") {
    return (
      <span className="mt-1 flex w-full flex-wrap items-center gap-1.5 text-[13px]">
        <span>Chiudo il problema in Zabbix? Se il guasto c&apos;è ancora, si riapre.</span>
        <Button size="sm" variant="outline" className="h-7" disabled={lavoro} onClick={() => void fai("chiudi")}>Sì, chiudi</Button>
        <Button size="sm" variant="ghost" className="h-7" disabled={lavoro} onClick={() => setAperto(null)}>Annulla</Button>
      </span>
    );
  }
  return (
    <span className="mt-1 flex w-full flex-wrap items-center gap-1.5">
      {!presoInCarico && <Button size="sm" variant="outline" className="h-7" disabled={lavoro} onClick={() => void fai("prendi")}>Prendi in carico</Button>}
      <Button size="sm" variant="ghost" className="h-7" disabled={lavoro} onClick={() => setAperto("commenta")}>Commenta</Button>
      <Button size="sm" variant="ghost" className="h-7" disabled={lavoro} onClick={() => setAperto("chiudi")}>Chiudi</Button>
    </span>
  );
}
