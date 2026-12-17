"use client";

/**
 * «Macchine» (tavola `docs/superpowers/plans/2026-12-16-macchine-tavola.html`, oggetti 2-13 senza i container Docker, che
 * sono la seconda tappa). Riccardo è daltonico: acceso, spento e «da guardare» si distinguono per segno, parola e bordo.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/link";
import { EsportaElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { LoadError } from "@/components/shared/load-error";
import { Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, conta, RiquadroTestata, SEGNO_ATTENZIONE } from "@/components/shared/riquadro-testata";
import { useEAdmin } from "@/hooks/use-e-admin";
import type { HypervisorNoto, Macchina, Nodo, Pagina } from "@/lib/macchine/componi";
import { NOME_PIATTAFORMA } from "@/lib/macchine/modello";
import { cn } from "@/lib/utils";
import { DettaglioMacchina } from "./dettaglio-macchina";
import { MOTIVI, schedaDi } from "./parole";

type Filtro = "accese" | "tutte" | "guardare";
type Raggruppa = "hypervisor" | "vlan" | "funzione";

const COLONNE: ColonnaEsporta<Macchina>[] = [
  { titolo: "Macchina", valore: (m) => m.nome },
  { titolo: "Tipo", valore: (m) => (m.tipo === "lxc" ? "container LXC" : "VM") },
  { titolo: "Stato", valore: (m) => (m.accesa ? "accesa" : "spenta") },
  { titolo: "Hypervisor", valore: (m) => m.nodo },
  { titolo: "Indirizzo", valore: (m) => m.indirizzo, mono: true },
  { titolo: "VLAN", valore: (m) => m.vlan.join(", ") },
  { titolo: "CPU", valore: (m) => m.cpu, allinea: "dx" },
  { titolo: "RAM (GB)", valore: (m) => m.ramGb, allinea: "dx" },
  { titolo: "Cosa fa", valore: (m) => m.funzioni.map((f) => f.etichetta).join(", ") },
  { titolo: "Da guardare", valore: (m) => (m.motivo ? MOTIVI[m.motivo].nome : "") },
];
const COLONNE_CSV: ColonnaEsporta<Macchina>[] = [
  ...COLONNE,
  { titolo: "Numero VM", valore: (m) => m.numero },
  { titolo: "Indirizzo dedotto da IPAM", valore: (m) => (m.dedotto ? "sì" : "no") },
  { titolo: "Altri indirizzi", valore: (m) => m.ips.filter((ip) => ip !== m.indirizzo).join(" ") },
  { titolo: "Schede di rete", valore: (m) => m.macs.join(" ") },
  { titolo: "Ponte o gruppo di porte", valore: (m) => m.ponti.join(", ") },
  { titolo: "Dischi", valore: (m) => m.dischi.map((d) => `${d.gb} GB${d.dove ? ` su ${d.dove}` : ""}`).join(", ") },
  { titolo: "Sistema", valore: (m) => m.sistema },
  { titolo: "Servizi NIS2", valore: (m) => m.servizi.map((s) => s.nome).join(", ") },
];

function trova(m: Macchina, q: string): boolean {
  const vlan = q.replace(/^v(lan)?\s*/, "");
  return [m.nome, m.nomeInterno ?? "", m.indirizzo ?? "", ...m.ips].some((x) => x.toLowerCase().includes(q)) || (vlan !== "" && m.vlan.includes(vlan));
}

