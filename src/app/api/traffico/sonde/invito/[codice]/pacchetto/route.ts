import { pacchettoInvito } from "@/lib/traffico/invito-rotte";

/**
 * GET /api/traffico/sonde/invito/<codice>/pacchetto — SENZA sessione (ADR 0047): la apre il solo codice dell'invito.
 * Freno, 404 identico e tutto il resto stanno in `invito-rotte.ts`.
 */
export async function GET(req: Request, { params }: { params: Promise<{ codice: string }> }) {
  return pacchettoInvito((await params).codice, req);
}
