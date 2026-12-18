/**
 * POST /api/integrations/wazuh/agent-script
 *
 * Genera lo script di install dell'AGENTE Wazuh per Linux/macOS, puntando al
 * manager configurato (getWazuhConfig). Ritorna lo script come testo.
 * Body: { platform: 'linux' | 'macos' | 'windows', profilo?: { base, ruoli }, forma?: 'script' | 'gpo' | 'intune' }.
 * Auth: requireAdmin.
 *
 * Gruppi per tipologia (18/12/2026): `profilo` mette i gruppi nel comando (senza, `default` come prima); `gpo` rende lo
 * script di avvio idempotente, `intune` le righe dell'app Win32 in JSON. Per Windows l'MSI è della versione del server
 * quando la si legge. Nessun segreto: il server non usa la password di registrazione.
 */
import { NextResponse } from "next/server";
import { lookup } from "dns/promises";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { buildWazuhAgentScript, buildWazuhGpoScript, isWazuhAgentPlatform, righeIntune } from "@/lib/integrations/wazuh-agent-script";
import { famigliaDi, gruppiDi, profiloDa } from "@/lib/agenti/gruppo-wazuh";
import { infoServer } from "@/lib/agenti/installa-wazuh-coda";

export async function POST(request: Request) {
  const adminCheck = await requireAdmin();
  if (isAuthError(adminCheck)) return adminCheck;

  let body: { platform?: unknown; profilo?: unknown; forma?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body JSON non valido" }, { status: 400 });
  }

  const platform = typeof body.platform === "string" ? body.platform : "";
  if (!isWazuhAgentPlatform(platform)) {
    return NextResponse.json(
      { error: "platform non valida (linux|macos|windows)" },
      { status: 400 },
    );
  }
  const profilo = body.profilo === undefined ? null : profiloDa(body.profilo);
  if (body.profilo !== undefined && (!profilo || famigliaDi(profilo.base) !== platform)) {
    return NextResponse.json({ error: "Gruppo non valido per questo sistema" }, { status: 400 });
  }
  const forma = body.forma === "gpo" || body.forma === "intune" ? body.forma : "script";
  if (forma !== "script" && platform !== "windows") {
    return NextResponse.json({ error: "GPO e Intune valgono solo per Windows" }, { status: 400 });
  }
  const gruppi = profilo ? gruppiDi(profilo) : "default";

  const cfg = getWazuhConfig();
  if (!cfg.enabled || !cfg.url) {
    return NextResponse.json(
      { error: "Wazuh non configurato. Vai a Impostazioni → Moduli → Wazuh." },
      { status: 400 },
    );
  }

  let managerHost: string;
  try {
    managerHost = new URL(cfg.url).hostname;
  } catch {
    return NextResponse.json({ error: "URL manager Wazuh non valido" }, { status: 400 });
  }

  let managerIp: string | undefined;
  try {
    managerIp = (await lookup(managerHost)).address;
  } catch {
    managerIp = undefined;
  }

  try {
    const versione = platform === "windows" ? (await infoServer()).versione : null;
    if (forma === "intune") {
      return NextResponse.json({ ...righeIntune(managerHost, gruppi, versione), gruppi, versioneDelServer: versione !== null }, { headers: { "Cache-Control": "no-store" } });
    }
    const script = forma === "gpo"
      ? buildWazuhGpoScript(managerHost, managerIp, gruppi, versione)
      : buildWazuhAgentScript(platform, managerHost, managerIp, { gruppi, versione });
    const isWin = platform === "windows";
    return new NextResponse(script, {
      status: 200,
      headers: {
        "Content-Type": isWin ? "text/plain; charset=utf-8" : "text/x-shellscript; charset=utf-8",
        "Content-Disposition": `attachment; filename="${forma === "gpo" ? "avvio-gpo-wazuh" : "install-wazuh-agent"}-${profilo?.base ?? platform}.${isWin ? "ps1" : "sh"}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Errore generazione script" },
      { status: 400 },
    );
  }
}