function RiquadroMacchina({ m, scelta, conNodo, admin, onScegli }: { m: Macchina; scelta: boolean; conNodo: boolean; admin: boolean; onScegli: (m: Macchina) => void }) {
  const motivo = m.motivo ? MOTIVI[m.motivo] : null;
  return (
    <button
      type="button" onClick={() => onScegli(m)} aria-pressed={scelta}
      className={cn(
        "flex min-w-0 flex-col justify-start rounded-lg border bg-card px-2 py-1.5 text-left hover:bg-muted/40",
        motivo && "col-span-full border-2 border-dashed border-[#0D2537] bg-[#FFF6C2] text-[#0D2537] hover:bg-[#FFF0A0]",
        !m.accesa && "bg-muted/60 text-muted-foreground",
        scelta && "outline-3 -outline-offset-2 outline-[#006C96]",
      )}
    >
      <span className="flex items-center gap-1 text-sm font-bold">
        <span aria-hidden>{m.accesa ? "▶" : "■"}</span><span className="sr-only">{m.accesa ? "accesa:" : "spenta:"}</span>
        <span className="truncate" title={m.nome}>{m.nome}</span>
        {m.tipo === "lxc" && <span className="rounded border border-current px-1 text-[12px] font-semibold">LXC</span>}
      </span>
      <span className={cn("block truncate text-[13px]", m.indirizzo && "font-mono", !motivo && "text-muted-foreground")}>
        {m.indirizzo ?? "indirizzo non noto"}{m.dedotto && <span title="Indirizzo preso dall'apparato di IPAM abbinato"> ≈</span>}
      </span>
      {conNodo && <span className="block truncate text-[13px] text-muted-foreground">su {m.nodo}</span>}
      {m.funzioni.length > 0 && (
        <span className="mt-0.5 flex flex-wrap gap-1">
          {m.funzioni.map((f) => <span key={f.slug} className="rounded-md border bg-muted/50 px-1.5 text-[13px]">{f.etichetta}</span>)}
        </span>
      )}
      {motivo && <span className="block text-[13px]"><b><span aria-hidden>▲ </span>{motivo.nome}</b>: {motivo.perche}{admin && m.motivo === "da-abbinare" && <span className="font-semibold text-[#00557a] underline underline-offset-2"> Abbina ▸</span>}</span>}
    </button>
  );
}

/** Le macchine di un riquadro: le accese in griglia, le spente raccolte in un conteggio. */
function Elenco({ macchine, spenteAperte, scelta, conNodo, colonne, onScegli }: {
  macchine: Macchina[]; spenteAperte: boolean; scelta: string | null; conNodo: boolean; colonne: string; onScegli: (m: Macchina) => void;
}) {
  const admin = useEAdmin();
  const [aperte, setAperte] = useState(false);
  const accese = macchine.filter((m) => m.accesa);
  const spente = macchine.filter((m) => !m.accesa);
  const mostra = spenteAperte || aperte;
  const box = (m: Macchina) => <RiquadroMacchina key={m.chiave} m={m} scelta={scelta === m.chiave} conNodo={conNodo} admin={admin} onScegli={onScegli} />;
  return (
    <>
      <div className={cn("grid gap-1.5", colonne)}>{accese.map(box)}</div>
      {spente.length > 0 && (
        <div className="mt-1.5">
          {!spenteAperte && (
            <button type="button" onClick={() => setAperte((v) => !v)} aria-expanded={aperte} className="flex w-full items-center justify-between rounded-lg border bg-muted/60 px-2.5 py-1 text-[13px] hover:bg-muted">
              <b><span aria-hidden>■ </span>{conta(spente.length, "spenta", "spente")}</b><span>{aperte ? "chiudi ▴" : "apri ▾"}</span>
            </button>
          )}
          {mostra && <div className={cn("mt-1.5 grid gap-1.5", colonne)}>{spente.map(box)}</div>}
        </div>
      )}
    </>
  );
}

function Uso({ nome, pct }: { nome: string; pct: number }) {
  return (
    <div className="text-[13px]">{nome} {pct}%
      <div className="mt-0.5 h-[7px] rounded border border-foreground bg-card"><div className="h-full rounded-sm bg-foreground" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
    </div>
  );
}

