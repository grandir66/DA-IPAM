import { registraSonda } from "@/lib/traffico/invito-rotte";

/**
 * POST /api/traffico/sonde/invito/<codice>/registra — SENZA sessione (ADR 0047): la apre il solo codice dell'invito.
 * Freno, 404 identico e tutto il resto stanno in `invito-rotte.ts`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ codice: string }> }) {
  return registraSonda((await params).codice, req);
}
