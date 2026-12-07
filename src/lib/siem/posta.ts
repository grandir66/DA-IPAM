/**
 * La posta dell'ESVA nel SIEM: ogni cliente vede solo quella dei suoi domini (07/12/2026, Riccardo: «Sì, per
 * dominio»). L'ESVA filtra la posta di tutti i clienti e manda tutto al Wazuh di Domarc (modulo `esva` di DA-Wazuh,
 * regole 100800-100899, gruppo `esva`).
 *
 * Dove sta il dominio: nei rifiuti (100811) nel campo `data.esva.dominio`; nello spam di MailScanner (100800-100802)
 * solo nella riga, « to <dominio> is spam», perché il decoder di serie di Wazuh non lo estrae. I domini del cliente
 * sono quelli che DA-Link manda per l'ESVA (`esva_dominio`). Fallisce chiuso: senza domini nessun evento `esva`.
 * Modulo puro: una clausola `must_not` per l'indexer, da mettere accanto a quelle di `clausoleNostri`.
 */
import type Database from "better-sqlite3";

const DOMINIO = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export function clausolaPostaAltrui(domini: readonly string[]): unknown {
  const nostri = [...new Set(domini.map((d) => d.trim().toLowerCase()).filter((d) => DOMINIO.test(d)))];
  return {
    bool: {
      filter: [{ terms: { "rule.groups": ["esva"] } }],
      must_not: nostri.length ? [{ terms: { "data.esva.dominio": nostri } }, ...nostri.map((d) => ({ match_phrase: { full_log: ` to ${d} is ` } }))] : [],
    },
  };
}

/** I domini ESVA del cliente; la tabella manca se l'ESVA da DA-Link non è mai stato acceso: nessun dominio. */
export function dominiEsva(db: Database.Database): string[] {
  const c = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'esva_dominio'").get();
  if (!c) return [];
  return (db.prepare("SELECT dominio FROM esva_dominio").all() as Array<{ dominio: string }>).map((r) => r.dominio);
}
