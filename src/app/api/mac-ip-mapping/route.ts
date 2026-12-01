import { NextResponse } from "next/server";
import { getMacIpMappings } from "@/lib/db";
import { getMacIpRiepilogo } from "@/lib/db-tenant";
import { withTenantFromSession } from "@/lib/api-tenant";

export async function GET(request: Request) {
  return withTenantFromSession(async () => {
    try {
      const { searchParams } = new URL(request.url);
    // La testata di «Indirizzi e MAC»: i numeri, senza le righe.
    if (searchParams.get("riepilogo") === "1") return NextResponse.json(getMacIpRiepilogo());
    const networkId = searchParams.get("network_id");
    const source = searchParams.get("source") as "arp" | "dhcp" | "host" | "switch" | null;
    const q = searchParams.get("q");
    const limit = searchParams.get("limit");

    const mappings = getMacIpMappings({
      ...(networkId && { network_id: Number(networkId) }),
      ...(source && ["arp", "dhcp", "host", "switch"].includes(source) && { source }),
      ...(q && { q }),
      ...(searchParams.get("cambiati") === "1" && { cambiati: true }),
      ...(limit && { limit: Math.min(Number(limit) || 500, 1000) }),
    });
    return NextResponse.json(mappings);
  } catch (error) {
    console.error("Error fetching MAC-IP mappings:", error);
    return NextResponse.json({ error: "Errore nel recupero della tabella ARP" }, { status: 500 });
  }
  });
}
