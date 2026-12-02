import type { CSSProperties } from "react";
import { RIGA_PX } from "@/lib/cliente/casa";
import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import type { RiquadroVetrina } from "@/lib/vetrina/riquadri";

const testo = (v: number | string | null): string => (v == null ? "—" : typeof v === "number" ? v.toLocaleString("it-IT") : v);

/**
 * I riquadri della dashboard senza accesso (tappa 3, 02/12/2026). Non riusa i componenti interni della Dashboard:
 * riceve solo numeri ed etichette fisse (`costruisciVetrina`) e non ha collegamenti né pulsanti, così un nome non
 * può uscire per sbaglio. Stessa griglia a 12 colonne della Dashboard.
 */
export function RiquadriVetrina({ riquadri }: { riquadri: RiquadroVetrina[] }) {
  if (riquadri.length === 0) {
    return <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nessun dato da mostrare.</p>;
  }
  return (
    <div className="grid grid-cols-12 gap-4 [grid-auto-flow:dense]" style={{ gridAutoRows: `${RIGA_PX}px` }}>
      {riquadri.map((r) => (
        <section
          key={r.id}
          style={{ "--l": r.l, gridRow: `span ${r.a}` } as CSSProperties}
          className="col-span-12 flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-xl border bg-card p-3 lg:[grid-column:span_var(--l)]"
        >
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-cian-testo">{r.titolo}</h2>
          <NumeriVetrina r={r} />
        </section>
      ))}
    </div>
  );
}

/** Il corpo di un riquadro: il segno ✓ di DatIA Mon senza anomalie e i numeri. Anche per l'anteprima di «Componi». */
export function NumeriVetrina({ r }: { r: RiquadroVetrina }) {
  return (
    <>
      {r.regolare === true && (
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-md border px-2 py-0.5 text-[13px] font-semibold ${STILE_STATO.ok.classi}`}>
          {STILE_STATO.ok.segno} tutto regolare
        </span>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {r.numeri.map((n) => (
          <div key={n.etichetta} className="min-w-0">
            <p className="font-mono text-2xl font-bold leading-tight tabular-nums">{testo(n.valore)}</p>
            <p className="text-[13px] text-muted-foreground">{n.etichetta}</p>
          </div>
        ))}
      </div>
    </>
  );
}
