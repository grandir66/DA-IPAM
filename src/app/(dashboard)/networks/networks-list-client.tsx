"use client";
import { useEAdmin } from "@/hooks/use-e-admin";
import { useLatestRequest } from "@/hooks/use-latest-request";
import { parseDbDate } from "@/lib/db-date";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogScrollableArea,
  DialogTitle,
  DialogTrigger,
  DIALOG_PANEL_SM_CLASS,
  DIALOG_PANEL_WIDE_CLASS,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { CredentialAssignmentFields } from "@/components/shared/credential-assignment-fields";
import { NetworkCredentialsTable } from "@/components/shared/network-credentials-table";
import { Pagination } from "@/components/shared/pagination";
import { EsportaElenco, dataOraReport, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { compareUnknown } from "@/lib/table-sort";
import { SortableTableHead } from "@/components/shared/sortable-table-head";
import type { SortDirection } from "@/lib/table-sort";
import { Plus, Trash2, Network, Key, Scan, X, Search, Router, Download } from "lucide-react";
import { toast } from "sonner";
import type { NetworkWithStats } from "@/types";
import { siAgganciaDaSola } from "@/lib/credentials/tipi";
import { cn } from "@/lib/utils";
import { Vuoto } from "@/components/shared/console";
import { SCHEDA_ACCESA, SCHEDA_BASE, SCHEDA_SPENTA } from "@/components/shared/forma-scheda";
import { BarraOccupazione, LegendaSubnet } from "@/components/dashboard/barre-subnet";
import { ordinaReti, reteTrovata, type HostMappa, type OrdineMappa } from "@/lib/networks/mappa-reti";
import type { ReteProposta } from "@/lib/trunk/reti-proposte";
import { LegendaMappa, MappaReti } from "./mappa-reti";
import { RetiProposte } from "./reti-proposte";

type Vista = "mappa" | "elenco";
const VISTE: Array<{ valore: Vista; titolo: string; descrizione: string }> = [
  { valore: "mappa", titolo: "Mappa", descrizione: "Un blocco per rete, una casella per indirizzo" },
  { valore: "elenco", titolo: "Elenco", descrizione: "La tabella delle reti: selezione, azioni di gruppo, ordinamento" },
];
const ORDINI: Array<{ valore: OrdineMappa; testo: string }> = [
  { valore: "nome", testo: "Nome" },
  { valore: "vlan", testo: "VLAN" },
  { valore: "cidr", testo: "CIDR" },
  { valore: "host", testo: "Più host" },
  { valore: "offline", testo: "Più offline" },
  { valore: "scansione", testo: "Ultima scansione" },
];
const CHIAVE_VISTA = "da-ipam:subnet:vista";

interface NetworkWithRouter extends NetworkWithStats {
  router_id?: number | null;
}

interface Credential {
  id: number;
  name: string;
  credential_type: string;
}

interface NetworksListClientProps {
  initialNetworks: (NetworkWithStats & { router_id?: number | null })[];
  routers: { id: number; name: string; host: string }[];
  /** Gli host di tutte le reti, per la vista «Mappa» (01/12/2026). */
  hostMappa: HostMappa[];
  /** Le reti viste dal trunk o dai collector, da confermare (09/11): le apre il pulsante «Da confermare». */
  proposte: ReteProposta[];
}

const ROUTER_VENDOR_OPTIONS = [
  { value: "mikrotik", label: "MikroTik" },
  { value: "ubiquiti", label: "Ubiquiti" },
  { value: "cisco", label: "Cisco" },
  { value: "hp", label: "HP / Aruba" },
  { value: "omada", label: "TP-Link Omada" },
  { value: "stormshield", label: "Stormshield" },
  { value: "linux", label: "Linux" },
  { value: "other", label: "Altro" },
] as const;

const ROUTER_PROTOCOL_OPTIONS = [
  { value: "ssh", label: "SSH" },
  { value: "snmp_v2", label: "SNMP v2" },
  { value: "snmp_v3", label: "SNMP v3" },
  { value: "api", label: "API REST" },
] as const;

/** Colonne del report delle reti: mai la community SNMP, che sta nella stessa riga del database. */
const COLONNE_REPORT_RETI: ColonnaEsporta<NetworkWithStats>[] = [
  { titolo: "Nome", valore: (n) => n.name },
  { titolo: "CIDR", mono: true, valore: (n) => n.cidr },
  { titolo: "VLAN", allinea: "dx", valore: (n) => n.vlan_id },
  { titolo: "Posizione", valore: (n) => n.location },
  { titolo: "Gateway", mono: true, valore: (n) => n.gateway },
  { titolo: "DNS", mono: true, valore: (n) => n.dns_server },
  { titolo: "Host", allinea: "dx", valore: (n) => n.total_hosts },
  { titolo: "In linea", allinea: "dx", valore: (n) => n.online_count },
  { titolo: "Non rispondono", allinea: "dx", valore: (n) => n.offline_count },
  { titolo: "Sconosciuti", allinea: "dx", valore: (n) => n.unknown_count },
  { titolo: "Ultima scansione", valore: (n) => dataOraReport(n.last_scan) },
  { titolo: "Descrizione", valore: (n) => n.description },
];
const ORDINE_REPORT_RETI: Record<string, string> = { name: "Nome", cidr: "CIDR", vlan_id: "VLAN", location: "Posizione", total_hosts: "Host", online_count: "In linea", offline_count: "Non rispondono", last_scan: "Ultima scansione" };

export function NetworksListClient({ initialNetworks, routers: initialRouters, hostMappa, proposte }: NetworksListClientProps) {
  const eAdmin = useEAdmin();
  const router = useRouter();
  // Mappa di serie (Riccardo, 01/12/2026); la scelta resta nel browser. Si legge dopo il primo disegno:
  // il server non la conosce, e leggerla subito farebbe divergere le due rese.
  const [vista, setVistaStato] = useState<Vista>("mappa");
  useEffect(() => {
    try {
      if (window.localStorage.getItem(CHIAVE_VISTA) === "elenco") setVistaStato("elenco");
    } catch { /* archivio del browser non disponibile: resta la mappa */ }
  }, []);
  const setVista = (v: Vista) => {
    setVistaStato(v);
    try { window.localStorage.setItem(CHIAVE_VISTA, v); } catch { /* idem */ }
  };
  const [ordineMappa, setOrdineMappa] = useState<OrdineMappa>("nome");
  const [soloOffline, setSoloOffline] = useState(false);
  const [proposteAperte, setProposteAperte] = useState(false);
  const [inScansione, setInScansione] = useState<number | null>(null);
  const [networks, setNetworks] = useState<NetworkWithRouter[]>((initialNetworks ?? []) as NetworkWithRouter[]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [assignCredentialId, setAssignCredentialId] = useState<string | null>(null);
  const [assignSnmpCredentialId, setAssignSnmpCredentialId] = useState<string | null>(null);
  const [assignSaving, setAssignSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const pageSize = 25;
  const [sortColumn, setSortColumn] = useState<string | null>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  const [routersList, setRoutersList] = useState(initialRouters);
  const [newNetworkRouterId, setNewNetworkRouterId] = useState<string>("");
  const [quickRouterOpen, setQuickRouterOpen] = useState(false);
  const [quickRouterVendor, setQuickRouterVendor] = useState<string>("mikrotik");
  const [quickRouterProtocol, setQuickRouterProtocol] = useState<string>("ssh");
  const [quickRouterCredId, setQuickRouterCredId] = useState<string | null>(null);
  const [quickRouterSnmpId, setQuickRouterSnmpId] = useState<string | null>(null);
  const [quickRouterSaving, setQuickRouterSaving] = useState(false);
  const quickRouterFormRef = useRef<HTMLFormElement>(null);
  const [networkCredentialIds, setNetworkCredentialIds] = useState<number[]>([]);
  const [credAvailableSources, setCredAvailableSources] = useState<Array<{ id: number; name: string; cidr: string; credential_count: number }>>([]);

  useEffect(() => {
    setRoutersList(initialRouters);
  }, [initialRouters]);

  // Carica subnet con credenziali (per "Importa da altra subnet")
  useEffect(() => {
    fetch("/api/networks/with-credentials")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Array<{ id: number; name: string; cidr: string; credential_count: number }>) => setCredAvailableSources(data))
      .catch(() => {});
  }, []);

  const refreshRoutersList = useCallback(async () => {
    try {
      const res = await fetch("/api/devices?type=router");
      if (!res.ok) return;
      const data = (await res.json()) as { id: number; name: string; host: string }[];
      setRoutersList(data.map((d) => ({ id: d.id, name: d.name, host: d.host })));
    } catch {
      toast.error("Impossibile aggiornare l'elenco router");
    }
  }, []);

  useEffect(() => {
    fetch("/api/credentials")
      .then((r) => (r.ok ? r.json() : []))
      .then(setCredentials)
      .catch(() => setCredentials([]));
  }, []);

  const refreshCredentialsList = useCallback(async () => {
    try {
      const r = await fetch("/api/credentials");
      if (r.ok) {
        const data = (await r.json()) as Credential[];
        setCredentials(data);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const nextSignal = useLatestRequest();

  const refreshNetworks = useCallback(async (p?: number, s?: string) => {
    // Una pagina o ricerca nuova annulla la richiesta precedente (UI-6).
    const signal = nextSignal();
    const currentPage = p ?? page;
    const currentSearch = s ?? search;
    try {
      const params = new URLSearchParams({ page: String(currentPage), pageSize: String(pageSize) });
      if (currentSearch) params.set("search", currentSearch);
      if (sortColumn) {
        params.set("sortBy", sortColumn);
        params.set("sortOrder", sortDirection);
      }
      const res = await fetch(`/api/networks?${params.toString()}`, { signal });
      if (res.ok) {
        const json = await res.json();
        if (signal.aborted) return;
        // Supporta sia formato paginato {data, totalPages, page} che array diretto (modalità __ALL__)
        if (Array.isArray(json)) {
          setNetworks(json);
          setTotalPages(1);
          setPage(1);
        } else {
          setNetworks(json.data ?? []);
          setTotalPages(json.totalPages ?? 1);
          setPage(json.page ?? 1);
        }
      }
    } catch {
      if (signal.aborted) return;
      toast.error("Impossibile aggiornare l'elenco");
    }
  }, [page, search, pageSize, sortColumn, sortDirection, nextSignal]);

  const handleSortColumn = useCallback((columnId: string) => {
    if (sortColumn === columnId) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(columnId);
      setSortDirection("asc");
    }
    setPage(1);
  }, [sortColumn]);

  useEffect(() => {
    refreshNetworks(1, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sortColumn, sortDirection]);

  const handlePageChange = useCallback((newPage: number) => {
    refreshNetworks(newPage, search);
  }, [refreshNetworks, search]);

  const handleSearchSubmit = useCallback(() => {
    setSearch(searchInput);
  }, [searchInput]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === networks.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(networks.map((n) => n.id)));
    }
  };

  const clearSelection = () => setSelectedIds(new Set());

  const selectedWithRouter = networks.filter((n) => selectedIds.has(n.id) && n.router_id);
  const selectedWithoutRouter = selectedIds.size - selectedWithRouter.length;

  async function handleBulkAssign() {
    if (selectedIds.size === 0) return;
    const hasCred = assignCredentialId && assignCredentialId !== "none";
    const hasSnmpCred = assignSnmpCredentialId && assignSnmpCredentialId !== "none";
    if (!hasCred && !hasSnmpCred) {
      toast.error("Seleziona almeno una credenziale SSH o SNMP registrata");
      return;
    }
    setAssignSaving(true);
    try {
      const body: Record<string, unknown> = {
        network_ids: Array.from(selectedIds),
      };
      if (assignCredentialId && assignCredentialId !== "none") {
        body.credential_id = Number(assignCredentialId);
      }
      if (assignSnmpCredentialId && assignSnmpCredentialId !== "none") {
        body.snmp_credential_id = Number(assignSnmpCredentialId);
      }
      const res = await fetch("/api/networks/bulk-assign-credential", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        // Router saltati o voce rimasta fallita (D10): si dice, non passa come un successo pieno.
        if (data.credenziali?.saltati?.length || data.credenziali?.falliti?.length) toast.warning(data.message);
        else toast.success(data.message);
        setAssignDialogOpen(false);
        setAssignCredentialId(null);
        setAssignSnmpCredentialId(null);
        clearSelection();
      } else {
        toast.error(data.error || "Errore nell'assegnazione");
      }
    } catch {
      toast.error("Errore nell'assegnazione");
    }
    setAssignSaving(false);
  }

  async function handleBulkScan() {
    if (selectedIds.size === 0) return;
    setScanning(true);
    try {
      const res = await fetch("/api/networks/bulk-scan-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network_ids: Array.from(selectedIds) }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message);
        refreshNetworks();
        router.refresh();
      } else {
        toast.error(data.error || "Errore nella scansione");
      }
    } catch {
      toast.error("Errore nella scansione");
    }
    setScanning(false);
  }

  async function handleExportCsv(soloQueste?: number[]) {
    const daEsportare = soloQueste ?? Array.from(selectedIds);
    if (daEsportare.length === 0) {
      toast.error("Seleziona almeno una subnet");
      return;
    }
    setExportingCsv(true);
    try {
      const res = await fetch("/api/networks/export-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network_ids: daEsportare }),
      });
      if (!res.ok) {
        let msg = "Export non riuscito";
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) msg = data.error;
        } catch {
          /* ignore */
        }
        toast.error(msg);
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition");
      const m = cd?.match(/filename="([^"]+)"/);
      const filename = m?.[1] ?? `subnet-hosts-export-${new Date().toISOString().slice(0, 10)}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV esportato");
    } catch {
      toast.error("Errore durante l'export");
    } finally {
      setExportingCsv(false);
    }
  }

  function resetQuickRouterForm() {
    setQuickRouterVendor("mikrotik");
    setQuickRouterProtocol("ssh");
    setQuickRouterCredId(null);
    setQuickRouterSnmpId(null);
  }

  async function handleQuickRouterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const name = String(fd.get("qr_name") ?? "").trim();
    const host = String(fd.get("qr_host") ?? "").trim();
    const username = String(fd.get("username") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    const portRaw = String(fd.get("port") ?? "").trim();
    const community = String(fd.get("community_string") ?? "").trim();

    if (!name || !host) {
      toast.error("Nome e indirizzo IP del router sono obbligatori");
      return;
    }

    const hasCred = quickRouterCredId && quickRouterCredId !== "none";
    const hasSnmpCred = quickRouterSnmpId && quickRouterSnmpId !== "none";
    const proto = quickRouterProtocol;

    if (proto === "ssh" || proto === "api") {
      if (!hasCred && (!username || !password)) {
        toast.error("Seleziona una credenziale dall'archivio oppure username e password");
        return;
      }
    }
    if (proto === "snmp_v2" || proto === "snmp_v3") {
      if (!hasSnmpCred && !community) {
        toast.error("Per SNMP serve una credenziale SNMP registrata oppure la community");
        return;
      }
    }

    const portNum = portRaw ? Number(portRaw) : undefined;
    const body: Record<string, unknown> = {
      name,
      host,
      device_type: "router",
      vendor: quickRouterVendor,
      protocol: proto,
      credential_id: hasCred ? Number(quickRouterCredId) : null,
      snmp_credential_id: hasSnmpCred ? Number(quickRouterSnmpId) : null,
      username: hasCred ? undefined : username || undefined,
      password: hasCred ? undefined : password || undefined,
      community_string: community || undefined,
      port: portNum && !Number.isNaN(portNum) ? portNum : undefined,
    };

    setQuickRouterSaving(true);
    try {
      const res = await fetch("/api/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(typeof data.error === "string" ? data.error : "Errore nella creazione del router");
        return;
      }
      const newId = data.id as number;
      toast.success("Router aggiunto");
      await refreshRoutersList();
      setNewNetworkRouterId(String(newId));
      setQuickRouterOpen(false);
      resetQuickRouterForm();
      form.reset();
    } catch {
      toast.error("Errore di connessione");
    } finally {
      setQuickRouterSaving(false);
    }
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const body = {
      cidr: formData.get("cidr"),
      name: formData.get("name"),
      description: formData.get("description") || undefined,
      gateway: formData.get("gateway") || undefined,
      vlan_id: formData.get("vlan_id") ? Number(formData.get("vlan_id")) : undefined,
      location: formData.get("location") || undefined,
      dns_server: formData.get("dns_server") || undefined,
      snmp_community: formData.get("snmp_community") || undefined,
      router_id: newNetworkRouterId && newNetworkRouterId !== "" ? Number(newNetworkRouterId) : undefined,
      credential_ids: networkCredentialIds,
    };

    const res = await fetch("/api/networks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const data = await res.json();
      toast.error(data.error || "Errore nella creazione");
      return;
    }

    const created = await res.json().catch(() => null);
    toast.success("Rete creata con successo");
    setDialogOpen(false);
    setNewNetworkRouterId("");
    setNetworkCredentialIds([]);
    refreshNetworks();
    router.refresh();

    // Se è stato assegnato un router, verifica subito reachability + credenziali
    // e scarica ARP/DHCP, così l'utente ha conferma immediata senza lanciare una scan.
    const createdRouterId = created?.router_id ?? body.router_id ?? null;
    if (created?.id && createdRouterId) {
      void testAndFetchRouter(created.id, createdRouterId);
    }
  }

  /**
   * Verifica reachability + credenziali del router appena assegnato a una rete e,
   * se OK, scarica subito ARP + DHCP (scan_enrich). Feedback via toast.
   */
  async function testAndFetchRouter(networkId: number, routerId: number) {
    const tId = toast.loading("Verifico raggiungibilità del router…");
    try {
      const testRes = await fetch(`/api/devices/${routerId}/test`);
      const testData = await testRes.json().catch(() => ({}));
      if (!testData?.success) {
        toast.error(
          `Router non raggiungibile: ${testData?.error || testData?.message || "verifica credenziali e connettività"}`,
          { id: tId }
        );
        return;
      }
      toast.loading("Router OK — scarico ARP/DHCP…", { id: tId });
      const enrichRes = await fetch("/api/scans/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network_id: networkId, scan_type: "scan_enrich" }),
      });
      const enrichData = await enrichRes.json().catch(() => ({}));
      if (enrichRes.ok && enrichData?.progress?.status !== "failed") {
        toast.success(`Router verificato. ${enrichData?.progress?.phase ?? "ARP/DHCP scaricati"}`, { id: tId });
        refreshNetworks();
      } else {
        toast.error(`Router OK ma fetch ARP/DHCP fallito: ${enrichData?.error || enrichData?.progress?.phase || "errore"}`, { id: tId });
      }
    } catch {
      toast.error("Errore durante la verifica del router", { id: tId });
    }
  }

  /** «Scansiona» sul blocco di una rete: lo stesso giro di scoperta che lancia la pagina della rete. */
  async function handleScansionaRete(id: number) {
    const nome = initialNetworks.find((n) => n.id === id)?.name ?? "rete";
    setInScansione(id);
    try {
      const res = await fetch("/api/scans/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network_id: id, scan_type: "network_discovery" }),
      });
      if (res.ok) {
        toast.success(`Scansione di ${nome} avviata: la mappa si aggiorna a giro finito`);
      } else {
        const d = (await res.json().catch(() => null)) as { error?: unknown } | null;
        toast.error(typeof d?.error === "string" ? d.error : "Errore nell'avvio della scansione");
      }
    } catch {
      toast.error("Errore nell'avvio della scansione");
    }
    setInScansione(null);
  }

  // La mappa lavora su tutte le reti (arrivano dal server, senza pagine) e filtra nel browser mentre si scrive.
  const totali = useMemo(() => initialNetworks.reduce(
    (t, n) => ({ host: t.host + n.total_hosts, online: t.online + n.online_count, offline: t.offline + n.offline_count, sconosciuti: t.sconosciuti + n.unknown_count }),
    { host: 0, online: 0, offline: 0, sconosciuti: 0 },
  ), [initialNetworks]);
  const retiMappa = useMemo(
    () => ordinaReti(initialNetworks.filter((n) => (!soloOffline || n.offline_count > 0) && reteTrovata(n, searchInput, hostMappa)), ordineMappa),
    [initialNetworks, hostMappa, searchInput, soloOffline, ordineMappa],
  );
  const maxHost = Math.max(1, ...networks.map((n) => n.total_hosts));

  async function handleDelete(id: number, name: string) {
    if (!confirm(`Eliminare la rete "${name}" e tutti gli host associati?`)) return;

    const res = await fetch(`/api/networks/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Rete eliminata");
      refreshNetworks();
      router.refresh();
    } else {
      toast.error("Errore nell'eliminazione");
    }
  }

  return (
    <div className="space-y-3">
      {eAdmin && vista === "elenco" && selectedIds.size > 0 && (
        <Card size="sm">
          <CardContent className="py-3 flex items-center justify-between gap-4">
            <CardDescription>
              {selectedIds.size} rete{selectedIds.size !== 1 ? "i" : ""} selezionata{selectedIds.size !== 1 ? "e" : ""}
              {selectedWithoutRouter > 0 && (
                <span className="text-amber-600 dark:text-amber-500 ml-1">
                  ({selectedWithoutRouter} senza router, ignorate)
                </span>
              )}
            </CardDescription>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setAssignDialogOpen(true)}>
                <Key className="h-4 w-4 mr-2" />
                Assegna credenziali
              </Button>
              <Button variant="outline" size="sm" onClick={handleBulkScan} disabled={scanning}>
                <Scan className="h-4 w-4 mr-2" />
                {scanning ? "Scansione..." : "Scansiona dispositivi"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleExportCsv()} disabled={exportingCsv || !eAdmin} title={eAdmin ? undefined : "Le esportazioni le scarica solo un amministratore"}>
                <Download className="h-4 w-4 mr-2" />
                {exportingCsv ? "Export…" : "Esporta CSV host"}
              </Button>
              <Button variant="ghost" size="icon" onClick={clearSelection}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={assignDialogOpen} onOpenChange={(o) => { setAssignDialogOpen(o); if (!o && vista === "mappa") clearSelection(); }}>
        <DialogContent className={DIALOG_PANEL_WIDE_CLASS}>
          <DialogHeader className="shrink-0 border-b border-border/50 px-4 pt-4 pb-3">
            <DialogTitle>Assegna credenziali alle reti selezionate</DialogTitle>
            <CardDescription>
              Assegna credenziali SSH e/o SNMP ai router/switch delle {selectedIds.size} reti selezionate. Stessa maschera usata per dispositivi e subnet.
            </CardDescription>
          </DialogHeader>
          <DialogScrollableArea className="px-4 py-3">
          <div className="space-y-4">
            <CredentialAssignmentFields
              credentials={credentials}
              credentialId={assignCredentialId}
              snmpCredentialId={assignSnmpCredentialId}
              onCredentialIdChange={setAssignCredentialId}
              onSnmpCredentialIdChange={setAssignSnmpCredentialId}
              sshFilter="ssh_api"
              credentialPlaceholder="Nessuna"
              snmpPlaceholder="Nessuna"
              idPrefix="subnet-assign"
            />
            <Button onClick={handleBulkAssign} disabled={assignSaving} className="w-full">
              {assignSaving ? "Applicazione..." : "Applica"}
            </Button>
          </div>
          </DialogScrollableArea>
        </DialogContent>
      </Dialog>

      {/* Una riga sola, divisa in aree (STILE-UI): schede · numeri · ricerca e ordine · azioni a destra. */}
      <h1 className="sr-only">Subnet</h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="Vista delle subnet" className="flex items-center gap-2">
          {VISTE.map((v) => (
            <button key={v.valore} type="button" role="tab" aria-selected={vista === v.valore} title={v.descrizione} onClick={() => setVista(v.valore)}
              className={cn(SCHEDA_BASE, vista === v.valore ? SCHEDA_ACCESA : SCHEDA_SPENTA)}>
              {v.titolo}
            </button>
          ))}
        </div>
        <span className="h-6 w-px bg-border" aria-hidden />
        <div className="flex items-baseline gap-3 text-sm text-muted-foreground">
          {([[initialNetworks.length, "reti"], [totali.host, "host"], [totali.online, "online"], [totali.offline, "offline"], [totali.sconosciuti, "sconosciuti"]] as const).map(([n, parola]) => (
            <span key={parola}><b className="font-mono text-base tabular-nums text-foreground">{n}</b> {parola}</span>
          ))}
        </div>
        <span className="h-6 w-px bg-border" aria-hidden />
        <div className="flex w-80 items-center gap-1">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={vista === "mappa" ? "Cerca nome, CIDR, VLAN, posizione, IP…" : "Cerca per nome, CIDR, posizione..."}
              aria-label="Cerca fra le subnet"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSearchSubmit(); }}
              className="pl-8"
            />
          </div>
          {(search || searchInput) && (
            <Button variant="ghost" size="icon-sm" aria-label="Cancella la ricerca" onClick={() => { setSearchInput(""); setSearch(""); }}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
        {vista === "mappa" ? (
          <>
            <label className="flex items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">Ordina</span>
              <select value={ordineMappa} onChange={(e) => setOrdineMappa(e.target.value as OrdineMappa)}
                className="h-9 rounded-md border border-input bg-card px-2 text-sm font-medium">
                {ORDINI.map((o) => <option key={o.valore} value={o.valore}>{o.testo}</option>)}
              </select>
            </label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-2.5 text-sm font-medium">
              <Checkbox checked={soloOffline} onCheckedChange={(v) => setSoloOffline(v === true)} />
              Solo con offline
            </label>
          </>
        ) : (
          <Pagination inTesta page={page} totalPages={totalPages} onPageChange={handlePageChange} />
        )}
        <span className="flex-1" />
        <EsportaElenco
          titolo="Reti"
          nomeFile="reti"
          colonne={COLONNE_REPORT_RETI}
          righe={() => {
            if (vista === "mappa") return retiMappa;
            const trovate = initialNetworks.filter((n) => reteTrovata(n, search, hostMappa));
            if (!sortColumn) return trovate;
            const campo = sortColumn as keyof NetworkWithStats;
            return [...trovate].sort((x, y) => compareUnknown(x[campo], y[campo], sortDirection));
          }}
          filtri={[
            (vista === "mappa" ? searchInput : search).trim() && `Ricerca: «${(vista === "mappa" ? searchInput : search).trim()}»`,
            vista === "mappa" && soloOffline && "Solo reti con host che non rispondono",
          ]}
          ordinamento={vista === "mappa"
            ? ORDINI.find((o) => o.valore === ordineMappa)?.testo
            : sortColumn ? `${ORDINE_REPORT_RETI[sortColumn] ?? sortColumn}, ${sortDirection === "asc" ? "crescente" : "decrescente"}` : null}
        />
        {proposte.length > 0 && (
          <Button variant="outline" aria-expanded={proposteAperte} onClick={() => setProposteAperte((v) => !v)}
            className="border-[#C9A800] bg-[#FFD400] text-[#0D2537] hover:bg-[#FFD400]/85 hover:text-[#0D2537]"
            title="Reti viste dalla sonda trunk o dai collector e non ancora in DA-IPAM">
            Da confermare <b className="font-mono tabular-nums">{proposte.length}</b>
          </Button>
        )}
        <Dialog
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (open) {
              setNewNetworkRouterId("");
              // Le credenziali registrate che si agganciano da sole, già proposte (08/11/2026): si tolgono qui.
              setNetworkCredentialIds(credentials.filter((c) => siAgganciaDaSola(c.credential_type)).map((c) => c.id));
            }
          }}
        >
          {eAdmin && (
            <DialogTrigger render={<Button />}>
              <Plus className="h-4 w-4 mr-2" />
              Aggiungi Rete
            </DialogTrigger>
          )}
          <DialogContent className={DIALOG_PANEL_WIDE_CLASS}>
            <DialogHeader className="shrink-0 border-b border-border/50 px-4 pt-4 pb-3">
              <DialogTitle>Nuova Rete</DialogTitle>
            </DialogHeader>
            <DialogScrollableArea className="px-4 py-3">
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="cidr">Rete (IP/Subnet)</Label>
                <Input id="cidr" name="cidr" required placeholder="192.168.1.0/24" className="font-mono" />
                <p className="text-xs text-muted-foreground">Es. 192.168.1.0/24</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Nome</Label>
                  <Input id="name" name="name" required placeholder="LAN Ufficio" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gateway">Gateway</Label>
                  <Input id="gateway" name="gateway" placeholder="192.168.1.1" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Descrizione</Label>
                <Input id="description" name="description" placeholder="Descrizione opzionale" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vlan_id">VLAN ID</Label>
                  <Input id="vlan_id" name="vlan_id" type="number" placeholder="100" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="location">Posizione</Label>
                  <Input id="location" name="location" placeholder="Sede principale" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dns_server">Server DNS</Label>
                <Input id="dns_server" name="dns_server" placeholder="192.168.1.1" className="font-mono" />
                <p className="text-xs text-muted-foreground">DNS per forward/reverse lookup di questa rete. Vuoto = DNS di sistema</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="snmp_community">Community SNMP (default)</Label>
                  <Input id="snmp_community" name="snmp_community" placeholder="es. public, privata" className="font-mono" />
                  <p className="text-xs text-muted-foreground">Usata per scansioni nmap su questa rete se il profilo non ne specifica una</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-net-router">Router ARP (default)</Label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Select
                      value={newNetworkRouterId || "none"}
                      onValueChange={(v) => setNewNetworkRouterId(v === "none" || v == null ? "" : v)}
                    >
                      <SelectTrigger id="new-net-router" className="flex-1 bg-background">
                        <SelectValue placeholder="Nessuno" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Nessuno</SelectItem>
                        {routersList.map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name} ({r.host})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => {
                        resetQuickRouterForm();
                        setQuickRouterOpen(true);
                      }}
                    >
                      <Router className="h-4 w-4 mr-2" />
                      Aggiungi router
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Router per la tabella ARP della subnet. Se non è ancora registrato, usare &quot;Aggiungi router&quot;.
                  </p>
                </div>
              </div>
              <NetworkCredentialsTable
                credentials={credentials}
                credentialIds={networkCredentialIds}
                onCredentialIdsChange={setNetworkCredentialIds}
                onCredentialsRefresh={refreshCredentialsList}
                networkId={0}
                availableSources={credAvailableSources}
              />
              <Button type="submit" className="w-full">Crea Rete</Button>
            </form>
            </DialogScrollableArea>
          </DialogContent>
        </Dialog>

        <Dialog
          open={quickRouterOpen}
          onOpenChange={(open) => {
            setQuickRouterOpen(open);
            if (!open) {
              resetQuickRouterForm();
              quickRouterFormRef.current?.reset();
            }
          }}
        >
          <DialogContent className={DIALOG_PANEL_SM_CLASS}>
            <DialogHeader className="shrink-0 border-b border-border/50 px-4 pt-4 pb-3">
              <DialogTitle className="flex items-center gap-2">
                <Router className="h-5 w-5" />
                Nuovo router (ARP)
              </DialogTitle>
            </DialogHeader>
            <DialogScrollableArea className="px-4 py-3">
            <form ref={quickRouterFormRef} onSubmit={handleQuickRouterSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="qr_name">Nome</Label>
                <Input id="qr_name" name="qr_name" required placeholder="Router principale" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="qr_host">Indirizzo IP</Label>
                <Input id="qr_host" name="qr_host" required placeholder="192.168.1.1" className="font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Vendor</Label>
                  <Select
                    value={quickRouterVendor}
                    onValueChange={(v) => setQuickRouterVendor(v ?? "mikrotik")}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROUTER_VENDOR_OPTIONS.map((v) => (
                        <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Protocollo</Label>
                  <Select
                    value={quickRouterProtocol}
                    onValueChange={(v) => setQuickRouterProtocol(v ?? "ssh")}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROUTER_PROTOCOL_OPTIONS.map((p) => (
                        <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <CredentialAssignmentFields
                credentials={credentials}
                credentialId={quickRouterCredId}
                snmpCredentialId={quickRouterSnmpId}
                onCredentialIdChange={setQuickRouterCredId}
                onSnmpCredentialIdChange={setQuickRouterSnmpId}
                sshFilter="ssh_api"
                credentialPlaceholder="Nessuna (inline)"
                snmpPlaceholder="Nessuna"
                showInlineCreds
                inlinePasswordPlaceholder="Obbligatoria se senza archivio"
                showPortAndCommunity
                portDefaultValue={quickRouterProtocol.startsWith("snmp") ? 161 : 22}
                communityPlaceholder="SNMP community"
                idPrefix="quick-router"
              />
              <div className="flex gap-2 justify-end pt-2">
                <Button type="button" variant="outline" onClick={() => setQuickRouterOpen(false)}>
                  Annulla
                </Button>
                <Button type="submit" disabled={quickRouterSaving}>
                  {quickRouterSaving ? "Salvataggio…" : "Crea router"}
                </Button>
              </div>
            </form>
            </DialogScrollableArea>
          </DialogContent>
        </Dialog>
      </div>

      {proposteAperte && <RetiProposte proposte={proposte} admin={eAdmin} aperto onChiudi={() => setProposteAperte(false)} />}

      {vista === "mappa" && initialNetworks.length > 0 ? (
        <>
          <LegendaMappa />
          {retiMappa.length === 0 ? (
            <Vuoto titolo="Nessuna rete trovata" testo="Nessuna rete corrisponde alla ricerca o al filtro «Solo con offline»." />
          ) : (
            <MappaReti
              reti={retiMappa}
              host={hostMappa}
              azioni={{
                admin: eAdmin,
                inScansione,
                onScansiona: handleScansionaRete,
                onAssegna: (id) => { setSelectedIds(new Set([id])); setAssignDialogOpen(true); },
                onEsporta: (id) => { void handleExportCsv([id]); },
                onElimina: handleDelete,
              }}
            />
          )}
        </>
      ) : networks.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Network className="h-12 w-12 mx-auto text-muted-foreground/40 mb-4" />
            <p className="text-muted-foreground">Nessuna rete configurata</p>
            {eAdmin && <p className="text-sm text-muted-foreground mt-1">Clicca &quot;Aggiungi Rete&quot; per iniziare</p>}
          </CardContent>
        </Card>
      ) : (
        <Card size="sm" className="overflow-hidden">
          <Table fissa>
            <TableHeader>
              <TableRow>
                {eAdmin && (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={networks.length > 0 && selectedIds.size === networks.length}
                      onCheckedChange={toggleSelectAll}
                      aria-label="Seleziona tutte"
                    />
                  </TableHead>
                )}
                <SortableTableHead columnId="name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn}>
                  Nome
                </SortableTableHead>
                <SortableTableHead columnId="cidr" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn}>
                  CIDR
                </SortableTableHead>
                <SortableTableHead columnId="vlan_id" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn}>
                  VLAN
                </SortableTableHead>
                <SortableTableHead columnId="location" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn}>
                  Posizione
                </SortableTableHead>
                <TableHead className="w-[22%]">Occupazione</TableHead>
                <SortableTableHead columnId="total_hosts" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn} className="text-center">
                  Host
                </SortableTableHead>
                <SortableTableHead columnId="online_count" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn} className="text-center">
                  Online
                </SortableTableHead>
                <SortableTableHead columnId="offline_count" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn} className="text-center">
                  Offline
                </SortableTableHead>
                <SortableTableHead columnId="last_scan" sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleSortColumn}>
                  Ultima Scansione
                </SortableTableHead>
                {eAdmin && <TableHead className="w-12"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {networks.map((net) => (
                <TableRow
                  key={net.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`/networks/${net.id}`)}
                >
                  {eAdmin && (
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.has(net.id)}
                        onCheckedChange={() => toggleSelect(net.id)}
                        aria-label={`Seleziona ${net.name}`}
                      />
                    </TableCell>
                  )}
                  <TableCell className="font-medium">{net.name}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">{net.cidr}</Badge>
                  </TableCell>
                  <TableCell>{net.vlan_id ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{net.location || "—"}</TableCell>
                  <TableCell><BarraOccupazione rete={net} max={maxHost} /></TableCell>
                  <TableCell className="text-center">{net.total_hosts}</TableCell>
                  <TableCell className="text-center text-success font-medium">{net.online_count}</TableCell>
                  <TableCell className="text-center text-destructive font-medium">{net.offline_count}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {net.last_scan ? parseDbDate(net.last_scan).toLocaleString("it-IT") : "Mai"}
                  </TableCell>
                  {eAdmin && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive/60 hover:text-destructive"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(net.id, net.name);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {vista === "elenco" && networks.length > 0 && <LegendaSubnet />}

    </div>
  );
}
