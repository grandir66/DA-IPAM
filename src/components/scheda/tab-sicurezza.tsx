"use client";

/**
 * Tab «Sicurezza» (comune): vulnerabilità dell'host e, se c'è un agente, Wazuh (prima visibile solo in Discovery).
 * Per router e firewall MikroTik/Stormshield, all'amministratore, l'esposizione verso internet dalla copia della
 * configurazione (01/12/2026). In fondo «Con chi parla», dai collector di traffico.
 * Wazuh e traffico si auto-nascondono senza dati: l'assenza si dice nella riga delle fonti della Panoramica.
 */
import { HostVulnerabilitiesCard } from "@/components/hosts/host-vulnerabilities-card";
import { HostWazuhCard } from "@/components/hosts/host-wazuh-card";
import { TrafficoHost } from "./traffico-host";
import { EsposizioneInternet } from "./esposizione-internet";
import type { ContestoScheda } from "./contesto";

export function TabSicurezza({ ctx }: { ctx: ContestoScheda }) {
  return (
    <div className="space-y-4">
      {/* La scheda ha già il suo titolo «Vulnerabilità»: niente riquadro sopra. */}
      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <HostVulnerabilitiesCard hostId={ctx.host.id} />
      </div>
      {ctx.isAdmin && ctx.device && (ctx.device.vendor === "mikrotik" || ctx.device.vendor === "stormshield") && (
        <EsposizioneInternet deviceId={ctx.device.id} />
      )}
      <HostWazuhCard hostId={ctx.host.id} />
      <TrafficoHost ip={ctx.host.ip} />
    </div>
  );
}
