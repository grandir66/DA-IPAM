import Link from "@/components/link";
import type { ReactNode } from "react";

/** Cornice delle pagine interne: si torna alla casa, poi il titolo. */
export function PaginaModulo({
  titolo,
  contesto,
  azioni,
  children,
}: {
  titolo: string;
  contesto?: string;
  /** Comandi della pagina, a destra del titolo (non in stampa). */
  azioni?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <Link href="/cliente" className="nascosto-stampa text-sm text-cian-testo hover:underline">
          ← La tua rete
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{titolo}</h1>
        {contesto && <p className="text-[13px] text-muted-foreground">{contesto}</p>}
        {azioni && <div className="nascosto-stampa ml-auto flex items-center gap-3">{azioni}</div>}
      </div>
      {children}
    </div>
  );
}
