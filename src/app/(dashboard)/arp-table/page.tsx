"use client";
import Link from "@/components/link";
import { useLatestRequest } from "@/hooks/use-latest-request";
import { parseDbDate } from "@/lib/db-date";
import { fetchJson } from "@/lib/fetch-json";
import { LoadError } from "@/components/shared/load-error";
import { TempoRelativo } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import type { RiepilogoMacIp } from "@/lib/db-tenant";
import { BottoneCopia } from "@/components/shared/copia";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ListOrdered, Search, RefreshCw, RadioTower } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { MacIpMapping } from "@/types";
import type { Network } from "@/types";
import { useClientTableSort } from "@/hooks/use-table-sort";
import { SortableTableHead } from "@/components/shared/sortable-table-head";
import { SoloAdmin } from "@/components/shared/solo-admin";
import { EsportaElenco, dataOraReport, type ColonnaEsporta } from "@/components/shared/esporta-elenco";

/** Tetto della lista: oltre, la pagina lo dice (UI-5) invece di tagliare in silenzio. */
const ARP_LIMIT = 500;

/** Da chi arriva una riga, a parole: le sigle (ARP, DHCP) restano nella colonna. */
const FONTE_A_PAROLE: Record<string, string> = { arp: "router", switch: "switch", dhcp: "DHCP", host: "scansioni" };
const ORDINE_REPORT: Record<string, string> = { mac_display: "MAC", ip: "IP", source: "Fonte", network_name: "Rete", hostname: "Nome", vendor: "Produttore", last_seen: "Visto l'ultima volta", previous_ip: "IP precedente" };
const COLONNE_REPORT: ColonnaEsporta<MacIpMapping>[] = [
  { titolo: "MAC", mono: true, valore: (m) => m.mac_display },
  { titolo: "IP", mono: true, valore: (m) => m.ip },
  { titolo: "IP precedente", mono: true, valore: (m) => m.previous_ip },
  { titolo: "Nome", valore: (m) => m.hostname },
  { titolo: "Produttore", valore: (m) => m.vendor },
  { titolo: "Rete", valore: (m) => m.network_name },
  { titolo: "Letto da", valore: (m) => [FONTE_A_PAROLE[m.source] ?? m.source, m.source_device_name].filter(Boolean).join(": ") },
  { titolo: "Visto la prima volta", valore: (m) => dataOraReport(m.first_seen) },
  { titolo: "Visto l'ultima volta", valore: (m) => dataOraReport(m.last_seen) },
];
const GIORNO = 24 * 3600 * 1000;
/** L'ultima lettura è più vecchia di un giorno? Fuori dal componente: legge l'ora. */
const letturaVecchia = (s: string): boolean => Date.now() - parseDbDate(s).getTime() > GIORNO;

const SOURCE_LABELS: Record<string, string> = {
  arp: "ARP",
  dhcp: "DHCP",
  host: "Host",
  switch: "Switch",
};

