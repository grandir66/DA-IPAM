/**
 * Host e MAC delle reti dal sensore trunk (27/10/2026, mini PC dimostrativo 72729-ipam).
 *
 * Nelle reti con tag l'appliance non è sullo stesso segmento e spesso non c'è un router che dia
 * la tabella ARP: gli host restavano senza MAC (nella nativa li vede da sola). Le osservazioni
 * del trunk finivano solo in `mac_ip_mapping`. Qui, per ogni rete con `vlan_id`, le osservazioni
 * dello stesso VID con un IP della rete diventano host (se mancano) o completano il MAC (se manca).
 * Una rete senza VLAN prende le osservazioni senza tag (VID 0, la nativa del trunk): sulla VM 999
 * la nativa aveva 42 host e nessun MAC, con 43 osservazioni senza tag. Un MAC già presente non si
 * tocca: quello del router o dello scan resta la fonte.
 */
import { getCurrentTenantCode, getTenantDb, upsertHost } from "@/lib/db-tenant";
import { isIpInCidr, normalizeMacForStorage } from "@/lib/utils";
import { lookupVendorSync } from "@/lib/scanner/mac-vendor";

/** Come i rilievi: si porta solo ciò che si è visto di recente (la tabella tiene settimane). */
const FINESTRA_GIORNI = 30;
const ONLINE_ORE = 24;
/** Un host che c'è già passa a «online» solo se il trunk l'ha visto da poco: 24 ore sarebbero una bugia. */
const VIVO_MINUTI = 15;

export interface EsitoHostDalTrunk {
  creati: number;
  mac: number;
  /** Host già presenti a cui il trunk ha portato avanti «visto il» (Riccardo, 20/11/2026). */
  rinfrescati: number;
}

export function portaHostDalTrunk(opz: { networkId?: number; adesso?: Date } = {}): EsitoHostDalTrunk {
  const d = getTenantDb(getCurrentTenantCode() ?? "DEFAULT");
  const adesso = (opz.adesso ?? new Date()).getTime();
  const reti = d.prepare(
    `SELECT id, cidr, COALESCE(vlan_id, 0) AS vlan_id FROM networks${opz.networkId != null ? " WHERE id = ?" : ""}`,
  ).all(...(opz.networkId != null ? [opz.networkId] : [])) as Array<{ id: number; cidr: string; vlan_id: number }>;
  const osservazioni = d.prepare(
    "SELECT mac_display AS mac, ip, nome, ultima_vista FROM trunk_osservazioni WHERE vid = ? AND ip != '' ORDER BY ultima_vista DESC",
  );
  const host = d.prepare("SELECT id, mac, vendor, hostname FROM hosts WHERE network_id = ? AND ip = ?");
  const completa = d.prepare(`
    UPDATE hosts SET mac = ?, vendor = COALESCE(NULLIF(vendor, ''), ?),
      hostname = COALESCE(NULLIF(hostname, ''), ?),
      hostname_source = CASE WHEN COALESCE(hostname, '') = '' AND ? IS NOT NULL THEN 'arp' ELSE hostname_source END,
      updated_at = datetime('now')
    WHERE id = ?`);
  // Un host che il trunk continua a vedere non deve sembrare fermo solo perché gli altri giri non lo raggiungono.
  // Si va solo avanti: «visto il» non torna mai indietro, e un secondo giro sugli stessi dati non scrive.
  const rinfresca = d.prepare(`
    UPDATE hosts SET last_seen = ?, status = CASE WHEN ? = 1 THEN 'online' ELSE status END, updated_at = datetime('now')
    WHERE id = ? AND (last_seen IS NULL OR replace(last_seen, 'T', ' ') < ?)`);
  // Un indirizzo archiviato dopo l'ultima volta che il trunk l'ha visto non si ricrea (16/12/2026): la memoria di 30 giorni
  // rifaceva da capo le righe appena tolte dalla pulizia, sempre le stesse. Se il trunk lo rivede dopo, torna.
  const archiviato = d.prepare(`SELECT 1 FROM hosts_archivio WHERE network_id = ? AND ip = ? AND recuperato_il IS NULL AND archiviato_il >= ? LIMIT 1`);
  const esito: EsitoHostDalTrunk = { creati: 0, mac: 0, rinfrescati: 0 };
  for (const rete of reti) {
    const visti = new Set<string>();
    for (const o of osservazioni.all(rete.vlan_id) as Array<{ mac: string; ip: string; nome: string | null; ultima_vista: string }>) {
      if (visti.has(o.ip) || !isIpInCidr(o.ip, rete.cidr)) continue;
      visti.add(o.ip);   // la più recente per IP
      const vista = Date.parse(o.ultima_vista.endsWith("Z") ? o.ultima_vista : `${o.ultima_vista}Z`);
      if (!Number.isFinite(vista) || adesso - vista > FINESTRA_GIORNI * 86_400_000) continue;
      const mac = normalizeMacForStorage(o.mac);
      if (!mac) continue;
      const vendor = lookupVendorSync(mac);
      const c = host.get(rete.id, o.ip) as { id: number; mac: string | null } | undefined;
      const quando = new Date(vista).toISOString().slice(0, 19).replace("T", " ");
      if (!c && archiviato.get(rete.id, o.ip, quando)) continue;
      if (c) {
        esito.rinfrescati += rinfresca.run(quando, adesso - vista <= VIVO_MINUTI * 60_000 ? 1 : 0, c.id, quando).changes;
        if (c.mac) continue;
        completa.run(mac, vendor, o.nome, o.nome, c.id);
        esito.mac++;
        continue;
      }
      const nuovo = upsertHost({
        network_id: rete.id, ip: o.ip, mac, vendor: vendor ?? undefined,
        hostname: o.nome ?? undefined, hostname_source: o.nome ? "arp" : undefined,
        status: adesso - vista <= ONLINE_ORE * 3_600_000 ? "online" : undefined,
      });
      if (nuovo) esito.creati++;
    }
  }
  return esito;
}
