/**
 * I numeri dei riquadri dei moduli della Dashboard (Riccardo, 02/12/2026: «moduli installabili in base alle esigenze
 * per ogni lato applicativo»). Ogni modulo prende i suoi numeri dalla funzione che già alimenta la sua panoramica o
 * la sua testata: niente query nuove. Un modulo che non si legge dà `null` e il riquadro non compare, senza far
 * cadere la Dashboard.
 *
 * La forma è fatta di soli numeri ed etichette fisse (`NumeriModulo`): è la stessa che serve alla dashboard senza
 * accesso, dove un nome di macchina non deve poter uscire.
 *
 * `db-tenant` si importa solo staticamente (regola 14, ADR 0002).
 */
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { FUSO_UTENTI, parseDbDate } from "@/lib/db-date";
import { panoramicaEset } from "@/lib/integrations/eset-pannello";
import { panoramicaEsva } from "@/lib/integrations/esva-dalink";
import { riepilogoPatchDb } from "@/lib/patch/riepilogo";
import { hostConCredenzialeWinrmDb } from "@/lib/patch/credentials";
import { makeNetServicesClient } from "@/lib/network-services/client";
import { leggiMonitoring } from "@/lib/cliente/schede/monitoring";
import { contattiEsche } from "@/lib/protezione/tentativi";
import { escheInVigore } from "@/lib/protezione/esecutore";
import { dipendenzeReali } from "@/lib/zabbix-lettura/reale";
import { pannelloNelMenu } from "@/lib/zabbix-lettura/servizio";
import type { ContestoCliente } from "@/lib/cliente/contesto";
import type { KpiSicurezza } from "@/lib/security/kpi-dashboard";

/** Un numero con la sua etichetta. `null` = non si sa (si scrive «—», mai 0 finto). */
export interface NumeroModulo {
  etichetta: string;
  valore: number | string | null;
}

export interface NumeriModulo {
  numeri: NumeroModulo[];
  /** Solo DatIA Mon: nessuna anomalia aperta (✓ «tutto regolare»). */
  regolare?: boolean;
}

/** Giorni dell'ESVA nel riquadro: gli stessi della Panoramica di serie. */
const GIORNI_ESVA = 14;
/** Il DHCP sta su un altro servizio (il bridge): oltre questo tempo il riquadro non aspetta. */
const ATTESA_DHCP_MS = 3000;

/** I moduli accesi per il cliente: le chiavi del registro accese, più DatIA Mon (`zabbix`) e le esche (`esche`). */
export function moduliAccesi(c: ContestoCliente): Set<string> {
  const accesi = new Set<string>(c.moduli.filter((m) => m.enabled).map((m) => m.key));
  try {
    if (withTenant(c.tenantCode, () => pannelloNelMenu(dipendenzeReali()))) accesi.add("zabbix");
  } catch (e) {
    console.error("[dashboard] DatIA Mon non leggibile:", e instanceof Error ? e.message : String(e));
  }
  if (c.amministratore && escheInVigore().accese.length > 0) accesi.add("esche");
  return accesi;
}

/** «gg/mm» in ora italiana, da una data del database. */
function giornoMese(data: string | null): string | null {
  if (!data) return null;
  const d = parseDbDate(data);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit" });
}

