/**
 * Le rotte dell'invito non hanno sessione, quindi non hanno `withTenantFromSession`: il cliente si ricava dall'invito,
 * cercandolo nel database di ogni cliente attivo (un'installazione ne ha uno solo; la funzione è scritta comunque così).
 * Import STATICO di db-tenant (regola 14 del repo).
 */
import fs from "node:fs";
import { getActiveTenants } from "@/lib/db-hub";
import { unisci } from "@/lib/percorsi";
import { cartellaTenant, withTenant } from "@/lib/db-tenant";
import { invitoDaCodice, type Invito } from "./inviti";

/** I clienti in cui cercare: quelli attivi dell'hub, più DEFAULT se il suo database esiste già (non lo si crea da qui). */
function clienti(): string[] {
  const codici = getActiveTenants().map((t) => t.codice_cliente);
  if (!codici.includes("DEFAULT") && fs.existsSync(unisci(cartellaTenant(), "DEFAULT.db"))) codici.push("DEFAULT");
  return codici;
}

/** Esegue `fn` nel contesto del cliente che ha quell'invito aperto. Nessuno → `null`. */
export function conInvito<T>(codice: string, fn: (invito: Invito) => T): T | null {
  for (const cliente of clienti()) {
    const trovato = withTenant(cliente, () => {
      const invito = invitoDaCodice(codice);
      return invito ? { esito: fn(invito) } : null;
    });
    if (trovato) return trovato.esito;
  }
  return null;
}
