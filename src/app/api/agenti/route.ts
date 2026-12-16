import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { getServerTenantCode, withTenantFromSession } from "@/lib/api-tenant";
import { getTenantDb } from "@/lib/db-tenant";
import { NO_STORE } from "@/lib/controllers/route-helpers";
import { AGENTI, filtra, nelPeriodo, ordina, statoTesto, type Computer } from "@/lib/agenti/copertura";
import { leggiFiltri } from "@/lib/agenti/filtri";
import { leggiCopertura, leggiUtenti } from "@/lib/agenti/lettura";

export const dynamic = "force-dynamic";

const campo = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  // Un valore che comincia con = + - @ in Excel diventa una formula: si neutralizza.
  const sicuro = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(sicuro) ? `"${sicuro.replace(/"/g, '""')}"` : sicuro;
};

/** GET /api/agenti?tipo=&os=&manca=&q=&tutti=1 — l'elenco «Agenti» in CSV, con gli stessi filtri della pagina. */
export async function GET(req: Request) {
  const s = await requireAdmin();
  if (isAuthError(s)) return s;
  const f = leggiFiltri(Object.fromEntries(new URL(req.url).searchParams));
  return withTenantFromSession(async () => {
    try {
      const db = getTenantDb(await getServerTenantCode());
      const adesso = Date.now();
      const c = leggiCopertura(db, adesso);
      const utenti = leggiUtenti(db);
      const colonne = AGENTI.filter((a) => c.letti.includes(a.id));
      const utente = (x: Computer) => x.hostIds.map((id) => utenti.get(id)).find((y) => y);
      const righe = ordina(filtra(nelPeriodo(c.computer, f.tutti, adesso), f), f.ord ?? "", f.giu ?? false, (x) => utente(x)?.nome ?? null).map((x) => {
        const u = utente(x);
        return [x.nome, x.ip, x.altriIp.join(" "), x.segno, x.sistema, x.sistemaFonte, x.tipo, u?.nome ?? "", u?.come ?? "", ...colonne.map((a) => statoTesto(x.agenti[a.id], a.id)), x.visto ?? "mai", x.vistoDa].map(campo).join(";");
      });
      const testo = [["computer", "ip", "altri_ip", "segno", "sistema", "sistema_da", "tipo", "utente", "come", ...colonne.map((a) => a.nome.toLowerCase()), "visto_utc", "visto_da"].join(";"), ...righe].join("\n");
      return new NextResponse(`﻿${testo}\n`, { headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="agenti.csv"' } });
    } catch (e) {
      console.error("[agenti] elenco:", e instanceof Error ? e.message : "sconosciuto");
      return NextResponse.json({ error: "Agenti non letti" }, { status: 500 });
    }
  });
}
