"use client";

/**
 * Le tab della scheda apparato e il registro «tab → componente».
 *
 * PUNTO DI INNESTO per i task di tipo (T3-T7). Per aggiungere le tab di un tipo:
 *   1. scrivere i componenti in `src/components/scheda/tipi/<tipo>/` (ricevono `{ ctx: ContestoScheda }`);
 *   2. aggiungere qui sotto, in `TAB_DEL_TIPO`, UNA riga per tab: `<tipo>: { <tabId>: { render: (c) => <… ctx={c} /> } }`
 *      (`etichetta` solo se il nome della tab cambia per quel tipo, es. «Servizi e processi»);
 *   3. in `src/lib/scheda/tipo-scheda.ts` (`tabDelTipo`) elencare le tab del tipo (senza `dettagli`: lo tiene solo `generico`).
 * Quello che il tipo non registra ricade sul registro base (`TAB_BASE`): Panoramica generica, Dettagli (solo `generico`) e le
 * tab comuni Sicurezza · Gestione · Storico, che valgono per tutti.
 */
import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { conteggioTab } from "@/lib/scheda/conteggi-tab";
import { TAB_COMUNI, type TabId, type TipoScheda } from "@/lib/scheda/tipo-scheda";
import type { ContestoScheda } from "./contesto";
import { PanoramicaGenerica } from "./panoramica-generica";
import { TabDettagli } from "./tab-dettagli";
import { TabGestione } from "./tab-gestione";
import { TabSicurezza } from "./tab-sicurezza";
import { TabStorico } from "./tab-storico";
import { TabSensori } from "./tab-sensori";
import { TabRilievi } from "./tab-rilievi";
import { PanoramicaSwitch } from "./tipi/switch/panoramica";
import { PorteSwitch } from "./tipi/switch/porte";
import { VlanSwitch } from "./tipi/switch/vlan";
import { ViciniSwitch } from "./tipi/switch/vicini";
import { PanoramicaRouter } from "./tipi/router/panoramica";
import { PanoramicaMikrotik } from "./tipi/router/mikrotik/panoramica";
import { eMikrotikSsh } from "./tipi/router/dati-router";
import { InterfacceMikrotik } from "./tipi/router/mikrotik/interfacce";
import { DispositiviMikrotik } from "./tipi/router/mikrotik/dispositivi";
import { VlanMikrotik } from "./tipi/router/mikrotik/vlan";
import { BridgeMikrotik } from "./tipi/router/mikrotik/bridge";
import { InterfacceRouter } from "./tipi/router/interfacce";
import { RoutingRouter } from "./tipi/router/routing";
import { DhcpRouter } from "./tipi/router/dhcp";
import { ConfigurazioneRouter } from "./tipi/router/configurazione";
import { PanoramicaStorage } from "./tipi/storage/panoramica";
import { DischiNas } from "./tipi/storage/dischi";
import { VolumiNas } from "./tipi/storage/volumi";
import { ServiziNas } from "./tipi/storage/servizi";
import { PanoramicaStampante } from "./tipi/stampante/panoramica";
import { MaterialiStampante } from "./tipi/stampante/materiali";
import { PanoramicaUps } from "./tipi/ups/panoramica";
import { StatoUps } from "./tipi/ups/stato";
import { PanoramicaHypervisor } from "./tipi/hypervisor/panoramica";
import { VmHypervisor } from "./tipi/hypervisor/vm";
import { NodiHypervisor } from "./tipi/hypervisor/nodi";
import { StorageHypervisor } from "./tipi/hypervisor/storage";
import { ReteHypervisor } from "./tipi/hypervisor/rete";
import { PorteHypervisor } from "./tipi/hypervisor/porte";
import { PanoramicaWindows } from "./tipi/server/panoramica-windows";
import { PanoramicaLinux } from "./tipi/server/panoramica-linux";
import { SistemaServer } from "./tipi/server/sistema";
import { ServiziServer } from "./tipi/server/servizi";
import { AggiornamentiServer } from "./tipi/server/aggiornamenti";
import { SoftwareServer } from "./tipi/server/software";
import { UtentiServer } from "./tipi/server/utenti";
import { ActiveDirectoryServer } from "./tipi/server/active-directory";
import { DipendenzeServer } from "./tipi/server/dipendenze";

export interface VoceTab {
  /** Solo se il nome cambia per questo tipo. */
  etichetta?: string;
  render: (ctx: ContestoScheda) => ReactNode;
}

