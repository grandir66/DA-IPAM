/** La coda di «Installa Sysmon»: la stessa di Wazuh (`installa-wazuh-coda.ts`), col suo pacchetto e la sua attesa. */
import type Database from "better-sqlite3";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { executeSysmonInstall } from "@/lib/patch/executor";
import { patchModuleTablesExist } from "@/lib/patch/schema";
import { aggiornaSysmon } from "@/lib/siem/sysmon-visto";
import type { Copertura } from "./copertura";
import { dividiSysmon, esitoSysmon, type GruppiSysmon } from "./installa-sysmon";
import { lavora, LIMITE_MS, verificataDb, type Installa } from "./installa-wazuh-coda";
import type { Esito, Operazione } from "./installa-wazuh";
import { leggiCopertura } from "./lettura";

export const PACCHETTO_SYSMON = "sysmon";

export function leggiGruppiSysmon(db: Database.Database, c: Copertura, adesso: number): GruppiSysmon {
  const ok = verificataDb(db);
  return dividiSysmon(c.computer, (id) => ok(id, "WinRM"), adesso);
}

/** Gli esiti delle ultime 24 ore, uno per computer: l'ultimo tentativo. */
export function leggiEsitiSysmon(db: Database.Database, c: Copertura, adesso: number): Esito[] {
  if (!patchModuleTablesExist(db)) return [];
  const righe = db.prepare(
    `SELECT id, host_id AS hostId, status AS stato, started_at AS inizio, finished_at AS fine, error_message AS errore FROM patch_operations
     WHERE package_id = ? AND action = 'install'
       AND (status IN ('queued', 'running') OR julianday(COALESCE(started_at, finished_at)) > julianday(?) - 1) ORDER BY id DESC`,
  ).all(PACCHETTO_SYSMON, new Date(adesso).toISOString()) as Operazione[];
  const sua = new Map(c.computer.flatMap((x) => x.hostIds.map((id) => [id, x] as const)));
  const visti = new Set<number>();
  const out: Esito[] = [];
  for (const o of righe) {
    const x = sua.get(o.hostId);
    const chiave = x?.hostId ?? o.hostId;
    if (visti.has(chiave)) continue;
    visti.add(chiave);
    const s = x?.agenti.sysmon;
    out.push({ operationId: o.id, hostId: o.hostId, nome: x?.nome ?? `host ${o.hostId}`, inizio: o.inizio, fine: o.fine, ...esitoSysmon(o, s?.stato === "attivo" ? s.visto : null, adesso) });
  }
  return out.reverse();
}

const installa: Installa = async (codice, l) => {
  await executeSysmonInstall({ tenantCode: codice, hostId: l.hostId, userId: l.userId, operationId: l.operationId, soloVerificate: true, limiteMs: LIMITE_MS });
};

export const lavoraSysmon = (codice: string, deps: { installa?: Installa; senti?: (codice: string) => void } = {}): Promise<void> =>
  lavora(codice, { pacchetto: PACCHETTO_SYSMON, installa: deps.installa ?? installa, senti: deps.senti ?? ((c) => void sentiSysmon(c)) });

const memoria = globalThis as typeof globalThis & { __sysmonAttesa?: Set<string> };
const inAttesa = (memoria.__sysmonAttesa ??= new Set());

/** Guarda ogni 30 secondi se sono arrivati eventi, finché tutti hanno risposto o passano i minuti d'attesa. */
export async function sentiSysmon(codice: string): Promise<void> {
  if (inAttesa.has(codice)) return;
  inAttesa.add(codice);
  try {
    await withTenant(codice, async () => {
      const db = getTenantDb(codice);
      for (;;) {
        await aggiornaSysmon(db).catch((e) => console.warn("[agenti] attesa di Sysmon:", e instanceof Error ? e.message : e));
        const adesso = Date.now();
        if (!leggiEsitiSysmon(db, leggiCopertura(db, adesso), adesso).some((e) => e.stato === "da_sentire")) return;
        await new Promise((r) => setTimeout(r, 30_000));
      }
    });
  } catch (e) {
    console.error("[agenti] attesa di Sysmon fermata:", e);
  } finally {
    inAttesa.delete(codice);
  }
}
