import { notFound } from "next/navigation";
import { ModuloDaAttivare } from "@/components/moduli/da-attivare";
import { prodottoDaAttivare } from "@/lib/modules/da-attivare";
import { getCurrentTenantCode } from "@/lib/db-tenant";

// La pagina di un modulo non attivo (Riccardo, 05/12/2026, tavola `2026-12-05-moduli-da-attivare`, oggetti 2-3):
// cosa fa, un'anteprima grigia con numeri d'esempio, cosa serve e «Chiedi informazioni a Domarc».
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ chiave: string }> }) {
  const p = prodottoDaAttivare((await params).chiave);
  return { title: `${p?.nome ?? "Modulo"} · da attivare — DA-IPAM` };
}

export default async function Pagina({ params }: { params: Promise<{ chiave: string }> }) {
  const p = prodottoDaAttivare((await params).chiave);
  if (!p) notFound();
  let cliente: string | null = null;
  try { cliente = getCurrentTenantCode(); } catch { cliente = null; }
  return <ModuloDaAttivare prodotto={p} cliente={cliente && cliente !== "__ALL__" ? cliente : null} />;
}
