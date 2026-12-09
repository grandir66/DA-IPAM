import { precaricaDaSistemare } from "@/lib/cliente/schede/da-sistemare";
import { withTenant, getRecentStatusChanges } from "@/lib/db-tenant";
import { getActiveTenants } from "@/lib/db-hub";
import { resolveModules } from "@/lib/modules/registry";
import { datiDashboard, precaricaDatiDashboard, precaricaModuliDashboard } from "./dati";
import { precaricaCasa } from "@/lib/cliente/casa-memoria";
import { logSicurezzaInMemoria } from "@/lib/cliente/schede/log-sicurezza";
import { moduloAttivo, type ContestoCliente } from "@/lib/cliente/contesto";
import { precaricaSchermoVetrina } from "@/lib/vetrina/fonti-schermo";
import { elencoApparati, elencoSubnet, inizialeTraffico } from "@/lib/elenchi-memoria";
import { rinfresca } from "@/lib/memoria-breve";
import { calcolaAreeVuote, chiaveMenuSiem, DURATA_MENU_MS } from "@/lib/siem/menu";
import { tenantDb } from "@/lib/integrations/wazuh-alerts-db";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { agentiSiem, riepilogoCve } from "@/lib/siem/dati";
import { archivioCve, conteggiArchivio } from "@/lib/vuln/cve-locali/archivio";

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
      // Grafici, numeri dei moduli e log di sicurezza della Dashboard (07/12/2026): alla prima apertura dopo un
      // riavvio costavano fino a 10 s. Qui si riempiono come li chiede la pagina di un amministratore.
      const c: ContestoCliente = { tenantCode: codice, nomeCliente: codice, moduli, ora: new Date(), amministratore: true };
      const dash = await datiDashboard(codice, moduli);
      await precaricaCasa(c, dash.sicurezza.cve ?? null);
      await respiro();
      if (moduloAttivo(c, "siem")) await logSicurezzaInMemoria(c);
      await respiro();
      // I due conti della pagina SIEM che leggono tutta `wazuh_vuln` (1,7 s a memoria vuota): stesse chiavi e stessa
      // durata della rotta `/api/siem`, che così dopo un riavvio li trova pronti (08/12/2026).
      await withTenant(codice, async () => {
        if (!getWazuhConfig().enabled) return;
        const db = tenantDb();
        await rinfresca(`siem-agenti:${codice}`, 120_000, () => agentiSiem(db));
        await respiro();
        await rinfresca(`siem-cve:${codice}`, 120_000, () => riepilogoCve(db));
        await respiro();
        // Le aree del SIEM senza eventi, per le voci grigie del menu (09/12/2026). Un errore non ferma il resto.
        await rinfresca(chiaveMenuSiem(codice), DURATA_MENU_MS, calcolaAreeVuote).catch((e) => errori.push(`${codice} menu SIEM: ${e instanceof Error ? e.message : String(e)}`));
      });
      await respiro();
      // Gli elenchi di Subnet, Apparati e Traffico: valgono un minuto, qui si rifanno se sono scaduti.
      // Il riquadro dei cambi di stato della Dashboard (stessi parametri di `status-change-feed.tsx`).
      await withTenant(codice, () => rinfresca(`cambi-stato:${codice}:8:24`, 60_000, () => getRecentStatusChanges(8, 24)));
      await respiro();
      for (const elenco of [elencoSubnet, elencoApparati, inizialeTraffico]) {
        withTenant(codice, () => elenco());
        await respiro();
      }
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
  // Il conto dell'archivio delle CVE (1,6 s la prima volta, poi tenuto finché nessuno ci scrive): lo chiedono lo stato
  // dei moduli e la pagina dei rilievi potenziali.
  try {
    conteggiArchivio(archivioCve());
  } catch (e) {
    errori.push(`archivio CVE: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { clienti: clienti.length, ms: Date.now() - inizio, errori };
}

/** Una pausa fra un conto e l'altro: le pagine chieste nel frattempo passano davanti. */
function respiro(): Promise<void> {
  // Mezzo secondo e non un solo giro (07/12/2026): le richieste in coda dietro un conto pesante devono uscire tutte
  // prima che parta il successivo.
  return new Promise((r) => setTimeout(r, 500));
}
