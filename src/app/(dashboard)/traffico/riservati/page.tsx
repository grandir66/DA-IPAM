import { auth } from "@/lib/auth";
import { RiservatiClient } from "./riservati-client";

export const dynamic = "force-dynamic";

export default async function ValoriRiservatiPage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Valori riservati</h1>
      <RiservatiClient admin={ruolo === "admin" || ruolo === "superadmin"} />
    </div>
  );
}
