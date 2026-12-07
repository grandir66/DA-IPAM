/**
 * Gli eventi che partono dai nostri sistemi non si mostrano nel SIEM (07/12/2026, Riccardo: «andrebbero comunque
 * evitati come visualizzazione i dati degli ip del sistema stesso, dell'edge in generale»).
 *
 * L'identità è quella che IPAM usa già per non scambiare le sue sonde per un attacco (`collectSelfIdentity`: le
 * interfacce dell'appliance, lo Scanner-Edge, gli account di servizio, più quelli dichiarati a mano). A Domarc il
 * 06/12 erano, fra l'altro, 16.000 login e logout SSH dell'IPAM sui MikroTik in 7 giorni e i «Successful Remote
 * Logon … Verify that DA-INVENT is allowed» dei domain controller. Modulo puro: clausole `must_not` per l'indexer.
 */
import { expandIpEntries } from "@/lib/integrations/ip-range";

const CAMPI_IP = ["data.srcip", "data.win.eventdata.ipAddress", "data.office365.ClientIP", "data.synology.srcip"] as const;
const CAMPI_ACCOUNT = ["data.win.eventdata.targetUserName", "data.srcuser", "data.dstuser", "data.office365.UserId"] as const;
/** Oltre questo numero di indirizzi singoli la ricerca nel testo della regola diventa pesante: si tiene ai campi. */
const MAX_IP_NEL_TESTO = 40;

export function clausoleNostri(self: { ips: readonly string[]; accounts: readonly string[] }): unknown[] {
  const ips = expandIpEntries([...self.ips]);
  const out: unknown[] = [];
  if (ips.length) {
    for (const campo of CAMPI_IP) out.push({ terms: { [campo]: ips } });
    // Alcuni decoder (MikroTik) non riempiono l'IP: c'è solo nel testo, «… logged in from 192.168.4.8 via ssh».
    const singoli = self.ips.filter((ip) => !ip.includes("/")).slice(0, MAX_IP_NEL_TESTO);
    for (const ip of singoli) out.push({ wildcard: { "rule.description": { value: `*from ${ip} *` } } });
  }
  if (self.accounts.length) for (const campo of CAMPI_ACCOUNT) out.push({ terms: { [campo]: [...self.accounts] } });
  return out;
}
