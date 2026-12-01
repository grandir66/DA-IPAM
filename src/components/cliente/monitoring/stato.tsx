import { Check, CircleHelp, TriangleAlert, X } from "lucide-react";
import { STILE_STATO, type ToniStato } from "@/components/shared/stile-stato-modulo";
import { ETICHETTA_STATO, type StatoOggetto } from "@/lib/cliente/monitoring";

/** Forma e luminanza diverse per ogni stato: si leggono anche senza i colori (Riccardo è daltonico). */
export const TONO_STATO: Record<StatoOggetto, ToniStato> = { funziona: "ok", attenzione: "attenzione", fermo: "guasto", non_so: "da_verificare" };
export const ICONA_STATO = { funziona: Check, attenzione: TriangleAlert, fermo: X, non_so: CircleHelp } as const;

export function Stato({ stato, testo }: { stato: StatoOggetto; testo?: string }) {
  const Icona = ICONA_STATO[stato];
  return (
    <span className={`inline-flex max-w-full shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold ${STILE_STATO[TONO_STATO[stato]].classi}`}>
      <Icona className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{testo ?? ETICHETTA_STATO[stato]}</span>
    </span>
  );
}
