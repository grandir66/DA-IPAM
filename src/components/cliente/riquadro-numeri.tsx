import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import type { NumeriModulo } from "@/lib/dashboard/moduli";

const testo = (v: number | string | null): string => (v == null ? "—" : typeof v === "number" ? v.toLocaleString("it-IT") : v);

/**
 * Il corpo di un riquadro di modulo: pochi numeri con la loro etichetta (02/12/2026). Riceve solo numeri ed
 * etichette fisse: la stessa forma va nella dashboard senza accesso. Con `regolare` (DatIA Mon senza anomalie)
 * mostra il segno ✓ «tutto regolare».
 */
export function RiquadroNumeri({ dati }: { dati: NumeriModulo }) {
  const gravi = dati.numeri.find((n) => n.etichetta === "gravi");
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      {dati.regolare && (
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-md border px-2 py-0.5 text-[13px] font-semibold ${STILE_STATO.ok.classi}`}>
          {STILE_STATO.ok.segno} tutto regolare
        </span>
      )}
      {!dati.regolare && gravi && typeof gravi.valore === "number" && gravi.valore > 0 && (
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-md border px-2 py-0.5 text-[13px] font-semibold ${STILE_STATO.guasto.classi}`}>
          {STILE_STATO.guasto.segno} anomalie gravi aperte
        </span>
      )}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, dati.numeri.length)}, minmax(0, 1fr))` }}>
        {dati.numeri.map((n) => (
          <div key={n.etichetta} className="min-w-0">
            <p className="font-mono text-2xl font-bold leading-tight tabular-nums">{testo(n.valore)}</p>
            <p className="truncate text-[13px] text-muted-foreground" title={n.etichetta}>{n.etichetta}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
