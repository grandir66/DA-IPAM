/**
 * Modello di catalogo di un apparato, per il pannello frontale (30/11/2026):
 * GET /api/devices/[id]/modello-porte → RispostaModelloPorte.
 * Sola lettura con la sessione; 404 apparato assente. `trovato: null` = modello non riconosciuto
 * (o catalogo assente): il pannello resta quello generico.
 */
import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getNetworkDeviceById } from "@/lib/db-tenant";
import { catalogoDisponibile, trovaModello, type ModelloTrovato } from "@/lib/catalogo-porte/catalogo";

export interface RispostaModelloPorte {
  trovato: ModelloTrovato | null;
  /** false = l'artefatto `data/catalogo-porte.json.gz` manca o non si legge su questa installazione. */
  catalogo: boolean;
}

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteParams) {
  const authCheck = await requireAuth();
  if (isAuthError(authCheck)) return authCheck;
  const { id } = await params;
  const deviceId = Number(id);
  if (!Number.isInteger(deviceId) || deviceId <= 0) {
    return NextResponse.json({ error: "ID non valido" }, { status: 400 });
  }
  return withTenantFromSession(() => {
    const device = getNetworkDeviceById(deviceId);
    if (!device) return NextResponse.json({ error: "Apparato non trovato" }, { status: 404 });
    const body: RispostaModelloPorte = {
      trovato: trovaModello({ vendor: device.vendor, model: device.model, part_number: device.part_number, sysdescr: device.sysdescr }),
      catalogo: catalogoDisponibile(),
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  });
}
