/**
 * Sicurezza › Esposizione (01/12/2026, Riccardo): cosa i router e i firewall aprono verso internet, per tutta
 * l'installazione e non nella scheda di un apparato. Le voci uguali su più apparati sono una riga sola. Letto dalle
 * ultime copie della configurazione (nessun accesso agli apparati). Solo amministratore.
 */
import { auth } from "@/lib/auth";
import { getServerTenantCode } from "@/lib/api-tenant";
import { eAdmin } from "@/lib/permessi/ruolo";
import { withTenant } from "@/lib/db-tenant";
import { quadroEsposizione } from "@/lib/esposizione/apparati";
import { usoDellePubblicazioni } from "@/lib/traffico/nat";
import { QuadroEsposizioneVista } from "@/components/esposizione/quadro";

export const dynamic = "force-dynamic";
export const metadata = { title: "Esposizione verso internet — DA-IPAM" };

export default async function EsposizionePage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Esposizione verso internet</h1>
        <p className="text-sm text-muted-foreground">Pagina riservata agli amministratori di questa istanza.</p>
      </div>
    );
  }
  const { quadro, uso } = withTenant(await getServerTenantCode(), () => {
    const q = quadroEsposizione();
    // Pubblicazioni usate davvero (01/12): lo dice il firewall coi flussi. Se la lettura fallisce la pagina resta com'era.
    let usate: Record<string, number> | null = null;
    try {
      usate = usoDellePubblicazioni(q.righe.map((r) => r.voce));
    } catch (e) {
      console.warn("[esposizione] uso delle pubblicazioni non letto:", e instanceof Error ? e.message : e);
    }
    return { quadro: q, uso: usate };
  });
  return <QuadroEsposizioneVista quadro={quadro} uso={uso} />;
}
