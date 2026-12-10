import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  getInventoryAssetById,
  updateInventoryAsset,
  deleteInventoryAsset,
} from "@/lib/db";
import { InventoryAssetSchema } from "@/lib/validators";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { dbCliente } from "@/lib/assegnatari/db";
import { segnaEscluso } from "@/lib/inventory/regola-asset";
import { daAsset } from "@/lib/inventory/un-valore";

const NO_CACHE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withTenantFromSession(async () => {
    try {
      const { id } = await params;
      const asset = getInventoryAssetById(Number(id));
      if (!asset) {
        return NextResponse.json({ error: "Asset non trovato" }, { status: 404 });
      }
      return NextResponse.json(asset, { headers: NO_CACHE_HEADERS });
    } catch (error) {
      console.error("Error fetching inventory asset:", error);
      return NextResponse.json({ error: "Errore nel recupero dell'asset" }, { status: 500 });
    }
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withTenantFromSession(async () => {
    // requireAdmin: PATCH muta l'asset inventario (coerente col DELETE sotto).
    const adminCheck = await requireAdmin();
    if (isAuthError(adminCheck)) return adminCheck;
    try {
      const { id } = await params;
      const asset = getInventoryAssetById(Number(id));
      if (!asset) {
        return NextResponse.json({ error: "Asset non trovato" }, { status: 404 });
      }
      const body = await request.json();
      const parsed = InventoryAssetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Dati non validi" },
          { status: 400 }
        );
      }
      const session = await auth();
      const auditUserId = session?.user?.id ? Number(session.user.id) : null;
      const updated = updateInventoryAsset(Number(id), parsed.data, auditUserId);
      // Un valore solo (08/12/2026): seriale, ubicazione e persona passano all'apparato.
      if (updated) daAsset(dbCliente(), asset, updated, session?.user?.name ?? session?.user?.email ?? "asset");
      return NextResponse.json(updated);
    } catch (error) {
      console.error("Error updating inventory asset:", error);
      return NextResponse.json({ error: "Errore nell'aggiornamento dell'asset" }, { status: 500 });
    }
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return withTenantFromSession(async () => {
    try {
      const adminCheck = await requireAdmin();
      if (isAuthError(adminCheck)) return adminCheck;
      const { id } = await params;
      const session = await auth();
      const auditUserId = session?.user?.id ? Number(session.user.id) : null;
      // «Non è un asset» (08/12/2026): la riga d'host o d'apparato resta fuori dalla regola apparato → asset.
      const prima = getInventoryAssetById(Number(id));
      const deleted = deleteInventoryAsset(Number(id), auditUserId);
      if (deleted && prima) segnaEscluso(dbCliente(), { host_id: prima.host_id ?? null, network_device_id: prima.network_device_id ?? null });
      if (!deleted) {
        return NextResponse.json({ error: "Asset non trovato" }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Error deleting inventory asset:", error);
      return NextResponse.json({ error: "Errore nell'eliminazione dell'asset" }, { status: 500 });
    }
  });
}
