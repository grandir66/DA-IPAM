import { auth } from "@/lib/auth";
import { AvvisiClient } from "./avvisi-client";

export const dynamic = "force-dynamic";

export default async function AvvisiDiRetePage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Avvisi di rete</h1>
      <AvvisiClient admin={ruolo === "admin" || ruolo === "superadmin"} />
    </div>
  );
}
