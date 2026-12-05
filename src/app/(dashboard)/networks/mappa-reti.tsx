"use client";

import { useMemo, useState } from "react";
import Link from "@/components/link";
import { MoreHorizontal, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Etichetta, TempoRelativo } from "@/components/shared/console";
import { TRAMA_OFFLINE } from "@/components/dashboard/barre-subnet";
import { cn } from "@/lib/utils";
import { intervalliVuoti, mappaDellaRete, type Casella, type HostMappa, type TipoCasella, type ZonaMappa } from "@/lib/networks/mappa-reti";
import type { NetworkWithStats } from "@/types";

/**
 * Vista «Mappa» della pagina Subnet (Riccardo, 01/12/2026): un blocco per rete, una casella per indirizzo,
 * 64 caselle per riga (ogni riga è un /26). Gli stati sono quelli degli host di DA-IPAM, gli stessi delle barre
 * della Dashboard, e si distinguono per forma e luminanza (Riccardo è daltonico): pieno scuro = online,
 * a righe = offline, grigio pieno col bordo = sconosciuto, giallo col bordo scuro = gateway, vuoto = libero.
 */
const CLASSE: Record<TipoCasella, string> = {
  libero: "border border-border bg-card",
  online: "bg-[var(--host-online)]",
  offline: "border border-[var(--host-offline)]",
  sconosciuto: "border border-muted-foreground/60 bg-[var(--host-sconosciuto)]",
  gateway: "border-2 border-[#0D2537] bg-[#FFD400] dark:border-white",
};
const PAROLA: Record<TipoCasella, string> = { libero: "libero", online: "online", offline: "offline", sconosciuto: "sconosciuto", gateway: "gateway" };
const STATO_HOST: Record<string, string> = { online: "online", offline: "offline", unknown: "sconosciuto" };

function Quadretto({ tipo, className }: { tipo: TipoCasella; className?: string }) {
  return <span aria-hidden className={cn("inline-block rounded-[2px]", CLASSE[tipo], className)} style={tipo === "offline" ? { background: TRAMA_OFFLINE } : undefined} />;
}

/** La legenda della mappa, una volta sola per pagina. */
export function LegendaMappa() {
  const voci: Array<[TipoCasella, string]> = [["online", "online"], ["offline", "offline"], ["sconosciuto", "sconosciuto (mai risposto)"], ["gateway", "gateway"], ["libero", "libero"]];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
      {voci.map(([tipo, testo]) => (
        <span key={tipo} className="flex items-center gap-1.5"><Quadretto tipo={tipo} className="h-3 w-3" />{testo}</span>
      ))}
      <span className="ml-auto">una casella = 1 indirizzo · una riga = 64 indirizzi · passa sopra per l&apos;IP, clic per aprire l&apos;host</span>
    </div>
  );
}

function fumetto(c: Casella): string {
  if (!c.host) return c.tipo === "gateway" ? `${c.ip} · gateway (non fra gli host)` : `${c.ip} · libero`;
  return [c.ip, c.host.nome, c.tipo === "gateway" ? `gateway, ${STATO_HOST[c.host.status] ?? c.host.status}` : PAROLA[c.tipo]].filter(Boolean).join(" · ");
}

function Griglia({ zona }: { zona: ZonaMappa }) {
  return (
    <div className="grid gap-[1.5px]" style={{ gridTemplateColumns: "repeat(64, minmax(0, 1fr))" }}>
      {zona.caselle.map((c) => {
        const classe = cn("block aspect-square rounded-[2px]", CLASSE[c.tipo]);
        const stile = c.tipo === "offline" ? { background: TRAMA_OFFLINE } : undefined;
        return c.host ? (
          <Link key={c.ip} href={`/hosts/${c.host.id}`} title={fumetto(c)} aria-label={fumetto(c)} className={cn(classe, "hover:outline hover:outline-2 hover:outline-offset-1 hover:outline-foreground")} style={stile} />
        ) : (
          <i key={c.ip} title={fumetto(c)} className={classe} style={stile} />
        );
      })}
    </div>
  );
}

