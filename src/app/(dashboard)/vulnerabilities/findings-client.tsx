"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { EsetDaAbbinare } from "./eset-da-abbinare";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import {
  BadgeGravita,
  BarraGravita,
  DatoDettaglio,
  LegendaGravita,
  Pannello,
  TempoRelativo,
  Vuoto,
} from "@/components/shared/console";
import { Checkbox } from "@/components/ui/checkbox";
import { BadgeTriage, EditorTriage, TRIAGE_UI } from "@/components/shared/triage-riga";
import { useEAdmin } from "@/hooks/use-e-admin";
import { toast } from "sonner";
import { fetchJson } from "@/lib/fetch-json";
import { FONTI_RILIEVO_UI, MOTORI_RILIEVO, MOTORI_RILIEVO_UI, type ElencoRilievi, type MotoreRilievo, type RilievoUnito } from "@/lib/rilievi/tipi";
import { eNomeDiTest, nomeSoftware, versioneSoftware, type GruppoRilievi, type IndicatoriRilievi, type Raggruppamento } from "@/lib/rilievi/gruppi";
import { STATI_TRIAGE, type StatoTriage } from "@/lib/triage/db";
import { SEVERITIES, type Severity } from "@/lib/severity-style";
import { EpssCell } from "@/components/shared/vuln-badges";
import { SortableTableHead, type SortDirection } from "@/components/shared/sortable-table-head";
import { CvePotenziali } from "./cve-potenziali";
import { TabellaCompleta } from "./tabella-completa";
import { StatoFeedExploit } from "./stato-feed-exploit";
import { cn } from "@/lib/utils";
import { EsportaElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { BarraFiltri, PannelloFiltri, type FiltroAcceso } from "@/components/shared/barra-filtri";
import { FILA_SCHEDE, SCHEDA_ACCESA, SCHEDA_BASE, SCHEDA_SPENTA } from "@/components/shared/forma-scheda";

/** Il segno neutro (●): né bene né male, non ancora guardato. */
const SEGNO_NEUTRO = "inline-flex items-center gap-1 rounded-md border border-[#5B6B77] bg-[#5B6B77] px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap text-white";

/** «potenziali» non è un raggruppamento: è la vista staccata delle CVE dedotte, non viste. */
type Vista = "cve" | Raggruppamento | "tabella" | "potenziali";
const eGruppo = (v: Vista): v is Raggruppamento => v === "software" || v === "host" || v === "rete";

/**
 * La pagina si apre su «Cosa aggiornare» (Riccardo, 02/12/2026, tavola `docs/superpowers/plans/2026-12-02-findings-tavola.html`):
 * una riga per CVE erano 401 pagine. `?vista=` apre una vista precisa; una ricerca nell'indirizzo apre «Per CVE».
 */
function vistaDaIndirizzo(): Vista {
  if (typeof window === "undefined") return "software";
  const v = new URLSearchParams(window.location.search).get("vista");
  return v === "host" || v === "software" || v === "rete" || v === "cve" || v === "tabella" || v === "potenziali" ? v : "software";
}

const PER_PAGINA = 50;

/** Il report per host (critiche e alte): una riga per macchina, coi primi rilievi per nome. */
const COLONNE_REPORT_HOST: ColonnaEsporta<GruppoRilievi>[] = [
  { titolo: "Macchina", valore: (g) => g.nome },
  { titolo: "IP e rete", valore: (g) => g.dettaglio },
  { titolo: "Critiche", allinea: "dx", valore: (g) => g.gravita.Critical },
  { titolo: "Alte", allinea: "dx", valore: (g) => g.gravita.High },
  { titolo: "Sfruttate attivamente", allinea: "dx", valore: (g) => g.kev },
  { titolo: "Con exploit pubblico", allinea: "dx", valore: (g) => g.edb },
  { titolo: "Le prime da guardare", valore: (g) => (g.titoliDaGuardare.length ? g.titoliDaGuardare : g.anteprima).slice(0, 3).join(" · ") },
];

export function FindingsClient() {
  // La vista si legge dall'indirizzo solo nel browser: prima del montaggio non si disegna l'elenco.
  const [vistaIniziale, setVistaIniziale] = useState<Vista | null>(null);
  useEffect(() => {
    setVistaIniziale(vistaDaIndirizzo());
  }, []);

  return (
    <div className="space-y-4 p-4 sm:p-6">
      {/* Il titolo sta nella barra unica dell'elenco (13/11/2026); qui solo finché l'elenco non è montato. */}
      {!vistaIniziale && <h1 className="text-xl font-bold tracking-tight">Findings</h1>}
      {vistaIniziale && <ElencoFindings vistaIniziale={vistaIniziale} />}
    </div>
  );
}

interface RilievoRete {
  network_id: number;
  network_name: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}

/** Quattro modi di guardare lo stesso dato: schede, non voci di menu. La prima è quella da cui si lavora. */
const VISTE: ReadonlyArray<readonly [Vista, string]> = [
  ["software", "Cosa aggiornare"],
  ["host", "Per host"],
  ["rete", "Per rete"],
  ["cve", "Per CVE"],
  // Tutto, senza raggruppare: una riga per rilievo su una macchina (`tabella-completa.tsx`).
  ["tabella", "Tabella completa"],
];
const NOME_GRUPPO: Record<Raggruppamento, string> = { software: "Cosa fare", host: "Host", rete: "Rete" };
const OS_FAMIGLIE = ["Windows", "Linux", "Apple", "Unknown"] as const;
type OsFamiglia = (typeof OS_FAMIGLIE)[number];
const NOME_OS: Record<OsFamiglia, string> = { Windows: "Windows", Linux: "Linux", Apple: "Apple", Unknown: "Sistema non noto" };
type OrdineElenco = "gravita" | "epss" | "host" | "visto" | "titolo";

function ElencoFindings({ vistaIniziale }: { vistaIniziale: Vista }) {
  const admin = useEAdmin();
  // `?motore=edge`: il rapporto della voce VA apre Findings già sul suo motore (30/11/2026).
  const [motore, setMotore] = useState<MotoreRilievo>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("motore") === "edge" ? "edge" : "tutti");
  const [gravita, setGravita] = useState<Set<Severity>>(new Set());
  const [q, setQ] = useState("");
  const [cerca, setCerca] = useState("");
  const [page, setPage] = useState(1);
  // «cve» = una riga per rilievo, com'è sempre stata; «software» = raccolti per cosa aggiornare (10/11/2026).
  const [vista, setVista] = useState<Vista>(vistaIniziale);
  // Filtri uguali in ogni vista: cambiando raggruppamento non si perdono.
  const [exploit, setExploit] = useState<Set<"kev" | "edb">>(new Set());
  const [stato, setStato] = useState<Set<StatoTriage>>(new Set());
  const [rete, setRete] = useState<{ id: number; nome: string } | null>(null);
  const [ospite, setOspite] = useState<{ id: number; nome: string } | null>(null);
  const [os, setOs] = useState<Set<OsFamiglia>>(new Set());
  const [ordina, setOrdina] = useState<OrdineElenco>("gravita");
  const [verso, setVerso] = useState<SortDirection>("desc");
  // Le potenziali dal software di ESET: calcolate, non viste. Di serie non si mostrano (17/11/2026).
  const [potenziali, setPotenziali] = useState(false);
  const [fontiAperte, setFontiAperte] = useState(false);
  const [filtriAperti, setFiltriAperti] = useState(false);
  const [dati, setDati] = useState<ElencoRilievi | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [aperti, setAperti] = useState<Set<string>>(new Set());
  const [selezione, setSelezione] = useState<Set<string>>(new Set());

  const richiesta = useRef(0);

  const load = useCallback(async () => {
    const id = ++richiesta.current;
    const sp = new URLSearchParams();
    if (motore !== "tutti") sp.set("fonte", MOTORI_RILIEVO_UI[motore].fonti.join(","));
    if (potenziali) sp.set("potenziali", "1");
    if (gravita.size) sp.set("gravita", [...gravita].join(","));
    if (q.trim()) sp.set("q", q.trim());
    sp.set("page", String(page));
    sp.set("pageSize", String(PER_PAGINA));
    if (eGruppo(vista)) sp.set("raggruppa", vista);
    if (exploit.size) sp.set("exploit", [...exploit].join(","));
    if (stato.size) sp.set("stato", [...stato].join(","));
    if (rete) sp.set("rete", String(rete.id));
    if (ospite) sp.set("ospite", String(ospite.id));
    if (os.size) sp.set("os", [...os].join(","));
    if (ordina !== "gravita" || verso !== "desc") {
      sp.set("ordina", ordina);
      sp.set("verso", verso);
    }
    sp.set("indicatori", "1");
    const r = await fetchJson<ElencoRilievi>(`/api/rilievi?${sp}`, { cache: "no-store" });
    if (id !== richiesta.current) return;
    if (r.ok) {
      setDati(r.data);
      setErrore(null);
    } else setErrore(r.message);
  }, [motore, gravita, q, page, vista, exploit, stato, rete, ospite, os, ordina, verso, potenziali]);

  useEffect(() => {
    void load();
    return () => { richiesta.current += 1; };
  }, [load]);

  // La selezione vale per la vista corrente: cambiando tab, filtri, ricerca o pagina si azzera.
  useEffect(() => {
    setSelezione(new Set());
  }, [motore, gravita, q, page, vista, exploit, stato, rete, ospite, os, ordina, verso]);

  function alterna<T>(set: (f: (prev: Set<T>) => Set<T>) => void, v: T) {
    set((prev) => {
      const n = new Set(prev);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });
    setPage(1);
  }
  const filtriAttivi = gravita.size + exploit.size + stato.size + os.size + (rete ? 1 : 0) + (ospite ? 1 : 0) + (q.trim() ? 1 : 0);
  /** Clic su un'intestazione: stessa colonna = cambia verso; colonna nuova = dal più alto (il titolo dalla A). */
  function ordinaPer(colonna: string) {
    const c = colonna as OrdineElenco;
    if (c === ordina) setVerso((v) => (v === "asc" ? "desc" : "asc"));
    else {
      setOrdina(c);
      setVerso(c === "titolo" ? "asc" : "desc");
    }
    setPage(1);
  }
  function azzeraFiltri() {
    setGravita(new Set());
    setExploit(new Set());
    setStato(new Set());
    setOs(new Set());
    setRete(null);
    setOspite(null);
    setQ("");
    setCerca("");
    setPage(1);
  }
  /** «Apri l'elenco» di un gruppo: l'elenco per rilievo, ristretto a quel gruppo. */
  function apriGruppo(g: GruppoRilievi) {
    if (g.filtro?.rete != null) setRete({ id: g.filtro.rete, nome: g.nome });
    if (g.filtro?.ospite != null) setOspite({ id: g.filtro.ospite, nome: g.nome });
    if (g.filtro?.q) {
      setCerca(g.filtro.q);
      setQ(g.filtro.q);
    }
    setPage(1);
    setVista("cve");
  }

  function alternaGravita(s: Severity) {
    setGravita((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    });
    setPage(1);
  }

  function toggle(id: string) {
    setAperti((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  // Aggiorna lista e conteggi senza ricaricare: sposta il rilievo dallo stato vecchio al nuovo.
  const onCambioTriage = useCallback((id: string, t: { stato: StatoTriage; nota: string }) => {
    setDati((prev) => {
      if (!prev) return prev;
      const riga = prev.data.find((x) => x.id === id);
      const vecchio: StatoTriage = riga?.triage?.stato ?? "da_fare";
      const conteggiTriage = { ...prev.conteggiTriage };
      if (conteggiTriage[vecchio] > 0) conteggiTriage[vecchio] -= 1;
      conteggiTriage[t.stato] += 1;
      const data = prev.data.map((x) =>
        x.id === id
          ? { ...x, triage: { stato: t.stato, nota: t.nota, aggiornato_il: new Date().toISOString(), aggiornato_da: x.triage?.aggiornato_da ?? null } }
          : x,
      );
      return { ...prev, data, conteggiTriage };
    });
  }, []);

  function alternaSelezione(id: string, v: boolean) {
    setSelezione((prev) => {
      const n = new Set(prev);
      if (v) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  const idPagina = dati?.data.map((r) => r.id) ?? [];
  const tuttiSelezionati = idPagina.length > 0 && idPagina.every((id) => selezione.has(id));
  function alternaTutti(v: boolean) {
    setSelezione(v ? new Set(idPagina) : new Set());
  }

  // Imposta lo stesso stato sui rilievi selezionati (la nota di ciascuno resta). Poi ricarica.
  const applicaBlocco = useCallback(
    async (stato: StatoTriage) => {
      if (!dati || selezione.size === 0) return;
      const chiavi = dati.data.filter((r) => selezione.has(r.id)).map((r) => r.chiaveTriage);
      const r = await fetchJson<{ ok: boolean }>("/api/triage/blocco", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chiavi, stato }),
      });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      setSelezione(new Set());
      await load();
    },
    [dati, selezione, load],
  );

  // «Prendi in carico» su un gruppo: «In corso» sulle sole CVE ancora da rivedere. L'API accetta
  // 1.000 chiavi per volta: i gruppi grossi vanno a pezzi.
  const prendiInCarico = useCallback(
    async (g: GruppoRilievi) => {
      for (let i = 0; i < g.chiaviDaFare.length; i += 1000) {
        const r = await fetchJson<{ ok: boolean }>("/api/triage/blocco", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chiavi: g.chiaviDaFare.slice(i, i + 1000), stato: "in_corso" }),
        });
        if (!r.ok) {
          toast.error(r.message);
          return;
        }
      }
      toast.success(`${g.nome}: ${g.chiaviDaFare.length} rilievi presi in carico`);
      await load();
    },
    [load],
  );

  const rollup = dati?.rollup ?? { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const perFonte = dati?.perFonte ?? { edge: 0, wazuh: 0, eset: 0, eset_sw: 0, trunk: 0, giro: 0 };
  const totale = dati?.total ?? 0;
  const conteggiTriage = dati?.conteggiTriage ?? { da_fare: 0, in_corso: 0, fatto: 0, ignorato: 0 };
  const triTot = conteggiTriage.da_fare + conteggiTriage.in_corso + conteggiTriage.fatto + conteggiTriage.ignorato;
  const triRivisti = conteggiTriage.fatto + conteggiTriage.ignorato;
  const triPct = triTot > 0 ? Math.round((triRivisti / triTot) * 100) : 0;

  /** I filtri accesi, come etichette che si tolgono una per una (barra dei filtri comune). */
  const filtriAccesi: FiltroAcceso[] = [
    ...([["kev", "Sfruttate attivamente"], ["edb", "Exploit pubblico"]] as const).filter(([v]) => exploit.has(v)).map(([v, nome]) => ({ chiave: `exploit:${v}`, testo: nome, togli: () => alterna(setExploit, v) })),
    ...STATI_TRIAGE.filter((v) => stato.has(v)).map((v) => ({ chiave: `stato:${v}`, testo: TRIAGE_UI[v].parola, togli: () => alterna(setStato, v) })),
    ...OS_FAMIGLIE.filter((v) => os.has(v)).map((v) => ({ chiave: `os:${v}`, testo: NOME_OS[v], togli: () => alterna(setOs, v) })),
    ...(rete ? [{ chiave: "rete", testo: `Rete ${rete.nome}`, togli: () => { setRete(null); setPage(1); } }] : []),
    ...(ospite ? [{ chiave: "host", testo: `Host ${ospite.nome}`, togli: () => { setOspite(null); setPage(1); } }] : []),
  ];

  return (
    <div className="space-y-4">
      {/* Le viste: una fila sola, in cima. «Potenziali» è staccata: sono dedotte, non viste. */}
      <div className={cn(FILA_SCHEDE, "gap-2")}>
        <div role="tablist" aria-label="Vista" className="flex shrink-0 items-center gap-2">
          {VISTE.map(([v, nome]) => (
            <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => { setVista(v); setPage(1); }} className={cn(SCHEDA_BASE, vista === v ? SCHEDA_ACCESA : SCHEDA_SPENTA)}>
              {nome}
            </button>
          ))}
          <span className="mx-1 h-6 border-l-2" aria-hidden />
          <button type="button" role="tab" aria-selected={vista === "potenziali"} onClick={() => setVista("potenziali")} className={cn(SCHEDA_BASE, vista === "potenziali" ? SCHEDA_ACCESA : SCHEDA_SPENTA)}>
            Potenziali, da verificare
          </button>
        </div>
      </div>

      <TestataFindings
        numeri={dati?.indicatori ?? null}
        rilievi={triTot}
        filtrata={filtriAttivi > 0 || motore !== "tutti"}
        incomplete={dati ? [...dati.nonDisponibili, ...dati.parziali].map((f) => FONTI_RILIEVO_UI[f].nome) : []}
        caricata={!!dati}
        fontiAperte={fontiAperte}
        onFonti={() => setFontiAperte((v) => !v)}
        onSfruttate={() => { setExploit(new Set<"kev" | "edb">(["kev"])); setPage(1); if (vista === "potenziali") setVista("software"); }}
        onAggiornamenti={() => { setGravita(new Set<Severity>(["Critical"])); setPage(1); setVista("software"); }}
      />
      {fontiAperte && (
        <div className="space-y-2 rounded-xl border bg-card px-3.5 py-2.5 text-[13px]">
          {!!dati?.nonDisponibili.length && <p role="status">▲ Fonti che non rispondono: {dati.nonDisponibili.map((f) => FONTI_RILIEVO_UI[f].nome).join(", ")}. I loro rilievi mancano dall&apos;elenco.</p>}
          {!!dati?.parziali.length && <p role="status">▲ Fonti lette solo in parte: {dati.parziali.map((f) => FONTI_RILIEVO_UI[f].nome).join(", ")}. Elenco e numeri sono parziali.</p>}
          <p>
            Rilievi per fonte: {MOTORI_RILIEVO.filter((m) => m !== "tutti").map((m) => `${MOTORI_RILIEVO_UI[m].nome} ${MOTORI_RILIEVO_UI[m].fonti.reduce((a, x) => a + perFonte[x], 0).toLocaleString("it-IT")}`).join(" · ")}.
            {" "}La somma supera il totale ({(dati?.totaleGlobale ?? 0).toLocaleString("it-IT")}) quando la stessa CVE è vista da più fonti.
          </p>
          {dati?.kernel && dati.kernel.righe > 0 && (
            <p>
              Kernel Linux: si sa quale kernel gira per {dati.kernel.conAvviatoNoto.toLocaleString("it-IT")} rilievi su {dati.kernel.righe.toLocaleString("it-IT")} (lo dice
              l&apos;agente Wazuh); {dati.kernel.nonAvviate.toLocaleString("it-IT")} stanno su un kernel installato ma non avviato. Una CVE va fra i «kernel vecchi» solo se
              non tocca nessun kernel avviato.
            </p>
          )}
          <EsetDaAbbinare alCambio={() => void load()} />
          <StatoFeedExploit errorePagina={null} onAggiornato={() => void load()} />
        </div>
      )}

      {vista === "potenziali" ? (
        <div className="space-y-3">
          <label className="flex items-center gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm" title="Vulnerabilità calcolate dalla versione dei programmi che ESET elenca: non le ha viste l'agente, sono meno certe.">
            <Checkbox checked={potenziali} onCheckedChange={(c) => { setPotenziali(!!c); setPage(1); }} />
            Mostra nelle altre viste anche le potenziali calcolate dal software che ESET elenca
            <span className="text-[13px] text-muted-foreground">(restano fuori dai numeri in cima)</span>
          </label>
          <CvePotenziali />
        </div>
      ) : vista === "tabella" ? (
        <TabellaCompleta
          potenziali={potenziali}
          onProgramma={(nome) => { setCerca(nome); setQ(nome); setPage(1); setVista("software"); }}
          onCve={(codice) => { setCerca(codice); setQ(codice); setPage(1); setVista("cve"); }}
        />
      ) : (
      <Pannello
        titolo={eGruppo(vista) ? VISTE.find(([v]) => v === vista)?.[1] ?? "Elenco" : "Rilievi"}
        conteggio={eGruppo(vista) ? (dati?.gruppi?.filter((g) => vista !== "software" || g.tipo === "software").length ?? 0) : totale}
        azioni={
          <div className="flex flex-wrap items-center gap-2">
            <EsportaElenco<GruppoRilievi>
              titolo="Vulnerabilità critiche e alte, per host"
              nomeFile="vulnerabilita-per-host"
              colonne={COLONNE_REPORT_HOST}
              righe={async () => {
                // Riccardo, 08/12/2026: «vulnerabilità solo high critical accorpate per host». Una riga per macchina,
                // qualunque vista sia a schermo; restano validi fonte, ricerca, rete e gli altri filtri accesi.
                const sp = new URLSearchParams({ raggruppa: "host", gravita: "Critical,High", page: "1", pageSize: "1" });
                if (motore !== "tutti") sp.set("fonte", MOTORI_RILIEVO_UI[motore].fonti.join(","));
                if (potenziali) sp.set("potenziali", "1");
                if (q.trim()) sp.set("q", q.trim());
                if (exploit.size) sp.set("exploit", [...exploit].join(","));
                if (stato.size) sp.set("stato", [...stato].join(","));
                if (rete) sp.set("rete", String(rete.id));
                if (os.size) sp.set("os", [...os].join(","));
                const r = await fetchJson<ElencoRilievi>(`/api/rilievi?${sp}`, { cache: "no-store" });
                if (!r.ok) throw new Error(r.message);
                return (r.data.gruppi ?? []).filter((g) => g.gravita.Critical + g.gravita.High > 0);
              }}
              filtri={[
                "Solo gravità critica e alta",
                motore !== "tutti" && `Fonte: ${MOTORI_RILIEVO_UI[motore].nome}`,
                q.trim() && `Ricerca: «${q.trim()}»`,
                exploit.has("kev") && "Sfruttate attivamente",
                exploit.has("edb") && "Con exploit pubblico",
                stato.size > 0 && `A che punto: ${[...stato].map((x) => TRIAGE_UI[x].parola).join(", ")}`,
                rete && `Rete: ${rete.nome}`,
                os.size > 0 && `Sistema: ${[...os].join(", ")}`,
                potenziali && "Con le CVE potenziali",
              ]}
              ordinamento="sfruttate attivamente, poi le più critiche"
            />
            <div className="relative">
              <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
              <Input
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setQ(cerca);
                    setPage(1);
                  }
                }}
                placeholder="Cerca programma, host, CVE…"
                aria-label="Cerca"
                className="h-8 w-56 pl-8 sm:w-64"
              />
            </div>
            <Button type="button" size="sm" variant={exploit.has("kev") ? "default" : "outline"} aria-pressed={exploit.has("kev")} onClick={() => alterna(setExploit, "kev")}>
              Sfruttate attivamente
            </Button>
            <Select value={motore} onValueChange={(m) => { setMotore(m as MotoreRilievo); setPage(1); }}>
              <SelectTrigger className="h-8 w-52" aria-label="Fonte">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTORI_RILIEVO.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m === "tutti" ? "Fonte: tutte" : `${MOTORI_RILIEVO_UI[m].nome} · ${MOTORI_RILIEVO_UI[m].fonti.reduce((a, x) => a + perFonte[x], 0).toLocaleString("it-IT")}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {vista === "cve" && (
              <Button type="button" size="sm" variant="outline" onClick={() => setAperti(dati ? new Set(dati.data.map((r) => r.id)) : new Set())}>
                Espandi tutto
              </Button>
            )}
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/scans" />}>
              Lancia una scansione
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <BarraFiltri
            accesi={filtriAccesi}
            onApri={() => setFiltriAperti(true)}
            onTogliTutti={azzeraFiltri}
            destra={
              <>
            {SEVERITIES.filter((s) => s !== "Low").map((s) => (
                  <button
                    key={`f-${s}`}
                    type="button"
                    aria-pressed={gravita.has(s)}
                    onClick={() => alternaGravita(s)}
                    className={`rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${gravita.has(s) ? "ring-2 ring-foreground" : "opacity-70 hover:opacity-100"}`}
                  >
                    <BadgeGravita gravita={s} conteggio={dati ? rollup[s] : undefined} />
                  </button>
                ))}
              </>
            }
          />
          <PannelloFiltri aperto={filtriAperti} onAperto={setFiltriAperti} onTogliTutti={azzeraFiltri} nessunFiltro={filtriAttivi === 0} chiudi={`Mostra ${totale.toLocaleString("it-IT")} rilievi`}>
            <p className="text-[13px] font-semibold">Exploit</p>
            {([["kev", "Sfruttate attivamente"], ["edb", "Exploit pubblico"]] as const).map(([v, nome]) => (
              <label key={v} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={exploit.has(v)} onChange={() => alterna(setExploit, v)} /> {nome}
              </label>
            ))}
            <p className="pt-1 text-[13px] font-semibold">Stato</p>
            {STATI_TRIAGE.map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={stato.has(v)} onChange={() => alterna(setStato, v)} /> {TRIAGE_UI[v].parola}
              </label>
            ))}
            <p className="pt-1 text-[13px] font-semibold">Sistema</p>
            {OS_FAMIGLIE.map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={os.has(v)} onChange={() => alterna(setOs, v)} /> {NOME_OS[v]}
              </label>
            ))}
          </PannelloFiltri>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          {dati && triTot > 0 && (
            <span className="ml-auto flex items-center gap-2" title={`Da rivedere ${conteggiTriage.da_fare} · in corso ${conteggiTriage.in_corso} · rivisti ${conteggiTriage.fatto} · ignorati ${conteggiTriage.ignorato}`}>
              <span>
                <strong className="font-mono">{triRivisti}</strong> di <strong className="font-mono">{triTot}</strong> rivisti
                {conteggiTriage.in_corso > 0 && <span className="text-muted-foreground"> · {conteggiTriage.in_corso} in corso</span>}
              </span>
              <span className="h-2 w-32 overflow-hidden rounded-full bg-[#C5CED4]" aria-hidden>
                <span className="block h-full bg-[#1F7A4D]" style={{ width: `${triPct}%` }} />
              </span>
            </span>
          )}
          </div>

          {admin && selezione.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2 text-[13px]">
              <span>
                <strong className="font-mono">{selezione.size}</strong> selezionati · imposta stato:
              </span>
              {STATI_TRIAGE.map((s) => (
                <Button key={`b-${s}`} type="button" size="sm" variant="outline" onClick={() => void applicaBlocco(s)}>
                  {TRIAGE_UI[s].parola}
                </Button>
              ))}
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelezione(new Set())}>
                Deseleziona
              </Button>
            </div>
          )}

          {errore ? (
            <LoadError what="i findings" message={errore} onRetry={() => void load()} />
          ) : !dati ? (
            <p className="p-6 text-center text-[13px] text-muted-foreground">Caricamento…</p>
          ) : dati.data.length === 0 ? (
            <Vuoto
              titolo={filtriAttivi > 0 || motore !== "tutti" ? "Nessun rilievo con questi filtri" : "Nessun rilievo"}
              testo={filtriAttivi > 0 || motore !== "tutti" ? "Togli i filtri o cambia fonte per rivederli tutti." : "Lancia un giro di rete o una scansione VA. I certificati scaduti e gli allarmi del trunk compaiono da soli."}
              azione={
                <Button size="sm" nativeButton={false} render={<Link href="/scans" />}>
                  Lancia una scansione
                </Button>
              }
            />
          ) : eGruppo(vista) ? (
            <>
              {vista === "rete" && (
                <BarrePerRete
                  reti={dati.perRete ?? []}
                  reteScelta={rete?.id ?? null}
                  onRete={(r) => { setRete(rete?.id === r.network_id ? null : { id: r.network_id, nome: r.network_name }); setPage(1); }}
                />
              )}
              <GruppiRilievi
                per={vista}
                gruppi={dati.gruppi ?? []}
                admin={admin}
                onPrendi={(g) => void prendiInCarico(g)}
                onApri={apriGruppo}
                onDaGuardare={(g) => { setExploit(new Set<"kev" | "edb">(["kev", "edb"])); apriGruppo(g); }}
              />
            </>
          ) : (
            <>
              {dati.totalPages > 1 && (
                <Pagination inTesta page={page} totalPages={dati.totalPages} onPageChange={setPage} pageSize={PER_PAGINA} total={totale} />
              )}
              <Table fissa>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    {admin && (
                      <TableHead className="w-8">
                        <Checkbox
                          checked={tuttiSelezionati}
                          onCheckedChange={(c) => alternaTutti(!!c)}
                          aria-label="Seleziona tutti i rilievi della pagina"
                        />
                      </TableHead>
                    )}
                    <TableHead className="w-36">A che punto</TableHead>
                    <SortableTableHead columnId="titolo" sortColumn={ordina} sortDirection={verso} onSort={ordinaPer}>CVE o rilievo</SortableTableHead>
                    <TableHead>Programma</TableHead>
                    <TableHead className="w-44">Versione</TableHead>
                    <TableHead className="w-32" title="Le fonti che vedono questo rilievo: la stessa CVE può arrivare da più fonti">Vista da</TableHead>
                    <SortableTableHead columnId="gravita" sortColumn={ordina} sortDirection={verso} onSort={ordinaPer}>Gravità</SortableTableHead>
                    <SortableTableHead columnId="epss" sortColumn={ordina} sortDirection={verso} onSort={ordinaPer} title="Probabilità che la CVE venga sfruttata nei prossimi 30 giorni">Probabilità d&apos;uso</SortableTableHead>
                    <SortableTableHead columnId="host" sortColumn={ordina} sortDirection={verso} onSort={ordinaPer}>Dove</SortableTableHead>
                    <SortableTableHead columnId="visto" sortColumn={ordina} sortDirection={verso} onSort={ordinaPer}>Vista</SortableTableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dati.data.map((r) => (
                    <Riga
                      key={r.id}
                      r={r}
                      aperto={aperti.has(r.id)}
                      onToggle={() => toggle(r.id)}
                      admin={admin}
                      selezionato={selezione.has(r.id)}
                      onSeleziona={(v) => alternaSelezione(r.id, v)}
                      onCambio={(t) => onCambioTriage(r.id, t)}
                    />
                  ))}
                </TableBody>
              </Table>
            </>
          )}
          {dati && !errore && (
            <p className="text-[13px] text-muted-foreground">
              In elenco: rilievi critici, alti e medi visti da una scansione negli ultimi 30 giorni. Restano fuori i bassi, gli informativi e gli host
              non scansionati da più di 30 giorni{vista === "cve" ? "" : "; i kernel Linux installati ma non avviati non entrano nei numeri in cima"}.
            </p>
          )}
        </div>
      </Pannello>
      )}
    </div>
  );
}

/**
 * Programma e versione di un'etichetta «nome versione», per le due colonne di «Per CVE». Il kernel porta la versione nel
 * nome del pacchetto e lì resta; il nome di un test di scansione («Debian: Security Advisory (DSA-…)») non è un
 * programma con una versione: si scrive intero.
 */
function programmaDi(etichetta: string | null | undefined): { nome: string | null; versione: string | null } {
  if (!etichetta) return { nome: null, versione: null };
  const nome = nomeSoftware(etichetta);
  if (!nome || eNomeDiTest(nome)) return { nome: etichetta, versione: null };
  if (nome === "Kernel Linux") return { nome: etichetta.split(" ")[0], versione: etichetta.split(" ")[1] ?? null };
  return { nome, versione: versioneSoftware(etichetta) };
}

/** Slug del controllo dall'id del rilievo (es. «giro:smb-signing:…» → «smb-signing»); null per CVE/trunk. */
function slugControllo(r: RilievoUnito): string | null {
  if (r.id.startsWith("giro:")) return r.id.split(":")[1] ?? null;
  return null;
}

function Riga({
  r,
  aperto,
  onToggle,
  admin,
  selezionato,
  onSeleziona,
  onCambio,
}: {
  r: RilievoUnito;
  aperto: boolean;
  onToggle: () => void;
  admin: boolean;
  selezionato: boolean;
  onSeleziona: (v: boolean) => void;
  onCambio: (t: { stato: StatoTriage; nota: string }) => void;
}) {
  const slug = slugControllo(r);
  return (
    <Fragment>
      <TableRow className="cursor-pointer" onClick={onToggle}>
        <TableCell className="w-8 text-muted-foreground">
          {aperto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </TableCell>
        {admin && (
          <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={selezionato}
              onCheckedChange={(c) => onSeleziona(!!c)}
              aria-label={`Seleziona ${r.titolo}`}
            />
          </TableCell>
        )}
        <TableCell>
          {r.triage ? <BadgeTriage stato={r.triage.stato} /> : <BadgeTriage stato="da_fare" />}
        </TableCell>
        <TableCell className="font-medium">
          <span className="inline-flex flex-wrap items-center gap-2">
            {r.titolo}
            {slug && <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[13px] text-muted-foreground">{slug}</span>}
          </span>
        </TableCell>
        <TableCell className="max-w-[22rem] truncate text-[13px]" title={r.pacchetto ?? undefined}>
          {programmaDi(r.pacchetto).nome ?? <span className="text-muted-foreground">—</span>}
          {r.kernelNonAvviato && <span className="ml-1 text-muted-foreground">(non avviato)</span>}
        </TableCell>
        <TableCell className="truncate font-mono text-[13px]">{programmaDi(r.pacchetto).versione ?? <span className="text-muted-foreground">—</span>}</TableCell>
        <TableCell className="text-[13px]">{[...new Set((r.fonti ?? [r.fonte]).map((f) => FONTI_RILIEVO_UI[f].nome.split(" · ")[0]))].join(", ")}</TableCell>
        <TableCell>
          <BadgeGravita gravita={r.gravita} />
        </TableCell>
        <TableCell>
          <EpssCell epss={r.exploit?.epss} />
        </TableCell>
        <TableCell className="text-[13px]" title={r.ip ?? undefined}>
          {r.nome_host ? r.nome_host : <span className="font-mono">{r.ip ?? r.network_name ?? "—"}</span>}
          {r.host_count > 1 ? ` e altri ${r.host_count - 1}` : ""}
        </TableCell>
        <TableCell>
          <TempoRelativo data={r.visto} />
        </TableCell>
      </TableRow>
      {aperto && (
        <TableRow>
          <TableCell />
          <TableCell colSpan={admin ? 10 : 9}>
            <div className="space-y-3">
              <div className="rounded-lg border bg-card p-3">
                <p className="mb-2 text-[13px] font-bold uppercase tracking-wider text-cian-testo">A che punto</p>
                <EditorTriage
                  chiave={r.chiaveTriage}
                  admin={admin}
                  iniziale={r.triage ? { stato: r.triage.stato, nota: r.triage.nota, aggiornato_il: r.triage.aggiornato_il, aggiornato_da: r.triage.aggiornato_da } : undefined}
                  onCambio={onCambio}
                />
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <DatoDettaglio nome="Prova" valore={r.prova} />
                <DatoDettaglio nome="Rimedio" valore={r.rimedio} />
                {r.host_id != null && (
                  <div>
                    <dt className="text-[13px] text-muted-foreground">Host</dt>
                    <dd>
                      <Link href={`/hosts/${r.host_id}`} className="text-cian-testo underline-offset-2 hover:underline">
                        Scheda host
                      </Link>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}

/** La testata a parole: quanto c'è da fare, da dove cominciare, se i numeri sono completi. */
function TestataFindings({
  numeri,
  rilievi,
  filtrata,
  incomplete,
  caricata,
  fontiAperte,
  onFonti,
  onSfruttate,
  onAggiornamenti,
}: {
  numeri: IndicatoriRilievi | null;
  rilievi: number;
  /** Con un filtro acceso i numeri sono quelli della vista filtrata: la testata lo dice. */
  filtrata: boolean;
  /** I nomi delle fonti che non rispondono o sono lette in parte. */
  incomplete: string[];
  caricata: boolean;
  fontiAperte: boolean;
  onFonti: () => void;
  onSfruttate: () => void;
  onAggiornamenti: () => void;
}) {
  const prese = numeri ? numeri.cose - numeri.coseDaRivedere : 0;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <RiquadroTestata titolo={filtrata ? "Da sistemare, con i filtri scelti" : "Da sistemare"} grande={numeri ? conta(numeri.cose, "cosa da aggiornare", "cose da aggiornare") : "…"}>
        {numeri && (
          <span>
            {numeri.cose === 0 ? null : prese === 0
              ? <span className={SEGNO_NEUTRO}>● nessuna presa in carico</span>
              : numeri.coseDaRivedere === 0
                ? <span className={SEGNO_OK}>✓ tutte prese in carico o riviste</span>
                : <span className={SEGNO_ATTENZIONE}>▲ {numeri.coseDaRivedere} ancora da rivedere</span>}{" "}
            <span className="text-muted-foreground">{conta(rilievi, "rilievo", "rilievi")} in tutto</span>
          </span>
        )}
      </RiquadroTestata>
      <RiquadroTestata titolo="Da fare per prime" grande={numeri ? (numeri.kev === 0 ? "Nessuna CVE sfruttata attivamente" : `${numeri.kev.toLocaleString("it-IT")} CVE sfruttate attivamente`) : "…"}>
        {numeri && (
          <span>
            {numeri.kev > 0 && (
              <>
                <span className={SEGNO_ATTENZIONE}>▲ su {numeri.kevHost} host</span>{" "}
                <button type="button" className={COLLEGAMENTO_TESTATA} onClick={onSfruttate}>Mostrale ▸</button>{" "}
              </>
            )}
            {numeri.aggiornamentiPerMeta > 0 && (
              <>
                <span className="text-muted-foreground">
                  {conta(numeri.aggiornamentiPerMeta, "aggiornamento chiude", "aggiornamenti chiudono")} metà dei {numeri.criticiConSoftware.toLocaleString("it-IT")} critici.
                </span>{" "}
                <button type="button" className={COLLEGAMENTO_TESTATA} onClick={onAggiornamenti}>Quali ▸</button>
              </>
            )}
          </span>
        )}
      </RiquadroTestata>
      <RiquadroTestata
        titolo="Da dove arrivano i dati"
        grande={!caricata ? "…" : incomplete.length === 0 ? "Tutte le fonti rispondono" : conta(incomplete.length, "fonte incompleta", "fonti incomplete")}
      >
        {caricata && (
          <span>
            {incomplete.length === 0
              ? <span className={SEGNO_OK}>✓ numeri completi</span>
              : <span className={SEGNO_ATTENZIONE}>▲ numeri parziali: {incomplete.join(", ")}</span>}{" "}
            <button type="button" className={COLLEGAMENTO_TESTATA} onClick={onFonti} aria-expanded={fontiAperte}>
              {fontiAperte ? "Chiudi ▾" : "ESET, exploit e fonti ▸"}
            </button>
          </span>
        )}
      </RiquadroTestata>
    </div>
  );
}

/** Le barre della vista «Per rete»: una tacca per ogni cosa da sistemare su un host. Un clic filtra per quella rete. */
function BarrePerRete({ reti, reteScelta, onRete }: { reti: RilievoRete[]; reteScelta: number | null; onRete: (r: RilievoRete) => void }) {
  if (reti.length === 0) return null;
  return (
    <div className="space-y-1.5 rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between text-[13px] text-muted-foreground">
        <span>Cose da sistemare per rete: un pacchetto o un rilievo per host, non le singole CVE. Un clic filtra per quella rete.</span>
        <LegendaGravita />
      </div>
      {reti.slice(0, 10).map((r) => (
        <button
          key={r.network_id}
          type="button"
          aria-pressed={reteScelta === r.network_id}
          onClick={() => onRete(r)}
          className={`flex w-full items-center gap-3 rounded-md px-1 text-left hover:bg-muted ${reteScelta === r.network_id ? "bg-muted ring-1 ring-foreground" : ""}`}
        >
          <span className="w-48 shrink-0 truncate text-[13px] font-medium" title={r.network_name}>{r.network_name}</span>
          <BarraGravita className="flex-1" conteggi={{ Critical: r.critical, High: r.high, Medium: r.medium, Low: r.low }} />
          <span className="w-14 shrink-0 text-right font-mono text-[13px] tabular-nums">{r.total}</span>
        </button>
      ))}
    </div>
  );
}

/** Una macchina in un riquadro suo: il nome apre la scheda dell'host; `conIp` scrive sotto l'indirizzo. */
function Macchina({ m, conIp }: { m: { host_id: number | null; nome: string; ip: string }; conIp?: boolean }) {
  const dentro = (
    <>
      <span className="font-semibold">{m.nome}</span>
      {conIp && m.ip && m.ip !== m.nome && <span className="ml-1.5 font-mono text-muted-foreground">{m.ip}</span>}
    </>
  );
  const classe = "inline-flex items-center rounded-md border border-[#0D2537]/40 bg-card px-2 py-0.5 text-[13px] whitespace-nowrap";
  return m.host_id != null
    ? <Link href={`/hosts/${m.host_id}`} className={cn(classe, "hover:bg-muted")} title={`Apri la scheda di ${m.nome}`}>{dentro}</Link>
    : <span className={classe}>{dentro}</span>;
}

/** Il nome di un gruppo come cosa da fare: «Aggiorna Google Chrome», non «Google Chrome». */
function cosaFare(g: GruppoRilievi): string {
  if (g.tipo === "kernel_vecchio") return "Togli i kernel Linux vecchi";
  if (g.tipo !== "software") return g.nome;
  return g.nome === "Kernel Linux" ? "Aggiorna il kernel Linux in uso" : `Aggiorna ${g.nome}`;
}

/** Un numero di una colonna: zero è un trattino; `forte` gli dà il fondo (scuro per le critiche, giallo per il resto). */
function Numero({ n, forte }: { n: number; forte?: "scuro" | "giallo" }) {
  if (n === 0) return <span className="text-muted-foreground">—</span>;
  const fondo = forte === "scuro" ? "bg-[#0D2537] text-white font-bold" : forte === "giallo" ? "bg-[#FFD400] text-[#0D2537] font-bold" : "";
  return <span className={cn("inline-block min-w-10 rounded-md px-1.5 py-0.5 text-right tabular-nums", fondo)}>{forte === "giallo" ? "▲ " : ""}{n.toLocaleString("it-IT")}</span>;
}

type ColonnaGruppi = "" | "nome" | "host" | "kev" | "edb" | "altre" | "critici" | "alti" | "medi" | "rivisti";

/**
 * I rilievi raccolti per software, host o rete: una riga per gruppo, una colonna per numero. Per «Cosa aggiornare» un
 * prodotto è una riga qualunque sia la versione, e le sue CVE non si elencano: si mostrano una per una solo le
 * sfruttate attivamente e quelle con exploit pubblico; le altre sono un numero, «chiuse aggiornando» (Riccardo, 02/12/2026).
 */
function GruppiRilievi({
  per,
  gruppi,
  admin,
  onPrendi,
  onApri,
  onDaGuardare,
}: {
  per: Raggruppamento;
  gruppi: GruppoRilievi[];
  admin: boolean;
  onPrendi: (g: GruppoRilievi) => void;
  onApri: (g: GruppoRilievi) => void;
  /** Apre «Per CVE» sulle sole sfruttate e con exploit del gruppo. */
  onDaGuardare: (g: GruppoRilievi) => void;
}) {
  const [aperti, setAperti] = useState<Set<string>>(new Set());
  // Senza una colonna scelta vale l'ordine del server: sfruttate attivamente, poi i più critici.
  const [colonna, setColonna] = useState<ColonnaGruppi>("");
  const [versoGruppi, setVersoGruppi] = useState<SortDirection>("desc");
  function ordinaGruppi(c: string) {
    const nuova = c as ColonnaGruppi;
    if (nuova === colonna) setVersoGruppi((v) => (v === "asc" ? "desc" : "asc"));
    else {
      setColonna(nuova);
      setVersoGruppi(nuova === "nome" ? "asc" : "desc");
    }
  }
  const su = versoGruppi === "asc" ? 1 : -1;
  const valore = (g: GruppoRilievi): number => {
    switch (colonna) {
      case "host": return g.host;
      case "kev": return g.kev;
      case "edb": return g.edb;
      case "altre": return g.rilievi - g.daGuardare;
      case "critici": return per === "software" ? g.criticiCondensati : g.gravita.Critical;
      case "alti": return g.gravita.High;
      case "medi": return g.gravita.Medium;
      default: return g.rilievi - g.triage.da_fare;
    }
  };
  const ordinati =
    colonna === ""
      ? gruppi
      : [...gruppi].sort((a, b) => (colonna === "nome" ? a.nome.localeCompare(b.nome) * su : (valore(a) - valore(b)) * su) || a.nome.localeCompare(b.nome));
  const testa = (id: ColonnaGruppi, nome: string, title?: string) => (
    <SortableTableHead columnId={id} sortColumn={colonna} sortDirection={versoGruppi} onSort={ordinaGruppi} className="w-28 text-right" title={title}>{nome}</SortableTableHead>
  );
  const colonne = per === "software" ? 9 : per === "host" ? 8 : 9;
  return (
    <Table fissa>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8" />
          <SortableTableHead columnId="nome" sortColumn={colonna} sortDirection={versoGruppi} onSort={ordinaGruppi}>{NOME_GRUPPO[per]}</SortableTableHead>
          {per !== "host" && <SortableTableHead columnId="host" sortColumn={colonna} sortDirection={versoGruppi} onSort={ordinaGruppi} className="w-[26rem]" title="Le macchine toccate; un clic sull'intestazione ordina per quante sono">Macchine</SortableTableHead>}
          {per === "software" && <TableHead className="w-28 text-right" title="Quante versioni diverse sono installate">Versioni installate</TableHead>}
          {testa("kev", "Sfruttate", "CVE sfruttate attivamente (CISA KEV): da guardare una per una")}
          {testa("edb", "Con exploit", "CVE con un exploit pubblico (Exploit-DB): da guardare una per una")}
          {per === "software" ? (
            <>
              {testa("altre", "Altre CVE", "Le altre CVE del prodotto: si chiudono con l'aggiornamento e non si elencano")}
              {testa("critici", "di cui critiche")}
            </>
          ) : (
            <>
              {testa("critici", "Critiche")}
              {testa("alti", "Alte")}
              {testa("medi", "Medie")}
            </>
          )}
          <SortableTableHead columnId="rivisti" sortColumn={colonna} sortDirection={versoGruppi} onSort={ordinaGruppi} className="w-52">A che punto</SortableTableHead>
          <TableHead className="w-40" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {ordinati.map((g) => {
          const aperto = aperti.has(g.chiave);
          const decisi = g.rilievi - g.triage.da_fare;
          const altre = g.rilievi - g.daGuardare;
          const vecchio = g.tipo === "kernel_vecchio";
          return (
            <Fragment key={g.chiave}>
              <TableRow className={vecchio ? "bg-muted/40" : undefined}>
                <TableCell>
                  <button
                    type="button"
                    aria-label={aperto ? `Chiudi ${g.nome}` : `Apri ${g.nome}`}
                    aria-expanded={aperto}
                    onClick={() =>
                      setAperti((prev) => {
                        const n = new Set(prev);
                        if (n.has(g.chiave)) n.delete(g.chiave);
                        else n.add(g.chiave);
                        return n;
                      })
                    }
                  >
                    {aperto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                </TableCell>
                <TableCell>
                  <span className="font-medium">{per === "software" ? cosaFare(g) : g.nome}</span>
                  {vecchio && <span className="ml-2 text-[13px] text-muted-foreground">installati ma non avviati</span>}
                  {g.dettaglio && <span className="ml-2 font-mono text-[13px] text-muted-foreground">{g.dettaglio}</span>}
                </TableCell>
                {per !== "host" && (
                  <TableCell className="whitespace-normal">
                    <span className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 font-semibold tabular-nums">{g.host}</span>
                      {(g.macchine ?? []).slice(0, 3).map((m) => <Macchina key={`${m.host_id}-${m.ip}`} m={m} />)}
                      {g.host > 3 && (
                        <button type="button" className="text-[13px] text-muted-foreground underline underline-offset-2" onClick={() => setAperti((prev) => new Set(prev).add(g.chiave))}>
                          e altre {g.host - Math.min(3, g.macchine?.length ?? 0)}
                        </button>
                      )}
                    </span>
                  </TableCell>
                )}
                {per === "software" && <TableCell className="text-right tabular-nums">{g.numeroVersioni ? g.numeroVersioni : <span className="text-muted-foreground">—</span>}</TableCell>}
                <TableCell className="text-right"><Numero n={g.kev} forte="giallo" /></TableCell>
                <TableCell className="text-right"><Numero n={g.edb} /></TableCell>
                {per === "software" ? (
                  <>
                    <TableCell className="text-right"><Numero n={altre} /></TableCell>
                    <TableCell className="text-right">{vecchio ? <span className="text-[13px] text-muted-foreground">non contate</span> : <Numero n={g.criticiCondensati} forte="scuro" />}</TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className="text-right"><Numero n={g.gravita.Critical} forte="scuro" /></TableCell>
                    <TableCell className="text-right"><Numero n={g.gravita.High} /></TableCell>
                    <TableCell className="text-right"><Numero n={g.gravita.Medium} /></TableCell>
                  </>
                )}
                <TableCell className="text-[13px]">
                  {g.triage.da_fare === g.rilievi
                    ? <span className={SEGNO_NEUTRO}>{vecchio ? "● non in uso" : "● da rivedere"}</span>
                    : g.triage.da_fare === 0 && g.triage.in_corso === 0
                      ? <span className={SEGNO_OK}>✓ rivisto</span>
                      : <span className={SEGNO_ATTENZIONE}>▲ in corso</span>}
                  {decisi > 0 && g.triage.da_fare > 0 && <span className="ml-1.5 text-muted-foreground">{decisi.toLocaleString("it-IT")} di {g.rilievi.toLocaleString("it-IT")}</span>}
                </TableCell>
                <TableCell>
                  {admin && (g.tipo === "software" || vecchio) && g.chiaviDaFare.length > 0 ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => onPrendi(g)}>
                      Prendi in carico
                    </Button>
                  ) : g.filtro ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => onApri(g)}>
                      Vedi le CVE ▸
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
              {aperto && (
                <TableRow>
                  <TableCell />
                  <TableCell colSpan={colonne} className="space-y-1 bg-muted/40 text-[13px] break-words whitespace-normal">
                    {!!g.macchine?.length && per !== "host" && (
                      <div>
                        <p className="mb-1 font-semibold">{vecchio ? "Su quali macchine" : "Macchine da sistemare"}: {g.host}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {g.macchine.map((m) => <Macchina key={`${m.host_id}-${m.ip}`} m={m} conIp />)}
                          {g.host > g.macchine.length && <span className="self-center text-muted-foreground">e altre {g.host - g.macchine.length}</span>}
                        </div>
                      </div>
                    )}
                    {g.daGuardare > 0 && (
                      <div>
                        <p className="mb-1">
                          <span className="font-semibold">CVE da guardare una per una: {g.daGuardare}</span>{" "}
                          <span className="text-muted-foreground">({g.kev} sfruttate attivamente, {g.edb} con exploit pubblico)</span>{" "}
                          {g.filtro && <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => onDaGuardare(g)}>Aprile ▸</button>}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {g.titoliDaGuardare.map((t) => <span key={t} className="rounded-md border bg-card px-2 py-0.5 font-mono">{t}</span>)}
                          {g.daGuardare > g.titoliDaGuardare.length && <span className="self-center text-muted-foreground">e altre {g.daGuardare - g.titoliDaGuardare.length}</span>}
                        </div>
                      </div>
                    )}
                    {per === "software" && g.tipo === "software" && altre > 0 && (
                      <p>
                        <span className="font-semibold">Le altre {altre.toLocaleString("it-IT")} si chiudono con l&apos;aggiornamento</span> e non si elencano.{" "}
                        {g.filtro && <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => onApri(g)}>Mostrale lo stesso ▸</button>}
                      </p>
                    )}
                    {vecchio && (
                      <p>
                        Sono kernel rimasti sul disco: sull&apos;host ne gira un altro. Le loro {g.rilievi.toLocaleString("it-IT")} CVE si chiudono togliendo i
                        pacchetti (su Debian e Ubuntu, <span className="font-mono">apt autoremove --purge</span>) e non entrano nei numeri in cima.
                      </p>
                    )}
                    {per !== "software" && g.daGuardare === 0 && (
                      <p className="font-mono">{g.anteprima.join(" · ")}{g.rilievi > g.anteprima.length ? ` · e altri ${g.rilievi - g.anteprima.length}` : ""}</p>
                    )}
                    {!!g.versioni?.length && (
                      <p>
                        <span className="font-semibold">{vecchio ? "Pacchetti" : "Versioni installate"}:</span> {g.versioni.join(" · ")}
                        {(g.numeroVersioni ?? 0) > g.versioni.length ? ` · e altre ${(g.numeroVersioni ?? 0) - g.versioni.length}` : ""}
                      </p>
                    )}
                    {!g.filtro && g.tipo !== "kernel_vecchio" && <p className="text-muted-foreground">Questi si rivedono dalla vista «Per CVE».</p>}
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
