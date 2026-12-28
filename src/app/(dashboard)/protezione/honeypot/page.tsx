import { auth } from "@/lib/auth";
import { SoloAdmin } from "@/components/protezione/pezzi";
import { eAdmin } from "@/lib/permessi/ruolo";
import { HoneypotClient } from "./honeypot-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Honeypot distribuiti — DA-IPAM" };

/** «Honeypot distribuiti» (Riccardo, 28/12/2026; tavola `docs/proposte/2026-12-28-tavola-honeypot-distribuiti.html`). */
export default async function HoneypotPage() {
  const ruolo = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (!eAdmin(ruolo)) return <SoloAdmin />;
  return (
    <div className="space-y-3">
      <h1 className="sr-only">Honeypot distribuiti</h1>
      <HoneypotClient />
    </div>
  );
}
