"use client";
import { parseDbDate } from "@/lib/db-date";
import { LoadError } from "@/components/shared/load-error";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BarraFiltri, PannelloFiltri, VoceFiltro, type FiltroAcceso } from "@/components/shared/barra-filtri";
import type { NumeroFila } from "@/components/shared/console";
import { cn } from "@/lib/utils";
import { SCHEDA_ACCESA, SCHEDA_BASE, SCHEDA_SPENTA } from "@/components/shared/forma-scheda";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EsportaElenco, dataOraReport } from "@/components/shared/esporta-elenco";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RefreshCw, Check, Siren, Pause, Play } from "lucide-react";
import { WazuhHealthBand } from "@/components/integrations/wazuh-health-band";
import { STILE_STATO, type ToniStato } from "@/components/shared/stile-stato-modulo";
import { splitCategories } from "@/lib/integrations/wazuh-alerts-stats";
import { useEAdmin } from "@/hooks/use-e-admin";
import {
  AlertsOverTime,
  DiagnosticStrip,
  RankedTable,
  SYSTEM_CHOICES,
  WINDOW_CHOICES,
  TargetedAccounts,
  seriesColor,
  type CategorySlice,
  type RankedEntry,
  type SeriesRow,
  type TargetedAccount,
} from "./alert-charts";

/** Ogni quanto la pagina si riallinea da sola. */
const AUTO_REFRESH_MS = 60_000;

interface AlertCategoryDto {
  id: string;
  labelIt: string;
  diagnostic: boolean;
}

interface AlertEventDto {
  id: number;
  category: string;
  diagnostic: number;
  rule_id: string | null;
  rule_level: number;
  rule_description: string | null;
  agent_name: string | null;
  event_id: string | null;
  target_user: string | null;
  source_ip: string | null;
  occurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
  acknowledged: number;
  acknowledged_by: string | null;
  /** `{ groups, dettagli }`: i campi dell'evento originale (lib/integrations/wazuh-dettagli.ts). */
  raw_json?: string | null;
}

/** I dettagli veri dell'evento, se l'alert li ha (quelli nati prima del 13/11/2026 li prendono alla prossima ripetizione). */
function dettagliDi(e: AlertEventDto): Array<{ nome: string; valore: string }> {
  if (!e.raw_json) return [];
  try {
    const d = (JSON.parse(e.raw_json) as { dettagli?: unknown }).dettagli;
    return Array.isArray(d) ? d.filter((x): x is { nome: string; valore: string } => !!x && typeof (x as { nome?: unknown }).nome === "string" && typeof (x as { valore?: unknown }).valore === "string") : [];
  } catch {
    return [];
  }
}

/** Nomi corti delle categorie per le schede (13/11/2026: quelli interi facevano scorrere la fila); l'intero resta nel `title`. */
const NOME_CORTO: Record<string, string> = {
  ransomware: "Ransomware",
  auth_failure: "Autenticazione",
  privileged_change: "Account privilegiati",
  cloud_auth_failure: "Cloud M365",
  network_auth_failure: "Apparati e VPN",
  log_tampering: "Registri manomessi",
  domain_attack: "Attacchi al dominio",
  malware: "Malware sui DC",
  agent_health: "Agent",
  self_probe: "Nostre sonde",
};

const ALERTS_LIMIT = 200;

interface AlertsResponse {
  categories: AlertCategoryDto[];
  openByCategory: Record<string, number>;
  events: AlertEventDto[];
  /** id riga → occorrenze nel periodo scelto; manca la riga = non si sa. */
  occorrenzePeriodo?: Record<string, number> | null;
  /** Righe per categoria con gli stessi filtri della lista: sono i numeri delle schede. */
  perCategoria?: Record<string, number>;
}

interface StatsWindowDto {
  id: string;
  labelIt: string;
  hours: number;
}

/** Stato della lettura di un domain controller (fonte «dc», senza Wazuh). */
interface LetturaDcDto {
  dc: string;
  lettoIl: string | null;
  esito: "ok" | "errore" | null;
  errore: string | null;
  persiIl: string | null;
  persi: number;
}

interface StatsResponse {
  /** Da dove vengono grafici e classifiche: l'indexer di Wazuh o i domain controller letti via WinRM. */
  fonte?: "wazuh" | "dc";
  letture?: LetturaDcDto[];
  windows: StatsWindowDto[];
  systems: { id: string; labelIt: string }[];
  system: string | null;
  window: string;
  interval: string;
  openTotal: number;
  syncState: { lastRunAt: string | null; lastError: string | null };
  unavailable?: string;
  stats: {
    totals: { alerts: number; agents: number; rules: number };
    byCategory: CategorySlice[];
    series: SeriesRow[];
    topAccounts: TargetedAccount[];
    byTarget: RankedEntry[];
    bySource: RankedEntry[];
  } | null;
}

