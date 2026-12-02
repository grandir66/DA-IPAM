"use client";

/**
 * L'interruttore del modulo «Password manager» (Riccardo, 02/12/2026: «è opzione»), in fondo alla pagina e solo per
 * gli amministratori. Spento toglie la voce dal menu; le password restano dove sono.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function InterruttoreModuloArchivio() {
  const [acceso, setAcceso] = useState<boolean | null>(null);
  const [occupato, setOccupato] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch("/api/archivio/modulo", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => vivo && d && setAcceso(Boolean(d.acceso))).catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);
  if (acceso === null) return null;
  const cambia = async () => {
    setOccupato(true);
    try {
      const r = await fetch("/api/archivio/modulo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: acceso ? "spegni" : "accendi" }) });
      if (!r.ok) throw new Error(`risposta ${r.status}`);
      toast.success(acceso ? "Voce «Password manager» tolta dal menu: le password restano" : "Voce «Password manager» rimessa nel menu");
      window.location.reload();
    } catch (e) {
      toast.error(`Errore: ${e instanceof Error ? e.message : "non cambiato"}`);
      setOccupato(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5 text-[13px]">
      <span>
        <b>Modulo Password manager: {acceso ? "● acceso" : "○ spento"}</b>
        <span className="text-muted-foreground"> · è un&apos;opzione per cliente. Spento toglie la voce dal menu, le password restano.</span>
      </span>
      <Button variant="outline" size="sm" onClick={cambia} disabled={occupato}>{acceso ? "Spegni il modulo" : "Accendi il modulo"}</Button>
    </div>
  );
}
