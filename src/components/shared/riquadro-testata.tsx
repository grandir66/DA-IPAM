/**
 * Il riquadro delle testate scritte a parole (Riccardo, 01/12/2026: «queste intestazioni sono un casino, non le capisco
 * io che sto sviluppando il sistema»). Una testata dice cosa funziona e cosa no: un titolo, una frase grande, una riga
 * sotto con il segno o il collegamento. Il primo è nato nella pagina Traffico (`traffico/testata.tsx`); questo è lo
 * stesso disegno, da usare nelle altre pagine.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const SEGNO = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";
/** Tinta piena con il segno davanti (✓ ▲): Riccardo è daltonico, il colore da solo non basta. */
export const SEGNO_OK = cn(SEGNO, "border-[#1F7A4D] bg-[#1F7A4D] text-white");
export const SEGNO_ATTENZIONE = cn(SEGNO, "border-[#C9A800] bg-[#FFD400] text-[#0D2537]");
/** Un collegamento dentro la riga sotto: ciano scuro, sottolineato. */
export const COLLEGAMENTO_TESTATA = "font-semibold text-[#006C96] underline underline-offset-2 hover:no-underline dark:text-sky-300";

export function RiquadroTestata({ titolo, grande, children }: { titolo: string; grande: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-3.5 py-2.5 shadow-sm">
      <p className="text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{titolo}</p>
      <p className="text-xl leading-tight font-bold">{grande}</p>
      {children && <div className="mt-0.5 text-sm">{children}</div>}
    </div>
  );
}

/** «1 apparato», «3 apparati»: il numero con la parola giusta. */
export function conta(n: number, uno: string, tanti: string): string {
  return `${n.toLocaleString("it-IT")} ${n === 1 ? uno : tanti}`;
}
