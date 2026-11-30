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
  const quadro = withTenant(await getServerTenantCode(), () => quadroEsposizione());
  return <QuadroEsposizioneVista quadro={quadro} />;
}
