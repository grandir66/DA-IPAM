/**
 * Quale computer di Active Directory sta su quale host: una regola sola per la lettura di AD e per la scansione di rete.
 *
 * Riccardo, 16/12/2026: sull'hub account cancellati da AD restavano sull'host che aveva ereditato il loro indirizzo e gli
 * davano sistema operativo e appartenenza al dominio di un altro PC. Tre regole:
 *  1. un account che AD non elenca più non sta su nessun host;
 *  2. per indirizzo o MAC si collega solo un host che non si chiama già in un altro modo;
 *  3. se i nomi dell'host corrispondono a due account (server rinominato), vale quello entrato per ultimo.
 */
import type Database from "better-sqlite3";
import { recomputeAttributionForDb } from "@/lib/attribution/recompute";
import { nomeCorto } from "@/lib/integrations/eset-abbina";
import { NOME_GENERICO } from "@/lib/agenti/copertura";

/**
 * Riga letta da AD nell'ultima settimana di letture della sua integrazione. Il confronto è con l'ultima lettura e non con
 * adesso: se AD non risponde per un mese, nessuno si scollega.
 */
export const AD_ANCORA_ELENCATO = (t: string): string =>
  `julianday(${t}.synced_at) >= (SELECT MAX(julianday(ult.synced_at)) FROM ad_computers ult WHERE ult.integration_id = ${t}.integration_id) - 7`;

export interface ComputerAd { sam_account_name: string; dns_host_name: string | null }
export interface HostPerAd { hostname: string | null; hostname_source?: string | null; custom_name?: string | null; dns_forward: string | null; dns_reverse: string | null }

const nomiComputer = (c: ComputerAd): string[] =>
  [...new Set([nomeCorto(c.dns_host_name), nomeCorto(c.sam_account_name.replace(/\$$/, ""))])].filter((n): n is string => n !== null);

/** Nome breve → account elencato da AD che è entrato per ultimo con quel nome. */
export type IndiceAd = Map<string, { chiave: string; ultimo: string }>;

const chiaveDi = (c: ComputerAd): string => c.sam_account_name.toLowerCase();

export function indiceAd(db: Database.Database): IndiceAd {
  const out: IndiceAd = new Map();
  const righe = db.prepare(`SELECT c.sam_account_name, c.dns_host_name, COALESCE(c.last_logon_at, '') AS ultimo FROM ad_computers c WHERE ${AD_ANCORA_ELENCATO("c")}`)
    .all() as Array<ComputerAd & { ultimo: string }>;
  for (const r of righe) {
    for (const n of nomiComputer(r)) {
      const prima = out.get(n);
      if (!prima || r.ultimo > prima.ultimo) out.set(n, { chiave: chiaveDi(r), ultimo: r.ultimo });
    }
  }
  return out;
}

/** Si può collegare questo account a questo host, trovato per nome, indirizzo o MAC? */
export function collegabile(c: ComputerAd, h: HostPerAd, indice: IndiceAd): boolean {
  const suoi = nomiComputer(c);
  const nomiHost = [h.hostname, h.custom_name ?? null, h.dns_reverse, h.dns_forward].map(nomeCorto).filter((n): n is string => n !== null);
  // L'account più recente fra quelli che l'host nomina: se è un altro, l'host è suo.
  const candidati = nomiHost.map((n) => indice.get(n)).filter((x) => x !== undefined).sort((a, b) => (a.ultimo < b.ultimo ? 1 : -1));
  if (candidati.length > 0) return candidati[0].chiave === chiaveDi(c);
  if (nomiHost.some((n) => suoi.includes(n))) return true;
  // Trovato per indirizzo o MAC: il nome che la macchina dà di sé non deve essere un altro. Un nome scritto da AD non è suo.
  const proprio = h.hostname_source === "ad" ? null : nomeCorto(h.hostname);
  return proprio === null || NOME_GENERICO.test(proprio);
}

/**
 * Scioglie i collegamenti degli account che AD non elenca più, o che per le regole non spettano a quell'host. Ritira anche
 * ciò che il riconoscimento ne aveva dedotto. Le righe di AD restano. Rende gli host toccati.
 */
export function sciogliCollegamentiAd(db: Database.Database): number[] {
  const indice = indiceAd(db);
  const righe = db.prepare(
    `SELECT c.id, c.sam_account_name, c.dns_host_name, c.host_id, (${AD_ANCORA_ELENCATO("c")}) AS elencato,
            h.hostname, h.hostname_source, h.custom_name, h.dns_forward, h.dns_reverse
     FROM ad_computers c JOIN hosts h ON h.id = c.host_id`,
  ).all() as Array<ComputerAd & HostPerAd & { id: number; host_id: number; elencato: number }>;
  const via = righe.filter((r) => r.elencato !== 1 || !collegabile(r, r, indice));
  if (via.length === 0) return [];
  const host = [...new Set(via.map((r) => r.host_id))];
  db.transaction(() => {
    const togli = db.prepare("UPDATE ad_computers SET host_id = NULL WHERE id = ?");
    for (const r of via) togli.run(r.id);
    const adesso = new Date().toISOString();
    const ritira = db.prepare(
      `UPDATE attribution_evidence SET expires_at = ? WHERE host_id = ? AND source = 'ad' AND superseded_by IS NULL
         AND (expires_at IS NULL OR expires_at > ?)`,
    );
    // Se un altro account resta sull'host, il ricalcolo qui sotto riscrive l'evidenza col suo.
    for (const h of host) ritira.run(adesso, h, adesso);
  })();
  for (const h of host) recomputeAttributionForDb(db, h, "scan");
  console.info(`[ad] collegamenti sciolti: ${via.length} account, ${host.length} host`);
  return host;
}
