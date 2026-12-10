import { NextResponse } from "next/server";
import { requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode } from "@/lib/db-tenant";
import { getTenantByCode } from "@/lib/db-hub";
import { csvReport } from "@/lib/report/csv";
import { pdfReport } from "@/lib/report/pdf";
import { giornoPerFile, MAX_RIGHE_PDF, RichiestaReportSchema } from "@/lib/report/tipi";

/**
 * Report di un elenco in CSV o in PDF (Riccardo, 08/12/2026).
 * POST /api/report/esporta — la pagina manda colonne e righe già filtrate e ordinate; qui si impagina soltanto.
 * Nessuna lettura dei dati del cliente: dal database esce solo il suo nome, per l'intestazione.
 * Solo amministratori, come le altre esportazioni (piano di sicurezza 14/11, P0-1).
 */
export async function POST(request: Request) {
  return withTenantFromSession(async () => {
    const auth = await requireAdmin();
    if (isAuthError(auth)) return auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON non valido" }, { status: 400 });
    }
    const parsed = RichiestaReportSchema.safeParse(body);
    if (!parsed.success) {
      const primo = parsed.error.issues[0];
      return NextResponse.json({ error: primo ? `Report non valido: ${primo.message}` : "Report non valido" }, { status: 400 });
    }
    const r = parsed.data;
    const adesso = new Date();
    const nome = `${r.nomeFile}-${giornoPerFile(adesso)}`;

    if (r.formato === "csv") {
      return new NextResponse(csvReport(r.colonne, r.righe), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${nome}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (r.righe.length > MAX_RIGHE_PDF) {
      return NextResponse.json(
        { error: `Il PDF arriva a ${MAX_RIGHE_PDF.toLocaleString("it-IT")} righe, qui sono ${r.righe.length.toLocaleString("it-IT")}: restringi i filtri o scarica il CSV.` },
        { status: 413 },
      );
    }
    const codice = getCurrentTenantCode();
    const cliente = (codice ? getTenantByCode(codice)?.ragione_sociale : null) || codice || "Cliente";
    const pdf = await pdfReport({
      cliente,
      titolo: r.titolo,
      filtri: r.filtri,
      ordinamento: r.ordinamento,
      utente: auth.user?.name || "utente",
      generatoIl: adesso,
      colonne: r.colonne,
      righe: r.righe,
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nome}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