/** Router e firewall hanno le stesse tab e gli stessi componenti. */
const TAB_ROUTER: Partial<Record<TabId, VoceTab>> = {
  panoramica: { render: (c) => (eMikrotikSsh(c) ? <PanoramicaMikrotik ctx={c} /> : <PanoramicaRouter ctx={c} />) },
  interfacce: { render: (c) => (eMikrotikSsh(c) ? <InterfacceMikrotik ctx={c} /> : <InterfacceRouter ctx={c} />) },
  // Porte, VLAN e Vicini sono quelle degli switch (Riccardo, 07/11). Sui MikroTik col bridge la VLAN è quella della stessa matrice.
  porte: { render: (c) => <PorteSwitch ctx={c} /> },
  vicini: { render: (c) => <ViciniSwitch ctx={c} /> },
  vlan: { render: (c) => (c.device?.vendor === "mikrotik" && (c.device.mikrotik?.bridge ?? 0) > 0 ? <VlanMikrotik ctx={c} /> : <VlanSwitch ctx={c} />) },
  bridge: { render: (c) => <BridgeMikrotik ctx={c} /> },
  routing: { render: (c) => <RoutingRouter ctx={c} /> },
  dhcp: { render: (c) => <DhcpRouter ctx={c} /> },
  dispositivi: { render: (c) => <DispositiviMikrotik ctx={c} /> },
  configurazione: { render: (c) => <ConfigurazioneRouter ctx={c} /> },
};

/** Tab dei server Windows e Linux che hanno lo stesso componente (cambia la Panoramica e qualche nome). */
const TAB_SERVER: Partial<Record<TabId, VoceTab>> = {
  sistema: { render: (c) => <SistemaServer ctx={c} /> },
  servizi: { render: (c) => <ServiziServer ctx={c} /> },
  aggiornamenti: { render: (c) => <AggiornamentiServer ctx={c} /> },
  utenti: { render: (c) => <UtentiServer ctx={c} /> },
  dipendenze: { render: (c) => <DipendenzeServer ctx={c} /> },
};

/** Tab proprie di ogni tipo: qui T3-T7 aggiungono la loro riga (vedi il commento in testa). */
export const TAB_DEL_TIPO: Partial<Record<TipoScheda, Partial<Record<TabId, VoceTab>>>> = {
  switch: {
    panoramica: { render: (c) => <PanoramicaSwitch ctx={c} /> },
    porte: { render: (c) => <PorteSwitch ctx={c} /> },
    vlan: { render: (c) => <VlanSwitch ctx={c} /> },
    vicini: { render: (c) => <ViciniSwitch ctx={c} /> },
  },
  router: TAB_ROUTER,
  firewall: TAB_ROUTER,
  storage: {
    panoramica: { render: (c) => <PanoramicaStorage ctx={c} /> },
    dischi: { render: (c) => <DischiNas ctx={c} /> },
    volumi: { render: (c) => <VolumiNas ctx={c} /> },
    servizi_nas: { render: (c) => <ServiziNas ctx={c} /> },
  },
  stampante: {
    panoramica: { render: (c) => <PanoramicaStampante ctx={c} /> },
    materiali: { render: (c) => <MaterialiStampante ctx={c} /> },
  },
  ups: {
    panoramica: { render: (c) => <PanoramicaUps ctx={c} /> },
    ups: { render: (c) => <StatoUps ctx={c} /> },
  },
  hypervisor: {
    panoramica: { render: (c) => <PanoramicaHypervisor ctx={c} /> },
    vm: { render: (c) => <VmHypervisor ctx={c} /> },
    nodi: { render: (c) => <NodiHypervisor ctx={c} /> },
    storage_px: { render: (c) => <StorageHypervisor ctx={c} /> },
    rete_px: { render: (c) => <ReteHypervisor ctx={c} /> },
    porte: { render: (c) => <PorteHypervisor ctx={c} /> },
  },
  server_windows: {
    ...TAB_SERVER,
    panoramica: { render: (c) => <PanoramicaWindows ctx={c} /> },
    vm: { etichetta: "Macchine virtuali", render: (c) => <VmHypervisor ctx={c} /> },
    software: { render: (c) => <SoftwareServer ctx={c} /> },
    ad: { render: (c) => <ActiveDirectoryServer ctx={c} /> },
  },
  server_linux: {
    ...TAB_SERVER,
    panoramica: { render: (c) => <PanoramicaLinux ctx={c} /> },
    servizi: { etichetta: "Servizi e processi", render: (c) => <ServiziServer ctx={c} /> },
    aggiornamenti: { etichetta: "Pacchetti", render: (c) => <AggiornamentiServer ctx={c} /> },
  },
};

