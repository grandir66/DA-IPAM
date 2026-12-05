"use client";

import Link from "@/components/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Shield, Globe, Server, Wifi, RefreshCw, Power, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BridgeStatus } from "@/lib/network-services/client";
import { toggleServizio, type ServizioRete } from "@/lib/network-services/toggle-servizio";
import { verdettoServizio, type VerdettoServizio } from "@/lib/network-services/salute";
import { NET_SERVICES_ENV_VARS } from "@/lib/modules/uninstall-copy";

import { NetworkServicesSettings } from "./network-services-setup";

type ServiceKey = ServizioRete;

interface Props {
  apiBase: string;
  /** Da dove viene la configurazione del bridge: «env» si mostra a tutti (passo 4, 16/10). */
  source?: "database" | "env" | null;
  isAdmin?: boolean;
  initialBridge: BridgeStatus | null;
  initialError: string | null;
}

const SERVICE_META: Record<
  ServiceKey,
  { label: string; description: string; icon: typeof Shield; hubHref?: string }
> = {
  resolver: {
    label: "Resolver",
    description: "Unbound recursive (forward zones, upstream, cache)",
    icon: Globe,
    hubHref: "/dns?tab=resolver",
  },
  adblock: {
    label: "AdBlock",
    description: "AdGuard Home — frontend DNS :53 + filtri",
    icon: Shield,
    hubHref: "/dns?tab=filtro",
  },
  dns: {
    label: "DNS Authoritative",
    description: "PowerDNS — zone forward/reverse + record",
    icon: Server,
    hubHref: "/dns?tab=zone",
  },
  dhcp: {
    label: "DHCP",
    description: "Kea DHCP4 — scope, lease e IP statici",
    icon: Wifi,
    hubHref: "/dhcp",
  },
};

/** Colore del verdetto per servizio (stesso calcolo della sonda di salute). */
const VERDETTO_BADGE: Record<VerdettoServizio, "default" | "secondary" | "destructive" | "outline"> = {
  ok: "default",
  off: "secondary",
  fail: "destructive",
  non_so: "outline",
};

export function NetworkServicesClient({
  apiBase,
  source = null,
  initialBridge,
  initialError,
  isAdmin = false,
}: Props) {
  const [bridge, setBridge] = useState(initialBridge);
  const [error, setError] = useState(initialError);
  const [pending, startTransition] = useTransition();

  async function refreshAll() {
    try {
      const r = await fetch("/api/network-services/status", { cache: "no-store" });
      const data = await r.json();
      if (!data.ok) throw new Error(data.error || "status fetch failed");
      setBridge(data.bridge);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void refreshAll();
    const t = setInterval(() => refreshAll(), 30_000);
    return () => clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleService(svc: ServiceKey, enable: boolean) {
    startTransition(async () => {
      // Non lancia mai; a schermo resta lo stato di prima finché la rilettura non lo cambia.
      const esito = await toggleServizio(svc, enable, SERVICE_META[svc].label);
      if (esito.ok) toast.success(esito.messaggio);
      else toast.error(esito.messaggio);
      await refreshAll();
    });
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Network Services</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Stato VM bridge — <code>{apiBase}</code> ·{" "}
            <Link href="/dns" className="text-primary hover:underline">
              DNS
            </Link>
            {" · "}
            <Link href="/dhcp" className="text-primary hover:underline">
              DHCP
            </Link>
          </p>
          {source === "env" && (
            <p className="text-sm text-muted-foreground mt-1">
              Configurazione dalle variabili d&apos;ambiente {NET_SERVICES_ENV_VARS}, non dal database.
            </p>
          )}
        </div>
        <Button variant="outline" onClick={() => refreshAll()} disabled={pending}>
          <RefreshCw className={`h-4 w-4 mr-2 ${pending ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Panorama</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 mt-4">
          <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm space-y-2">
            <p>
              <strong>DNS</strong> — zone, filtro e resolver in{" "}
              <Link href="/dns" className="text-primary underline font-medium">
                /dns
              </Link>
            </p>
            <p>
              <strong>DHCP</strong> — scope, lease dinamici e IP statici in{" "}
              <Link href="/dhcp" className="text-primary underline font-medium">
                /dhcp
              </Link>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(Object.keys(SERVICE_META) as ServiceKey[]).map((svc) => {
              const meta = SERVICE_META[svc];
              const Icon = meta.icon;
              const state = bridge?.services?.[svc];
              const active = state?.active === "active";
              const verdetto = verdettoServizio(svc, state);
              return (
                <Card key={svc}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                      <Badge variant={VERDETTO_BADGE[verdetto.verdetto]} title={verdetto.nome}>
                        {verdetto.stato}
                      </Badge>
                    </div>
                    <CardTitle className="text-base mt-2">{meta.label}</CardTitle>
                    <CardDescription className="text-xs">{meta.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {meta.hubHref && (
                      <Link
                        href={meta.hubHref}
                        className="inline-flex items-center text-xs text-primary hover:underline"
                      >
                        Apri hub
                        <ExternalLink className="h-3 w-3 ml-1" />
                      </Link>
                    )}
                    {isAdmin ? (
                      <Button
                        size="sm"
                        variant={active ? "destructive" : "default"}
                        className="w-full"
                        onClick={() => toggleService(svc, !active)}
                        disabled={pending}
                      >
                        <Power className="h-3.5 w-3.5 mr-2" />
                        {active ? "Disabilita" : "Abilita"}
                      </Button>
                    ) : (
                      <p className="text-xs text-muted-foreground">Solo admin</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {isAdmin && <NetworkServicesSettings apiUrl={apiBase} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
