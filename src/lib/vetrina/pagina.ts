/**
 * Le letture della pagina `/vetrina/<chiave>` (tappa 3; ADR 0045). Solo sul server: non esiste un endpoint da
 * chiamare con la chiave. Il cliente si ricava dalla chiave cercando il suo hash fra i clienti attivi, mai da un
 * parametro. Nessuna chiave nei log.
 *
 * `db-tenant` si importa solo staticamente (regola 14, ADR 0002).
 */
import { getActiveTenants } from "@/lib/db-hub";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { resolveModules } from "@/lib/modules/registry";
import { datiDashboard } from "@/lib/dashboard/dati";
import { moduliAccesi, numeriModuli } from "@/lib/dashboard/moduli";
import type { ContestoCliente } from "@/lib/cliente/contesto";
import type { VoceDisposizione } from "@/lib/cliente/casa";
import { LIBRERIA_VETRINA, candidatoDa, formaValida, leggiDisposizioneVetrina, segnaApertura, trovaTenant, type CandidatoVetrina } from "./chiave";
import { costruisciVetrina, type RiquadroVetrina } from "./riquadri";

/** Il cliente della chiave, se la sua vetrina è accesa; altrimenti null (la pagina risponde 404, sempre uguale). */
export function clienteDellaChiave(chiave: string): string | null {
  if (!formaValida(chiave)) return null;
  let codici: string[] = [];
  try {
    codici = getActiveTenants().map((t) => t.codice_cliente);
  } catch (e) {
    console.error("[vetrina] elenco clienti non leggibile:", e instanceof Error ? e.message : "errore");
  }
  if (codici.length === 0) codici = ["DEFAULT"];
  const candidati: CandidatoVetrina[] = [];
  for (const codice of codici) {
    try {
      candidati.push(withTenant(codice, () => candidatoDa(getTenantDb(codice), codice)));
    } catch {
      // Un cliente il cui database non si apre non può avere una vetrina accesa: si passa al prossimo.
    }
  }
  return trovaTenant(chiave, candidati);
}

/**
 * I riquadri della vetrina del cliente: solo numeri. Di serie quelli scelti dall'amministratore; con `disposizione`
 * quelli dati (l'anteprima di «Componi»).
 */
export async function riquadriVetrina(codice: string, disposizione?: readonly VoceDisposizione[]): Promise<RiquadroVetrina[]> {
  const db = () => getTenantDb(codice);
  const scelti = disposizione ?? withTenant(codice, () => leggiDisposizioneVetrina(db()));
  if (scelti.length === 0) return [];
  // Il ruolo più basso: i moduli che vede chiunque. Niente riquadri «solo amministratori».
  const moduli = await withTenant(codice, () => resolveModules(codice, "viewer"));
  const c: ContestoCliente = { tenantCode: codice, nomeCliente: codice, moduli, ora: new Date(), amministratore: false, vistaCliente: false };
  let dash: Awaited<ReturnType<typeof datiDashboard>> | null = null;
  try {
    dash = await datiDashboard(codice, moduli);
  } catch (e) {
    console.error("[vetrina] numeri della rete non leggibili:", e instanceof Error ? e.message : "errore");
  }
  const numeri = await numeriModuli(c, moduliAccesi(c), dash?.sicurezza.cve ?? null);
  return costruisciVetrina(scelti, { dash, moduli: numeri });
}

/** L'anteprima di tutti i riquadri ammessi, per «Componi» (la vede solo l'amministratore). */
export function anteprimaVetrina(codice: string): Promise<RiquadroVetrina[]> {
  return riquadriVetrina(codice, LIBRERIA_VETRINA.map((r) => ({ id: r.id, l: r.l, a: r.a, visibile: true })));
}

export function segnaAperturaVetrina(codice: string): void {
  try {
    withTenant(codice, () => segnaApertura(getTenantDb(codice)));
  } catch (e) {
    console.error("[vetrina] apertura non registrata:", e instanceof Error ? e.message : "errore");
  }
}
