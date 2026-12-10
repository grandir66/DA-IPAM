import { NextResponse, type NextRequest } from "next/server";
import { requireAuth, requireAdmin, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession, getServerTenantCode } from "@/lib/api-tenant";
import { getTenantDb } from "@/lib/db-tenant";
import { contaDaVedere, segnaVisti } from "@/lib/cambiamenti/elenco";

/**
 * Il conto tenuto in memoria per un minuto, per cliente. Il menù lo chiede a ogni pagina e il calcolo rilegge
 * tutte le fonti dei cambiamenti: il 10/12/2026 su un'installazione con un database da 500 MB costava più di
 * 2 secondi a ogni apertura, con il server fermo per le altre richieste (SQLite qui è sincrono).
 */
const VALE_MS = 60_000;
const contoInMemoria = new Map<string, { quando: number; daVedere: number }>();

/** Il numero accanto ad «Apparati» nel menù: cambiamenti degli ultimi 7 giorni da vedere, rumore escluso. */
export async function GET() {
  const session = await requireAuth();
  if (isAuthError(session)) return session;
  return withTenantFromSession(async () => {
    const codice = await getServerTenantCode();
    const tenuto = contoInMemoria.get(codice);
    if (tenuto && Date.now() - tenuto.quando < VALE_MS) return NextResponse.json({ daVedere: tenuto.daVedere });
    const daVedere = contaDaVedere(getTenantDb(codice));
    contoInMemoria.set(codice, { quando: Date.now(), daVedere });
    return NextResponse.json({ daVedere });
  });
}

/** «Visto» su uno o più cambiamenti. */
export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  if (isAuthError(session)) return session;
  return withTenantFromSession(async () => {
    let chiavi: unknown;
    try {
      chiavi = ((await req.json()) as { chiavi?: unknown }).chiavi;
    } catch {
      return NextResponse.json({ error: "Richiesta non leggibile" }, { status: 400 });
    }
    if (!Array.isArray(chiavi) || chiavi.length === 0 || chiavi.length > 2000 || chiavi.some((c) => typeof c !== "string")) {
      return NextResponse.json({ error: "Elenco dei cambiamenti non valido" }, { status: 400 });
    }
    const codice = await getServerTenantCode();
    const db = getTenantDb(codice);
    contoInMemoria.delete(codice);
    const utente = session.user?.name ?? session.user?.email ?? null;
    return NextResponse.json({ segnati: segnaVisti(db, chiavi as string[], utente) });
  });
}