function RiquadroNodo({ n, tutte, children, chiuso, onChiudi }: { n: Nodo; tutte: Macchina[]; children: React.ReactNode; chiuso: boolean; onChiudi: () => void }) {
  const accese = tutte.filter((m) => m.accesa).length;
  const manca = [n.cpuPct === null && "CPU", n.ramPct === null && "RAM"].filter(Boolean);
  const href = n.hostId === null ? null : schedaDi(n.hostId);
  return (
    <section className="min-w-0 self-start rounded-lg border border-t-[5px] border-t-[#0D2537] bg-card px-2.5 py-2 dark:border-t-[#E6EEF4]">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onChiudi} aria-expanded={!chiuso} className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-base font-bold">
          <span aria-hidden className="text-sm">{chiuso ? "▸" : "▾"}</span><span className="truncate" title={n.nome}>{n.nome}</span>
        </button>
        {href && <Link href={href} className={cn(COLLEGAMENTO_TESTATA, "text-[13px] whitespace-nowrap")}>scheda ›</Link>}
      </div>
      <p className="mb-1.5 text-[13px] text-muted-foreground">
        {[n.piattaforma !== "proxmox" && `${NOME_PIATTAFORMA[n.piattaforma]}${n.versione ? ` ${n.versione}` : ""}`, conta(tutte.length, "macchina", "macchine"), conta(accese, "accesa", "accese"),
          n.core !== null && `${n.core} core`, n.ramGb !== null && `${Math.round(n.ramGb)} GB`].filter(Boolean).join(" · ")}
      </p>
      {!chiuso && (
        <>
          <div className="mb-2 grid grid-cols-2 gap-2.5">
            {n.cpuPct !== null && <Uso nome="CPU" pct={n.cpuPct} />}
            {n.ramPct !== null && <Uso nome="RAM" pct={n.ramPct} />}
            {manca.length > 0 && <p className="text-[13px] text-muted-foreground">{manca.join(" e ")} in uso: non {manca.length > 1 ? "lette" : "letta"} da qui</p>}
          </div>
          {children}
          {n.piattaforma === "hyperv" && <p className="mt-1.5 text-[13px] text-muted-foreground">≈ Hyper-V dà solo il nome: l&apos;indirizzo viene dall&apos;abbinamento con IPAM.</p>}
        </>
      )}
    </section>
  );
}

function NonLetto({ h, admin, onLetta }: { h: HypervisorNoto; admin: boolean; onLetta: () => void }) {
  // «Leggi adesso» qui (17/12/2026, Riccardo: «non c'è nella pagina hypervisor la possibilità di fare la lettura»):
  // lo stesso «Aggiorna» della scheda, senza aprirla. L'esito arriva nella pagina quando la lettura finisce.
  const [stato, setStato] = useState<"fermo" | "in-corso" | "avviata" | "fatta">("fermo");
  const [fase, setFase] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const leggi = async () => {
    setStato("in-corso"); setErrore(null);
    const r = await fetch(`/api/devices/${h.deviceId}/query`, { method: "POST" }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setStato("fermo"); setErrore(d.error ?? "La lettura non è partita"); return; }
    setStato("avviata");
    // Si segue la lettura fino alla fine (17/12/2026: il pulsante diceva «in corso» per sempre, anche a lettura fallita
    // o interrotta da un riavvio di IPAM). Un avanzamento sparito = IPAM riavviato: si dice, non si aspetta.
    const id = (d as { id?: string }).id;
    for (let i = 0; i < 120 && id; i++) {
      await new Promise((ok) => setTimeout(ok, 3000));
      const pr = await fetch(`/api/scans/progress/${id}`, { cache: "no-store" }).catch(() => null);
      if (pr && pr.status === 404) { setStato("fermo"); setErrore("Lettura interrotta: IPAM si è riavviato. Rilanciala."); return; }
      if (!pr || !pr.ok) continue;
      const p = (await pr.json().catch(() => ({}))) as { status?: string; phase?: string };
      if (p.phase) setFase(p.phase);
      if (p.status === "completed") { setStato("fatta"); onLetta(); return; }
      if (p.status === "failed") { setStato("fermo"); setErrore(p.phase || "Lettura non riuscita"); return; }
    }
    setStato("fermo"); setErrore("Nessun esito dopo 6 minuti: guarda lo storico della scheda.");
  };
  const href = h.hostId !== null ? schedaDi(h.hostId, h.deviceId !== null ? "gestione" : undefined) : `/devices/${h.deviceId}`;
  const [perche, azione] = h.guasto ? [h.guasto, "Apri la scheda ▸"]
    : h.deviceId === null ? ["non è ancora un apparato gestito", "Apri la scheda ▸"]
    : h.senzaCredenziale ? ["manca una credenziale", "Aggiungi credenziale ▸"]
    : ["la credenziale c'è, ma nessuna lettura ha portato le macchine", "Apri la scheda ▸"];
  const puoLeggere = admin && h.deviceId !== null && !h.senzaCredenziale;
  return (
    <section className="min-w-0 self-start rounded-lg border border-t-[5px] border-dashed border-foreground/60 bg-card px-2.5 py-2">
      <p className="truncate text-base font-bold"><span aria-hidden>▲ </span>{h.nome}</p>
      <p className="text-[13px]">Riconosciuto come hypervisor, ma <b>le macchine non sono lette</b>: {perche}. <Link href={href} className={COLLEGAMENTO_TESTATA}>{azione}</Link></p>
      {puoLeggere && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button type="button" disabled={stato !== "fermo"} onClick={() => void leggi()} className={scelta(true)}>{stato === "in-corso" ? "Avvio…" : stato === "avviata" ? "Lettura in corso…" : stato === "fatta" ? "Letta" : "Leggi adesso"}</button>
          {stato === "avviata" && <span className="text-[13px]">{fase ?? "In lettura"}… (di solito meno di un minuto)</span>}
          {stato === "fatta" && <span className="text-[13px]"><span aria-hidden>✓ </span>Letta{fase ? `: ${fase}` : ""}. Le macchine sono nella pagina.</span>}
          {errore && <span className="text-[13px] font-semibold"><span aria-hidden>✕ </span>{errore}</span>}
        </div>
      )}
    </section>
  );
}

