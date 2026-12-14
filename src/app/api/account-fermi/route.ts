import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { SOGLIA_PREDEFINITA, giorniFermo, leggiAccountAd, scegliFermi, vivoInRete } from "@/lib/ad-fermi/account-fermi";

export const dynamic = "force-dynamic";

const campo = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  // Un valore che comincia con = + - @ in Excel diventa una formula: si neutralizza.
  const sicuro = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(sicuro) ? `"${sicuro.replace(/"/g, '""')}"` : sicuro;
};

/** GET /api/account-fermi?giorni=60&tipo=utente|computer — l'elenco «Account fermi» in CSV, da dare all'IT del cliente. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const q = new URL(req.url).searchParams;
  const giorni = Math.min(3650, Math.max(1, Number(q.get("giorni")) || SOGLIA_PREDEFINITA));
  const tipo = q.get("tipo");
  return withTenantFromSession(async () => {
    try {
      const adesso = Date.now();
      const righe = scegliFermi(leggiAccountAd(), giorni, adesso).filter((a) => !tipo || a.tipo === tipo);
      const testo = ["account;tipo;descrizione;ou;ultimo_accesso;giorni_fermo;stato;risponde_in_rete;ip",
        ...righe.map((a) => [a.nome, a.tipo, a.descrizione, a.ou, a.ultimoAccesso ?? "mai", giorniFermo(a, adesso) ?? "", a.attivo ? "attivo" : "disattivo", vivoInRete(a, adesso) ? "si" : "", a.ip].map(campo).join(";"))].join("\n");
      return new NextResponse(`﻿${testo}\n`, { headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="account-fermi-${giorni}g.csv"` } });
    } catch (e) {
      console.error("[account-fermi] elenco:", e instanceof Error ? e.message : "sconosciuto");
      return NextResponse.json({ error: "Account non letti" }, { status: 500 });
    }
  });
}
