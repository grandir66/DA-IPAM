/**
 * Le letture della pagina `/vetrina/<chiave>` (tappa 3; ADR 0045). Solo sul server: non esiste un endpoint da
 * chiamare con la chiave. Il cliente si ricava dalla chiave cercando il suo hash fra i clienti attivi, mai da un
 * parametro. Nessuna chiave nei log.
 *
 * `db-tenant` si importa solo staticamente (regola 14, ADR 0002).
 */
import { getActiveTenants } from "@/lib/db-hub";
import { getTenantDb, withTenant } from "@/lib/db-tenant";
import { candidatoDa, formaValida, segnaApertura, trovaTenant, type CandidatoVetrina } from "./chiave";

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

export function segnaAperturaVetrina(codice: string): void {
  try {
    withTenant(codice, () => segnaApertura(getTenantDb(codice)));
  } catch (e) {
    console.error("[vetrina] apertura non registrata:", e instanceof Error ? e.message : "errore");
  }
}
