"use client";
import { parseDbDate } from "@/lib/db-date";

/**
 * Aggiornamenti — «Operazioni fatte» (prima «Storico»; Riccardo, 01/12/2026, tavola
 * `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`). Il registro di `patch_operations`, che non si
 * cancella mai, con le parole in italiano: «Preparazione del computer» (bootstrap), «Verifica di Chocolatey» (probe),
 * «Aggiornamento» (upgrade); esito «Riuscita» o «Fallita».
 *
 * `GET /api/patch/operations` (tutti i filtri li applica il server). Con `?esito=fallite` si apre sulle fallite degli
 * ultimi sette giorni: ci arriva il riquadro in testata di «Per computer». Un clic su una riga apre il dettaglio.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/link";
import { useSession } from "next-auth/react";
import { ClipboardList, Loader2, RefreshCw, Search, X } from "lucide-react";
import { EsportaElenco, leggiAOffset } from "@/components/shared/esporta-elenco";
import { CambioPagina, ModuloNonInstallato, RIGHE_PER_PAGINA } from "@/components/patch/parti-elenco";
import { LoadError } from "@/components/shared/load-error";
import { Vuoto } from "@/components/shared/console";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogScrollableArea,
  DialogTitle,
  DIALOG_PANEL_WIDE_CLASS,
} from "@/components/ui/dialog";

type PatchAction =
  | "probe"
  | "bootstrap"
  | "upgrade"
  | "install"
  | "uninstall"
  | "rollback";

type PatchStatus =
  | "queued"
  | "running"
  | "success"
  | "failed"
  | "reboot_pending"
  | "cancelled";

interface OperationItem {
  id: number;
  hostId: number;
  userId: number;
  cveId: string | null;
  packageManager: string;
  packageId: string | null;
  packageVersionBefore: string | null;
  packageVersionTarget: string | null;
  packageVersionAfter: string | null;
  action: PatchAction;
  status: PatchStatus;
  exitCode: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  rebootRequired: boolean;
  logFilePath: string | null;
  logOffset: number;
  errorMessage: string | null;
  hostHostname: string | null;
  hostIp: string | null;
  hostCustomName: string | null;
}

interface OperationsResponse {
  items: OperationItem[];
  limit: number;
  offset: number;
}

interface LogLine {
  id: number;
  ts: string;
  stream: string;
  line: string;
}

interface LogsResponse {
  lines: LogLine[];
  nextOffset?: number;
  lastLogId?: number;
  finished?: boolean;
  status?: PatchStatus;
}

const PAGE_SIZE = RIGHE_PER_PAGINA;

type StatusFilter = "all" | PatchStatus;
type ActionFilter = "all" | PatchAction;

function statusVariant(
  s: PatchStatus
): "default" | "destructive" | "secondary" | "outline" {
  if (s === "success") return "default";
  if (s === "failed" || s === "cancelled") return "destructive";
  if (s === "reboot_pending") return "outline";
  return "secondary";
}

function statusLabel(s: PatchStatus): string {
  switch (s) {
    case "queued":
      return "In coda";
    case "running":
      return "In corso";
    case "success":
      return "Riuscita";
    case "failed":
      return "Fallita";
    case "reboot_pending":
      return "Serve un riavvio";
    case "cancelled":
      return "Annullata";
  }
}

/** Il segno davanti all'esito: la forma, non solo il colore. */
function segnoEsito(s: PatchStatus): string {
  if (s === "success") return "✓ ";
  if (s === "failed" || s === "reboot_pending") return "▲ ";
  return "";
}

function actionLabel(a: PatchAction): string {
  switch (a) {
    case "probe":
      return "Verifica di Chocolatey";
    case "bootstrap":
      return "Preparazione del computer";
    case "upgrade":
      return "Aggiornamento";
    case "install":
      return "Installazione";
    case "uninstall":
      return "Disinstallazione";
    case "rollback":
      return "Ritorno alla versione di prima";
  }
}

function actionVariant(a: PatchAction): "default" | "secondary" | "outline" {
  if (a === "upgrade" || a === "install") return "default";
  if (a === "uninstall" || a === "rollback") return "outline";
  return "secondary";
}

function formatRelative(iso: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const diffMs = Date.now() - t;
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec}s fa`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}min fa`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h fa`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}g fa`;
  return parseDbDate(t).toLocaleDateString("it-IT");
}

