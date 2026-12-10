import { auth } from "@/lib/auth";
import { RegoleClient } from "./regole-client";

export const dynamic = "force-dynamic";

export default async function RegolePage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Regole</h1>
      <RegoleClient admin={ruolo === "admin" || ruolo === "superadmin"} />
    </div>
  );
}
