/**
 * Gli host di tutte le reti, ridotti a quello che serve alla mappa della pagina Subnet (01/12/2026):
 * una lettura sola, niente dettagli. Va chiamata dentro `withTenant`.
 */
import { getDb } from "@/lib/db";
import type { HostMappa } from "./mappa-reti";

export function hostPerLaMappa(): HostMappa[] {
  return getDb().prepare(`
    SELECT id, network_id, ip, status,
           COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, ''), NULLIF(dns_reverse, ''), '') AS nome
    FROM hosts
  `).all() as HostMappa[];
}
