/**
 * La testata della Mappa (Riccardo, 01/12/2026, tavola `docs/superpowers/plans/2026-12-01-topologia-tavola.html`): tre
 * riquadri a parole coi numeri che prima stavano solo in «Dati della mappa», una riga fra venti. Il primo c'è sempre;
 * gli altri due solo se hanno qualcosa da dire. Ogni riquadro porta all'elenco di «Dati della mappa» che lo spiega.
 */
import Link from "@/components/link";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import type { ModelCounts } from "@/lib/topology/model-types";
import type { ReteNellaMappa } from "@/lib/topology/testata-mappa";

/** `rete`: solo router, firewall, switch e access point (`reteNellaMappa`): un PC senza collegamento è normale. */
export function TestataMappa({ counts: c, staleDays, rete }: { counts: ModelCounts; staleDays: number; rete: ReteNellaMappa }) {
  const collegati = rete.totale - rete.isolati;
  return (
    <div className="grid gap-2.5 border-b border-border bg-muted/40 p-2.5 xl:grid-cols-3">
      <RiquadroTestata titolo="Apparati di rete nella mappa" grande={`${collegati.toLocaleString("it-IT")} di ${rete.totale.toLocaleString("it-IT")} collegati`}>
        {rete.isolati === 0 ? (
          <span className={SEGNO_OK}>✓ Router, switch e access point hanno tutti un collegamento</span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={SEGNO_ATTENZIONE}>▲ {conta(rete.isolati, "isolato", "isolati")}</span>
            <span className="text-muted-foreground">non so a cosa {rete.isolati === 1 ? "è attaccato" : "sono attaccati"}</span>
            <Link href="/topology/dati#isolati" className={COLLEGAMENTO_TESTATA}>Quali ▸</Link>
          </span>
        )}
      </RiquadroTestata>
      {c.staleLinks > 0 && (
        <RiquadroTestata titolo={`Non visti da più di ${conta(staleDays, "giorno", "giorni")}`} grande={conta(c.staleLinks, "collegamento", "collegamenti")}>
          <span className="text-muted-foreground">In mappa restano, tratteggiati.</span>{" "}
          <Link href="/topology/dati#non-visti" className={COLLEGAMENTO_TESTATA}>Quali ▸</Link>
        </RiquadroTestata>
      )}
      {c.unmatchedNeighbors > 0 && (
        <RiquadroTestata titolo="Vicini annunciati che non riconosco" grande={conta(c.unmatchedNeighbors, "vicino", "vicini")}>
          <span className="text-muted-foreground">Uno switch li annuncia, ma non so quale apparato sono.</span>{" "}
          <Link href="/topology/dati#vicini" className={COLLEGAMENTO_TESTATA}>Quali ▸</Link>
        </RiquadroTestata>
      )}
    </div>
  );
}
