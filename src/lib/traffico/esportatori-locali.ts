/**
 * Gli apparati che mandano i flussi a un collector che sta SU QUESTA appliance (01/12/2026).
 * Piano: `docs/superpowers/plans/2026-12-01-raccolta-flussi-netflow-sflow.md`, Task 6 (incrocio con la sicurezza accessi).
 *
 * Quando il collector «solo flussi» gira accanto a IPAM, le porte UDP 2055 e 6343 sono dell'appliance e stanno nel
 * gruppo «Ricezione dati» del filtro «Chi può collegarsi»: lì si entra per indirizzo. Questa funzione dice quali
 * apparati devono starci, e la pagina del filtro li PROPONE: nessun indirizzo entra nel filtro da solo.
 *
 * Un collector su un'altra macchina ha il filtro suo (`ESPORTATORI` nel suo `collector.env`) e qui non compare.
 */
import os from "node:os";
import { getActiveTenants } from "@/lib/db-hub";
import { getNetworkDevices, withTenant } from "@/lib/db-tenant";
import { dbTraffico } from "./lettura";

export const PORTA_FLUSSI: Readonly<Record<string, number>> = { netflow: 2055, sflow: 6343 };
const MAX_ESPORTATORI = 200;

export interface EsportatoreLocale {
  indirizzo: string;
  /** Nome dall'inventario; null = non in inventario. */
  nome: string | null;
  fonte: string;
  /** La porta UDP a cui manda (2055 NetFlow/IPFIX, 6343 sFlow). */
  porta: number;
  collector: string;
  ultimo_visto: string;
}

/** L'host di un indirizzo `https://host:porta`, senza quadre per IPv6; "" se non si legge. */
export function hostDiUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Gli indirizzi di questa macchina (comprese le interfacce di loopback) e i suoi nomi. */
export function indirizziDiQuestaMacchina(): Set<string> {
  const miei = new Set<string>(["localhost", os.hostname().toLowerCase()]);
  for (const elenco of Object.values(os.networkInterfaces())) for (const i of elenco ?? []) miei.add(i.address.toLowerCase());
  return miei;
}

/** Il collector a quell'indirizzo sta su questa macchina? Solo per indirizzo o nome uguale: nessuna risoluzione DNS. */
export function collectorLocale(url: string, miei: ReadonlySet<string>): boolean {
  const host = hostDiUrl(url);
  return host !== "" && (miei.has(host) || host.startsWith("127."));
}

/** Gli apparati visti da un collector locale, in tutti i tenant attivi, un indirizzo e una porta per riga. */
export function esportatoriSuQuestaAppliance(miei: ReadonlySet<string> = indirizziDiQuestaMacchina()): EsportatoreLocale[] {
  const trovati = new Map<string, EsportatoreLocale>();
  for (const t of getActiveTenants()) {
    try {
      withTenant(t.codice_cliente, () => {
        const righe = dbTraffico().prepare(`
          SELECT a.indirizzo, a.fonte, a.ultimo_visto, c.nome AS collector, c.url
          FROM traffico_apparati a JOIN traffico_collector c ON c.id = a.collector_id
          WHERE a.fonte IN ('netflow', 'sflow') ORDER BY a.ultimo_visto DESC LIMIT ?`).all(MAX_ESPORTATORI) as
          { indirizzo: string; fonte: string; ultimo_visto: string; collector: string; url: string }[];
        const locali = righe.filter((r) => collectorLocale(r.url, miei));
        if (locali.length === 0) return;
        const perIndirizzo = new Map(getNetworkDevices().map((n) => [n.host, n.name || null]));
        for (const r of locali) {
          const chiave = `${r.indirizzo}|${r.fonte}`;
          if (!trovati.has(chiave)) {
            trovati.set(chiave, { indirizzo: r.indirizzo, nome: perIndirizzo.get(r.indirizzo) ?? null, fonte: r.fonte, porta: PORTA_FLUSSI[r.fonte], collector: r.collector, ultimo_visto: r.ultimo_visto });
          }
        }
      });
    } catch (e) {
      // Un tenant che non si legge non deve togliere la pagina del filtro: si salta, e resta scritto.
      console.warn(`[traffico] esportatori locali, tenant ${t.codice_cliente}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return [...trovati.values()].sort((x, y) => x.indirizzo.localeCompare(y.indirizzo, "it", { numeric: true })).slice(0, MAX_ESPORTATORI);
}