function formatDate(iso: string): string {
  const d = parseDbDate(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("it-IT");
}

export function SecurityAlertsClient() {
  // «Aggiorna ora» (poll da Wazuh) e «Prendi in carico» scrivono: solo amministratori (26/11/2026).
  const admin = useEAdmin();
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  // Le statistiche che non arrivano si dicono, non si lasciano a «non ancora lette» (revisione del 20/10).
  const [statsError, setStatsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [windowId, setWindowId] = useState("24h");
  const [system, setSystem] = useState<string | null>(null);
  const [filtriAperti, setFiltriAperti] = useState(false);
  const [mostraVuote, setMostraVuote] = useState(false);
  /** L'evento aperto nel pannello di dettaglio (Riccardo, 13/11/2026: «la maschera degli alert dovrebbe fornire più dettagli cliccando»). */
  const [aperto, setAperto] = useState<AlertEventDto | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [classifica, setClassifica] = useState<Classifica>("account");
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  // Contatore per <WazuhHealthBand>: incrementato dallo stesso ciclo di
  // aggiornamento a 60s usato per gli alert, nessun setInterval aggiuntivo.
  const [refreshTick, setRefreshTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      if (!opts?.silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (category) qs.set("category", category);
        if (onlyOpen) qs.set("onlyOpen", "1");
        // Finestra e sistema filtrano anche l'elenco, non solo i grafici (UI-11).
        qs.set("window", windowId);
        if (system) qs.set("system", system);
        // Una riga in più per sapere se la lista è troncata.
        qs.set("limit", String(ALERTS_LIMIT + 1));
        const [listRes, statsRes] = await Promise.all([
          fetch(`/api/integrations/wazuh/alerts?${qs}`, { signal: ac.signal }),
          fetch(
            `/api/integrations/wazuh/alerts/stats?window=${windowId}` +
              (system ? `&system=${system}` : ""),
            { signal: ac.signal },
          ),
        ]);
        if (!listRes.ok) throw new Error(`HTTP ${listRes.status}`);
        setData((await listRes.json()) as AlertsResponse);
        setLoadError(null);
        if (statsRes.ok) {
          setStats((await statsRes.json()) as StatsResponse);
          setStatsError(null);
        } else {
          setStats(null);
          setStatsError(`errore HTTP ${statsRes.status} nel leggere le statistiche`);
        }
        setLastRefresh(new Date());
      } catch (e) {
        if ((e as Error).name !== "AbortError" && !opts?.silent) {
          // Senza dati non si mostra «Nessun evento» (UI-7): si mostra l'errore.
          setLoadError((e as Error).message);
          toast.error(`Errore nel caricamento: ${(e as Error).message}`);
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [category, onlyOpen, windowId, system],
  );

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  // Aggiornamento automatico. Il job lato server gira ogni 15 minuti: qui si
  // ricarica più spesso perché la presa in carico di un collega deve comparire
  // senza che nessuno prema nulla.
  useEffect(() => {
    if (!autoRefresh) return;
    timerRef.current = setInterval(() => {
      void load({ silent: true });
      setRefreshTick((t) => t + 1);
    }, AUTO_REFRESH_MS);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [autoRefresh, load]);

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await fetch("/api/integrations/wazuh/alerts", { method: "POST" });
      const body = (await res.json()) as {
        error?: string;
        skipped?: boolean;
        reason?: string;
        fetched?: number;
        opened?: number;
      };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (body.skipped) toast.warning(`Poll saltato: ${body.reason}`);
      else
        toast.success(
          `${body.fetched ?? 0} alert letti, ${body.opened ?? 0} nuovi eventi aperti`,
        );
      await load();
      setRefreshTick((t) => t + 1);
    } catch (e) {
      toast.error(`Errore: ${(e as Error).message}`);
    } finally {
      setSyncing(false);
    }
  }

  async function handleAck(id: number) {
    try {
      const res = await fetch(`/api/integrations/wazuh/alerts/${id}`, { method: "POST" });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      toast.success("Evento preso in carico");
      await load();
    } catch (e) {
      toast.error(`Errore: ${(e as Error).message}`);
    }
  }

  const categories = data?.categories ?? [];
  // Schede: le righe che la lista mostrerebbe con periodo, stato e sistema scelti (06/12/2026).
  const openCounts = data?.perCategoria ?? data?.openByCategory ?? {};
  const allEvents = data?.events ?? [];
  const truncated = allEvents.length > ALERTS_LIMIT;
  const events = truncated ? allEvents.slice(0, ALERTS_LIMIT) : allEvents;
  const windows = WINDOW_CHOICES;
  const windowLabel = windows.find((w) => w.id === windowId)?.labelIt ?? windowId;
  /** I filtri accesi come etichette: il periodo c'è sempre, e toglierlo riporta alle ultime 24 ore. */
  const filtriAccesi: FiltroAcceso[] = [{ chiave: "periodo", testo: windowLabel, togli: () => setWindowId("24h") }];
  if (system) filtriAccesi.push({ chiave: "sistema", testo: `Sistema: ${SYSTEM_CHOICES.find((x) => x.id === system)?.labelIt ?? system}`, togli: () => setSystem(null) });
  if (onlyOpen) filtriAccesi.push({ chiave: "stato", testo: "Solo aperti", togli: () => setOnlyOpen(false) });
  const systemLabel = system ? (stats?.systems.find((sy) => sy.id === system)?.labelIt ?? system) : null;
  // Aperti fuori dal periodo: senza questa cifra un evento vecchio non preso in carico
  // sparirebbe dall'elenco senza dirlo.
  const apertiDiSempre = data?.openByCategory ?? {};
  const openTotal = category
    ? (apertiDiSempre[category] ?? 0)
    : Object.values(apertiDiSempre).reduce((a, b) => a + b, 0);
  const totals = stats?.stats?.totals;
  const byCategory = stats?.stats?.byCategory ?? [];
  // I grafici rispondono a "mi stanno attaccando?": le nostre sonde e la salute
  // della raccolta fanno volumi che annegherebbero gli attacchi veri, quindi
  // restano contate ma fuori dallo stack.
  const split = splitCategories(byCategory);
  const noAttacksNote =
    split.diagnosticTotal > 0
      ? `Nessun attacco nella finestra selezionata. Le ${split.diagnosticTotal} rilevazioni presenti sono attività nostre o di servizio, elencate qui sotto.`
      : undefined;
  const series = stats?.stats?.series ?? [];
  const topAccounts = stats?.stats?.topAccounts ?? [];
  const byTarget = stats?.stats?.byTarget ?? [];
  const bySource = stats?.stats?.bySource ?? [];
  const systems = SYSTEM_CHOICES;

  // Una schermata a 1920 (Riccardo, 20/10): testata e filtri in alto, la coda degli eventi
  // da prendere in carico a sinistra, l'analisi a destra. Le spiegazioni stanno nei `title`.
  const statsAssenti = !stats?.stats;
  const motivoAssenti = statsError ?? stats?.unavailable ?? "statistiche dell'indexer non ancora lette";
  // Senza Wazuh i dati vengono dal registro Sicurezza dei DC (29/10): la pagina lo dice e chiama le cose col loro nome.
  const daDc = stats?.fonte === "dc";
  const NUMERI: NumeroFila[] = [
      { titolo: "Alert nel periodo", valore: statsAssenti ? null : split.attackTotal, qualifica: windowLabel.toLowerCase(), aiuto: statsAssenti ? `Non disponibile: ${motivoAssenti}` : split.diagnosticTotal > 0 ? `${split.diagnosticTotal} non ostili esclusi` : undefined },
      { titolo: "Eventi aperti", valore: stats ? stats.openTotal : null, aiuto: "Da prendere in carico. Un clic mostra solo gli aperti, un altro tutti gli stati", onClick: () => setOnlyOpen((v) => !v), acceso: onlyOpen },
      { titolo: daDc ? "DC coinvolti" : "Agent coinvolti", valore: statsAssenti ? null : totals?.agents ?? 0, aiuto: statsAssenti ? `Non disponibile: ${motivoAssenti}` : undefined },
      { titolo: daDc ? "Tipi di evento" : "Regole distinte", valore: statsAssenti ? null : totals?.rules ?? 0, aiuto: statsAssenti ? `Non disponibile: ${motivoAssenti}` : undefined },
    ];
  const conEventi = categories.filter((c) => (openCounts[c.id] ?? 0) > 0 || category === c.id);
  const senzaEventi = categories.filter((c) => !conEventi.includes(c));
  return (
    <div className="flex flex-col gap-2 lg:h-[calc(100dvh-1.5rem)]">
      {/* ── Testata: titolo, stato di Wazuh, aggiornamento ───────────── */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 shrink-0">
        <h1
          className="flex items-center gap-2 text-xl font-bold tracking-tight mr-1"
          title="Selezione curata degli alert Wazuh. Alert ripetuti dallo stesso agent sulla stessa regola sono raggruppati in un unico evento."
        >
          <Siren className="h-5 w-5" />
          Alert sicurezza
        </h1>
        {daDc ? <FonteDc letture={stats?.letture ?? []} /> : <WazuhHealthBand refreshKey={refreshTick} compatta unica />}
        <div className="ml-auto flex items-center gap-2">
          {lastRefresh ? (
            <span className="text-[13px] text-muted-foreground">
              aggiornato {lastRefresh.toLocaleTimeString("it-IT")}
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAutoRefresh((v) => !v)}
            title={autoRefresh ? "Aggiornamento automatico attivo (ogni minuto)" : "Aggiornamento automatico in pausa"}
          >
            {autoRefresh ? <Pause className="mr-1 h-3 w-3" /> : <Play className="mr-1 h-3 w-3" />}
            Auto
          </Button>
          {admin && (
            <Button size="sm" onClick={handleSync} disabled={syncing}>
              <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Aggiornamento…" : "Aggiorna ora"}
            </Button>
          )}
        </div>
      </div>

      {/* Fascia in due aree (Riccardo, 13/11/2026: la testata tutta su una riga «è l'unica che davvero non mi convince»):
          a sinistra i numeri separati da righe sottili, a destra i filtri con le etichette. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-3.5 py-2">
        <div className="flex">
          {NUMERI.map((n) => {
            const testo = n.valore == null ? "—" : typeof n.valore === "number" ? n.valore.toLocaleString("it-IT") : n.valore;
            const dentro = (
              <>
                <span className="text-[13px] text-muted-foreground">{n.titolo}{n.qualifica ? `, ${n.qualifica}` : ""}</span>
                <span className={cn("text-lg font-bold tabular-nums leading-tight", n.acceso && "underline decoration-primary decoration-[3px] underline-offset-4")}>{testo}</span>
              </>
            );
            const classi = "flex flex-col border-l px-3.5 text-left first:border-l-0 first:pl-0";
            return n.onClick
              ? <button key={n.titolo} type="button" title={n.aiuto} aria-pressed={n.acceso === true} onClick={n.onClick} className={cn(classi, "hover:bg-muted/50")}>{dentro}</button>
              : <div key={n.titolo} title={n.aiuto} className={classi}>{dentro}</div>;
          })}
        </div>
        <div className="ml-auto min-w-0 border-l pl-4">
          <BarraFiltri
            accesi={filtriAccesi}
            onApri={() => setFiltriAperti(true)}
            onTogliTutti={() => { setWindowId("24h"); setSystem(null); setOnlyOpen(false); setCategory(null); }}
          />
        </div>
      </div>

      {/* Scheletro comune (Riccardo, 13/11/2026: «molti livelli di pulsanti sovrapposti»): fila dei numeri, barra dei
          filtri col pannello a destra, poi una sola fila di categorie. Prima erano cinque livelli. */}
      {(stats?.unavailable || stats?.syncState.lastError) && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
        {stats?.unavailable ? (
          <span className={`self-center rounded-md border px-2 py-1 text-[13px] ${STILE_STATO.attenzione.classi}`}>
            {STILE_STATO.attenzione.segno} Grafici non disponibili: {stats.unavailable}
          </span>
        ) : null}
        {stats?.syncState.lastError ? (
          <span className={`self-center rounded-md border px-2 py-1 text-[13px] ${STILE_STATO.guasto.classi}`}>
            {STILE_STATO.guasto.segno} {daDc ? "Lettura non riuscita" : "Ultimo poll fallito"}: {stats.syncState.lastError}
          </span>
        ) : null}
        </div>
      )}

      <Sheet open={aperto !== null} onOpenChange={(o) => { if (!o) setAperto(null); }}>
        <SheetContent side="right" className="overflow-y-auto sm:max-w-xl" showCloseButton>
          {aperto && (
            <>
              <SheetHeader>
                <SheetTitle>{aperto.rule_description ?? "Evento"}</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4 pb-4 text-sm">
                <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
                  <dt className="text-muted-foreground">Categoria</dt>
                  <dd>{categories.find((c) => c.id === aperto.category)?.labelIt ?? aperto.category}{aperto.diagnostic ? " · diagnostica" : ""}</dd>
                  <dt className="text-muted-foreground">Regola</dt>
                  <dd>{aperto.rule_id ?? "—"} · livello {aperto.rule_level}</dd>
                  <dt className="text-muted-foreground">Dove</dt>
                  <dd>{aperto.agent_name ?? "—"}</dd>
                  {aperto.event_id && (<><dt className="text-muted-foreground">Event ID</dt><dd>{aperto.event_id}</dd></>)}
                  {aperto.target_user && (<><dt className="text-muted-foreground">Utente</dt><dd className="break-words">{aperto.target_user}</dd></>)}
                  {aperto.source_ip && (<><dt className="text-muted-foreground">Provenienza</dt><dd className="break-words font-mono">{aperto.source_ip}</dd></>)}
                  <dt className="text-muted-foreground">Quante volte</dt>
                  <dd className="tabular-nums">{numero(aperto.occurrence_count)}</dd>
                  <dt className="text-muted-foreground">Prima volta</dt>
                  <dd>{formatDate(aperto.first_seen_at)}</dd>
                  <dt className="text-muted-foreground">Ultima volta</dt>
                  <dd>{formatDate(aperto.last_seen_at)}</dd>
                  <dt className="text-muted-foreground">Stato</dt>
                  <dd>{aperto.acknowledged ? `preso in carico${aperto.acknowledged_by ? ` da ${aperto.acknowledged_by}` : ""}` : "aperto"}</dd>
                </dl>
                <div>
                  <p className="mb-1 font-semibold">Dall&apos;evento originale</p>
                  {dettagliDi(aperto).length === 0 ? (
                    <p className="text-[13px] text-muted-foreground">
                      Questo evento non ha ancora i dettagli: è nato prima che DA-IPAM li salvasse. Li prende da solo alla sua prossima ripetizione (gli alert si rileggono ogni 15 minuti).
                    </p>
                  ) : (
                    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
                      {dettagliDi(aperto).map((d) => (
                        <Fragment key={d.nome}>
                          <dt className="text-muted-foreground">{d.nome}</dt>
                          <dd className="break-words">{d.valore}</dd>
                        </Fragment>
                      ))}
                    </dl>
                  )}
                  <p className="mt-2 text-[13px] text-muted-foreground">Sono i dati dell&apos;ultima volta che l&apos;evento si è ripetuto.</p>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <PannelloFiltri aperto={filtriAperti} onAperto={setFiltriAperti} chiudi="Chiudi">
        <VoceFiltro etichetta="Periodo">
          <select value={windowId} onChange={(e) => setWindowId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
            {windows.map((w) => <option key={w.id} value={w.id}>{w.labelIt}</option>)}
          </select>
        </VoceFiltro>
        <VoceFiltro etichetta="Sistema">
          <select value={system ?? ""} onChange={(e) => setSystem(e.target.value || null)} className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
            <option value="">Tutti i sistemi</option>
            {systems.map((sy) => <option key={sy.id} value={sy.id}>{sy.labelIt}</option>)}
          </select>
        </VoceFiltro>
        <VoceFiltro etichetta="Stato">
          <select value={onlyOpen ? "aperti" : "tutti"} onChange={(e) => setOnlyOpen(e.target.value === "aperti")} className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
            <option value="aperti">Solo aperti</option>
            <option value="tutti">Tutti gli stati</option>
          </select>
        </VoceFiltro>
      </PannelloFiltri>

      {/* Le categorie sono le schede della pagina, nella forma unica (`forma-scheda.ts`). Riccardo, 13/11/2026: «alert
          sicurezza non ha dei TAB di selezione, solo KPI»: erano pulsantini piccoli, e con «solo quelle con eventi
          aperti» su DTS ne restava uno. Ora si vedono sempre tutte, col numero quando c'è. */}
      <div role="tablist" aria-label="Categoria" className="flex shrink-0 flex-wrap items-center gap-2 border-b pb-2">
        <button type="button" role="tab" aria-selected={category === null} onClick={() => setCategory(null)} className={cn(SCHEDA_BASE, category === null ? SCHEDA_ACCESA : SCHEDA_SPENTA)}>
          Tutte
          <span className="tabular-nums opacity-80">{Object.values(openCounts).reduce((a, b) => a + b, 0)}</span>
        </button>
        {[...conEventi, ...(mostraVuote ? senzaEventi : [])].map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={category === c.id} title={c.labelIt} onClick={() => setCategory(c.id)} className={cn(SCHEDA_BASE, category === c.id ? SCHEDA_ACCESA : SCHEDA_SPENTA)}>
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: seriesColor(c.id) }} aria-hidden />
            {NOME_CORTO[c.id] ?? c.labelIt}
            {openCounts[c.id] ? <span className="tabular-nums opacity-80">{openCounts[c.id]}</span> : null}
          </button>
        ))}
        {senzaEventi.length > 0 && (
          <button type="button" onClick={() => setMostraVuote((v) => !v)} className="inline-flex h-10 shrink-0 items-center rounded-lg border-2 border-dashed px-3 text-[13px] text-muted-foreground hover:text-foreground">
            {mostraVuote ? "Nascondi quelle senza eventi" : `Senza eventi · ${senzaEventi.length}`}
          </button>
        )}
      </div>

      {/* ── Corpo: coda a sinistra, analisi a destra ──────────────────── */}
      {/* 09/12/2026, Riccardo: «perché la pagina degli allarmi è fatta così male». La coda si prende più spazio (era 1,7 a 1). */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)] gap-2 lg:flex-1 lg:min-h-0">
        <Card size="sm" className="lg:min-h-0 data-[size=sm]:gap-1">
          <CardHeader>
            <CardTitle className="text-sm">
              {loading ? "Caricamento…" : truncated ? `Primi ${ALERTS_LIMIT} eventi` : `${events.length} eventi`}
              {!loading && (
                <span className="ml-2 text-[13px] font-normal text-muted-foreground">
                  visti in: {windowLabel.toLowerCase()}
                  {systemLabel ? ` · ${systemLabel}` : ""}
                  {onlyOpen && openTotal > events.length ? ` · ${openTotal} aperti in tutto` : ""}
                  {truncated ? " · i più recenti: scegli una categoria per gli altri" : ""}
                </span>
              )}
            </CardTitle>
            <CardAction>
              <EsportaElenco
                titolo={daDc ? "Allarmi di sicurezza dai domain controller" : "Allarmi di sicurezza"}
                nomeFile="allarmi-sicurezza"
                righe={events}
                colonne={[
                  { titolo: "Livello", allinea: "dx", valore: (e) => e.rule_level },
                  { titolo: "Regola", valore: (e) => e.rule_description },
                  { titolo: "Categoria", valore: (e) => `${categories.find((c) => c.id === e.category)?.labelIt ?? e.category}${e.diagnostic ? " (diagnostica)" : ""}` },
                  { titolo: daDc ? "DC" : "Agent", valore: (e) => e.agent_name },
                  { titolo: "Event ID", mono: true, valore: (e) => e.event_id },
                  { titolo: "Utente", valore: (e) => e.target_user },
                  { titolo: "IP di origine", mono: true, valore: (e) => e.source_ip },
                  { titolo: "Occorrenze", allinea: "dx", valore: (e) => e.occurrence_count },
                  { titolo: "Prima volta", valore: (e) => dataOraReport(e.first_seen_at) },
                  { titolo: "Ultima volta", valore: (e) => dataOraReport(e.last_seen_at) },
                  { titolo: "Presa in carico", valore: (e) => (e.acknowledged ? `Sì${e.acknowledged_by ? `, da ${e.acknowledged_by}` : ""}` : "No") },
                ]}
                filtri={[
                  `Periodo: ${windowLabel}`,
                  systemLabel && `Sistema: ${systemLabel}`,
                  category && `Categoria: ${categories.find((c) => c.id === category)?.labelIt ?? category}`,
                  onlyOpen && "Solo aperti",
                  truncated && `Elenco fermo ai ${ALERTS_LIMIT} più recenti: scegli una categoria per gli altri`,
                ]}
                ordinamento="I più recenti in alto"
              />
            </CardAction>
          </CardHeader>
          <CardContent className="lg:flex-1 lg:min-h-0">
            {!loading && loadError && !data ? (
              <LoadError what="gli allarmi di sicurezza" message={loadError} onRetry={() => void load()} />
            ) : !loading && events.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {daDc
                  ? "Nessun evento dai domain controller in questo periodo."
                  : admin
                    ? "Nessun evento in questo periodo. Se l'integrazione Wazuh è appena stata configurata, usa «Aggiorna ora» per il primo poll."
                    : "Nessun evento in questo periodo."}
              </p>
            ) : (
              <Table fissa riserva={16}>
                <TableHeader>
                  <TableRow>
                    <TableHead title="Livello della regola Wazuh: ✕ 12 e oltre, ▲ 10-11, ● sotto 10">Liv.</TableHead>
                    <TableHead>Regola</TableHead>
                    <TableHead>{daDc ? "DC" : "Agent"}</TableHead>
                    <TableHead>Dettagli</TableHead>
                    <TableHead className="text-right">Occorrenze</TableHead>
                    <TableHead>Ultimo</TableHead>
                    <TableHead className="text-right">{admin ? "Azione" : "Presa in carico"}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((e) => {
                    const lv = STILE_STATO[tonoLivello(e.rule_level)];
                    return (
                      <TableRow
                        key={e.id}
                        className={cn("cursor-pointer hover:bg-muted/50", e.acknowledged && "opacity-60")}
                        title="Clic per vedere tutti i dettagli dell'evento"
                        onClick={(ev) => {
                          // Un clic su un pulsante della riga (presa in carico) non apre il dettaglio.
                          if ((ev.target as HTMLElement).closest("button, a")) return;
                          setAperto(e);
                        }}
                      >
                        <TableCell>
                          <span className={`inline-flex items-center gap-0.5 rounded border px-1.5 text-[13px] font-semibold tabular-nums ${lv.classi}`}>
                            <span aria-hidden>{lv.segno}</span>
                            {e.rule_level}
                          </span>
                        </TableCell>
                        {/* Larghezze (09/12): la regola aveva un tetto e nessun minimo, e il browser la stringeva a ~150 px
                            con il testo su cinque righe, mentre i dettagli restavano mezzi vuoti. */}
                        <TableCell className="min-w-[340px] max-w-[520px] whitespace-normal">
                          <div className="flex items-start gap-2 font-medium">
                            <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: seriesColor(e.category) }} aria-hidden />
                            {e.rule_description ?? "—"}
                          </div>
                          <div className="text-[13px] text-muted-foreground">
                            {categories.find((c) => c.id === e.category)?.labelIt ?? e.category}
                            {e.diagnostic ? " · diagnostica" : ""}
                            {e.rule_id ? ` · rule ${e.rule_id}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{e.agent_name ?? "—"}</TableCell>
                        <TableCell className="max-w-[300px] text-[13px] [&>div]:truncate">
                          {e.event_id ? <div>Event ID {e.event_id}</div> : null}
                          {e.target_user ? <div>Utente: {e.target_user}</div> : null}
                          {e.source_ip ? <div>IP: {e.source_ip}</div> : null}
                          <div className="text-muted-foreground underline decoration-dotted underline-offset-2">
                            {dettagliDi(e).length > 0 ? `Altri ${dettagliDi(e).length} dettagli ›` : "Dettagli ›"}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Occorrenze totale={e.occurrence_count} periodo={data?.occorrenzePeriodo?.[String(e.id)]} dal={e.first_seen_at} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-[13px]">{formatDate(e.last_seen_at)}</TableCell>
                        <TableCell className="text-right">
                          {e.acknowledged ? (
                            <span className="text-[13px] text-muted-foreground">
                              preso in carico{e.acknowledged_by ? ` da ${e.acknowledged_by}` : ""}
                            </span>
                          ) : admin ? (
                            <Button size="sm" variant="outline" onClick={() => handleAck(e.id)}>
                              <Check className="mr-1 h-3 w-3" />
                              Prendi in carico
                            </Button>
                          ) : (
                            <span className="text-[13px] text-muted-foreground">non ancora</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2 lg:min-h-0">
          <Card size="sm" className="shrink-0 data-[size=sm]:gap-1">
            <CardHeader>
              <CardTitle className="text-sm" title="Alert ostili per categoria nel periodo scelto. Le nostre sonde e la salute della raccolta restano fuori: sono elencate in fondo alla colonna.">
                Nel tempo
              </CardTitle>
            </CardHeader>
            <CardContent>
              {statsAssenti ? (
                <p className="py-6 text-center text-[13px] text-muted-foreground">Non disponibile: {motivoAssenti}.</p>
              ) : (
                <AlertsOverTime series={series} categories={split.attacks} interval={stats?.interval ?? "1h"} emptyNote={noAttacksNote} altezza={230} />
              )}
            </CardContent>
          </Card>
          <Card size="sm" className="lg:flex-1 lg:min-h-0 data-[size=sm]:gap-1">
            <CardHeader>
              <div className="inline-flex w-fit rounded-md border text-[13px]" role="group" aria-label="Classifiche">
                {CLASSIFICHE.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={classifica === c.id}
                    title={c.spiegazione}
                    onClick={() => setClassifica(c.id)}
                    className={`px-2.5 py-1 ${classifica === c.id ? "bg-[#0D2537] text-white dark:bg-[#A9BECC] dark:text-[#0D2537]" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {c.etichetta}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="lg:flex-1 lg:min-h-0 lg:overflow-auto">
              {statsAssenti ? (
                <p className="py-6 text-center text-[13px] text-muted-foreground">Non disponibile: {motivoAssenti}.</p>
              ) : classifica === "account" ? (
                <TargetedAccounts accounts={topAccounts} />
              ) : classifica === "destinazioni" ? (
                <RankedTable
                  entries={byTarget}
                  keyHeader="Destinazione"
                  detailHeader="Account più colpito"
                  emptyLabel="Nessuna destinazione da segnalare. L'attività originata dalle reti e dagli account dichiarati come nostri è esclusa da questa classifica."
                />
              ) : (
                <RankedTable
                  entries={bySource}
                  keyHeader="Origine della richiesta"
                  detailHeader="Account provato"
                  emptyLabel="Nessuna origine da segnalare. L'attività originata dalle reti e dagli account dichiarati come nostri è esclusa da questa classifica."
                />
              )}
            </CardContent>
          </Card>
          <div className="shrink-0">
            <DiagnosticStrip categories={split.diagnostic} />
          </div>
        </div>
      </div>
    </div>
  );
}

const numero = (n: number) => n.toLocaleString("it-IT");

/** Occorrenze nel periodo scelto, in grande; sotto il totale della riga con il giorno da cui conta (06/12/2026). */
function Occorrenze({ totale, periodo, dal }: { totale: number; periodo: number | undefined; dal: string }) {
  const giorno = new Date(dal).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
  if (periodo === undefined) return <div title={`Totale da quando la riga è aperta (${giorno})`}>{numero(totale)}<div className="text-[13px] text-muted-foreground">dal {giorno}</div></div>;
  return (
    <div title="In grande: nel periodo scelto. Sotto: da quando la riga è aperta">
      {numero(periodo)}
      {totale > periodo && <div className="text-[13px] text-muted-foreground">{numero(totale)} dal {giorno}</div>}
    </div>
  );
}

/** Livello della regola Wazuh nei toni dei token (niente pastello, Riccardo è daltonico). */
function tonoLivello(level: number): ToniStato {
  if (level >= 12) return "guasto";
  if (level >= 10) return "attenzione";
  return "da_verificare";
}

type Classifica = "account" | "destinazioni" | "origini";

const CLASSIFICHE: { id: Classifica; etichetta: string; spiegazione: string }[] = [
  {
    id: "account",
    etichetta: "Account bersagliati",
    spiegazione: "Chi subisce i tentativi di accesso falliti e da dove partono, su tutte le sorgenti di Wazuh: Windows, Microsoft 365 e Linux. Gli account che finiscono con \"$\" sono account computer, non persone. I nostri account di servizio sono esclusi.",
  },
  {
    id: "destinazioni",
    etichetta: "Dove avviene",
    spiegazione: "Host su cui il tentativo fallito viene registrato: la destinazione della violazione.",
  },
  {
    id: "origini",
    etichetta: "Da dove parte",
    spiegazione: "Origine della richiesta: IP pubblici o interni e postazioni di provenienza.",
  },
];

/** Numero di testa: card bassa come gli indicatori della dashboard. */

/**
 * Testata quando i dati vengono dai DC: quali DC si leggono, quando, e cosa non va. Un registro
 * girato prima della lettura si dice: vuol dire eventi persi, e il rimedio è ingrandirlo sul DC.
 */
function FonteDc({ letture }: { letture: LetturaDcDto[] }) {
  const guasti = letture.filter((l) => l.esito === "errore");
  const persi = letture.filter((l) => l.persi > 0);
  const tono: ToniStato = guasti.length ? "guasto" : persi.length ? "attenzione" : "ok";
  const st = STILE_STATO[tono];
  const ultima = letture.map((l) => l.lettoIl).filter((x): x is string => !!x).sort().at(-1);
  const titolo = [
    "Registro Sicurezza dei domain controller letto via WinRM ogni 5 minuti, senza Wazuh.",
    ...letture.map((l) => `${l.dc}: ${l.esito === "errore" ? `errore: ${l.errore ?? "—"}` : `letto ${l.lettoIl ? formatDate(l.lettoIl) : "mai"}`}`),
    ...persi.map((l) => `${l.dc}: circa ${l.persi} record persi il ${l.persiIl ? formatDate(l.persiIl) : "—"}: il registro Sicurezza gira prima della lettura, va ingrandito.`),
  ].join("\n");
  return (
    <span className={`rounded-md border px-2 py-1 text-[13px] ${st.classi}`} title={titolo}>
      {st.segno} Fonte: {letture.length} domain controller
      {ultima ? ` · letti ${formatDate(ultima)}` : ""}
      {guasti.length ? ` · ${guasti.length} non letti` : ""}
      {persi.length ? " · eventi persi: registro troppo piccolo" : ""}
    </span>
  );
}
