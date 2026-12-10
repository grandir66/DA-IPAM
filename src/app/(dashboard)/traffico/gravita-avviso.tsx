import { Circle, Square, Triangle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * La gravità di un avviso di rete, che non si affida al colore (Riccardo è daltonico): forma dell'icona e tipo di bordo.
 * Alta (1): triangolo, fondo pieno scuro, testo chiaro. Media (2): quadrato, bordo spesso, fondo trasparente.
 * Bassa (3-4): cerchio, bordo tratteggiato, testo attenuato. Un solo componente per le due pagine e la scheda dell'host.
 */
export function GravitaAvviso({ gravita }: { gravita: number }) {
  const base = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";
  if (gravita <= 1) {
    return <span className={cn(base, "border border-foreground bg-foreground text-background")}><Triangle aria-hidden className="size-3.5 fill-current" />Alta</span>;
  }
  if (gravita === 2) {
    return <span className={cn(base, "border-2 border-foreground bg-transparent text-foreground")}><Square aria-hidden className="size-3.5" />Media</span>;
  }
  return <span className={cn(base, "border border-dashed border-muted-foreground bg-transparent text-muted-foreground")}><Circle aria-hidden className="size-3.5" />Bassa</span>;
}
