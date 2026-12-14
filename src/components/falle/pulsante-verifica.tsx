"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** «Verifica adesso» di un server nella pagina Falle: lettura in sola lettura via WinRM (14/12/2026). */
export function PulsanteVerifica({ hostId, gia }: { hostId: number; gia: boolean }) {
  const router = useRouter();
  const [occupato, setOccupato] = useState(false);
  async function clic() {
    setOccupato(true);
    try {
      const r = await fetch("/api/falle/verifica", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hostId }) });
      if (!r.ok) throw new Error(String(r.status));
      toast.success("Verifica fatta");
      router.refresh();
    } catch {
      toast.error("Verifica non riuscita: riprova");
    } finally {
      setOccupato(false);
    }
  }
  return (
    <button type="button" onClick={clic} disabled={occupato} className="rounded-md border px-3 py-1 text-[13px] hover:bg-muted disabled:opacity-60">
      {occupato ? "Verifica in corso…" : gia ? "Verifica di nuovo" : "Verifica adesso"}
    </button>
  );
}