export default function ArpTablePage() {
  const [mappings, setMappings] = useState<MacIpMapping[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [networks, setNetworks] = useState<Network[]>([]);
  const [loading, setLoading] = useState(true);
  const [polling, setPolling] = useState(false);
  const [q, setQ] = useState("");
  const [networkId, setNetworkId] = useState<string>("");
  const [source, setSource] = useState<string>("");
  const [soloCambiati, setSoloCambiati] = useState(false);
  const [riepilogo, setRiepilogo] = useState<RiepilogoMacIp | null>(null);

  const nextSignal = useLatestRequest();

  const fetchData = useCallback(async () => {
    const signal = nextSignal();
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (networkId) params.set("network_id", networkId);
      if (source) params.set("source", source);
      if (q.trim()) params.set("q", q.trim());
      if (soloCambiati) params.set("cambiati", "1");
      // uno in più del tetto: se arriva, la lista è davvero troncata
      params.set("limit", String(ARP_LIMIT + 1));
      const r = await fetchJson<MacIpMapping[]>(`/api/mac-ip-mapping?${params}`, { signal });
      if (signal.aborted) return;
      // Prima un errore lasciava a schermo l'elenco vecchio senza messaggio (UI-7).
      if (r.ok) {
        const rows = Array.isArray(r.data) ? r.data : [];
        setMappings(rows.slice(0, ARP_LIMIT));
        setTruncated(rows.length > ARP_LIMIT);
        setError(null);
      } else {
        setMappings([]);
        setTruncated(false);
        setError(r.message);
      }
    } catch (e) {
      if (signal.aborted) return;
      throw e;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
    void fetchJson<RiepilogoMacIp>("/api/mac-ip-mapping?riepilogo=1").then((r) => { if (r.ok) setRiepilogo(r.data); });
  }, [networkId, source, q, soloCambiati, nextSignal]);

  /**
   * Forza il poll ARP/DHCP reale sul router: interroga il dispositivo via SSH/SNMP
   * e ripopola arp_entries + dhcp_leases. Se è filtrata una rete specifica interroga
   * solo quella; altrimenti tenta tutte le reti (le reti senza router vengono saltate).
   * Diverso dal pulsante refresh, che ricarica solo i dati già in cache.
   */
  const forcePoll = useCallback(async () => {
    setPolling(true);
    const tId = toast.loading("Interrogo il router per ARP/DHCP…");
    try {
      const targets = networkId ? [Number(networkId)] : networks.map((n) => n.id);
      if (targets.length === 0) {
        toast.error("Nessuna rete disponibile", { id: tId });
        return;
      }
      let ok = 0;
      const errors: string[] = [];
      for (const nid of targets) {
        try {
          const res = await fetch("/api/scans/trigger", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ network_id: nid, scan_type: "scan_enrich" }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.progress?.status !== "failed") ok++;
          else if (data?.error) errors.push(data.error);
        } catch {
          errors.push("errore di rete");
        }
      }
      if (ok > 0) {
        toast.success(`Poll completato su ${ok}/${targets.length} reti`, { id: tId });
      } else {
        toast.error(`Poll fallito: ${errors[0] || "nessun router raggiungibile"}`, { id: tId });
      }
      await fetchData();
    } finally {
      setPolling(false);
    }
  }, [networkId, networks, fetchData]);

  useEffect(() => {
    fetch("/api/networks")
      .then((r) => (r.ok ? r.json() : []))
      .then(setNetworks)
      .catch(() => setNetworks([]));
  }, []);

  useEffect(() => {
    const t = setTimeout(fetchData, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [fetchData, q]);


  const sortAccessors = useMemo(
    () => ({
      mac_display: (m: MacIpMapping) => m.mac_display,
      ip: (m: MacIpMapping) => m.ip,
      source: (m: MacIpMapping) => m.source,
      network_name: (m: MacIpMapping) => m.network_name ?? "",
      hostname: (m: MacIpMapping) => m.hostname ?? "",
      vendor: (m: MacIpMapping) => m.vendor ?? "",
      last_seen: (m: MacIpMapping) => parseDbDate(m.last_seen).getTime(),
      previous_ip: (m: MacIpMapping) => m.previous_ip ?? "",
    }),
    []
  );

  const { sortedRows: sortedMappings, sortColumn, sortDirection, onSort } = useClientTableSort(
    mappings,
    sortAccessors,
    "last_seen",
    "desc"
  );

  return (
    <div className="space-y-6">
      {/* Il nome lo dice già il menu («Indirizzi e MAC», dal 01/12/2026; prima «Tabella ARP», scheda di Topologia). */}
      <h1 className="sr-only">Indirizzi e MAC</h1>
      {/* Testata a parole (Riccardo, 01/12/2026, tavola di Topologia): prima c'erano solo titolo e una riga di
          descrizione, e niente diceva se la lettura funziona. */}
      <div className="grid gap-3 xl:grid-cols-2">
        <RiquadroTestata
          titolo="Da dove leggo"
          grande={riepilogo ? (riepilogo.perFonte.length > 0 ? `Da ${riepilogo.perFonte.map((f) => FONTE_A_PAROLE[f.fonte] ?? f.fonte).join(", ")}` : "Ancora niente") : "—"}
        >
          {riepilogo?.ultimaLettura ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {letturaVecchia(riepilogo.ultimaLettura)
                ? <span className={SEGNO_ATTENZIONE}>▲ nessuna lettura nuova, l&apos;ultima <TempoRelativo data={riepilogo.ultimaLettura} /></span>
                : <span className={SEGNO_OK}>✓ ultima lettura <TempoRelativo data={riepilogo.ultimaLettura} /></span>}
              <span className="text-muted-foreground">{conta(riepilogo.totale, "MAC in tabella", "MAC in tabella")}</span>
            </span>
          ) : riepilogo ? (
            <span className="text-muted-foreground">La tabella si riempie con la lettura dei router, del DHCP e con le scansioni.</span>
          ) : null}
        </RiquadroTestata>
        <RiquadroTestata titolo="Hanno cambiato indirizzo" grande={riepilogo ? `${conta(riepilogo.cambiati7, "MAC", "MAC")} in 7 giorni` : "—"}>
          <span className="text-muted-foreground">{riepilogo ? `${riepilogo.cambiati.toLocaleString("it-IT")} da sempre. ` : ""}Lo stesso MAC visto prima con un altro indirizzo: quello di prima è nell&apos;ultima colonna.</span>{" "}
          {(soloCambiati || (riepilogo?.cambiati ?? 0) > 0) && (
            <button type="button" className={COLLEGAMENTO_TESTATA} aria-pressed={soloCambiati} onClick={() => setSoloCambiati((v) => !v)}>
              {soloCambiati ? "✕ Mostra tutti" : "Mostra solo questi ▸"}
            </button>
          )}
        </RiquadroTestata>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <ListOrdered className="h-5 w-5" />
              {soloCambiati ? "Solo chi ha cambiato indirizzo" : "Indirizzi e MAC"}
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cerca MAC, IP o hostname..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-8 w-48 sm:w-56"
                />
              </div>
              <Select value={networkId} onValueChange={(v) => setNetworkId(v ?? "")}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Tutte le reti" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte le reti</SelectItem>
                  {networks.map((n) => (
                    <SelectItem key={n.id} value={String(n.id)}>
                      {n.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={source} onValueChange={(v) => setSource(v ?? "")}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Letto da" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte</SelectItem>
                  {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <SoloAdmin>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void forcePoll()}
                disabled={polling || loading}
                title="Interroga il router via SSH/SNMP e ripopola ARP/DHCP (più lento del semplice refresh)"
              >
                <RadioTower className={`h-4 w-4 mr-1.5 ${polling ? "animate-pulse" : ""}`} />
                {polling ? "Poll…" : "Forza poll router"}
              </Button>
              </SoloAdmin>
              <EsportaElenco
                titolo="Indirizzi e MAC"
                nomeFile="indirizzi-mac"
                colonne={COLONNE_REPORT}
                righe={sortedMappings}
                filtri={[
                  q.trim() && `Ricerca: «${q.trim()}»`,
                  networkId && `Rete: ${networks.find((n) => String(n.id) === networkId)?.name ?? networkId}`,
                  source && `Fonte: ${FONTE_A_PAROLE[source] ?? source}`,
                  soloCambiati && "Solo chi ha cambiato IP",
                  truncated && `Elenco fermo alle prime ${ARP_LIMIT.toLocaleString("it-IT")} righe: restringi i filtri per averle tutte`,
                ]}
                ordinamento={sortColumn ? `${ORDINE_REPORT[sortColumn] ?? sortColumn}, ${sortDirection === "asc" ? "crescente" : "decrescente"}` : null}
              />
              <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/arp-table/trunk" />} title="VLAN e MAC visti dal sensore sulla porta trunk">
                VLAN dal trunk
              </Button>
              <Button variant="outline" size="icon" onClick={fetchData} disabled={loading} title="Ricarica dati dalla cache">
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!loading && !error && truncated && (
            <p className="px-4 pt-3 text-sm text-amber-700 dark:text-amber-400">
              Sono mostrati i primi {ARP_LIMIT} risultati: restringi con la ricerca o i filtri per vedere gli altri.
            </p>
          )}
          {loading ? (
            <div className="py-12 text-center text-muted-foreground">Caricamento...</div>
          ) : error ? (
            <div className="p-4">
              <LoadError what="la tabella ARP" message={error} onRetry={() => void fetchData()} />
            </div>
          ) : mappings.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              Nessun mapping trovato. I dati vengono popolati da ARP, DHCP e scansioni host.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table fissa>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead columnId="mac_display" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      MAC
                    </SortableTableHead>
                    <SortableTableHead columnId="ip" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      IP
                    </SortableTableHead>
                    <SortableTableHead columnId="source" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      Letto da
                    </SortableTableHead>
                    <SortableTableHead columnId="network_name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      Rete
                    </SortableTableHead>
                    <SortableTableHead columnId="hostname" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      Nome
                    </SortableTableHead>
                    <SortableTableHead columnId="vendor" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      Vendor
                    </SortableTableHead>
                    <SortableTableHead columnId="last_seen" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      Visto
                    </SortableTableHead>
                    <SortableTableHead columnId="previous_ip" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort}>
                      IP di prima
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedMappings.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-mono text-sm">{m.mac_display}</TableCell>
                      <TableCell className="text-sm"><BottoneCopia valore={m.ip}><span className="font-mono">{m.ip}</span></BottoneCopia></TableCell>
                      <TableCell>
                        <Badge variant="outline">{SOURCE_LABELS[m.source] ?? m.source}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{m.network_name ?? "—"}</TableCell>
                      <TableCell className="font-medium">{m.hostname ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.vendor ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground"><TempoRelativo data={m.last_seen} /></TableCell>
                      <TableCell className="text-[13px] text-muted-foreground">
                        {m.previous_ip ? <BottoneCopia valore={m.previous_ip}><span className="font-mono">{m.previous_ip}</span></BottoneCopia> : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