/** Registro base: vale per ogni tipo che non ha una voce sua. */
const TAB_BASE: Partial<Record<TabId, VoceTab>> = {
  panoramica: { render: (c) => <PanoramicaGenerica ctx={c} /> },
  dettagli: { render: (c) => <TabDettagli ctx={c} /> },
  sicurezza: { render: (c) => <TabSicurezza ctx={c} /> },
  gestione: { render: (c) => <TabGestione ctx={c} /> },
  storico: { render: (c) => <TabStorico ctx={c} /> },
  sensori: { render: (c) => <TabSensori ctx={c} /> },
  rilievi: { render: (c) => <TabRilievi ctx={c} /> },
};

export const ETICHETTE_TAB: Record<TabId, string> = {
  panoramica: "Panoramica",
  porte: "Porte",
  vlan: "VLAN",
  vicini: "Vicini e MAC",
  interfacce: "Interfacce",
  routing: "Routing e ARP",
  dhcp: "DHCP",
  configurazione: "Configurazione",
  dischi: "Dischi e RAID",
  volumi: "Volumi",
  servizi_nas: "Servizi",
  vm: "VM e container",
  nodi: "Nodi",
  storage_px: "Storage",
  rete_px: "Rete",
  sistema: "Sistema",
  servizi: "Servizi",
  aggiornamenti: "Aggiornamenti",
  software: "Software",
  utenti: "Utenti",
  ad: "Active Directory",
  dipendenze: "Dipendenze",
  dettagli: "Dettagli",
  sicurezza: "Sicurezza",
  gestione: "Gestione",
  storico: "Storico",
  bridge: "Bridge",
  dispositivi: "Dispositivi",
  sensori: "Sensori",
  materiali: "Materiali e contatori",
  rilievi: "Rilievi",
  ups: "UPS",
};

function voce(tipo: TipoScheda, tab: TabId): VoceTab | undefined {
  return TAB_DEL_TIPO[tipo]?.[tab] ?? TAB_BASE[tab];
}

/** Il numero accanto al nome (`conteggioTab`): solo per le tab proprie del tipo, e solo se i dati della pagina lo danno. */
const conteggio = (ctx: ContestoScheda, t: TabId): string | null =>
  TAB_COMUNI.includes(t) ? null : conteggioTab(ctx.tipo, t, { device: ctx.device, dipendenze: ctx.dipendenze, rilievi: ctx.rilieviProfilo?.campi.length });

const COMUNI: ReadonlySet<TabId> = new Set(TAB_COMUNI);

/** Barra delle tab (quelle del tipo, un separatore, poi le comuni) e contenuto della tab attiva. */
export function TabScheda({ ctx, tabs, attiva, onCambia }: { ctx: ContestoScheda; tabs: TabId[]; attiva: TabId; onCambia: (t: TabId) => void }) {
  const proprie = tabs.filter((t) => !COMUNI.has(t));
  const comuni = tabs.filter((t) => COMUNI.has(t));
  const trigger = (t: TabId) => (
    <TabsTrigger key={t} value={t} className="px-3 py-1.5 text-sm">
      {voce(ctx.tipo, t)?.etichetta ?? ETICHETTE_TAB[t]}
      {conteggio(ctx, t) && <span className="ml-1.5 text-[13px] font-normal opacity-80">{conteggio(ctx, t)}</span>}
    </TabsTrigger>
  );
  const corrente = voce(ctx.tipo, attiva);
  return (
    <div className="space-y-4">
      <Tabs value={attiva} onValueChange={(v) => onCambia(v as TabId)}>
        <TabsList>
          {proprie.map(trigger)}
          {proprie.length > 0 && comuni.length > 0 && <span aria-hidden className="mx-1 h-5 w-px bg-border" />}
          {comuni.map(trigger)}
        </TabsList>
      </Tabs>
      {corrente ? corrente.render(ctx) : <p className="text-sm text-muted-foreground">Questa tab non è disponibile per questo apparato.</p>}
    </div>
  );
}
