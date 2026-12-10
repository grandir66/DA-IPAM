import { getServerTenantCode } from "@/lib/api-tenant";
import { withTenant } from "@/lib/db-tenant";
import { auth } from "@/lib/auth";
import { inizialeTraffico } from "@/lib/elenchi-memoria";
import { TrafficoClient } from "./traffico-client";

export const dynamic = "force-dynamic";

export default async function TrafficoPage() {
  const tenantCode = await getServerTenantCode();
  const iniziale = withTenant(tenantCode, () => inizialeTraffico());
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Traffico</h1>
      <TrafficoClient iniziale={iniziale} admin={ruolo === "admin" || ruolo === "superadmin"} />
    </div>
  );
}
