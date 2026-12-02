import Link from "next/link";
import { redirect } from "next/navigation";
import { Eraser, Pencil, Wand2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Casa } from "@/components/cliente/casa";
import { getUserCount } from "@/lib/db";
import { contestoDashboard } from "@/lib/cliente/contesto";

export const dynamic = "force-dynamic";

const PULSANTE = buttonVariants({ variant: "outline", size: "sm" });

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
  const componi = (await searchParams).componi === "1";
  const c = await contestoDashboard();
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
        </div>
      )}
      <Casa c={c} dove="dashboard" componi={componi} />
    </div>
  );
}
