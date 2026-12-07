/**
 * IP fidati letti da Wazuh (Riccardo, 07/12/2026: «ip da mettere in white list per evitare che
 * errori di logon o traffico generato riempiano i log»).
 *
 * La lista si gestisce in un posto solo: il modulo `ip-fidati` di DA-Wazuh, che la scrive come
 * righe `<srcip>` in due file di regole. DA-IPAM li legge dall'API di Wazuh (policy
 * `daipam_rules_read`, creata da «Ripara» del collegamento DA-IPAM in DA-Wazuh) a ogni
 * sincronizzazione, li ricorda per tenant e li unisce ai «nostri IP» che la pagina Alert e la
 * dashboard tolgono dalle analisi.
 *
 * Un file che non c'è (404) è una lista vuota: il modulo non installa un elenco vuoto. Un errore
 * (rete, 403 senza la policy) non cancella la lista ricordata: si dice e si tiene l'ultima buona.
 */
import { getSetting, setSetting } from "../db-hub";
import { getCurrentTenantCode } from "../db-tenant";

export const FILE_IP_FIDATI = [
  "zz_dawazuh_ip_fidati_accessi.xml",
  "zz_dawazuh_ip_fidati_traffico.xml",
] as const;

export interface IpFidati {
  ips: string[];
  /** ISO dell'ultima lettura riuscita; null se mai letta. */
  letti: string | null;
}

/** Parte pura: gli indirizzi delle righe `<srcip>` di un file di regole. */
export function estraiSrcip(xml: string): string[] {
  const out = new Set<string>();
  for (const m of xml.matchAll(/<srcip>\s*([^<\s]+)\s*<\/srcip>/g)) out.add(m[1]);
  return [...out];
}

function chiave(tenant: string | null): string {
  return `wazuh_ip_fidati:${tenant ?? "_default"}`;
}

export function getIpFidati(tenant: string | null = getCurrentTenantCode()): IpFidati {
  const grezzo = getSetting(chiave(tenant));
  if (!grezzo) return { ips: [], letti: null };
  try {
    const d = JSON.parse(grezzo) as IpFidati;
    return { ips: Array.isArray(d.ips) ? d.ips : [], letti: d.letti ?? null };
  } catch {
    console.warn(`[ip-fidati] valore illeggibile in ${chiave(tenant)}: lista vuota`);
    return { ips: [], letti: null };
  }
}

/** Legge i due file dall'API e ricorda la lista. Restituisce un errore da mostrare, o null. */
export async function aggiornaIpFidati(
  leggiFile: (nome: string) => Promise<string | null>,
): Promise<string | null> {
  const ips = new Set<string>();
  try {
    for (const nome of FILE_IP_FIDATI) {
      const xml = await leggiFile(nome);
      if (xml !== null) for (const ip of estraiSrcip(xml)) ips.add(ip);
    }
  } catch (e) {
    return `IP fidati non letti da Wazuh (tengo l'ultima lista): ${(e as Error).message}`;
  }
  const valore: IpFidati = { ips: [...ips].sort(), letti: new Date().toISOString() };
  setSetting(chiave(getCurrentTenantCode()), JSON.stringify(valore));
  return null;
}
