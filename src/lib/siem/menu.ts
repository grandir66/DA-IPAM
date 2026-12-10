/**
 * Le aree del SIEM senza eventi, per il menu (09/12/2026, Riccardo: «Grigie col dato in memoria»). Il conto lo fa il
 * preriscaldamento ogni 15 minuti (`dashboard/precarica.ts`); il menu legge solo la memoria, nessuna lettura in più
 * dell'indexer quando si apre una pagina. Finché il conto non c'è, nessuna voce è grigia.
 */
import { collectSelfIdentity } from "@/lib/integrations/self-identity";
import { getWazuhConfig } from "@/lib/integrations/wazuh-config";
import { createWazuhIndexerClient } from "@/lib/integrations/wazuh-indexer-api";
import { tenantDb } from "@/lib/integrations/wazuh-alerts-db";
import { clausoleNostri } from "./nostri";
import { clausolaPostaAltrui, dominiEsva } from "./posta";
import { corpoAreeConDati, leggiAreeVuote } from "./indexer";

/** Grigia è l'area senza eventi negli ultimi 30 giorni. */
export const GIORNI_MENU = 30;
export const DURATA_MENU_MS = 15 * 60_000;
export const chiaveMenuSiem = (cliente: string) => `siem-menu:${cliente}`;

/** Da chiamare dentro `withTenant`. `null` se Wazuh o l'indexer non sono collegati. */
export async function calcolaAreeVuote(): Promise<string[] | null> {
  const cfg = getWazuhConfig();
  if (!cfg.enabled || !cfg.indexerUrl) return null;
  const db = tenantDb();
  const indexer = createWazuhIndexerClient({ url: cfg.indexerUrl, username: cfg.indexerUsername, password: cfg.indexerPassword, verifyTls: cfg.indexerVerifyTls });
  if (!indexer) return null;
  const nostri = [...clausoleNostri(collectSelfIdentity(db)), clausolaPostaAltrui(dominiEsva(db))];
  const dalle = new Date(Date.now() - GIORNI_MENU * 86_400_000).toISOString();
  return leggiAreeVuote(await indexer.aggregaAlert(corpoAreeConDati(dalle, nostri)));
}
