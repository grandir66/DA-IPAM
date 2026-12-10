"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CheckCircle2, Loader2, RefreshCw, Shield, Trash2, BookOpen, Copy, ChevronDown, ChevronRight, AlertTriangle, ExternalLink, Download } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlPerBrowser } from "@/components/shared/url-per-browser";
import { useEAdmin } from "@/hooks/use-e-admin";

interface WazuhConfig {
  enabled: boolean;
  url: string;
  username: string;
  passwordSet: boolean;
  verifyTls: boolean;
  indexerUrl: string;
  indexerUsername: string;
  indexerPasswordSet: boolean;
  indexerVerifyTls: boolean;
  immutableStoreUrl: string;
  immutableStoreCertPin: string | null;
  immutableStoreTokenSet: boolean;
}

interface ReplicationBlock {
  verdict: "ok" | "degraded" | "fail";
  headline: string;
  detail?: string[];
  configured: boolean;
}

interface WazuhStatus {
  totalAgents: number;
  matched: number;
  active: number;
  lastSyncedAt: string | null;
}

interface WazuhSyncResult {
  totalAgents: number;
  matchedHosts: number;
  softwareRows: number;
  vulnRows: number;
  portRows: number;
  hotfixRows: number;
  netaddrRows: number;
  hostsEnriched: number;
  removedAgents: number;
  durationMs: number;
  errors: string[];
}

interface TestResult {
  ok: boolean;
  manager?: { ok: boolean; apiVersion?: string; nodeName?: string; totalAgents?: number; activeAgents?: number; error?: string };
  indexer?: { ok: boolean; clusterName?: string; status?: string; nodes?: number; totalCveDocs?: number; error?: string } | null;
}

