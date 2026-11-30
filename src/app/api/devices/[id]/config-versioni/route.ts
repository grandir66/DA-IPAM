/**
 * Versioni della configurazione di un apparato (30/11/2026). Solo amministratore, come lo scarico .rsc di oggi.
 *
 * GET  /api/devices/[id]/config-versioni              → RispostaVersioniConfig (elenco, ultima lettura, copie automatiche)
 * GET  /api/devices/[id]/config-versioni?versione=N   → { versione, testo } (testo normalizzato e mascherato)
 * POST /api/devices/[id]/config-versioni { azione: "leggi" }                      → legge adesso e salva se è cambiata
 * POST /api/devices/[id]/config-versioni { azione: "automatiche", accese: bool }  → interruttore delle copie automatiche
 * POST /api/devices/[id]/config-versioni { azione: "avviso", accese: bool }       → interruttore dell'avviso al cambio
 */
import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getNetworkDeviceById } from "@/lib/db-tenant";
import { conLucchettoApparato } from "@/lib/devices/lucchetto-apparato";
import { avvisoCambioAcceso, copieAutomaticheAccese, elencoVersioni, impostaAvvisoCambio, impostaCopieAutomatiche, testoVersione, ultimaLettura, type UltimaLettura, type VersioneConfig } from "@/lib/config-versioni/db";
import { copiaConfigurazione } from "@/lib/config-versioni/lettura";
import { marcaConfigurazione, type MarcaConfigurazione } from "@/lib/config-versioni/normalizza";

export interface RispostaVersioniConfig {
  marca: MarcaConfigurazione | null;
  versioni: VersioneConfig[];
  ultima: UltimaLettura | null;
  automatiche: boolean;
  avviso: boolean;
}

type RouteParams = { params: Promise<{ id: string }> };
const NO_STORE = { "Cache-Control": "no-store" };

async function idValido(params: RouteParams["params"]): Promise<number | null> {
  const n = Number((await params).id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request, { params }: RouteParams) {
  const authCheck = await requireAdmin();
  if (isAuthError(authCheck)) return authCheck;
  const deviceId = await idValido(params);
  if (!deviceId) return NextResponse.json({ error: "ID non valido" }, { status: 400 });
  return withTenantFromSession(() => {
    const device = getNetworkDeviceById(deviceId);
    if (!device) return NextResponse.json({ error: "Apparato non trovato" }, { status: 404 });
    const v = new URL(request.url).searchParams.get("versione");
    if (v !== null) {
      const t = testoVersione(deviceId, Number(v));
      if (!t) return NextResponse.json({ error: "Versione non trovata" }, { status: 404 });
      return NextResponse.json(t, { headers: NO_STORE });
    }
    const body: RispostaVersioniConfig = {
      marca: marcaConfigurazione(device.vendor),
      versioni: elencoVersioni(deviceId),
      ultima: ultimaLettura(deviceId),
      automatiche: copieAutomaticheAccese(),
      avviso: avvisoCambioAcceso(),
    };
    return NextResponse.json(body, { headers: NO_STORE });
  });
}

export async function POST(request: Request, { params }: RouteParams) {
  const authCheck = await requireAdmin();
  if (isAuthError(authCheck)) return authCheck;
  const deviceId = await idValido(params);
  if (!deviceId) return NextResponse.json({ error: "ID non valido" }, { status: 400 });
  const corpo = (await request.json().catch(() => null)) as { azione?: unknown; accese?: unknown } | null;
  return withTenantFromSession(async () => {
    const device = getNetworkDeviceById(deviceId);
    if (!device) return NextResponse.json({ error: "Apparato non trovato" }, { status: 404 });
    if (corpo?.azione === "automatiche" && typeof corpo.accese === "boolean") {
      impostaCopieAutomatiche(corpo.accese);
      return NextResponse.json({ automatiche: corpo.accese });
    }
    if (corpo?.azione === "avviso" && typeof corpo.accese === "boolean") {
      impostaAvvisoCambio(corpo.accese);
      return NextResponse.json({ avviso: corpo.accese });
    }
    if (corpo?.azione !== "leggi") return NextResponse.json({ error: "Azione non valida" }, { status: 400 });
    if (!marcaConfigurazione(device.vendor)) return NextResponse.json({ error: "Marca non supportata per le copie della configurazione" }, { status: 400 });
    const utente = authCheck.user.name ?? authCheck.user.email ?? null;
    const r = await conLucchettoApparato(deviceId, () => copiaConfigurazione(device, "manuale", utente));
    if (r.stato === "occupato") return NextResponse.json({ error: "L'apparato è già in lettura: riprova fra poco" }, { status: 409 });
    if (!r.valore.ok) return NextResponse.json({ error: r.valore.errore }, { status: 502 });
    return NextResponse.json(r.valore);
  });
}