function formatAbsolute(iso: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return parseDbDate(t).toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDuration(start: string | null, end: string | null): string {
  if (!start || !end) return "—";
  const ts = Date.parse(start);
  const te = Date.parse(end);
  if (!Number.isFinite(ts) || !Number.isFinite(te)) return "—";
  const sec = Math.max(0, Math.floor((te - ts) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function hostDisplayName(op: OperationItem): string {
  return (
    op.hostCustomName ||
    op.hostHostname ||
    op.hostIp ||
    `computer n. ${op.hostId}`
  );
}

function packageDisplay(op: OperationItem): string {
  if (!op.packageId) return "—";
  const before = op.packageVersionBefore;
  const after = op.packageVersionAfter ?? op.packageVersionTarget;
  if (before && after && before !== after) {
    return `${op.packageId} (${before} → ${after})`;
  }
  if (after) return `${op.packageId} (${after})`;
  return op.packageId;
}

export default function PatchHistoryPage() {
  const { data: session } = useSession();
  const sessionUserId = useMemo(() => {
    const raw = (session?.user as { id?: string } | undefined)?.id;
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }, [session]);

  const [items, setItems] = useState<OperationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moduleMissing, setModuleMissing] = useState(false);

  // Filtri server-side
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [actionFilter, setActionFilter] = useState<ActionFilter>("all");
  const [cveIdFilter, setCveIdFilter] = useState("");
  const [sinceFilter, setSinceFilter] = useState(""); // YYYY-MM-DD
  const [onlyMine, setOnlyMine] = useState(false);

  // Search host e CVE: si scrivono nei campi, la fetch parte 350 ms dopo
  // l'ultimo tasto (non a ogni carattere).
  const [searchHost, setSearchHost] = useState("");
  const [debouncedHost, setDebouncedHost] = useState("");
  const [debouncedCve, setDebouncedCve] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedHost(searchHost.trim());
      setDebouncedCve(cveIdFilter.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [searchHost, cveIdFilter]);

  // Arrivo dal riquadro «Operazioni degli ultimi 7 giorni» della pagina «Per computer» (`?esito=fallite`): si aprono
  // già filtrate le fallite della settimana. Si legge una volta sola, dopo il primo disegno.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("esito") !== "fallite") return;
    setStatusFilter("failed");
    setSinceFilter(new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10));
  }, []);

  // Paginazione
  const [offset, setOffset] = useState(0);

  // Dialog dettaglio
  const [detailOp, setDetailOp] = useState<OperationItem | null>(null);
  const [detailLogs, setDetailLogs] = useState<LogLine[]>([]);
  const [detailLogsLoading, setDetailLogsLoading] = useState(false);
  const [detailLogsError, setDetailLogsError] = useState<string | null>(null);

  const fetchOps = useCallback(async () => {
    setLoading(true);
    setError(null);
    setModuleMissing(false);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (actionFilter !== "all") params.set("action", actionFilter);
      if (debouncedCve) params.set("cveId", debouncedCve);
      if (debouncedHost) params.set("search", debouncedHost);
      if (sinceFilter) params.set("since", sinceFilter);
      if (onlyMine && sessionUserId != null) {
        params.set("userId", String(sessionUserId));
      }
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));

      const res = await fetch(`/api/patch/operations?${params.toString()}`, {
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
      const data = (await res.json()) as OperationsResponse;
      setItems(data.items ?? []);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Errore caricamento operazioni";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [
    statusFilter,
    actionFilter,
    debouncedCve,
    debouncedHost,
    sinceFilter,
    onlyMine,
    sessionUserId,
    offset,
  ]);

  useEffect(() => {
    void fetchOps();
  }, [fetchOps]);

  // Reset offset quando cambiano i filtri server-side
  useEffect(() => {
    setOffset(0);
  }, [statusFilter, actionFilter, debouncedCve, debouncedHost, sinceFilter, onlyMine]);

  const filteredItems = items;

  const resetFilters = () => {
    setStatusFilter("all");
    setActionFilter("all");
    setCveIdFilter("");
    setSinceFilter("");
    setOnlyMine(false);
    setSearchHost("");
  };

  // Apertura dialog dettaglio: carica log se presenti
  const openDetail = useCallback(async (op: OperationItem) => {
    setDetailOp(op);
    setDetailLogs([]);
    setDetailLogsError(null);
    if (op.status === "queued") {
      // niente log ancora
      return;
    }
    setDetailLogsLoading(true);
    try {
      // after_log_id=0 → recupera tutta la storia dal DB
      const res = await fetch(
        `/api/patch/operations/${op.id}/logs?after_log_id=0`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        if (res.status === 404) {
          // Modulo disattivato nel frattempo, ignora
          setDetailLogsError("Modulo non più disponibile");
          return;
        }
        const body = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as LogsResponse;
      setDetailLogs(data.lines ?? []);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Errore caricamento log";
      setDetailLogsError(msg);
    } finally {
      setDetailLogsLoading(false);
    }
  }, []);

  const closeDetail = () => {
    setDetailOp(null);
    setDetailLogs([]);
    setDetailLogsError(null);
  };

  const hasActiveFilters =
    statusFilter !== "all" ||
    actionFilter !== "all" ||
    cveIdFilter.trim() !== "" ||
    sinceFilter !== "" ||
    onlyMine ||
    searchHost !== "";

  return (
    <div className="space-y-3 p-6">
      {/* Filtri */}
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 min-w-[220px] flex-1 max-w-sm">
            <label className="text-[13px] text-muted-foreground">
              Computer (nome o IP)
            </label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="es. PC-ESEMPIO o 192.0.2…"
                value={searchHost}
                onChange={(e) => setSearchHost(e.target.value)}
                className="pl-8"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1 min-w-[180px]">
            <label className="text-[13px] text-muted-foreground">CVE</label>
            <Input
              placeholder="CVE-2026-..."
              value={cveIdFilter}
              onChange={(e) => setCveIdFilter(e.target.value)}
              className="font-mono"
            />
          </div>

          <div className="flex flex-col gap-1 min-w-[160px]">
            <label className="text-[13px] text-muted-foreground">Esito</label>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as StatusFilter)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Esito" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutti</SelectItem>
                <SelectItem value="queued">In coda</SelectItem>
                <SelectItem value="running">In corso</SelectItem>
                <SelectItem value="success">Riuscita</SelectItem>
                <SelectItem value="failed">Fallita</SelectItem>
                <SelectItem value="reboot_pending">Serve un riavvio</SelectItem>
                <SelectItem value="cancelled">Annullata</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1 min-w-[160px]">
            <label className="text-[13px] text-muted-foreground">Operazione</label>
            <Select
              value={actionFilter}
              onValueChange={(v) => setActionFilter(v as ActionFilter)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Operazione" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutte</SelectItem>
                <SelectItem value="probe">Verifica di Chocolatey</SelectItem>
                <SelectItem value="bootstrap">Preparazione del computer</SelectItem>
                <SelectItem value="upgrade">Aggiornamento</SelectItem>
                <SelectItem value="install">Installazione</SelectItem>
                <SelectItem value="uninstall">Disinstallazione</SelectItem>
                <SelectItem value="rollback">Ritorno alla versione di prima</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1 min-w-[170px]">
            <label className="text-[13px] text-muted-foreground">Dal</label>
            <Input
              type="date"
              value={sinceFilter}
              onChange={(e) => setSinceFilter(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer pb-2">
            <Checkbox
              checked={onlyMine}
              onCheckedChange={(v) => setOnlyMine(v === true)}
              disabled={sessionUserId == null}
            />
            Solo le mie
          </label>

          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="mb-1"
            >
              <X className="h-4 w-4 mr-1" />
              Togli i filtri
            </Button>
          )}
          <div className="ml-auto flex items-center gap-3 pb-1">
            <span className="text-sm font-semibold">{filteredItems.length} in questa pagina</span>
            <EsportaElenco<OperationItem> titolo="Aggiornamenti: operazioni fatte" nomeFile="aggiornamenti-operazioni" ordinamento="Dalla più recente"
              filtri={[
                debouncedHost && `Computer: ${debouncedHost}`,
                statusFilter !== "all" && `Esito: ${statusLabel(statusFilter)}`,
                actionFilter !== "all" && `Operazione: ${actionLabel(actionFilter)}`,
                debouncedCve && `CVE: ${debouncedCve}`,
                sinceFilter && `Dal ${sinceFilter.split("-").reverse().join("/")}`,
                onlyMine && "Solo le mie",
              ]}
              righe={() => leggiAOffset<OperationItem>((off, limite) => {
                const p = new URLSearchParams({ limit: String(limite), offset: String(off) });
                if (statusFilter !== "all") p.set("status", statusFilter);
                if (actionFilter !== "all") p.set("action", actionFilter);
                if (debouncedCve) p.set("cveId", debouncedCve);
                if (debouncedHost) p.set("search", debouncedHost);
                if (sinceFilter) p.set("since", sinceFilter);
                if (onlyMine && sessionUserId != null) p.set("userId", String(sessionUserId));
                return `/api/patch/operations?${p.toString()}`;
              }, (j) => (j as OperationsResponse).items ?? [])}
              colonne={[
                { titolo: "Quando", valore: (op) => (op.startedAt ? formatAbsolute(op.startedAt) : "") },
                { titolo: "Computer", valore: (op) => hostDisplayName(op) },
                { titolo: "IP", valore: (op) => op.hostIp, mono: true },
                { titolo: "Operazione", valore: (op) => actionLabel(op.action) },
                { titolo: "Programma", valore: (op) => packageDisplay(op) },
                { titolo: "CVE", valore: (op) => op.cveId, mono: true },
                { titolo: "Esito", valore: (op) => statusLabel(op.status) },
                { titolo: "Riavvio richiesto", valore: (op) => (op.rebootRequired ? "Sì" : "No") },
                { titolo: "Durata", valore: (op) => formatDuration(op.startedAt, op.finishedAt) },
                { titolo: "Errore", valore: (op) => op.errorMessage },
              ]} />
            <Button variant="outline" size="sm" onClick={() => void fetchOps()} disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Aggiorna
            </Button>
          </div>
        </CardContent>
      </Card>

      {moduleMissing && !loading && <ModuloNonInstallato />}
      {error && !moduleMissing && <LoadError what="le operazioni" message={error} onRetry={() => void fetchOps()} />}

      {!loading && !error && !moduleMissing && filteredItems.length === 0 && (
        <Vuoto
          titolo={hasActiveFilters ? "Nessuna operazione con questi filtri" : "Nessuna operazione fatta finora"}
          testo={hasActiveFilters
            ? "Togli i filtri per rivederle tutte."
            : "Qui resta scritta ogni operazione lanciata sui computer: verifiche di Chocolatey, preparazioni, aggiornamenti."}
          azione={hasActiveFilters ? <Button variant="outline" size="sm" onClick={resetFilters}>Togli i filtri</Button> : undefined}
        />
      )}

      {/* Tabella */}
      {!error &&
        !moduleMissing &&
        filteredItems.length > 0 && (
          <Card>
            <Table fissa>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-48">Quando</TableHead>
                  <TableHead>Computer</TableHead>
                  <TableHead className="w-64">Operazione</TableHead>
                  <TableHead>Programma o CVE</TableHead>
                  <TableHead className="w-52">Esito</TableHead>
                  <TableHead className="w-24 text-right">Durata</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((op) => (
                  <TableRow
                    key={op.id}
                    className="hover:bg-muted/50 cursor-pointer"
                    onClick={() => void openDetail(op)}
                  >
                    <TableCell>
                      <div
                        className="text-sm"
                        title={formatAbsolute(op.startedAt)}
                      >
                        {formatRelative(op.startedAt)}
                      </div>
                      <div className="text-[13px] text-muted-foreground">
                        {formatAbsolute(op.startedAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/hosts/${op.hostId}`}
                        className="hover:underline font-medium"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {hostDisplayName(op)}
                      </Link>
                      {op.hostIp && hostDisplayName(op) !== op.hostIp && (
                        <div className="text-[13px] text-muted-foreground font-mono">
                          {op.hostIp}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {actionLabel(op.action)}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{packageDisplay(op)}</div>
                      {op.cveId && (
                        <div className="text-[13px] text-muted-foreground font-mono">
                          <Link
                            href={`/patch-management/cve/${encodeURIComponent(op.cveId)}`}
                            className="hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {op.cveId}
                          </Link>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <Badge variant={statusVariant(op.status)}>
                          {segnoEsito(op.status)}{statusLabel(op.status)}
                          {op.exitCode != null && op.exitCode !== 0 && ` (codice ${op.exitCode})`}
                        </Badge>
                        {op.rebootRequired && op.status !== "reboot_pending" && (
                          <span className="text-[13px] text-amber-600">
                            Riavvio necessario
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                      {formatDuration(op.startedAt, op.finishedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}

      {!moduleMissing && !error && <CambioPagina inizio={offset} righe={items.length} occupato={loading} vai={setOffset} />}

      {/* Dialog dettaglio read-only */}
      <Dialog
        open={detailOp !== null}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
      >
        <DialogContent className={DIALOG_PANEL_WIDE_CLASS}>
          {detailOp && (
            <>
              <DialogHeader className="shrink-0 px-4 pt-4 pb-3 border-b">
                <DialogTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5" />
                  Operazione n. {detailOp.id} — {actionLabel(detailOp.action)}
                </DialogTitle>
                <DialogDescription>
                  {hostDisplayName(detailOp)}
                  {detailOp.hostIp && ` · ${detailOp.hostIp}`}
                </DialogDescription>
              </DialogHeader>

              <DialogScrollableArea className="px-4 py-3">
                <div className="space-y-4 text-sm">
                  {/* Metadata grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Esito
                      </div>
                      <Badge variant={statusVariant(detailOp.status)}>
                        {segnoEsito(detailOp.status)}{statusLabel(detailOp.status)}
                        {detailOp.exitCode != null && ` (codice di uscita ${detailOp.exitCode})`}
                      </Badge>
                    </div>
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Operazione
                      </div>
                      <Badge variant={actionVariant(detailOp.action)}>
                        {actionLabel(detailOp.action)}
                      </Badge>
                    </div>
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Avviata
                      </div>
                      <div>{formatAbsolute(detailOp.startedAt)}</div>
                    </div>
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Conclusa
                      </div>
                      <div>{formatAbsolute(detailOp.finishedAt)}</div>
                    </div>
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Durata
                      </div>
                      <div>
                        {formatDuration(
                          detailOp.startedAt,
                          detailOp.finishedAt
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[13px] text-muted-foreground">
                        Utente
                      </div>
                      <div>{detailOp.userId === 0 ? "Automatico" : `utente n. ${detailOp.userId}`}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-[13px] text-muted-foreground">
                        Programma
                      </div>
                      <div className="font-mono">
                        {packageDisplay(detailOp)} ·{" "}
                        <span className="text-muted-foreground">
                          {detailOp.packageManager}
                        </span>
                      </div>
                    </div>
                    {detailOp.cveId && (
                      <div className="col-span-2">
                        <div className="text-[13px] text-muted-foreground">
                          CVE
                        </div>
                        <Link
                          href={`/patch-management/cve/${encodeURIComponent(detailOp.cveId)}`}
                          className="font-mono hover:underline text-primary"
                        >
                          {detailOp.cveId}
                        </Link>
                      </div>
                    )}
                    {detailOp.rebootRequired && (
                      <div className="col-span-2">
                        <Badge variant="outline" className="text-amber-600">
                          Riavvio necessario
                        </Badge>
                      </div>
                    )}
                    {detailOp.errorMessage && (
                      <div className="col-span-2">
                        <div className="text-[13px] text-muted-foreground">
                          Messaggio d&apos;errore
                        </div>
                        <div className="text-destructive whitespace-pre-wrap break-words">
                          {detailOp.errorMessage}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Log */}
                  <div className="pt-2 border-t">
                    <div className="text-[13px] text-muted-foreground mb-2">
                      Cosa ha risposto il computer ({detailLogs.length} righe)
                    </div>
                    {detailLogsLoading && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Carico il registro…
                      </div>
                    )}
                    {detailLogsError && (
                      <div className="text-destructive text-[13px]">
                        {detailLogsError}
                      </div>
                    )}
                    {!detailLogsLoading &&
                      !detailLogsError &&
                      detailLogs.length === 0 && (
                        <div className="text-muted-foreground text-[13px] italic">
                          Nessun registro per questa operazione.
                        </div>
                      )}
                    {detailLogs.length > 0 && (
                      <pre className="font-mono text-[13px] bg-muted/40 p-3 rounded-md max-h-80 overflow-y-auto whitespace-pre-wrap break-all">
                        {detailLogs
                          .map(
                            (l) =>
                              `[${l.stream}] ${l.line}`
                          )
                          .join("\n")}
                      </pre>
                    )}
                  </div>
                </div>
              </DialogScrollableArea>

              <DialogFooter className="shrink-0 px-4 py-3 border-t flex justify-end">
                <Button variant="outline" size="sm" onClick={closeDetail}>
                  Chiudi
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
