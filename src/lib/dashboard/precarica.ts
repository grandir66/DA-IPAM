import { precaricaDaSistemare } from "@/lib/cliente/schede/da-sistemare";
import { withTenant } from "@/lib/db-tenant";
import { getActiveTenants } from "@/lib/db-hub";
import { resolveModules } from "@/lib/modules/registry";
import { precaricaDatiDashboard, precaricaModuliDashboard } from "./dati";
import { precaricaSchermoVetrina } from "@/lib/vetrina/fonti-schermo";

/**
 * Preriscaldamento della Dashboard (Riccardo, 05/12/2026: «la dashboard è ancora terribilmente lenta, dovresti
 * fare qualcosa per precaricare dei dati»). Per ogni cliente attivo rifà i conti pesanti, «da sistemare»
 * (3 s sull'hub 533), i dati dei widget (2 s) e la salute dei moduli per gli amministratori (fino a 4,7 s), così chi apre la pagina li trova pronti invece di pagarli lui.
 * Lo chiama `server.ts` all'avvio e ogni 3 minuti, passando dalla rotta interna `/api/interno/precarica`
 * (dentro Next, per usare la stessa memoria della pagina). Fra un pezzo e l'altro lascia passare le richieste.
 */
export async function precaricaDashboard(): Promise<{ clienti: number; ms: number; errori: string[] }> {
  const inizio = Date.now();
  const errori: string[] = [];
  const clienti = getActiveTenants();
  for (const t of clienti) {
    const codice = t.codice_cliente;
    try {
      const moduli = await withTenant(codice, () => resolveModules(codice, "admin"));
      await respiro();
      await precaricaDatiDashboard(codice, moduli);
      await respiro();
      await precaricaDaSistemare(codice);
      await respiro();
      // Il riquadro «Moduli» lo vedono gli amministratori; la Dashboard lo chiede sempre col ruolo "admin".
      await precaricaModuliDashboard(codice, "admin");
      await respiro();
      // Lo schermo della dashboard senza accesso, anche se è spenta: così il suo storico giornaliero (confronto con
      // ieri, problemi per settimana) si raccoglie da subito e il giorno che la si accende ha già le settimane.
      await precaricaSchermoVetrina(codice);
      await respiro();
    } catch (e) {
      const msg = `${codice}: ${e instanceof Error ? e.message : String(e)}`;
      errori.push(msg);
      console.error("[precarica]", msg);
    }
  }
  return { clienti: clienti.length, ms: Date.now() - inizio, errori };
}

/** Un giro del ciclo degli eventi: le pagine chieste nel frattempo passano davanti. */
function respiro(): Promise<void> {
  return new Promise((r) => setImmediate(r));
}
