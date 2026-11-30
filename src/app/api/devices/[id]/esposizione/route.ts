/**
 * Esposizione verso internet di un apparato (01/12/2026), calcolata dall'ultima copia della configurazione: nessun
 * accesso all'apparato. Solo amministratore, come le copie da cui deriva.
 *
 * GET /api/devices/[id]/esposizione → RispostaEsposizione
 */
import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getNetworkDeviceById } from "@/lib/db-tenant";
import { elencoVersioni, testoVersione } from "@/lib/config-versioni/db";
import { marcaConfigurazione, type MarcaConfigurazione } from "@/lib/config-versioni/normalizza";
import { calcolaEsposizione } from "@/lib/esposizione";
import type { Esposizione } from "@/lib/esposizione/tipi";

export interface RispostaEsposizione {
  marca: MarcaConfigurazione | null;
  /** La copia da cui è calcolata; null se l'apparato non ne ha ancora. */
  copia: { id: number; letta_il: string } | null;
  esposizione: Esposizione | null;
}

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteParams) {
  const authCheck = await requireAdmin();
  if (isAuthError(authCheck)) return authCheck;
  const deviceId = Number((await params).id);
  if (!Number.isInteger(deviceId) || deviceId <= 0) return NextResponse.json({ error: "ID non valido" }, { status: 400 });
  return withTenantFromSession(() => {
    const device = getNetworkDeviceById(deviceId);
    if (!device) return NextResponse.json({ error: "Apparato non trovato" }, { status: 404 });
    const marca = marcaConfigurazione(device.vendor);
    const ultima = marca ? elencoVersioni(deviceId)[0] : undefined;
    const t = ultima ? testoVersione(deviceId, ultima.id) : null;
    const body: RispostaEsposizione = {
      marca,
      copia: t ? { id: t.versione.id, letta_il: t.versione.letta_il } : null,
      esposizione: marca && t ? calcolaEsposizione(marca, t.testo) : null,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  });
}