function prova<T>(nome: string, fn: () => T): T | null {
  try {
    return fn();
  } catch (e) {
    console.error(`[dashboard] riquadro ${nome}:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}

async function provaAsync<T>(nome: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.error(`[dashboard] riquadro ${nome}:`, e instanceof Error ? e.message : String(e));
    return null;
  }
}

function entro<T>(ms: number, p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("tempo scaduto")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e: unknown) => { clearTimeout(t); reject(e instanceof Error ? e : new Error(String(e))); });
  });
}

/** Pura. DatIA Mon: solo la sintesi delle anomalie (Riccardo, 02/12/2026). */
export function numeriDatiaMon(problemi: ReadonlyArray<{ grave: boolean }>): NumeriModulo {
  const gravi = problemi.filter((p) => p.grave).length;
  return {
    numeri: [
      { etichetta: "anomalie aperte", valore: problemi.length },
      { etichetta: "gravi", valore: gravi },
    ],
    regolare: problemi.length === 0,
  };
}

/** Pura. Honeypot: dai contatti per porta delle ultime 24 ore e dalle esche accese. */
export function numeriHoneypot(contatti: Readonly<Record<number, { quanti: number }>>, escheAccese: number): NumeriModulo {
  const porte = Object.values(contatti);
  return {
    numeri: [
      { etichetta: "contatti 24 h", valore: porte.reduce((n, p) => n + p.quanti, 0) },
      { etichetta: "esche toccate", valore: porte.filter((p) => p.quanti > 0).length },
      { etichetta: "esche accese", valore: escheAccese },
    ],
  };
}

/**
 * I numeri di ogni riquadro dei moduli accesi, per id del riquadro (`mod-…` in `lib/cliente/casa.ts`).
 * `cve`: i conti dello Scanner-Edge già letti per la Dashboard (`datiDashboard`), così il VA non rilegge niente.
 */
export async function numeriModuli(
  c: ContestoCliente,
  accesi: ReadonlySet<string>,
  cve: KpiSicurezza["cve"] | null,
): Promise<Record<string, NumeriModulo | null>> {
  const ora = new Date();
  const db = () => getTenantDb(c.tenantCode);
  const dentro = <T>(fn: () => T): T => withTenant(c.tenantCode, fn);
  const out: Record<string, NumeriModulo | null> = {};

  if (accesi.has("eset")) {
    out["mod-eset"] = prova("ESET", () => dentro(() => {
      const p = panoramicaEset(db(), ora);
      return {
        numeri: [
          { etichetta: "macchine", valore: p.copertura.macchine },
          { etichetta: "incidenti aperti", valore: p.incidenti.aperti },
          { etichetta: "vulnerabilità alte", valore: p.vulnerabilita?.alte ?? null },
        ],
      };
    }));
  }
  if (accesi.has("esva")) {
    out["mod-esva"] = prova("ESVA", () => dentro(() => {
      const p = panoramicaEsva(db(), ora, GIORNI_ESVA);
      return {
        numeri: [
          { etichetta: `messaggi ${GIORNI_ESVA} gg`, valore: p.passati },
          { etichetta: "fermati", valore: p.fermati },
          { etichetta: "in quarantena", valore: p.inQuarantena },
        ],
      };
    }));
  }
  if (accesi.has("patch_management")) {
    out["mod-aggiornamenti"] = prova("Aggiornamenti", () => dentro(() => {
      const d = db();
      const r = riepilogoPatchDb(d, hostConCredenzialeWinrmDb(d, { soloVerificate: true }));
      return {
        numeri: [
          { etichetta: "computer seguiti", valore: r.computer },
          { etichetta: "senza accesso", valore: r.senzaAccesso },
          { etichetta: "fallite 7 gg", valore: r.fallite7g },
        ],
      };
    }));
  }
  if (accesi.has("edge")) {
    out["mod-va"] = cve
      ? {
          numeri: [
            { etichetta: "ultima scansione", valore: giornoMese(cve.ultimaScansione) },
            { etichetta: "critiche", valore: cve.critiche.cve },
            { etichetta: "alte", valore: cve.alte.cve },
          ],
        }
      : null;
  }
  if (accesi.has("network_services")) {
    out["mod-dhcp"] = await provaAsync("DHCP", () => withTenant(c.tenantCode, async () => {
      const client = await makeNetServicesClient(c.tenantCode);
      const [ambiti, assegnati, prenotazioni] = await entro(ATTESA_DHCP_MS, Promise.all([
        client.dhcpSubnets().catch(() => null),
        client.dhcpLeases().catch(() => null),
        client.dhcpReservations().catch(() => null),
      ]));
      if (!ambiti && !assegnati && !prenotazioni) return null;
      return {
        numeri: [
          { etichetta: "ambiti", valore: ambiti?.count ?? null },
          { etichetta: "indirizzi assegnati", valore: assegnati?.count ?? null },
          { etichetta: "prenotazioni", valore: prenotazioni?.count ?? null },
        ],
      };
    }));
  }
  if (accesi.has("zabbix")) {
    out["mod-datiamon"] = await provaAsync("DatIA Mon", async () => {
      const m = await leggiMonitoring(c);
      return m.ok ? numeriDatiaMon(m.dati.problemi) : null;
    });
  }
  if (accesi.has("esche")) {
    out["mod-honeypot"] = prova("Honeypot", () => numeriHoneypot(contattiEsche(ora), escheInVigore().accese.length));
  }
  return out;
}
