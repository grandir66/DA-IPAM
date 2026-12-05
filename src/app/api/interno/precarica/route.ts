import { timingSafeEqual } from "node:crypto";
import { precaricaDashboard } from "@/lib/dashboard/precarica";

export const dynamic = "force-dynamic";

/**
 * Preriscaldamento della Dashboard, chiamato solo da `server.ts` sulla stessa macchina (05/12/2026).
 * Niente sessione: la chiave è generata a ogni avvio in `DA_PRECARICA_CHIAVE` e non esce dal processo.
 * Senza chiave configurata o con chiave sbagliata risponde 404, come una rotta che non c'è.
 */
export async function POST(req: Request): Promise<Response> {
  const attesa = process.env.DA_PRECARICA_CHIAVE ?? "";
  const data = req.headers.get("x-da-precarica") ?? "";
  const a = Buffer.from(attesa);
  const b = Buffer.from(data);
  if (attesa.length < 32 || a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response("Not Found", { status: 404 });
  }
  const esito = await precaricaDashboard();
  return Response.json(esito);
}
