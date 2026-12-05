import { Suspense } from "react";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { Eraser, MonitorSmartphone, Pencil, Wand2 } from "lucide-react";
import { Casa } from "@/components/cliente/casa";
import { ComponiVetrina } from "@/components/vetrina/componi-vetrina";
import { getUserCount } from "@/lib/db";
import { contestoDashboard } from "@/lib/cliente/contesto";

export const dynamic = "force-dynamic";

// Una classe scritta, non `buttonVariants()`: quella vive in un file «use client» e chiamarla da una
// pagina server fa fallire la build (02/12/2026: tre aggiornamenti dell'IPAM di Domarc tornati indietro).
const PULSANTE =
  "inline-flex items-center gap-1.5 self-center rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-sm hover:bg-muted [&_svg]:size-4";
// Quello scelto: pieno, navy su ciano (si distingue anche per luminanza, non solo per tinta).
const PULSANTE_SCELTO =
  "inline-flex items-center gap-1.5 self-center rounded-md border border-primary bg-primary px-3 py-1.5 text-sm font-bold text-[#0D2537] shadow-sm [&_svg]:size-4";

/**
 * La Dashboard: dal 02/12/2026 è la casa a riquadri che stava in «Vista cliente» (Riccardo: «inutile tenerne
 * due»). La compone solo l'amministratore («Componi»), gli altri la vedono uguale. I collegamenti dei riquadri
 * portano alle pagine di gestione; l'utente «Cliente» la vede in /cliente, con i collegamenti alle sue pagine.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Senza utenti si va alla configurazione iniziale (hub, niente cliente).
  if (getUserCount() === 0) redirect("/setup");
  const sp = await searchParams;
  const componi = sp.componi === "1";
  const c = await contestoDashboard();
  // In «Componi» si sceglie quale si sistema: quella di tutti o quella senza accesso (02/12/2026, tavola oggetto 6).
  const vetrina = c.amministratore && componi && sp.vetrina === "1";
  return (
    <div className="space-y-3">
      {/* Riccardo, 14/11/2026: niente scritta «Dashboard» (la dice già il menu). */}
      <h1 className="sr-only">Dashboard</h1>
      {c.amministratore && !componi && (
        <div className="nascosto-stampa flex flex-wrap items-center justify-end gap-2">
          <Link href="/settings?tab=sistema#configurazione-guidata" className={PULSANTE}>
            <Wand2 aria-hidden />
            Configurazione guidata
          </Link>
          <Link href="/settings?tab=sistema#pulizia-host" className={PULSANTE}>
            <Eraser aria-hidden />
            Pulizia host
          </Link>
          <Link href="/?componi=1" className={PULSANTE} title="Sposta, ridimensiona, nascondi o aggiungi i riquadri. Lo vede chiunque apra la Dashboard di questo cliente.">
            <Pencil aria-hidden />
            Componi
          </Link>
          <Link href="/?componi=1&vetrina=1" className={PULSANTE} title="La dashboard che si apre con un indirizzo, senza nome e password: solo numeri. Nasce spenta.">
            <MonitorSmartphone aria-hidden />
            Senza accesso
          </Link>
        </div>
      )}
      {c.amministratore && componi && (
        <div className="nascosto-stampa flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Sto componendo:</span>
          <Link href="/?componi=1" className={vetrina ? PULSANTE : PULSANTE_SCELTO} aria-current={vetrina ? undefined : "page"}>
            Dashboard di tutti
          </Link>
          <Link href="/?componi=1&vetrina=1" className={vetrina ? PULSANTE_SCELTO : PULSANTE} aria-current={vetrina ? "page" : undefined}>
            Dashboard senza accesso
          </Link>
        </div>
      )}
      {/* Menu e pulsanti si vedono subito; i riquadri arrivano quando sono pronti (05/12/2026, Dashboard lenta). */}
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Carico i riquadri…</p>}>
        {vetrina ? <ComponiVetrina c={c} /> : <Casa c={c} dove="dashboard" componi={componi} />}
      </Suspense>
    </div>
  );
}