export interface AzioniMappa {
  admin: boolean;
  /** Rete con la scansione appena lanciata da qui (il pulsante resta fermo finché non risponde il server). */
  inScansione: number | null;
  onScansiona: (id: number) => void;
  onAssegna: (id: number) => void;
  onEsporta: (id: number) => void;
  onElimina: (id: number, nome: string) => void;
}

function gatewayBreve(gateway: string, piuDi24: boolean): string {
  return piuDi24 ? gateway : `.${gateway.split(".").pop()}`;
}

function BloccoRete({ rete, host, azioni }: { rete: NetworkWithStats; host: HostMappa[]; azioni: AzioniMappa }) {
  const mappa = useMemo(() => mappaDellaRete(rete.cidr, rete.gateway, host), [rete.cidr, rete.gateway, host]);
  const [vuoteAperte, setVuoteAperte] = useState(false);
  const vuote = useMemo(() => (vuoteAperte ? intervalliVuoti(rete.cidr, host) : null), [vuoteAperte, rete.cidr, host]);
  const gw = rete.gateway ? host.find((h) => h.ip === rete.gateway) : undefined;
  return (
    <section className={cn("rounded-xl border bg-card px-3 pb-2.5 pt-2", mappa.piuDi24 && "xl:col-span-2")} aria-label={`Rete ${rete.name}`}>
      <header className="mb-1.5 flex items-center gap-2 whitespace-nowrap">
        <Link href={`/networks/${rete.id}`} className="min-w-0 truncate text-[15px] font-bold text-cian-testo hover:underline" title={`Apri la rete ${rete.name}`}>
          {rete.name}
        </Link>
        {rete.vlan_id != null && <Etichetta>VLAN {rete.vlan_id}</Etichetta>}
        <Etichetta>{rete.cidr}</Etichetta>
        {rete.gateway && (
          <span className="font-mono text-[13px] text-muted-foreground" title={`Gateway ${rete.gateway}${gw ? `: ${STATO_HOST[gw.status] ?? gw.status}` : ": non fra gli host"}`}>
            {/* Lo stato si scrive solo se non è online: la riga è stretta e il nome della rete viene prima. */}
            gw {gatewayBreve(rete.gateway, mappa.piuDi24)}{gw && gw.status !== "online" ? ` ${STATO_HOST[gw.status] ?? gw.status}` : ""}
          </span>
        )}
        {mappa.piuDi24 && (
          <span className="text-[13px] text-muted-foreground">{mappa.totali - mappa.nascoste} zone /24 con host su {mappa.totali}</span>
        )}
        <span className="ml-auto flex items-center gap-3 font-mono text-sm tabular-nums">
          <span className="flex items-center gap-1" title="Host online"><Quadretto tipo="online" className="h-3 w-3" />{rete.online_count}</span>
          <span className="flex items-center gap-1" title="Host offline"><Quadretto tipo="offline" className="h-3 w-3" />{rete.offline_count}</span>
          {rete.unknown_count > 0 && <span className="flex items-center gap-1" title="Host sconosciuti: mai risposto"><Quadretto tipo="sconosciuto" className="h-3 w-3" />{rete.unknown_count}</span>}
          <span className="text-muted-foreground">{rete.total_hosts} host</span>
        </span>
        <span className="text-[13px] text-muted-foreground" title="Ultima scansione">
          {rete.last_scan ? <TempoRelativo data={rete.last_scan} /> : "mai scansionata"}
        </span>
        {azioni.admin && (
          <>
            <Button size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-[13px]" disabled={azioni.inScansione !== null} onClick={() => azioni.onScansiona(rete.id)} title="Cerca gli host di questa rete adesso">
              <Scan className="h-3.5 w-3.5" aria-hidden />
              {azioni.inScansione === rete.id ? "Avvio…" : "Scansiona"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="h-7 px-2" aria-label={`Altre azioni su ${rete.name}`}><MoreHorizontal className="h-4 w-4" /></Button>} />
              <DropdownMenuContent align="end">
                <DropdownMenuItem render={<Link href={`/networks/${rete.id}`} />}>Apri e modifica</DropdownMenuItem>
                <DropdownMenuItem onClick={() => azioni.onAssegna(rete.id)}>Assegna credenziali</DropdownMenuItem>
                <DropdownMenuItem onClick={() => azioni.onEsporta(rete.id)}>Esporta CSV host</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => azioni.onElimina(rete.id, rete.name)}>Elimina la rete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </header>

      {!mappa.piuDi24 && mappa.zone[0] && <Griglia zona={mappa.zone[0]} />}

      {mappa.piuDi24 && (
        <>
          {mappa.zone.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground">Nessun host in questa rete: {mappa.totali} zone /24, tutte vuote.</p>
          ) : (
            <div className="grid gap-x-6 gap-y-2 xl:grid-cols-2">
              {mappa.zone.map((z) => (
                <div key={z.cidr}>
                  <p className="mb-0.5 font-mono text-[13px]">
                    <Link href={`/networks/${rete.id}?zona=${z.cidr.split(".").slice(0, 3).join(".")}`} title={`Apri gli host di ${z.cidr}`} className="font-semibold text-cian-testo hover:underline">{z.cidr}</Link>
                    <span className="text-muted-foreground"> · {z.host} host · {z.online} online</span>
                  </p>
                  <Griglia zona={z} />
                </div>
              ))}
            </div>
          )}
          {(mappa.nascoste > 0 || mappa.oltreTetto > 0) && mappa.zone.length > 0 && (
            <div className="mt-2 border-t border-dashed pt-2 text-[13px] text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2.5">
                {mappa.oltreTetto > 0 && (
                  <span>Altre <b className="font-mono text-foreground">{mappa.oltreTetto}</b> zone con host: si vedono <Link href={`/networks/${rete.id}`} className="text-cian-testo underline">nella pagina della rete</Link>.</span>
                )}
                {mappa.nascoste > 0 && (
                  <>
                    <span>{mappa.nascoste === 1 ? "Un'altra zona /24 senza host, nascosta." : <>Altre <b className="font-mono text-foreground">{mappa.nascoste}</b> zone /24 senza host, nascoste.</>}</span>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-[13px]" aria-expanded={vuoteAperte} onClick={() => setVuoteAperte((v) => !v)}>
                      {vuoteAperte ? "Nascondi le zone vuote" : "Mostra le zone vuote"}
                    </Button>
                  </>
                )}
              </div>
              {vuote && (
                <p className="mt-1.5 font-mono leading-6">
                  {vuote.intervalli.join("  ·  ")}
                  {vuote.altri > 0 ? `  ·  e altri ${vuote.altri} intervalli` : ""}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** I blocchi delle reti, due per riga a schermo largo; le reti più grandi di /24 prendono tutta la riga. */
export function MappaReti({ reti, host, azioni }: { reti: NetworkWithStats[]; host: HostMappa[]; azioni: AzioniMappa }) {
  const perRete = useMemo(() => {
    const m = new Map<number, HostMappa[]>();
    for (const h of host) {
      const l = m.get(h.network_id);
      if (l) l.push(h);
      else m.set(h.network_id, [h]);
    }
    return m;
  }, [host]);
  const NESSUNO: HostMappa[] = useMemo(() => [], []);
  return (
    <div className="grid gap-2.5 xl:grid-cols-2">
      {reti.map((r) => (
        <BloccoRete key={r.id} rete={r} host={perRete.get(r.id) ?? NESSUNO} azioni={azioni} />
      ))}
    </div>
  );
}