const scelta = (attiva: boolean) => cn("h-8 rounded-md border px-3 text-sm font-semibold whitespace-nowrap", attiva ? "border-[#0D2537] bg-[#0D2537] text-white dark:border-[#E6EEF4] dark:bg-[#E6EEF4] dark:text-[#0D2537]" : "bg-card hover:bg-muted");

export function PaginaMacchine() {
  const admin = useEAdmin();
  const [dati, setDati] = useState<Pagina | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("accese");
  const [per, setPer] = useState<Raggruppa>("hypervisor");
  const [cerca, setCerca] = useState("");
  const [chiusi, setChiusi] = useState<ReadonlySet<string>>(() => new Set());
  const [sceltaId, setSceltaId] = useState<string | null>(null);

  const carica = useCallback(() => fetch("/api/macchine", { cache: "no-store" })
    .then(async (r) => {
      const j = (await r.json().catch(() => null)) as (Pagina & { error?: string }) | null;
      if (!r.ok || !j) throw new Error(j?.error ?? `il server ha risposto ${r.status}`);
      setDati(j);
      setErrore(null);
    })
    .catch((e: unknown) => setErrore(e instanceof Error ? e.message : "errore sconosciuto")), []);
  useEffect(() => { void carica(); }, [carica]);

  const q = cerca.trim().toLowerCase();
  const visibili = useMemo(() => (dati?.macchine ?? []).filter((m) => (filtro !== "guardare" || m.motivo !== null) && (q === "" || trova(m, q))), [dati, filtro, q]);
  const gruppiPerValore = useMemo(() => {
    if (per === "hypervisor") return [];
    const out = new Map<string, Macchina[]>();
    for (const m of visibili) {
      const valori = per === "vlan" ? m.vlan.map((v) => `VLAN ${v}`) : m.funzioni.map((f) => f.etichetta);
      for (const v of valori.length > 0 ? valori : [per === "vlan" ? "VLAN non nota" : "Funzione non nota"]) out.set(v, [...(out.get(v) ?? []), m]);
    }
    return [...out].sort(([a], [b]) => Number(a.endsWith("non nota")) - Number(b.endsWith("non nota")) || a.localeCompare(b, "it", { numeric: true }));
  }, [visibili, per]);

  if (errore && !dati) return <LoadError what="le macchine" message={errore} onRetry={() => void carica()} />;
  if (!dati) return <p className="text-sm text-muted-foreground" role="status">Carico le macchine…</p>;

  const nodi = dati.gruppi.flatMap((g) => g.nodi);
  const accese = dati.macchine.filter((m) => m.accesa).length;
  const daGuardare = dati.macchine.filter((m) => m.motivo !== null).length;
  const { nonLetti } = dati;
  if (nodi.length === 0 && nonLetti.length === 0) {
    return <Vuoto titolo="Nessun hypervisor riconosciuto" testo="Quando IPAM riconosce un Proxmox, un VMware ESXi o un Windows con Hyper-V e ne legge le macchine, compaiono qui." />;
  }
  const senzaCredenziale = nonLetti.filter((h) => h.deviceId !== null && h.senzaCredenziale).length;
  const corrente = dati.macchine.find((m) => m.chiave === sceltaId) ?? null;
  const tuttiId = per === "hypervisor" ? nodi.map((n) => n.id) : gruppiPerValore.map(([v]) => v);
  const tuttoChiuso = tuttiId.length > 0 && tuttiId.every((id) => chiusi.has(id));
  const alterna = (id: string) => setChiusi((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const spenteAperte = filtro === "tutte" || q !== "";
  const scegli = (m: Macchina) => setSceltaId((c) => (c === m.chiave ? null : m.chiave));
  const ristretto = filtro === "guardare" || q !== "";

  const riquadro = (n: Nodo) => {
    const sue = visibili.filter((m) => m.nodoId === n.id);
    if (ristretto && sue.length === 0) return null;
    return (
      <RiquadroNodo key={n.id} n={n} tutte={dati.macchine.filter((m) => m.nodoId === n.id)} chiuso={chiusi.has(n.id)} onChiudi={() => alterna(n.id)}>
        <Elenco macchine={sue} spenteAperte={spenteAperte} scelta={sceltaId} conNodo={false} colonne="grid-cols-2" onScegli={scegli} />
      </RiquadroNodo>
    );
  };
  const cluster = dati.gruppi.filter((g) => g.nodi.length > 1);
  const singoli = dati.gruppi.filter((g) => g.nodi.length === 1);
  const griglia = "grid gap-2.5 lg:grid-cols-2 2xl:grid-cols-3";

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        <RiquadroTestata titolo="Macchine" grande={`${accese} accese di ${dati.macchine.length}`}>
          <span className="text-muted-foreground">macchine virtuali e container LXC</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Hypervisor" grande={`${nodi.length} letti di ${nodi.length + nonLetti.length}`}>
          {nonLetti.length === 0 ? <span className="text-muted-foreground">✓ letti tutti</span> : (
            <><span className={SEGNO_ATTENZIONE}>▲ {senzaCredenziale > 0 ? `${senzaCredenziale} senza credenziale` : conta(nonLetti.length, "non letto", "non letti")}</span>{" "}
              <a href="#non-letti" onClick={() => { setPer("hypervisor"); setFiltro("accese"); setCerca(""); }} className={COLLEGAMENTO_TESTATA}>{nonLetti.length === 1 ? "Quale" : "Quali"} ▸</a></>
          )}
        </RiquadroTestata>
        <RiquadroTestata titolo="Da guardare" grande={conta(daGuardare, "macchina", "macchine")}>
          {daGuardare === 0 ? <span className="text-muted-foreground">✓ niente da sistemare</span> : (
            <><span className="text-muted-foreground">senza agente, rete isolata, da abbinare </span>
              <button type="button" onClick={() => { setFiltro("guardare"); setCerca(""); }} className={COLLEGAMENTO_TESTATA}>{daGuardare === 1 ? "Quale" : "Quali"} ▸</button></>
          )}
        </RiquadroTestata>
      </div>
      {errore && <p role="alert" className="text-sm font-semibold">▲ Aggiornamento non riuscito: {errore}</p>}

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca nome, IP o VLAN…" aria-label="Cerca nome, IP o VLAN" className="h-8 w-72 rounded-md border bg-background px-3 text-sm" />
          <button type="button" aria-pressed={filtro === "accese"} onClick={() => setFiltro("accese")} className={scelta(filtro === "accese")}>{filtro === "accese" && <span aria-hidden>● </span>}Accese {accese}</button>
          <button type="button" aria-pressed={filtro === "tutte"} onClick={() => setFiltro("tutte")} className={scelta(filtro === "tutte")}>{filtro === "tutte" && <span aria-hidden>● </span>}Tutte {dati.macchine.length}</button>
          <button type="button" aria-pressed={filtro === "guardare"} onClick={() => setFiltro("guardare")} className={scelta(filtro === "guardare")}>{filtro === "guardare" && <span aria-hidden>● </span>}▲ Da guardare {daGuardare}</button>
          <span className="flex-1" />
          <label className="flex items-center gap-1.5 text-sm">Raggruppa:
            <select value={per} onChange={(e) => setPer(e.target.value as Raggruppa)} className="h-8 rounded-md border bg-background px-2 text-sm font-semibold">
              <option value="hypervisor">hypervisor</option><option value="vlan">VLAN</option><option value="funzione">funzione</option>
            </select>
          </label>
          {/* 17/12/2026 (Riccardo: «l'aggiunta dovrebbe essere nella pagina hypervisor»): apre il modulo della lista degli hypervisor. */}
          {admin && <Link href="/macchine/aggiungi" className={scelta(false)}>+ Aggiungi hypervisor</Link>}
          <button type="button" onClick={() => setChiusi(tuttoChiuso ? new Set() : new Set(tuttiId))} className={scelta(false)}>{tuttoChiuso ? "Apri tutto" : "Chiudi tutto"}</button>
          <EsportaElenco titolo="Macchine virtuali" nomeFile="macchine" colonne={COLONNE} colonneCsv={COLONNE_CSV} righe={filtro === "accese" && q === "" ? visibili.filter((m) => m.accesa) : visibili}
            filtri={[filtro === "accese" && q === "" ? "Accese" : filtro === "guardare" ? "Da guardare" : null, q !== "" && `Ricerca: ${cerca.trim()}`]} />
        </div>

        <div className={cn("grid", corrente && "lg:grid-cols-[minmax(0,1fr)_19rem]")}>
          <div className="min-w-0 space-y-3 bg-muted/30 p-3">
            {ristretto && visibili.length === 0 && <Vuoto titolo="Nessuna macchina con questi criteri" testo="Cambia la ricerca o torna ad «Accese»." />}
            {per !== "hypervisor" && gruppiPerValore.map(([v, sue]) => (
              <section key={v} className="rounded-lg border border-t-[5px] border-t-[#0D2537] bg-card px-2.5 py-2 dark:border-t-[#E6EEF4]">
                <button type="button" onClick={() => alterna(v)} aria-expanded={!chiusi.has(v)} className="mb-1.5 flex w-full items-center gap-1.5 text-left text-base font-bold">
                  <span aria-hidden className="text-sm">{chiusi.has(v) ? "▸" : "▾"}</span>{v}<span className="text-[13px] font-normal text-muted-foreground">{conta(sue.length, "macchina", "macchine")}, {conta(sue.filter((m) => m.accesa).length, "accesa", "accese")}</span>
                </button>
                {!chiusi.has(v) && <Elenco macchine={sue} spenteAperte={spenteAperte} scelta={sceltaId} conNodo colonne="grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5" onScegli={scegli} />}
              </section>
            ))}
            {per === "hypervisor" && cluster.map((g) => {
              const dentro = g.nodi.map(riquadro).filter((x) => x !== null);
              if (dentro.length === 0) return null;
              const sue = dati.macchine.filter((m) => g.nodi.some((n) => n.id === m.nodoId));
              return (
                <section key={g.id} className="rounded-xl border-2 border-[#0D2537] bg-[#dfe9ef] p-2.5 dark:border-[#E6EEF4] dark:bg-muted/60">
                  <p className="mb-2 text-[15px]"><b>Cluster</b> <span className="text-muted-foreground">{NOME_PIATTAFORMA[g.piattaforma]} · {g.nodi.length} nodi · {conta(sue.length, "macchina", "macchine")}, {conta(sue.filter((m) => m.accesa).length, "accesa", "accese")}</span></p>
                  <div className={cn("grid gap-2.5 lg:grid-cols-2", g.nodi.length > 2 && "2xl:grid-cols-3")}>{dentro}</div>
                </section>
              );
            })}
            {per === "hypervisor" && (
              <div className={griglia}>
                {singoli.flatMap((g) => g.nodi.map(riquadro))}
                {!ristretto && nonLetti.length > 0 && <div id="non-letti" className="min-w-0 scroll-mt-20 space-y-2.5 self-start">{nonLetti.map((h) => <NonLetto key={`${h.deviceId}|${h.hostId}`} h={h} admin={admin} onLetta={() => void carica()} />)}</div>}
              </div>
            )}
          </div>
          {corrente && <DettaglioMacchina key={corrente.chiave} m={corrente} pagina={dati} admin={admin} onChiudi={() => setSceltaId(null)} onCambiata={carica} />}
        </div>
      </div>
    </div>
  );
}
