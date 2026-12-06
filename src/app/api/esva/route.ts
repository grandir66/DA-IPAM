/**
 * /api/esva — i dati delle quattro pagine «ESVA» e l'interruttore del modulo (02/12/2026, piano
 * 2026-12-02-eset-esva-in-ipam, Task V3). Il cliente è quello della sessione.
 *
 * GET `?vista=`: `stato` (anche a modulo spento: serve alla pagina per dire cosa manca), `panoramica` (`giorni` =
 * 14, 30, 90, 365, 0 per tutto), `fermati` (`cerca`, `gruppo`, `esito`, `dominio`, `giorno`, `pagina`; `formato=csv` per scaricare),
 * `quarantena`, `domini`. Modulo spento → 404 col motivo.
 * POST (solo amministratori): `accendi`, `spegni`, `leggi`.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, requireAuth, isAuthError } from "@/lib/api-auth";
import { withTenantFromSession } from "@/lib/api-tenant";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { leggiConfigDalink } from "@/lib/dalink/config";
import {
  assicuraSchemaEsva, dominiEsva, esvaDaDalinkAcceso, fermatiEsva, impostaEsvaDaDalink, panoramicaEsva, quarantenaEsva, testataEsva,
} from "@/lib/integrations/esva-dalink";
import { leggiEsvaAdesso } from "@/lib/integrations/esva-dalink-job";

const GIORNI_AMMESSI = new Set([0, 14, 30, 90, 365]);
const SPENTO = "Il modulo ESVA non è attivo per questo cliente.";

const csv = (x: string | null): string => `"${(x ?? "").replace(/"/g, '""')}"`;

export async function GET(request: Request) {
  const session = await requireAuth();
  if (isAuthError(session)) return session;
  const q = new URL(request.url).searchParams;
  const vista = q.get("vista") ?? "panoramica";
  return withTenantFromSession(() => {
    const tenant = getCurrentTenantCode();
    if (!tenant) return NextResponse.json({ error: "nessun cliente in sessione" }, { status: 400 });
    const db = getTenantDb(tenant);
    assicuraSchemaEsva(db);
    const ora = new Date();
    if (vista === "stato") return NextResponse.json({ testata: testataEsva(db, ora), collegataADalink: leggiConfigDalink().stato === "pronta" });
    if (!esvaDaDalinkAcceso(db)) return NextResponse.json({ error: SPENTO }, { status: 404 });
    switch (vista) {
      case "panoramica": {
        const giorni = Number(q.get("giorni") ?? "14");
        if (!GIORNI_AMMESSI.has(giorni)) return NextResponse.json({ error: "periodo non valido" }, { status: 400 });
        return NextResponse.json(panoramicaEsva(db, ora, giorni));
      }
      case "fermati": {
        const filtri = { cerca: q.get("cerca") ?? undefined, gruppo: q.get("gruppo") ?? undefined, dominio: q.get("dominio") ?? undefined, giorno: q.get("giorno") ?? undefined, esito: q.get("esito") ?? undefined };
        if (q.get("formato") === "csv") {
          const { righe } = fermatiEsva(db, { ...filtri, pagina: 1, perPagina: 5000 });
          const corpo = ["Quando (UTC);Tipo;Mittente;Dominio del cliente;Verso;Esito;In quarantena",
            ...righe.map((r) => [csv(r.ricevuto), csv(r.gruppo), csv(r.mittente), csv(r.domini), csv(r.verso), csv(r.esito), r.in_quarantena ? "sì" : "no"].join(";"))].join("\r\n");
          return new NextResponse(`﻿${corpo}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="esva-messaggi-fermati.csv"', "Cache-Control": "no-store" } });
        }
        return NextResponse.json({ testata: testataEsva(db, ora), domini: dominiEsva(db).map((d) => d.dominio), ...fermatiEsva(db, { ...filtri, pagina: Number(q.get("pagina") ?? "1") || 1 }) });
      }
      case "quarantena":
        return NextResponse.json({ testata: testataEsva(db, ora), righe: quarantenaEsva(db) });
      case "domini":
        return NextResponse.json({ testata: testataEsva(db, ora), righe: dominiEsva(db) });
      default:
        return NextResponse.json({ error: "vista sconosciuta" }, { status: 400 });
    }
  });
}

const Corpo = z.object({ azione: z.enum(["accendi", "spegni", "leggi"]) });

export async function POST(request: Request) {
  const session = await requireAdmin();
  if (isAuthError(session)) return session;
  let corpo: z.infer<typeof Corpo>;
  try {
    corpo = Corpo.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "richiesta non valida" }, { status: 400 });
  }
  if (corpo.azione === "leggi") {
    const esito = await leggiEsvaAdesso();
    return NextResponse.json({ esito }, { status: esito.esito === "errore" ? 502 : 200 });
  }
  const scritto = await withTenantFromSession(() => {
    const tenant = getCurrentTenantCode();
    if (!tenant) return false;
    const db = getTenantDb(tenant);
    assicuraSchemaEsva(db);
    impostaEsvaDaDalink(db, corpo.azione === "accendi");
    return true;
  });
  if (!scritto) return NextResponse.json({ error: "nessun cliente in sessione" }, { status: 400 });
  // Appena acceso si legge subito: la pagina non resta vuota per un'ora.
  const esito = corpo.azione === "accendi" ? await leggiEsvaAdesso() : null;
  return NextResponse.json({ acceso: corpo.azione === "accendi", esito });
}
