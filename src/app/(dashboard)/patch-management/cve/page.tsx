"use client";

/**
 * Aggiornamenti — «Per CVE» (Riccardo, 01/12/2026, tavola
 * `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`): le CVE dei computer Windows, una per riga. Senza più
 * titolo, descrizione e collegamenti in cima: è una scheda della fila di `lib/menu/sezioni.ts`.
 *
 * `GET /api/patch/cve` (gravità e «solo con un aggiornamento» li applica il server; la ricerca filtra la pagina
 * caricata). Un clic apre `/patch-management/cve/[cveId]`.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { CambioPagina, ModuloNonInstallato, RIGHE_PER_PAGINA, gravitaInItaliano } from "@/components/patch/parti-elenco";
import { LoadError } from "@/components/shared/load-error";
import { EsportaElenco, leggiAOffset } from "@/components/shared/esporta-elenco";
import { Vuoto } from "@/components/shared/console";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface CveListItem {
  cveId: string;
  cvssScore: number | null;
  severity: string | null;
  title: string | null;
  hostCount: number;
  fixAvailable: boolean;
}

interface CveListResponse {
  items: CveListItem[];
  limit: number;
  offset: number;
}

type SeverityFilter = "all" | "critical" | "high" | "medium" | "low";

const PAGE_SIZE = RIGHE_PER_PAGINA;

export default function PatchManagementPage() {
  const [items, setItems] = useState<CveListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moduleMissing, setModuleMissing] = useState(false);

  // Filtri server-side
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [onlyWithFix, setOnlyWithFix] = useState(false);

  // Filtro client-side
  const [searchQuery, setSearchQuery] = useState("");

  // Paginazione
  const [offset, setOffset] = useState(0);

  const fetchCves = useCallback(async () => {
    setLoading(true);
    setError(null);
    setModuleMissing(false);
    try {
      const params = new URLSearchParams();
      if (severityFilter !== "all") params.set("severity", severityFilter);
      if (onlyWithFix) params.set("hasMatch", "true");
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));

      const res = await fetch(`/api/patch/cve?${params.toString()}`, {
        cache: "no-store",
      });

      if (res.status === 404) {
        setModuleMissing(true);
        setItems([]);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as CveListResponse;
      setItems(data.items ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Errore caricamento CVE";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [severityFilter, onlyWithFix, offset]);

  useEffect(() => {
    void fetchCves();
  }, [fetchCves]);

  // Reset offset quando cambiano i filtri server-side
  useEffect(() => {
    setOffset(0);
  }, [severityFilter, onlyWithFix]);

  // Filtro client-side su cveId + title
  const filteredItems = items.filter((item) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.cveId.toLowerCase().includes(q) ||
      (item.title ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-3 p-6">
      {/* Una riga di comandi */}
      {!moduleMissing && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">{filteredItems.length} in questa pagina</span>
          <div className="relative w-72">
            <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Cerca la CVE o il titolo…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-8" />
          </div>
          <Select value={severityFilter} onValueChange={(v) => setSeverityFilter(v as SeverityFilter)}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Gravità" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tutte le gravità</SelectItem>
              <SelectItem value="critical">Critica</SelectItem>
              <SelectItem value="high">Alta</SelectItem>
              <SelectItem value="medium">Media</SelectItem>
              <SelectItem value="low">Bassa</SelectItem>
            </SelectContent>
          </Select>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={onlyWithFix} onCheckedChange={(v) => setOnlyWithFix(v === true)} />
            Solo con un aggiornamento
          </label>
          <EsportaElenco<CveListItem> className="ml-auto" titolo="Aggiornamenti: CVE dei computer Windows" nomeFile="aggiornamenti-cve"
            filtri={[
              searchQuery.trim() && `Ricerca: ${searchQuery.trim()}`,
              severityFilter !== "all" && `Gravità: ${gravitaInItaliano(severityFilter)}`,
              onlyWithFix && "Solo con un aggiornamento",
            ]}
            righe={async () => {
              const tutte = await leggiAOffset<CveListItem>((offset, limite) => {
                const p = new URLSearchParams({ limit: String(limite), offset: String(offset) });
                if (severityFilter !== "all") p.set("severity", severityFilter);
                if (onlyWithFix) p.set("hasMatch", "true");
                return `/api/patch/cve?${p.toString()}`;
              }, (j) => (j as CveListResponse).items ?? []);
              const q = searchQuery.trim().toLowerCase();
              return q ? tutte.filter((c) => c.cveId.toLowerCase().includes(q) || (c.title ?? "").toLowerCase().includes(q)) : tutte;
            }}
            righePdf={(tutte) => (tutte.length > 5000 ? tutte.filter((c) => ["critical", "high"].includes((c.severity ?? "").toLowerCase())) : tutte)}
            notaPdf="Solo CVE critiche e alte: l'elenco intero non entra nel PDF, è nel CSV"
            colonne={[
              { titolo: "CVSS", valore: (c) => (c.cvssScore !== null ? c.cvssScore.toFixed(1) : null), allinea: "dx" },
              { titolo: "Gravità", valore: (c) => gravitaInItaliano(c.severity) },
              { titolo: "CVE", valore: (c) => c.cveId, mono: true },
              { titolo: "Titolo", valore: (c) => c.title },
              { titolo: "Computer", valore: (c) => c.hostCount, allinea: "dx" },
              { titolo: "Aggiornamento", valore: (c) => (c.fixAvailable ? "c'è" : "non trovato") },
            ]} />
          <Button variant="outline" size="sm" onClick={() => void fetchCves()} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Aggiorna
          </Button>
        </div>
      )}

      {moduleMissing && !loading && <ModuloNonInstallato />}
      {error && !moduleMissing && <LoadError what="le CVE" message={error} onRetry={() => void fetchCves()} />}

      {!loading && !error && !moduleMissing && filteredItems.length === 0 && (
        <Vuoto
          titolo="Nessuna CVE trovata"
          testo="Le CVE arrivano da Wazuh e dallo Scanner-Edge, per i computer Windows di cui IPAM ha l'elenco dei programmi. Se hai dei filtri accesi, toglili."
        />
      )}

      {/* Tabella */}
      {!error && !moduleMissing && filteredItems.length > 0 && (
        <Card>
          <Table fissa>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">CVSS</TableHead>
                <TableHead className="w-28">Gravità</TableHead>
                <TableHead className="w-44">CVE</TableHead>
                <TableHead>Titolo</TableHead>
                <TableHead className="w-24 text-right">Computer</TableHead>
                <TableHead className="w-44">Aggiornamento</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.map((item) => (
                <TableRow
                  key={item.cveId}
                  className="hover:bg-muted/50 cursor-pointer"
                >
                  <TableCell className="tabular-nums">{item.cvssScore !== null ? item.cvssScore.toFixed(1) : "—"}</TableCell>
                  <TableCell>
                    <span className={cn("rounded-md px-1.5 py-0.5 text-[13px]", item.severity?.toLowerCase() === "critical" && "bg-[#0D2537] font-bold text-white", item.severity?.toLowerCase() === "high" && "bg-[#FFD400] font-bold text-[#0D2537]")}>
                      {gravitaInItaliano(item.severity)}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-sm">
                    <Link
                      href={`/patch-management/cve/${encodeURIComponent(item.cveId)}`}
                      className="hover:underline text-primary"
                    >
                      {item.cveId}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-md truncate">
                    <Link
                      href={`/patch-management/cve/${encodeURIComponent(item.cveId)}`}
                      className="hover:underline"
                      title={item.title ?? undefined}
                    >
                      {item.title ?? "—"}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {item.hostCount}
                  </TableCell>
                  <TableCell className="text-[13px]">
                    {item.fixAvailable ? <span>✓ c&apos;è</span> : <span className="text-muted-foreground" title="Nessun pacchetto noto che la chiude">— non trovato</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {!moduleMissing && !error && <CambioPagina inizio={offset} righe={items.length} occupato={loading} vai={setOffset} />}
    </div>
  );
}
