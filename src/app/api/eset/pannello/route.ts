/**
 * GET /api/eset/pannello?vista=… — i dati delle cinque pagine «ESET» (02/12/2026, piano 2026-12-02-eset-esva-in-ipam,
 * Task E4). Sola lettura, per chiunque sia entrato; il cliente è quello della sessione.
 *
 * Viste: `panoramica`, `andamento` (`giorni` = 30, 90, 365, 0 per tutto), `giorno` (`g` = AAAA-MM-GG), `incidenti`,
 * `vulnerabilita` (con `oggetto` e `versione`: il dettaglio di un programma), `patch`, `macchine`.
 * Modulo spento per il cliente → 404 con il motivo: la voce di menu non c'è, la pagina lo dice.
 */
import { NextResponse } from "next/server";
import { requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { assicuraSchemaEset, esetDaDalinkAcceso } from "@/lib/integrations/eset-dalink";
import {
  andamentoEset, dettaglioVulnProgramma, giornoEset, incidentiERilevamenti, macchineEset, panoramicaEset, patchEset,
  testataEset, vulnPerProgramma,
} from "@/lib/integrations/eset-pannello";

const GIORNI_AMMESSI = new Set([0, 30, 90, 365]);

export async function GET(request: Request) {
  const session = await requireAuth();
  if (isAuthError(session)) return session;
  const q = new URL(request.url).searchParams;
  const vista = q.get("vista") ?? "panoramica";
  return withTenantFromSession(() => {
    const tenant = getCurrentTenantCode();
    if (!tenant) return NextResponse.json({ error: "nessun cliente in sessione" }, { status: 400 });
    const db = getTenantDb(tenant);
    assicuraSchemaEset(db);
    if (!esetDaDalinkAcceso(db)) {
      return NextResponse.json({ error: "Il modulo ESET non è attivo per questo cliente: si accende da Impostazioni → Moduli." }, { status: 404 });
    }
    const ora = new Date();
    switch (vista) {
      case "panoramica":
        return NextResponse.json(panoramicaEset(db, ora));
      case "andamento": {
        const giorni = Number(q.get("giorni") ?? "30");
        if (!GIORNI_AMMESSI.has(giorni)) return NextResponse.json({ error: "periodo non valido" }, { status: 400 });
        return NextResponse.json({ giorni: andamentoEset(db, ora, giorni) });
      }
      case "giorno": {
        const g = q.get("g") ?? "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(g)) return NextResponse.json({ error: "giorno non valido" }, { status: 400 });
        return NextResponse.json(giornoEset(db, g));
      }
      case "incidenti":
        return NextResponse.json({ testata: testataEset(db, ora), righe: incidentiERilevamenti(db) });
      case "vulnerabilita": {
        const oggetto = q.get("oggetto");
        if (oggetto !== null) return NextResponse.json({ cve: dettaglioVulnProgramma(db, oggetto, q.get("versione") ?? "") });
        return NextResponse.json({ testata: testataEset(db, ora), gruppi: vulnPerProgramma(db) });
      }
      case "patch":
        return NextResponse.json({ testata: testataEset(db, ora), ...patchEset(db) });
      case "macchine":
        return NextResponse.json({ testata: testataEset(db, ora), ...macchineEset(db, ora) });
      default:
        return NextResponse.json({ error: "vista sconosciuta" }, { status: 400 });
    }
  });
}
