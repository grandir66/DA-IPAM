"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** «Segui» / «Non seguire più» di una vulnerabilità nella pagina Falle (14/12/2026). */
export function PulsanteSegui({ cve, nome, seguita }: { cve: string; nome: string | null; seguita: boolean }) {
  const router = useRouter();
  const [occupato, setOccupato] = useState(false);
  async function clic() {
    setOccupato(true);
    try {
      const r = seguita
        ? await fetch(`/api/falle/seguite?cve=${encodeURIComponent(cve)}`, { method: "DELETE" })
        : await fetch("/api/falle/seguite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cve, nome }) });
      if (!r.ok) throw new Error(String(r.status));
      toast.success(seguita ? `${cve} tolta dalle seguite` : `${cve} aggiunta alle seguite`);
      router.refresh();
    } catch {
      toast.error("Non riuscito: riprova");
    } finally {
      setOccupato(false);
    }
  }
  return (
    <button type="button" onClick={clic} disabled={occupato}
      className={seguita ? "rounded-md border px-3 py-1 text-[13px] hover:bg-muted" : "rounded-md bg-primary px-3 py-1 text-[13px] font-semibold text-primary-foreground hover:opacity-90"}>
      {seguita ? "Non seguire più" : "Segui"}
    </button>
  );
}
