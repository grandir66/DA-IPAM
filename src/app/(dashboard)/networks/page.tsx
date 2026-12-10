import { NetworksListClient } from "./networks-list-client";
import { getServerTenantCode } from "@/lib/api-tenant";
import { withTenant } from "@/lib/db-tenant";
import { auth } from "@/lib/auth";
import { elencoSubnet } from "@/lib/elenchi-memoria";
import { reteSenzaSegreti, ruoloAdmin } from "@/lib/networks/senza-segreti";

export default async function NetworksPage() {
  const tenantCode = await getServerTenantCode();
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  // La community SNMP non arriva al browser di chi non è admin (P0-1, 14/11).
  // Reti, router, proposte e host della mappa: tenuti un minuto (`elenchi-memoria.ts`), buttati a ogni scrittura.
  const elenco = withTenant(tenantCode, () => elencoSubnet());
  const networks = elenco.reti.map(
    (n) => reteSenzaSegreti(n as unknown as Record<string, unknown>, ruoloAdmin(ruolo)) as unknown as typeof n,
  );
  const { routers, proposte, hostMappa } = elenco;
  return (
    <NetworksListClient
      initialNetworks={networks}
      routers={routers}
      hostMappa={hostMappa}
      proposte={proposte}
    />
  );
}
