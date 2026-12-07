import { memoriaBreve } from "@/lib/memoria-breve";
import { moduliAccesi, numeriModuli, type NumeriModulo } from "@/lib/dashboard/moduli";
import type { KpiSicurezza } from "@/lib/security/kpi-dashboard";
import { graficiCasa, type GraficiCasa } from "./grafici";
import type { ContestoCliente } from "./contesto";
import { schedeAttive } from "./registro";

/**
 * I due conti della Dashboard che si rifacevano a ogni apertura (Riccardo, 07/12/2026: «è diventato parecchio
 * lento nell'apertura di molte pagine»): i grafici (0,6-0,8 s sull'hub 533) e i numeri dei riquadri dei moduli
 * (0,3 s, fino a 5,6 s quando DHCP o Zabbix rispondono piano). Ora stanno in memoria breve come gli altri:
 * si risponde col valore tenuto e si ricalcola a pagina mandata.
 */
const DURATA_GRAFICI = 2 * 60_000;
const DURATA_NUMERI = 3 * 60_000;

export function graficiCasaInMemoria(c: ContestoCliente, attive: ReadonlySet<string>): Promise<GraficiCasa> {
  const chiave = `grafici-casa:${c.tenantCode}:${[...attive].sort().join(",")}`;
  return memoriaBreve(chiave, DURATA_GRAFICI, () => graficiCasa({ ...c, ora: new Date() }, attive));
}

export function numeriModuliInMemoria(
  c: ContestoCliente,
  accesi: ReadonlySet<string>,
  cve: KpiSicurezza["cve"] | null,
): Promise<Record<string, NumeriModulo | null>> {
  const chiave = `numeri-moduli:${c.tenantCode}:${[...accesi].sort().join(",")}`;
  return memoriaBreve(chiave, DURATA_NUMERI, () => numeriModuli({ ...c, ora: new Date() }, accesi, cve));
}

/** Preriscaldamento (`lib/dashboard/precarica.ts`): riempie le due memorie per il cliente, come le chiede la pagina. */
export async function precaricaCasa(c: ContestoCliente, cve: KpiSicurezza["cve"] | null): Promise<void> {
  const schede = await schedeAttive(c);
  await graficiCasaInMemoria(c, new Set(schede.map((s) => s.id)));
  await numeriModuliInMemoria(c, moduliAccesi(c), cve);
}
