import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SchermoUfficio } from "@/components/vetrina/schermo-ufficio";
import { contestoDashboard } from "@/lib/cliente/contesto";
import { schermoVetrina } from "@/lib/vetrina/fonti-schermo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Anteprima · schermo in ufficio", robots: { index: false, follow: false } };

/**
 * Anteprima a schermo intero della dashboard senza accesso, per l'amministratore in sessione (05/12/2026): la stessa
 * pagina che vedrà lo schermo in ufficio, anche con la vetrina spenta. Serve l'accesso (non è `/vetrina/<chiave>`).
 */
export default async function AnteprimaVetrina() {
  const c = await contestoDashboard();
  if (!c.amministratore) notFound();
  const schermo = await schermoVetrina(c.tenantCode);
  return (
    <main>
      <SchermoUfficio s={schermo} />
    </main>
  );
}
