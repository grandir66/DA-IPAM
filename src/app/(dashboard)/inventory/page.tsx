"use client";
import { useEAdmin } from "@/hooks/use-e-admin";
import { useLatestRequest } from "@/hooks/use-latest-request";
import { parseDbDate } from "@/lib/db-date";
import { fetchJson } from "@/lib/fetch-json";
import { LoadError } from "@/components/shared/load-error";

import { Suspense, useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "@/components/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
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
import {
  Dialog, DialogContent, DialogFooter, DialogHeader,
  DialogScrollableArea, DialogTitle, DIALOG_PANEL_WIDE_CLASS,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Package, Search, Pencil, ExternalLink, RefreshCw, ChevronDown, X, Loader2, Save, Shield } from "lucide-react";
import { toast } from "sonner";
import type { InventoryAsset } from "@/types";
import { InventoryViewToggle } from "@/components/inventory/inventory-view-toggle";
import { useInventoryViewMode } from "@/lib/inventory/inventory-view-mode";
import { EsportaElenco, scaricaDalServer, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { RegolaAssetRiquadro } from "@/components/inventory/regola-asset-riquadro";

const CATEGORIE: (InventoryAsset["categoria"])[] = [
  "Desktop", "Laptop", "Server", "Switch", "Firewall", "NAS", "Stampante",
  "VM", "Licenza", "Access Point", "Router", "Other",
];
const STATI: (InventoryAsset["stato"])[] = [
  "Attivo", "In magazzino", "In riparazione", "Dismesso", "Rubato",
];
const CLASSIFICAZIONI_DATI = ["Pubblico", "Interno", "Confidenziale", "Riservato"] as const;

// ─── Tipi per il form bulk edit ─────────────────────────────
interface BulkField<T> {
  enabled: boolean;
  value: T;
}

interface BulkEditForm {
  categoria: BulkField<string | null>;
  stato: BulkField<string | null>;
  marca: BulkField<string | null>;
  classificazione_dati: BulkField<string | null>;
  sede: BulkField<string | null>;
  reparto: BulkField<string | null>;
  posizione_fisica: BulkField<string | null>;
  fornitore: BulkField<string | null>;
  antivirus: BulkField<string | null>;
  in_scope_gdpr: BulkField<number>;
  in_scope_nis2: BulkField<number>;
}

function emptyBulkForm(): BulkEditForm {
  return {
    categoria: { enabled: false, value: null },
    stato: { enabled: false, value: null },
    marca: { enabled: false, value: null },
    classificazione_dati: { enabled: false, value: null },
    sede: { enabled: false, value: null },
    reparto: { enabled: false, value: null },
    posizione_fisica: { enabled: false, value: null },
    fornitore: { enabled: false, value: null },
    antivirus: { enabled: false, value: null },
    in_scope_gdpr: { enabled: false, value: 0 },
    in_scope_nis2: { enabled: false, value: 0 },
  };
}

// Righe chieste all'API: con «Solo con gap» il filtro si applica sulle righe
// caricate, quindi si chiede il massimo che l'API concede (1000).
const INVENTORY_LIMIT = 200;
const INVENTORY_LIMIT_GAPS = 1000;

type InventoryRow = InventoryAsset & { network_device_name?: string; host_ip?: string; assignee_name?: string };

const giornoReport = (d: string | null) => (d ? parseDbDate(d).toLocaleDateString("it-IT") : "");
const siNo = (v: number | null | undefined) => (v ? "Sì" : "No");

/** Report dell'elenco: le colonne della vista NIS2, come a schermo. */
const COLONNE_REPORT_NIS2: ColonnaEsporta<InventoryRow>[] = [
  { titolo: "Asset tag", valore: (a) => a.asset_tag },
  { titolo: "Prodotto", valore: (a) => a.nome_prodotto ?? a.hostname ?? a.marca },
  { titolo: "Categoria", valore: (a) => a.categoria },
  { titolo: "Proprietario", valore: (a) => a.assignee_name },
  { titolo: "Classificazione dei dati", valore: (a) => a.classificazione_dati },
  { titolo: "Categoria NIS2", valore: (a) => a.categoria_nis2 },
  { titolo: "Criticità NIS2", valore: (a) => a.criticita_nis2 },
  { titolo: "Nel perimetro NIS2", valore: (a) => siNo(a.in_scope_nis2) },
  { titolo: "Stato", valore: (a) => a.stato },
  { titolo: "Fine supporto", valore: (a) => giornoReport(a.fine_supporto) },
];

/** Report dell'elenco: le colonne della vista completa. Niente prezzi né dati contabili: quelli stanno nel tracciato ITAM. */
const COLONNE_REPORT_ITAM: ColonnaEsporta<InventoryRow>[] = [
  { titolo: "Asset tag", valore: (a) => a.asset_tag },
  { titolo: "Numero di serie", valore: (a) => a.serial_number, mono: true },
  { titolo: "Prodotto", valore: (a) => a.nome_prodotto ?? a.marca },
  { titolo: "Marca", valore: (a) => a.marca },
  { titolo: "Modello", valore: (a) => a.modello },
  { titolo: "Categoria", valore: (a) => a.categoria },
  { titolo: "Collegato a", valore: (a) => a.network_device_name ?? a.host_ip ?? a.hostname },
  { titolo: "IP", valore: (a) => a.ip_address ?? a.host_ip, mono: true },
  { titolo: "Assegnatario", valore: (a) => a.assignee_name },
  { titolo: "Sede", valore: (a) => a.sede },
  { titolo: "Stato", valore: (a) => a.stato },
  { titolo: "Fine garanzia", valore: (a) => giornoReport(a.fine_garanzia) },
];

// useSearchParams vuole un Suspense attorno: la vista arriva dal menu (`?vista=nis2` | `?vista=completa`, 08/12/2026).
export default function InventoryPage() {
  return (
    <Suspense fallback={null}>
      <InventoryPageContenuto />
    </Suspense>
  );
}

function InventoryPageContenuto() {
  const eAdmin = useEAdmin();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { viewMode, setViewMode: ricordaVista, isNis2View, hydrated } = useInventoryViewMode(searchParams.get("vista"));
  // Cambiando vista col selettore cambia anche l'indirizzo, così si accende la voce giusta del menu.
  const setViewMode = (m: typeof viewMode) => {
    ricordaVista(m);
    router.replace(`/inventory?vista=${m === "nis2" ? "nis2" : "completa"}`);
  };
  const [assets, setAssets] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState<string>("");
  const [stato, setStato] = useState<string>("");
  const [scopeNis2, setScopeNis2] = useState<string>("");
  const [syncingDevices, setSyncingDevices] = useState(false);
  const [syncingHosts, setSyncingHosts] = useState(false);
  const [onlyWithGaps, setOnlyWithGaps] = useState(false);
  const [gapSummary, setGapSummary] = useState<{ total_in_scope: number; total_with_gaps: number; avg_conformance_score: number; by_severity: Record<string, number> } | null>(null);
  const [gapAssetIds, setGapAssetIds] = useState<Set<number>>(new Set());

  // ─── Selezione e bulk edit ────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [bulkForm, setBulkForm] = useState<BulkEditForm>(emptyBulkForm);

  const nextSignal = useLatestRequest();

  const fetchAssets = useCallback(async () => {
    const signal = nextSignal();
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (categoria) params.set("categoria", categoria);
      if (stato) params.set("stato", stato);
      if (scopeNis2) params.set("in_scope_nis2", scopeNis2);
      const limit = onlyWithGaps ? INVENTORY_LIMIT_GAPS : INVENTORY_LIMIT;
      // Una riga in più per sapere se la lista è troncata.
      params.set("limit", String(Math.min(limit + 1, INVENTORY_LIMIT_GAPS)));
      // Un 401/500 non è «inventario vuoto» (UI-7): si mostra l'errore.
      const r = await fetchJson<InventoryRow[]>(`/api/inventory?${params}`, { cache: "no-store", signal });
      if (signal.aborted) return;
      if (r.ok) {
        const rows = Array.isArray(r.data) ? r.data : [];
        setAssets(rows.slice(0, limit));
        setTruncated(rows.length > limit || (onlyWithGaps && rows.length >= INVENTORY_LIMIT_GAPS));
        setError(null);
      } else {
        setError(r.message);
      }
    } catch (e) {
      if (signal.aborted) return;
      throw e;
    } finally {
      if (!signal.aborted) {
        setLoading(false);
        setSelectedIds(new Set());
      }
    }
  }, [q, categoria, stato, scopeNis2, onlyWithGaps, nextSignal]);

  const fetchGaps = useCallback(async () => {
    try {
      const res = await fetch("/api/inventory/gaps", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json() as { summary: { total_in_scope: number; total_with_gaps: number; avg_conformance_score: number; by_severity: Record<string, number> }; reports: Array<{ asset_id: number; gaps: unknown[] }> };
      setGapSummary(data.summary);
      setGapAssetIds(new Set(data.reports.filter((r) => r.gaps.length > 0).map((r) => r.asset_id)));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const t = setTimeout(fetchAssets, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [fetchAssets, q]);

  useEffect(() => {
    fetchGaps();
  }, [fetchGaps, assets.length]);

  const visibleAssets = onlyWithGaps ? assets.filter((a) => gapAssetIds.has(a.id)) : assets;
  const shownLimit = onlyWithGaps ? INVENTORY_LIMIT_GAPS : INVENTORY_LIMIT;

  const formatDate = (d: string | null) => d ? parseDbDate(d).toLocaleDateString("it-IT") : "—";

  // ─── Selezione helpers ────────────────────────────────
  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkSyncDiscovery(force: boolean) {
    if (selectedIds.size === 0) return;
    setBulkSyncing(true);
    try {
      const res = await fetch("/api/inventory/sync-discovery-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset_ids: Array.from(selectedIds), force }),
      });
      if (!res.ok) {
        toast.error("Sync bulk fallito");
        return;
      }
      const data = await res.json() as { total_updated: number; results: Array<{ asset_id: number; skipped_reason?: string }> };
      const skipped = data.results.filter((r) => r.skipped_reason).length;
      toast.success(`${data.total_updated} asset aggiornati${skipped > 0 ? ` (${skipped} saltati)` : ""}`);
      fetchAssets();
      fetchGaps();
    } catch {
      toast.error("Errore di rete durante il sync");
    } finally {
      setBulkSyncing(false);
    }
  }

  function toggleSelectAll() {
    if (selectedIds.size === visibleAssets.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleAssets.map((a) => a.id)));
    }
  }

  // ─── Bulk edit ────────────────────────────────
  function openBulkEdit() {
    setBulkForm(emptyBulkForm());
    setBulkEditOpen(true);
  }

  function updateBulkField<K extends keyof BulkEditForm>(key: K, patch: Partial<BulkField<unknown>>) {
    setBulkForm((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  }

  async function handleBulkSave() {
    const payload: Record<string, unknown> = {
      asset_ids: Array.from(selectedIds),
    };

    let hasField = false;
    for (const [key, field] of Object.entries(bulkForm)) {
      if (field.enabled) {
        payload[key] = field.value;
        hasField = true;
      }
    }

    if (!hasField) {
      toast.error("Abilitare almeno un campo da modificare");
      return;
    }

    setBulkSaving(true);
    try {
      const res = await fetch("/api/inventory/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message);
        setBulkEditOpen(false);
        setSelectedIds(new Set());
        fetchAssets();
      } else {
        toast.error(data.error ?? "Errore nell'aggiornamento");
      }
    } catch {
      toast.error("Errore nell'aggiornamento");
    } finally {
      setBulkSaving(false);
    }
  }

  // ─── Sync & export ────────────────────────────────

  async function handleSyncDevices() {
    setSyncingDevices(true);
    try {
      const res = await fetch("/api/inventory/sync-devices", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        if (data.created > 0 || data.updated > 0) fetchAssets();
        toast.success(data.message);
      } else {
        toast.error(data.error ?? "Errore nella sincronizzazione");
      }
    } catch {
      toast.error("Errore nella sincronizzazione");
    } finally {
      setSyncingDevices(false);
    }
  }

  async function handleSyncHosts() {
    setSyncingHosts(true);
    try {
      const res = await fetch("/api/inventory/sync-hosts", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        if (data.created > 0 || data.updated > 0) fetchAssets();
        toast.success(data.message);
      } else {
        toast.error(data.error ?? "Errore nella sincronizzazione");
      }
    } catch {
      toast.error("Errore nella sincronizzazione");
    } finally {
      setSyncingHosts(false);
    }
  }

  /** Lo scarico del server (tracciato ITAM, NIS2 o audit), coi filtri della pagina. */
  function scaricaTracciato(formato: "itam" | "nis2" | "nis2-audit") {
    const params = new URLSearchParams();
    if (formato === "nis2-audit") {
      params.set("in_scope_nis2", "1");
    } else {
      if (categoria) params.set("categoria", categoria);
      if (stato) params.set("stato", stato);
      if (scopeNis2) params.set("in_scope_nis2", scopeNis2);
    }
    params.set("limit", "2000");
    params.set("format", formato);
    return scaricaDalServer(`/api/inventory/export?${params}`, { nomeRipiego: `inventario-${formato}.csv` });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{isNis2View ? "Inventario NIS2" : "Asset"}</h1>
          <p className="text-muted-foreground mt-1">
            {isNis2View
              ? "Vista NIS2: solo i campi rilevanti per compliance e audit."
              : "Vista completa ITAM con tutti i campi operativi e finanziari."}
          </p>
        </div>
        {hydrated && (
          <InventoryViewToggle viewMode={viewMode} onViewModeChange={setViewMode} />
        )}
      </div>

      {hydrated && !isNis2View && <RegolaAssetRiquadro eAdmin={eAdmin} onCreati={() => fetchAssets()} />}

      {isNis2View && gapSummary && gapSummary.total_in_scope > 0 && (
        <div className={`rounded-md border p-3 ${gapSummary.total_with_gaps > 0 ? "bg-amber-500/10 border-amber-500/40" : "bg-emerald-500/10 border-emerald-500/40"}`}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <span className="font-semibold">
              Compliance NIS2: {gapSummary.avg_conformance_score}/100
            </span>
            <span>
              <b>{gapSummary.total_with_gaps}</b> di <b>{gapSummary.total_in_scope}</b> asset in scope con gap
            </span>
            {gapSummary.by_severity.critico > 0 && (
              <span className="text-red-700 dark:text-red-400 font-medium">
                {gapSummary.by_severity.critico} critici
              </span>
            )}
            {gapSummary.by_severity.alto > 0 && (
              <span className="text-orange-700 dark:text-orange-400">
                {gapSummary.by_severity.alto} alti
              </span>
            )}
            {gapSummary.by_severity.medio > 0 && (
              <span className="text-yellow-700 dark:text-yellow-400">
                {gapSummary.by_severity.medio} medi
              </span>
            )}
            <Button variant="outline" size="sm" className="ml-auto" onClick={() => setOnlyWithGaps((v) => !v)}>
              {onlyWithGaps ? "Mostra tutti" : "Solo con gap"}
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              Elenco asset
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              {eAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" disabled={syncingDevices || syncingHosts} className="gap-2">
                      <RefreshCw className={`h-4 w-4 ${(syncingDevices || syncingHosts) ? "animate-spin" : ""}`} />
                      Sincronizza
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  }
                />
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={handleSyncDevices} disabled={syncingDevices}>
                    {syncingDevices ? "Sincronizzazione..." : "Da dispositivi di rete"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleSyncHosts} disabled={syncingHosts}>
                    {syncingHosts ? "Sincronizzazione..." : "Da host"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              )}
              {/* Riccardo, 09/12/2026: un solo «Esporta», con dentro anche i tracciati che prima avevano il loro pulsante. */}
              <EsportaElenco<InventoryRow>
                compatto
                titolo={isNis2View ? "Inventario degli asset (NIS2)" : "Inventario degli asset"}
                nomeFile={isNis2View ? "inventario-nis2" : "inventario"}
                colonne={isNis2View ? COLONNE_REPORT_NIS2 : COLONNE_REPORT_ITAM}
                righe={visibleAssets}
                filtri={[
                  q.trim() && `Ricerca: ${q.trim()}`,
                  categoria && `Categoria: ${categoria}`,
                  stato && `Stato: ${stato}`,
                  scopeNis2 && `Perimetro NIS2: ${scopeNis2 === "1" ? "sì" : "no"}`,
                  onlyWithGaps && "Solo con lacune",
                  truncated && `Elenco fermato alle prime ${shownLimit} righe`,
                ]}
                altreVoci={[
                  { etichetta: "Tracciato ITAM", nota: "ogni campo, anche contabile", azione: () => scaricaTracciato("itam") },
                  { etichetta: "Tracciato NIS2", nota: "i campi del registro", azione: () => scaricaTracciato("nis2") },
                  { etichetta: "Audit NIS2", nota: "asset nel perimetro, con le lacune", azione: () => scaricaTracciato("nis2-audit") },
                ]}
              />
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cerca asset tag, S/N, hostname..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-8 w-48 sm:w-56"
                />
              </div>
              <Select value={categoria} onValueChange={(v) => setCategoria(v ?? "")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Categoria" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutte</SelectItem>
                  {CATEGORIE.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isNis2View && (
                <Select value={scopeNis2} onValueChange={(v) => setScopeNis2(v ?? "")}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Scope NIS2" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Tutti</SelectItem>
                    <SelectItem value="1">In scope NIS2</SelectItem>
                    <SelectItem value="0">Fuori scope</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Select value={stato} onValueChange={(v) => setStato(v ?? "")}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Stato" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Tutti</SelectItem>
                  {STATI.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetchAssets} disabled={loading}>
                <Search className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {/* ── Barra selezione ── */}
          {eAdmin && selectedIds.size > 0 && (
            <div className="flex items-center gap-3 px-4 py-2 bg-primary/5 border-b">
              <span className="text-sm font-medium">
                {selectedIds.size} asset selezionat{selectedIds.size === 1 ? "o" : "i"}
              </span>
              <Button size="sm" variant="default" className="gap-1.5" onClick={openBulkEdit}>
                <Pencil className="h-3.5 w-3.5" />
                Modifica multipla
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => handleBulkSyncDiscovery(false)} disabled={bulkSyncing}>
                <RefreshCw className={`h-3.5 w-3.5 ${bulkSyncing ? "animate-spin" : ""}`} />
                Sync da discovery
              </Button>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => setSelectedIds(new Set())}>
                <X className="h-3.5 w-3.5" />
                Deseleziona
              </Button>
            </div>
          )}

          {!loading && !error && truncated && (
            <p className="pb-3 text-sm text-amber-700 dark:text-amber-400">
              Sono mostrati i primi {shownLimit} asset: restringi con la ricerca o i filtri per vedere gli altri.
            </p>
          )}
          {loading ? (
            <div className="py-12 text-center text-muted-foreground">Caricamento...</div>
          ) : error ? (
            <LoadError what="l'inventario" message={error} onRetry={() => void fetchAssets()} />
          ) : visibleAssets.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              {assets.length === 0
                ? "Nessun asset in inventario. Collega un asset da una scheda device o host."
                : "Nessun asset con gap NIS2 fra quelli caricati."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table fissa>
                <TableHeader>
                  <TableRow>
                    {eAdmin && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={visibleAssets.length > 0 && selectedIds.size === visibleAssets.length}
                        onCheckedChange={toggleSelectAll}
                      />
                    </TableHead>
                    )}
                    {isNis2View ? (
                      <>
                        <TableHead>Asset Tag</TableHead>
                        <TableHead>Prodotto</TableHead>
                        <TableHead>Categoria</TableHead>
                        <TableHead>Proprietario</TableHead>
                        <TableHead>Classificazione</TableHead>
                        <TableHead>Scope</TableHead>
                        <TableHead>Stato</TableHead>
                        <TableHead>EOL</TableHead>
                      </>
                    ) : (
                      <>
                        <TableHead>Asset Tag</TableHead>
                        <TableHead>S/N</TableHead>
                        <TableHead>Prodotto</TableHead>
                        <TableHead>Categoria</TableHead>
                        <TableHead>Collegato a</TableHead>
                        <TableHead>Stato</TableHead>
                        <TableHead>Fine garanzia</TableHead>
                      </>
                    )}
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleAssets.map((a) => (
                    <TableRow key={a.id} className={selectedIds.has(a.id) ? "bg-primary/5" : undefined}>
                      {eAdmin && (
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(a.id)}
                          onCheckedChange={() => toggleSelect(a.id)}
                        />
                      </TableCell>
                      )}
                      {isNis2View ? (
                        <>
                          <TableCell className="font-medium">{a.asset_tag ?? "—"}</TableCell>
                          <TableCell>{a.nome_prodotto ?? a.hostname ?? a.marca ?? "—"}</TableCell>
                          <TableCell>
                            {a.categoria ? <Badge variant="outline">{a.categoria}</Badge> : "—"}
                          </TableCell>
                          <TableCell className="text-sm">{a.assignee_name ?? "—"}</TableCell>
                          <TableCell className="text-sm">{a.classificazione_dati ?? "—"}</TableCell>
                          <TableCell>
                            {a.in_scope_nis2 ? (
                              <Badge className="gap-1"><Shield className="h-3 w-3" />NIS2</Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {a.stato ? <Badge variant={a.stato === "Attivo" ? "default" : "secondary"}>{a.stato}</Badge> : "—"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(a.fine_supporto)}</TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="font-medium">{a.asset_tag ?? "—"}</TableCell>
                          <TableCell className="font-mono text-sm">{a.serial_number ?? "—"}</TableCell>
                          <TableCell>{a.nome_prodotto ?? a.marca ?? "—"}</TableCell>
                          <TableCell>
                            {a.categoria ? <Badge variant="outline">{a.categoria}</Badge> : "—"}
                          </TableCell>
                          <TableCell>
                            {a.network_device_id ? (
                              <Link href={`/devices/${a.network_device_id}`} className="text-primary hover:underline flex items-center gap-1">
                                {a.network_device_name ?? `Device #${a.network_device_id}`}
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : a.host_id ? (
                              <Link href={`/hosts/${a.host_id}`} className="text-primary hover:underline flex items-center gap-1">
                                {a.host_ip ?? `Host #${a.host_id}`}
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell>
                            {a.stato ? <Badge variant={a.stato === "Attivo" ? "default" : "secondary"}>{a.stato}</Badge> : "—"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(a.fine_garanzia)}</TableCell>
                        </>
                      )}
                      <TableCell>
                        <Link href={`/inventory/${a.id}`}>
                          <Button variant="ghost" size="icon"><Pencil className="h-4 w-4" /></Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ════════════════ DIALOG MODIFICA MULTIPLA ════════════════ */}
      <Dialog open={bulkEditOpen} onOpenChange={setBulkEditOpen}>
        <DialogContent className={DIALOG_PANEL_WIDE_CLASS}>
          <DialogHeader>
            <DialogTitle>Modifica {selectedIds.size} asset</DialogTitle>
          </DialogHeader>
          <DialogScrollableArea className="max-h-[70vh]">
            <div className="space-y-3 p-1">
              <p className="text-xs text-muted-foreground">
                Abilita i campi da modificare. Solo i campi abilitati verranno applicati a tutti gli asset selezionati.
              </p>

              {/* Categoria */}
              <BulkFieldRow
                label="Categoria"
                enabled={bulkForm.categoria.enabled}
                onToggle={(v) => updateBulkField("categoria", { enabled: v })}
              >
                <Select
                  value={bulkForm.categoria.value ?? "__empty__"}
                  onValueChange={(v) => updateBulkField("categoria", { value: v === "__empty__" ? null : v })}
                  disabled={!bulkForm.categoria.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Nessuna —</SelectItem>
                    {CATEGORIE.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              {/* Stato */}
              <BulkFieldRow
                label="Stato"
                enabled={bulkForm.stato.enabled}
                onToggle={(v) => updateBulkField("stato", { enabled: v })}
              >
                <Select
                  value={bulkForm.stato.value ?? "__empty__"}
                  onValueChange={(v) => updateBulkField("stato", { value: v === "__empty__" ? null : v })}
                  disabled={!bulkForm.stato.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Nessuno —</SelectItem>
                    {STATI.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              {/* Marca/Produttore */}
              <BulkFieldRow
                label="Marca / Produttore"
                enabled={bulkForm.marca.enabled}
                onToggle={(v) => updateBulkField("marca", { enabled: v })}
              >
                <Input
                  value={bulkForm.marca.value ?? ""}
                  onChange={(e) => updateBulkField("marca", { value: e.target.value || null })}
                  placeholder="Es: HP, Dell, Cisco..."
                  disabled={!bulkForm.marca.enabled}
                />
              </BulkFieldRow>

              {/* Classificazione dati */}
              <BulkFieldRow
                label="Classificazione dati"
                enabled={bulkForm.classificazione_dati.enabled}
                onToggle={(v) => updateBulkField("classificazione_dati", { enabled: v })}
              >
                <Select
                  value={bulkForm.classificazione_dati.value ?? "__empty__"}
                  onValueChange={(v) => updateBulkField("classificazione_dati", { value: v === "__empty__" ? null : v })}
                  disabled={!bulkForm.classificazione_dati.enabled}
                >
                  <SelectTrigger><SelectValue placeholder="Seleziona..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__empty__">— Nessuna —</SelectItem>
                    {CLASSIFICAZIONI_DATI.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </BulkFieldRow>

              {/* Sede */}
              <BulkFieldRow
                label="Sede"
                enabled={bulkForm.sede.enabled}
                onToggle={(v) => updateBulkField("sede", { enabled: v })}
              >
                <Input
                  value={bulkForm.sede.value ?? ""}
                  onChange={(e) => updateBulkField("sede", { value: e.target.value || null })}
                  placeholder="Es: Sede centrale, Filiale Nord..."
                  disabled={!bulkForm.sede.enabled}
                />
              </BulkFieldRow>

              {/* Reparto */}
              <BulkFieldRow
                label="Reparto"
                enabled={bulkForm.reparto.enabled}
                onToggle={(v) => updateBulkField("reparto", { enabled: v })}
              >
                <Input
                  value={bulkForm.reparto.value ?? ""}
                  onChange={(e) => updateBulkField("reparto", { value: e.target.value || null })}
                  placeholder="Es: IT, Amministrazione..."
                  disabled={!bulkForm.reparto.enabled}
                />
              </BulkFieldRow>

              {/* Posizione fisica */}
              <BulkFieldRow
                label="Posizione fisica"
                enabled={bulkForm.posizione_fisica.enabled}
                onToggle={(v) => updateBulkField("posizione_fisica", { enabled: v })}
              >
                <Input
                  value={bulkForm.posizione_fisica.value ?? ""}
                  onChange={(e) => updateBulkField("posizione_fisica", { value: e.target.value || null })}
                  placeholder="Es: Rack A1, Ufficio 301..."
                  disabled={!bulkForm.posizione_fisica.enabled}
                />
              </BulkFieldRow>

              {/* Fornitore — solo vista ITAM completa */}
              {!isNis2View && (
              <BulkFieldRow
                label="Fornitore"
                enabled={bulkForm.fornitore.enabled}
                onToggle={(v) => updateBulkField("fornitore", { enabled: v })}
              >
                <Input
                  value={bulkForm.fornitore.value ?? ""}
                  onChange={(e) => updateBulkField("fornitore", { value: e.target.value || null })}
                  placeholder="Es: TechStore SRL..."
                  disabled={!bulkForm.fornitore.enabled}
                />
              </BulkFieldRow>
              )}

              {/* Antivirus */}
              <BulkFieldRow
                label="Antivirus"
                enabled={bulkForm.antivirus.enabled}
                onToggle={(v) => updateBulkField("antivirus", { enabled: v })}
              >
                <Input
                  value={bulkForm.antivirus.value ?? ""}
                  onChange={(e) => updateBulkField("antivirus", { value: e.target.value || null })}
                  placeholder="Es: SentinelOne, CrowdStrike..."
                  disabled={!bulkForm.antivirus.enabled}
                />
              </BulkFieldRow>

              {/* In scope GDPR — solo vista ITAM completa */}
              {!isNis2View && (
              <BulkFieldRow
                label="In scope GDPR"
                enabled={bulkForm.in_scope_gdpr.enabled}
                onToggle={(v) => updateBulkField("in_scope_gdpr", { enabled: v })}
              >
                <div className="flex items-center gap-2">
                  <Switch
                    checked={bulkForm.in_scope_gdpr.value === 1}
                    onCheckedChange={(v) => updateBulkField("in_scope_gdpr", { value: v ? 1 : 0 })}
                    disabled={!bulkForm.in_scope_gdpr.enabled}
                  />
                  <span className="text-xs text-muted-foreground">
                    {bulkForm.in_scope_gdpr.value === 1 ? "Si" : "No"}
                  </span>
                </div>
              </BulkFieldRow>
              )}

              {/* In scope NIS2 */}
              <BulkFieldRow
                label="In scope NIS2"
                enabled={bulkForm.in_scope_nis2.enabled}
                onToggle={(v) => updateBulkField("in_scope_nis2", { enabled: v })}
              >
                <div className="flex items-center gap-2">
                  <Switch
                    checked={bulkForm.in_scope_nis2.value === 1}
                    onCheckedChange={(v) => updateBulkField("in_scope_nis2", { value: v ? 1 : 0 })}
                    disabled={!bulkForm.in_scope_nis2.enabled}
                  />
                  <span className="text-xs text-muted-foreground">
                    {bulkForm.in_scope_nis2.value === 1 ? "Si" : "No"}
                  </span>
                </div>
              </BulkFieldRow>
            </div>
          </DialogScrollableArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkEditOpen(false)} disabled={bulkSaving}>
              Annulla
            </Button>
            <Button onClick={handleBulkSave} disabled={bulkSaving} className="gap-2">
              {bulkSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Applica a {selectedIds.size} asset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Riga campo bulk con switch abilita/disabilita + controllo. */
function BulkFieldRow({
  label, enabled, onToggle, children,
}: {
  label: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex items-start gap-3 rounded-lg border p-3 transition-opacity ${enabled ? "" : "opacity-50"}`}>
      <div className="pt-0.5">
        <Checkbox checked={enabled} onCheckedChange={onToggle} />
      </div>
      <div className="flex-1 space-y-1">
        <Label className="text-xs font-medium">{label}</Label>
        {children}
      </div>
    </div>
  );
}
