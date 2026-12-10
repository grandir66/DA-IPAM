/**
 * Gli elenchi delle tre pagine che leggevano il database a ogni apertura (Subnet, Apparati, Traffico), tenuti un
 * minuto in memoria (`memoriaElenco`): dopo un riavvio li riempie il preriscaldamento, e una richiesta che scrive
 * li butta (`server.ts`). Tutte le funzioni vanno chiamate dentro il contesto del cliente (`withTenant`).
 */
import { getNetworks, getArpSourceDevices, getNetworkDevices, getDeviceCredentialProtocolsSummary } from "@/lib/db";
import { getCurrentTenantCode, getHostStatusesByIp } from "@/lib/db-tenant";
import { memoriaElenco } from "@/lib/memoria-breve";
import { senzaColonneVecchie } from "@/lib/devices/colonne-vecchie";
import { hostPerLaMappa } from "@/lib/networks/host-mappa";
import type { HostMappa } from "@/lib/networks/mappa-reti";
import { retiProposte, type ReteProposta } from "@/lib/trunk/reti-proposte";
import { proposteDaiCollector, unisciProposte } from "@/lib/traffico/reti-collector";
import { elencoAnomalie } from "@/lib/traffico/anomalie";
import { dbTraffico } from "@/lib/traffico/lettura";
import { nomiDegliIp, quadroTraffico } from "@/lib/traffico/quadro";

const UN_MINUTO = 60_000;
const cliente = () => getCurrentTenantCode() ?? "_default";

/** Pagina Subnet. Le reti escono come stanno nel database: i segreti li toglie la pagina secondo il ruolo. */
export function elencoSubnet() {
  return memoriaElenco(`subnet:${cliente()}`, UN_MINUTO, () => {
    const reti = getNetworks() ?? [];
    const routers = getArpSourceDevices() ?? [];
    // Le proposte non devono mai impedire di vedere le subnet: un guasto del sensore = nessuna proposta.
    let proposte: ReteProposta[] = [];
    try {
      proposte = retiProposte(reti.map((n) => n.cidr));
    } catch (e) {
      console.error("[subnet] reti proposte dal trunk:", e);
    }
    try {
      proposte = unisciProposte(proposte, proposteDaiCollector());
    } catch (e) {
      console.error("[subnet] reti proposte dai collector:", e instanceof Error ? e.message : e);
    }
    // La mappa è una vista in più: se gli host non si leggono restano i blocchi vuoti, e lo dice il registro.
    let hostMappa: HostMappa[] = [];
    try {
      hostMappa = hostPerLaMappa() ?? [];
    } catch (e) {
      console.error("[subnet] host per la mappa:", e instanceof Error ? e.message : e);
    }
    return { reti, routers, proposte, hostMappa };
  });
}

/** `GET /api/devices` senza filtri: tutti gli apparati del cliente, già senza le colonne che non escono. */
export function elencoApparati() {
  return memoriaElenco(`apparati:${cliente()}`, UN_MINUTO, () => {
    const credMap = getDeviceCredentialProtocolsSummary();
    const devices = getNetworkDevices();
    // Stato di raggiungibilità dagli host scansionati con lo stesso IP (UI-8):
    // "enabled" dice solo se il dispositivo è attivo in anagrafica.
    const stati = getHostStatusesByIp(devices.map((d) => d.host));
    return devices.map((d) => ({
      ...senzaColonneVecchie(d),
      source: "network_device" as const,
      host_status: stati.get(d.host)?.status ?? null,
      host_last_seen: stati.get(d.host)?.last_seen ?? null,
      credential_protocols: credMap.get(d.id) || [],
      last_proxmox_scan_result: d.last_proxmox_scan_result ? "HAS_DATA" : null,
    }));
  });
}

/** Pagina Traffico: le anomalie nuove, i nomi dei loro indirizzi e il quadro. */
export function inizialeTraffico() {
  return memoriaElenco(`traffico:${cliente()}`, UN_MINUTO, () => {
    const elenco = elencoAnomalie(dbTraffico(), { stato: "nuova", pagina: 1 });
    return { ...elenco, nomi: nomiDegliIp(elenco.anomalie.flatMap((a) => [a.client, a.server])), quadro: quadroTraffico() };
  });
}