export function WazuhCard() {
  // Chi è in sola lettura legge la configurazione ma non la cambia né la prova (26/11/2026):
  // sync, config, test, verifica repliche e script dell'agente sono requireAdmin sul server.
  const admin = useEAdmin();
  const perBrowser = useUrlPerBrowser();
  const [cfg, setCfg] = useState<WazuhConfig | null>(null);
  const [status, setStatus] = useState<WazuhStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    url: "https://da-wazuh.domarc.it:55000",
    username: "",
    password: "",
    verifyTls: false,
    indexerUrl: "https://da-wazuh.domarc.it:9200",
    indexerUsername: "",
    indexerPassword: "",
    indexerVerifyTls: false,
  });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [storeForm, setStoreForm] = useState({
    immutableStoreUrl: "",
    immutableStoreToken: "",
    immutableStoreCertPin: "",
  });
  const [storeSaving, setStoreSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [replicationResult, setReplicationResult] = useState<ReplicationBlock | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setupContent, setSetupContent] = useState<{ script: string; playbook: string } | null>(null);
  const [scriptBusy, setScriptBusy] = useState<"windows" | "linux" | "macos" | null>(null);
  const [scriptView, setScriptView] = useState<{ platform: "windows" | "linux" | "macos"; text: string } | null>(null);

  const fetchAgentScript = async (platform: "windows" | "linux" | "macos"): Promise<string> => {
    const r = await fetch("/api/integrations/wazuh/agent-script", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform }),
    });
    if (!r.ok) {
      const err = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new Error(err?.error ?? `HTTP ${r.status}`);
    }
    return r.text();
  };

  // Mostra lo script inline (per install manuale copia/incolla).
  const handleShowAgentScript = async (platform: "windows" | "linux" | "macos") => {
    setScriptBusy(platform);
    setScriptView(null);
    try {
      setScriptView({ platform, text: await fetchAgentScript(platform) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Errore generazione script");
    } finally {
      setScriptBusy(null);
    }
  };

  const copyScriptView = () => {
    if (!scriptView) return;
    void navigator.clipboard.writeText(scriptView.text).then(
      () => toast.success("Script copiato"),
      () => toast.error("Copia non riuscita"),
    );
  };

  const handleDownloadAgentScript = async (platform: "windows" | "linux" | "macos") => {
    setScriptBusy(platform);
    try {
      const text = await fetchAgentScript(platform);
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `install-wazuh-agent-${platform}.${platform === "windows" ? "ps1" : "sh"}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Script scaricato");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Errore download script");
    } finally {
      setScriptBusy(null);
    }
  };
  const [setupTab, setSetupTab] = useState<"playbook" | "script">("playbook");
  const [editMode, setEditMode] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        fetch("/api/integrations/wazuh/config"),
        fetch("/api/integrations/wazuh/sync"),
      ]);
      if (cRes.ok) {
        const data = (await cRes.json()) as WazuhConfig;
        setCfg(data);
        if (data.url) {
          setForm((f) => ({
            ...f,
            url: data.url,
            username: data.username,
            verifyTls: data.verifyTls,
            indexerUrl: data.indexerUrl || f.indexerUrl,
            indexerUsername: data.indexerUsername,
            indexerVerifyTls: data.indexerVerifyTls,
          }));
        }
        // Il token è write-only: non viene mai ripopolato in lettura.
        setStoreForm({
          immutableStoreUrl: data.immutableStoreUrl ?? "",
          immutableStoreToken: "",
          immutableStoreCertPin: data.immutableStoreCertPin ?? "",
        });
      }
      if (sRes.ok) setStatus((await sRes.json()) as WazuhStatus);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const loadSetupContent = async () => {
    if (setupContent) return;
    try {
      const r = await fetch("/api/integrations/wazuh/setup-script");
      if (r.ok) setSetupContent((await r.json()) as { script: string; playbook: string });
    } catch {
      // ignore
    }
  };

  const handleToggleSetup = async () => {
    if (!showSetup) await loadSetupContent();
    setShowSetup((v) => !v);
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiato negli appunti`);
    } catch {
      toast.error("Copia fallita — usa selezione manuale");
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      // Omette password vuote: il backend usa quelle in DB come fallback.
      const { password, indexerPassword, ...rest } = form;
      const payload: Record<string, unknown> = { ...rest };
      if (password) payload.password = password;
      if (indexerPassword) payload.indexerPassword = indexerPassword;
      const r = await fetch("/api/integrations/wazuh/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await r.json()) as TestResult & { error?: string };
      setTestResult(d);
      if (d.ok) {
        const mgr = d.manager;
        const idx = d.indexer;
        toast.success(
          `Manager ${mgr?.apiVersion ?? "?"} OK (${mgr?.totalAgents ?? 0} agent)` +
          (idx?.ok ? ` · Indexer ${idx.clusterName} ${idx.status} (${idx.totalCveDocs} CVE)` : idx ? ` · Indexer KO: ${idx.error}` : ""),
        );
      } else {
        toast.error(d.error ?? d.manager?.error ?? "Test fallito");
      }
    } catch (e) {
      toast.error(`Errore rete: ${(e as Error).message}`);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Omette password vuote: il backend lascia invariate quelle gia salvate.
      const { password, indexerPassword, ...rest } = form;
      const payload: Record<string, unknown> = { ...rest, enabled: true };
      if (password) payload.password = password;
      if (indexerPassword) payload.indexerPassword = indexerPassword;
      const r = await fetch("/api/integrations/wazuh/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const d = (await r.json()) as { error?: string };
        toast.error(d.error ?? "Salvataggio fallito");
        return;
      }
      toast.success("Configurazione Wazuh salvata");
      setForm((f) => ({ ...f, password: "", indexerPassword: "" }));
      setTestResult(null);
      setEditMode(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const r = await fetch("/api/integrations/wazuh/sync", { method: "POST" });
      const d = (await r.json()) as WazuhSyncResult & { error?: string };
      if (r.ok && !d.error) {
        const errMsg = d.errors?.length ? ` — ${d.errors.length} errori` : "";
        const enrichMsg = d.hostsEnriched ? `, ${d.hostsEnriched} host arricchiti` : "";
        const portsMsg = d.portRows ? `, ${d.portRows} porte` : "";
        const hotfixMsg = d.hotfixRows ? `, ${d.hotfixRows} hotfix` : "";
        const netMsg = d.netaddrRows ? `, ${d.netaddrRows} IP` : "";
        const testo = `Sync OK: ${d.matchedHosts}/${d.totalAgents} matchati, ${d.softwareRows} sw, ${d.vulnRows} cve${portsMsg}${hotfixMsg}${netMsg}${enrichMsg}${errMsg}`;
        // Gli errori si nominano (10/12/2026): prima la pagina diceva solo «4 errori».
        if (d.errors?.length) toast.warning(testo, {
          description: (
            <ul className="list-disc pl-4">
              {d.errors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}
              {d.errors.length > 6 && <li>… e altri {d.errors.length - 6}</li>}
            </ul>
          ),
          duration: 30_000,
        });
        else toast.success(testo);
      } else {
        toast.error(d.error ?? "Sync fallito");
      }
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Disabilitare l'integrazione Wazuh? I dati già sincronizzati restano nel DB tenant.")) return;
    const r = await fetch("/api/integrations/wazuh/config", { method: "DELETE" });
    if (r.ok) {
      toast.success("Integrazione Wazuh disabilitata");
      await load();
    } else {
      toast.error("Operazione fallita");
    }
  };

  const handleSaveStore = async () => {
    setStoreSaving(true);
    try {
      // Il token è write-only: omesso se vuoto, il backend lascia invariato
      // quello già salvato (stesso pattern di password/indexerPassword).
      const payload: Record<string, unknown> = {
        immutableStoreUrl: storeForm.immutableStoreUrl,
        immutableStoreCertPin: storeForm.immutableStoreCertPin || null,
      };
      if (storeForm.immutableStoreToken) payload.immutableStoreToken = storeForm.immutableStoreToken;
      const r = await fetch("/api/integrations/wazuh/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const d = (await r.json()) as { error?: string };
        toast.error(d.error ?? "Salvataggio fallito");
        return;
      }
      toast.success("Endpoint di stato repliche salvato");
      setReplicationResult(null);
      await load();
    } catch (e) {
      toast.error(`Errore rete: ${(e as Error).message}`);
    } finally {
      setStoreSaving(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setReplicationResult(null);
    try {
      const r = await fetch("/api/integrations/wazuh/health", { method: "POST" });
      const d = (await r.json()) as {
        blocks?: Array<{ key: string; verdict: "ok" | "degraded" | "fail"; headline: string; detail?: string[]; configured: boolean }>;
        error?: string;
      };
      if (!r.ok) {
        toast.error(d.error ?? "Verifica fallita");
        return;
      }
      const block = d.blocks?.find((b) => b.key === "replication") ?? null;
      if (!block) {
        toast.error("Blocco repliche assente nella risposta");
        return;
      }
      setReplicationResult(block);
      const verdictLabel = block.verdict === "ok" ? "OK" : block.verdict === "degraded" ? "degradato" : "non riuscito";
      if (block.verdict === "ok") {
        toast.success(`Repliche: ${verdictLabel} — ${block.headline}`);
      } else {
        toast.error(`Repliche: ${verdictLabel} — ${block.headline}`);
      }
    } catch (e) {
      toast.error(`Errore rete: ${(e as Error).message}`);
    } finally {
      setVerifying(false);
    }
  };

  if (loading) {
    return <div className="rounded-md border p-4 text-sm text-muted-foreground">Caricamento…</div>;
  }

  const configured = cfg?.enabled && cfg?.url && cfg?.username && cfg?.passwordSet;
  const indexerConfigured = cfg?.indexerUrl && cfg?.indexerUsername && cfg?.indexerPasswordSet;
  // Se esiste già una password salvata nel DB, il backend la usa come fallback
  // quando il body è vuoto (vedi /api/integrations/wazuh/test e /config).
  // → consente Test/Save senza ridigitare la password (editMode o post-disabilita).
  const hasSavedManagerPassword = cfg?.passwordSet ?? false;
  const canTest = Boolean(form.url) && Boolean(form.username) && (Boolean(form.password) || hasSavedManagerPassword);

  return (
    <div id="int-wazuh" data-integration-anchor="wazuh" className="rounded-md border bg-card p-4 space-y-3 scroll-mt-20">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <Shield className="h-4 w-4" /> Wazuh (SIEM/HIDS)
          </h3>
          <p className="text-sm text-muted-foreground">
            Importa agent, syscollector HW/OS, inventario software e CVE da Wazuh Manager + indexer OpenSearch.
          </p>
        </div>
        {configured && (
          <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Configurato
          </span>
        )}
      </div>

      {/* ──────────────── Stato corrente (se configurato e non in edit) ──────────────── */}
      {configured && !editMode ? (
        <div className="space-y-2 text-sm">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <div><span className="text-muted-foreground">Manager URL:</span> <code className="text-xs">{cfg!.url}</code></div>
            <div><span className="text-muted-foreground">Manager user:</span> <code className="text-xs">{cfg!.username}</code></div>
            <div><span className="text-muted-foreground">Indexer URL:</span> <code className="text-xs">{cfg!.indexerUrl || "—"}</code></div>
            <div><span className="text-muted-foreground">Indexer user:</span> <code className="text-xs">{cfg!.indexerUsername || "—"}</code></div>
            <div><span className="text-muted-foreground">Verifica TLS Manager API:</span> {cfg!.verifyTls ? "sì" : "no (self-signed)"}</div>
            <div><span className="text-muted-foreground">Verifica TLS indexer:</span> {cfg!.indexerVerifyTls ? "sì" : "no (self-signed)"}</div>
            <div><span className="text-muted-foreground">Ultimo sync:</span> {status?.lastSyncedAt ?? "—"}</div>
            <div><span className="text-muted-foreground">Agent visibili:</span> {status?.totalAgents ?? 0}</div>
            <div><span className="text-muted-foreground">Agent matchati a host:</span> {status?.matched ?? 0}</div>
          </div>

          {!indexerConfigured && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/20 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <div>
                <strong>CVE non disponibili:</strong> dal release Wazuh 4.8+ le vulnerability sono nell&apos;indexer OpenSearch (porta 9200). Configura URL + user OpenSearch sotto.
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-1 flex-wrap">
            {admin && (
            <Button size="sm" onClick={handleSync} disabled={syncing}>
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
              Sincronizza ora
            </Button>
            )}
            {cfg!.url && (
              <a
                href={perBrowser(cfg!.url.replace(/:55000(\/.*)?$/, ""))}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border px-3 py-1 text-sm hover:bg-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Apri Dashboard Wazuh
              </a>
            )}
            {admin && (
              <>
                <Button size="sm" variant="outline" onClick={() => setEditMode(true)}>
                  Modifica credenziali
                </Button>
                <Button size="sm" variant="destructive" onClick={handleDelete}>
                  <Trash2 className="h-3.5 w-3.5 mr-1" /> Disabilita
                </Button>
              </>
            )}
          </div>
        </div>
      ) : !admin ? (
        <p className="text-sm text-muted-foreground">Wazuh non è configurato. Lo collega un amministratore.</p>
      ) : (
        /* ──────────────── Form (nuova config o modifica) ──────────────── */
        <div className="space-y-3">
          <div className="grid gap-3">
            {/* Manager API */}
            <fieldset className="border rounded-md p-3 space-y-2">
              <legend className="text-xs font-semibold px-1 text-muted-foreground">Wazuh Manager (REST API · porta 55000)</legend>
              <label className="text-sm space-y-1 block">
                <span>URL</span>
                <input
                  className="w-full rounded border px-2 py-1 text-sm bg-background"
                  placeholder="https://da-wazuh.domarc.it:55000"
                  value={form.url}
                  onChange={(e) => { setForm({ ...form, url: e.target.value }); setTestResult(null); }}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm space-y-1 block">
                  <span>Username</span>
                  <input
                    className="w-full rounded border px-2 py-1 text-sm bg-background"
                    placeholder="da-ipam"
                    value={form.username}
                    onChange={(e) => { setForm({ ...form, username: e.target.value }); setTestResult(null); }}
                    autoComplete="off"
                  />
                </label>
                <label className="text-sm space-y-1 block">
                  <span>Password</span>
                  <input
                    className="w-full rounded border px-2 py-1 text-sm bg-background font-mono"
                    placeholder={hasSavedManagerPassword ? "•••• (salvata — lascia vuoto per non cambiarla)" : "••••••••"}
                    value={form.password}
                    onChange={(e) => { setForm({ ...form, password: e.target.value }); setTestResult(null); }}
                    type="password"
                    autoComplete="off"
                  />
                </label>
              </div>
            </fieldset>

            {/* OpenSearch Indexer */}
            <fieldset className="border rounded-md p-3 space-y-2">
              <legend className="text-xs font-semibold px-1 text-muted-foreground">Wazuh Indexer (OpenSearch · porta 9200 · CVE)</legend>
              <label className="text-sm space-y-1 block">
                <span>URL <span className="text-xs text-muted-foreground">(opzionale, solo se vuoi importare CVE)</span></span>
                <input
                  className="w-full rounded border px-2 py-1 text-sm bg-background"
                  placeholder="https://da-wazuh.domarc.it:9200"
                  value={form.indexerUrl}
                  onChange={(e) => { setForm({ ...form, indexerUrl: e.target.value }); setTestResult(null); }}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm space-y-1 block">
                  <span>Username</span>
                  <input
                    className="w-full rounded border px-2 py-1 text-sm bg-background"
                    placeholder="da-ipam-os"
                    value={form.indexerUsername}
                    onChange={(e) => { setForm({ ...form, indexerUsername: e.target.value }); setTestResult(null); }}
                    autoComplete="off"
                  />
                </label>
                <label className="text-sm space-y-1 block">
                  <span>Password</span>
                  <input
                    className="w-full rounded border px-2 py-1 text-sm bg-background font-mono"
                    placeholder={cfg?.indexerPasswordSet ? "•••• (salvata — lascia vuoto per non cambiarla)" : "••••••••"}
                    value={form.indexerPassword}
                    onChange={(e) => { setForm({ ...form, indexerPassword: e.target.value }); setTestResult(null); }}
                    type="password"
                    autoComplete="off"
                  />
                </label>
              </div>
            </fieldset>

            <label className="text-sm flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.verifyTls}
                onChange={(e) => { setForm({ ...form, verifyTls: e.target.checked }); setTestResult(null); }}
              />
              <span>Verifica il certificato TLS della Manager API (55000): attivalo se ha un certificato pubblico</span>
            </label>
            <label className="text-sm flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.indexerVerifyTls}
                onChange={(e) => { setForm({ ...form, indexerVerifyTls: e.target.checked }); setTestResult(null); }}
              />
              <span>Verifica il certificato TLS dell&apos;indexer (9200): di solito è della CA interna di Wazuh, lascialo disattivato</span>
            </label>
          </div>

          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={handleTest} disabled={testing || !canTest}>
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
              Test connessione
            </Button>
            <Button size="sm" onClick={handleSave} disabled={!testResult?.ok || saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
              Salva
            </Button>
            {editMode && (
              <Button size="sm" variant="ghost" onClick={() => { setEditMode(false); setTestResult(null); }}>
                Annulla
              </Button>
            )}
          </div>

          {/* Risultato del test */}
          {testResult && (
            <div className="space-y-1 text-xs">
              <div className={`rounded-md border px-3 py-2 ${testResult.manager?.ok ? "border-green-300 bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-300" : "border-red-300 bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-300"}`}>
                <strong>Manager API:</strong>{" "}
                {testResult.manager?.ok
                  ? `OK · ${testResult.manager.apiVersion} · ${testResult.manager.totalAgents} agent (${testResult.manager.activeAgents} attivi)`
                  : `KO · ${testResult.manager?.error ?? "errore sconosciuto"}`}
              </div>
              {testResult.indexer !== null && testResult.indexer !== undefined && (
                <div className={`rounded-md border px-3 py-2 ${testResult.indexer.ok ? "border-green-300 bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-300" : "border-red-300 bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-300"}`}>
                  <strong>Indexer (CVE):</strong>{" "}
                  {testResult.indexer.ok
                    ? `OK · ${testResult.indexer.clusterName} ${testResult.indexer.status} · ${testResult.indexer.totalCveDocs} doc CVE`
                    : `KO · ${testResult.indexer.error}`}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ──────────────── Endpoint di stato repliche (cruscotto salute) ──────────────── */}
      <div className="border-t pt-3 mt-1 space-y-2">
        <div className="text-sm font-medium flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5" /> Endpoint di stato repliche (cruscotto salute)
        </div>
        <p className="text-xs text-muted-foreground">
          Servizio separato dal Manager Wazuh: espone lo stato dell&apos;archivio immutabile e
          delle repliche. Il token è write-only — non viene mai ripopolato in lettura.
        </p>
        <fieldset disabled={!admin} className="border rounded-md p-3 space-y-2">
          <legend className="text-xs font-semibold px-1 text-muted-foreground">Endpoint di stato</legend>
          <label className="text-sm space-y-1 block">
            <span>URL</span>
            <input
              className="w-full rounded border px-2 py-1 text-sm bg-background"
              placeholder="https://192.168.4.19:9443"
              value={storeForm.immutableStoreUrl}
              onChange={(e) => { setStoreForm({ ...storeForm, immutableStoreUrl: e.target.value }); setReplicationResult(null); }}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm space-y-1 block">
              <span>Token</span>
              <input
                className="w-full rounded border px-2 py-1 text-sm bg-background font-mono"
                placeholder={cfg?.immutableStoreTokenSet ? "•••• (salvato — lascia vuoto per non cambiarlo)" : "••••••••"}
                value={storeForm.immutableStoreToken}
                onChange={(e) => { setStoreForm({ ...storeForm, immutableStoreToken: e.target.value }); setReplicationResult(null); }}
                type="password"
                autoComplete="off"
              />
            </label>
            <label className="text-sm space-y-1 block">
              <span>Impronta certificato <span className="text-xs text-muted-foreground">(opzionale)</span></span>
              <input
                className="w-full rounded border px-2 py-1 text-sm bg-background font-mono"
                placeholder="sha256/AAAA..."
                value={storeForm.immutableStoreCertPin}
                onChange={(e) => { setStoreForm({ ...storeForm, immutableStoreCertPin: e.target.value }); setReplicationResult(null); }}
                autoComplete="off"
              />
            </label>
          </div>
        </fieldset>

        {admin && (
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" onClick={handleSaveStore} disabled={storeSaving}>
            {storeSaving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
            Salva
          </Button>
          <Button size="sm" variant="outline" onClick={handleVerify} disabled={verifying}>
            {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
            Verifica
          </Button>
        </div>
        )}

        {replicationResult && (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              replicationResult.verdict === "ok"
                ? "border-green-300 bg-green-50 dark:bg-green-950/20 text-green-800 dark:text-green-300"
                : replicationResult.verdict === "degraded"
                  ? "border-amber-300 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300"
                  : "border-red-300 bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-300"
            }`}
          >
            <strong>Repliche:</strong>{" "}
            {replicationResult.verdict === "ok" ? "OK" : replicationResult.verdict === "degraded" ? "Degradato" : "Non riuscito"}
            {" · "}
            {replicationResult.headline}
          </div>
        )}
      </div>

      {/* ──────────── Script install AGENTE per sistema operativo ──────────── */}
      {configured && admin && (
        <div className="border-t pt-3 mt-1 space-y-2">
          <div className="text-sm font-medium flex items-center gap-1.5">
            <Download className="h-3.5 w-3.5" /> Script install agente (per sistema operativo)
          </div>
          <p className="text-xs text-muted-foreground">
            Scarica lo script che installa l&apos;agente Wazuh puntato a questo manager
            (auto-arruolo). Windows = <code>.ps1</code> (PowerShell admin); Linux/macOS =
            <code>.sh</code> (root). Aggiunge da sé la voce hosts del manager se serve.
          </p>
          <Tabs defaultValue="windows" onValueChange={() => setScriptView(null)}>
            <TabsList className="h-8">
              <TabsTrigger value="windows" className="text-xs">Windows</TabsTrigger>
              <TabsTrigger value="linux" className="text-xs">Linux</TabsTrigger>
              <TabsTrigger value="macos" className="text-xs">macOS</TabsTrigger>
            </TabsList>
            {(["windows", "linux", "macos"] as const).map((p) => (
              <TabsContent key={p} value={p} className="mt-3 flex gap-2">
                <Button size="sm" disabled={scriptBusy === p} onClick={() => void handleShowAgentScript(p)}>
                  {scriptBusy === p ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  ) : (
                    <BookOpen className="h-3.5 w-3.5 mr-1" />
                  )}
                  Mostra script
                </Button>
                <Button size="sm" variant="outline" disabled={scriptBusy === p} onClick={() => void handleDownloadAgentScript(p)}>
                  <Download className="h-3.5 w-3.5 mr-1" />
                  Scarica
                </Button>
              </TabsContent>
            ))}
          </Tabs>

          {scriptView && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Script {scriptView.platform === "macos" ? "macOS" : scriptView.platform === "windows" ? "Windows" : "Linux"}
                  {" "}— lancialo sul target ({scriptView.platform === "windows" ? "PowerShell come amministratore" : "root/sudo"})
                </span>
                <Button size="xs" variant="outline" onClick={copyScriptView}>
                  <Copy className="h-3.5 w-3.5 mr-1" /> Copia
                </Button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-md border bg-muted/40 p-2 text-xs font-mono whitespace-pre-wrap break-all">
                {scriptView.text}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* ──────────────── Sezione "Setup guidato" sempre visibile ──────────────── */}
      <div className="border-t pt-3 mt-1">
        <button onClick={handleToggleSetup} className="text-sm inline-flex items-center gap-1 hover:underline">
          {showSetup ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <BookOpen className="h-3.5 w-3.5" />
          Setup guidato — come creare gli utenti su Wazuh
        </button>

        {showSetup && (
          <div className="mt-2 space-y-2">
            <div className="flex gap-1">
              <button
                onClick={() => setSetupTab("playbook")}
                className={`px-3 py-1 text-xs rounded-t-md border-b-2 ${setupTab === "playbook" ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}
              >
                Playbook
              </button>
              <button
                onClick={() => setSetupTab("script")}
                className={`px-3 py-1 text-xs rounded-t-md border-b-2 ${setupTab === "script" ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}
              >
                Script bash
              </button>
            </div>

            <div className="rounded-md border bg-muted/30 p-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-muted-foreground">
                  {setupTab === "playbook"
                    ? "Guida completa con prerequisiti, opzioni, esempi e troubleshooting."
                    : "Script idempotente: crea utente Manager API + utente OpenSearch read-only. Lancialo SUL server Wazuh."}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(
                    (setupTab === "playbook" ? setupContent?.playbook : setupContent?.script) ?? "",
                    setupTab === "playbook" ? "Playbook" : "Script",
                  )}
                  disabled={!setupContent}
                >
                  <Copy className="h-3 w-3 mr-1" /> Copia
                </Button>
              </div>
              <pre className="text-[10px] leading-relaxed font-mono bg-background border rounded p-2 max-h-80 overflow-auto whitespace-pre-wrap">
                {setupContent
                  ? (setupTab === "playbook" ? setupContent.playbook : setupContent.script)
                  : "Caricamento…"}
              </pre>
            </div>

            <p className="text-xs text-muted-foreground">
              <strong>Quick start:</strong> SSH su <code>da-wazuh.domarc.it</code>, copia lo script in
              <code> /tmp/setup-wazuh.sh</code>, lancia con i flag <code>--endpoint</code>,
              <code>--admin-api-pass</code>, <code>--admin-os-pass</code>. Annota le credenziali
              stampate a fine esecuzione e incollale nei campi qui sopra.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
