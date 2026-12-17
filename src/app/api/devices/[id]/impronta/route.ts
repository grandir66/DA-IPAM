/**
 * GET: l'impronta del certificato dell'apparato, letta adesso senza login (17/12/2026). Non salva niente: la conferma
 * passa da PUT /api/devices/[id] con `tls_sha256`, così la scelta resta di chi la guarda.
 */
import { NextResponse } from "next/server";
import { getNetworkDeviceById } from "@/lib/db";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { leggiImpronta } from "@/lib/acquisition/impronta-tls";

const MOTIVI: Record<string, string> = {
  TLS_TIMEOUT: "l'apparato non risponde in 8 secondi",
  TLS_CONNECTION_FAILED: "collegamento TLS non riuscito",
  TLS_NO_CERTIFICATE: "l'apparato non presenta un certificato",
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withTenantFromSession(async () => {
    const adminCheck = await requireAdmin();
    if (isAuthError(adminCheck)) return adminCheck;
    const { id } = await params;
    const device = getNetworkDeviceById(Number(id));
    if (!device) return NextResponse.json({ error: "Dispositivo non trovato" }, { status: 404 });
    const porta = Number(new URL(request.url).searchParams.get("porta") ?? 443);
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) return NextResponse.json({ error: "Porta non valida" }, { status: 400 });
    const host = device.host.includes("://") ? new URL(device.host).hostname : device.host.split(":")[0];
    try {
      return NextResponse.json({ ...(await leggiImpronta(host, porta)), salvata: device.tls_sha256 ?? null }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      const codice = e instanceof Error ? e.message : "";
      return NextResponse.json({ error: `Impronta non letta: ${MOTIVI[codice] ?? "errore sconosciuto"}` }, { status: 502 });
    }
  });
}
