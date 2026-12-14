/**
 * Apparati di rete e falle seguite (14/12/2026): il verdetto dalla versione che l'IPAM ha già letto, senza alcuna
 * connessione in più. MikroTik → SSH di settembre; FortiManager → CVE-2026-147577.
 */
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { verdettoFortiManager, verdettoRouterOsSsh, type Verdetto } from "./verifica/regole";

export interface ApparatoFalla {
  deviceId: number;
  nome: string;
  ip: string;
  falla: string;
  versione: string | null;
  letta: string | null;
  verdetto: Verdetto;
}

export function leggiApparati(): ApparatoFalla[] {
  const c = getCurrentTenantCode();
  if (!c) throw new Error("falle: fuori dal contesto del cliente");
  const righe = getTenantDb(c).prepare(`SELECT id, name, host, vendor, model, firmware, last_info_update FROM network_devices
    WHERE vendor IN ('mikrotik', 'fortinet') ORDER BY host`).all() as { id: number; name: string; host: string; vendor: string; model: string | null; firmware: string | null; last_info_update: string | null }[];
  const out: ApparatoFalla[] = [];
  for (const r of righe) {
    const base = { deviceId: r.id, nome: r.name, ip: r.host, versione: r.firmware, letta: r.last_info_update };
    if (r.vendor === "mikrotik") out.push({ ...base, falla: "MikroTik SSH", verdetto: verdettoRouterOsSsh(r.firmware) });
    else if (/fortimanager|fmg/i.test(`${r.name} ${r.model ?? ""}`)) out.push({ ...base, falla: "FortiManager", verdetto: verdettoFortiManager(r.firmware) });
  }
  const peso = { colpito: 0, senza_correzione: 1, non_si_sa: 2, da_riavviare: 3, corretto: 4, non_riguarda: 5 } as const;
  return out.sort((a, b) => peso[a.verdetto.esito] - peso[b.verdetto.esito]);
}
