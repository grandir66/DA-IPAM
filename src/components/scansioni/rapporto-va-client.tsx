"use client";

/**
 * Rapporto della voce VA (tavola approvata da Riccardo il 30/11/2026): solo ciò che ha trovato il VA di Edge, con la
 * gravità e gli apparati che dice Edge. Le stesse righe stanno in Findings insieme a quelle degli altri motori: da qui
 * si aprono là già filtrate. Niente dato proprio: legge `/api/vulnerabilities?motore=edge`.
 */
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Copy, Download, Filter, Loader2, RotateCw, Search } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "next-auth/react";
import { daGuardare as reteDaGuardare } from "@/lib/vuln/copertura-va";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BadgeGravita, BarraStato, Pannello, TesseraNumero, Vuoto } from "@/components/shared/console";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { fetchJson } from "@/lib/fetch-json";
import { dataOra } from "@/lib/hosts/pulizia-testi";
import { cn } from "@/lib/utils";
import type { AggregatedVuln, AggregatedVulnHostRef, ScansioneVaConRilievi, VulnDiHost, VulnHostRow } from "@/lib/db-tenant";
import { prodottoDiRilievo, programmiDeiPacchetti } from "@/lib/vuln/prodotto-da-nome";

/** Il prodotto a schermo: tutti i pacchetti dell'avviso (i primi tre, poi «+N»), o quello ricavato dal nome. */
function nomeProdotto(r: { package_label: string | null; pacchetti?: string[] }): string {
  const p = r.pacchetti ?? [];
  if (p.length === 0) return prodottoDiRilievo(r);
  return p.length > 3 ? `${p.slice(0, 3).join(", ")} +${p.length - 3}` : p.join(", ");
}
import { Stato } from "./stato-va";
import type { QuadroScansioni } from "@/lib/vuln/scansioni-va-regole";

type Gravita = "Critical" | "High" | "Medium" | "Low";
const GRAVITA: Array<{ id: Gravita; nome: string }> = [
  { id: "Critical", nome: "Critiche" },
  { id: "High", nome: "Alte" },
  { id: "Medium", nome: "Medie" },
  { id: "Low", nome: "Basse" },
];
const PER_PAGINA = 50;
const NUOVA = "/vulnerabilities/scansioni?tab=device";
const IN_FINDINGS = "/vulnerabilities?motore=edge";

type Vista = "vulnerabilita" | "prodotto" | "apparato";
const ROTTA: Record<Vista, string> = { vulnerabilita: "/api/vulnerabilities", prodotto: "/api/vulnerabilities", apparato: "/api/vulnerabilities/per-host" };
const RANGO: Record<Gravita, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

/** Un prodotto con le sue vulnerabilità (Riccardo, 07/12/2026): il prodotto si ricava dal nome del test di Edge. */
interface GruppoProdotto {
  prodotto: string;
  piuGrave: Gravita;
  conta: Record<Gravita, number>;
  apparati: number;
  conExploit: number;
  vulns: AggregatedVuln[];
}

function raggruppaPerProdotto(righe: AggregatedVuln[]): GruppoProdotto[] {
  const gruppi = new Map<string, { g: GruppoProdotto; host: Set<string> }>();
  // I pacchetti dello stesso programma sotto un nome solo: due avvisi con un pacchetto in comune sono lo stesso programma.
  const programma = programmiDeiPacchetti(righe.map((v) => v.pacchetti ?? []));
  for (const v of righe) {
    const nome = (v.pacchetti?.[0] != null ? programma.get(v.pacchetti[0]) : undefined) ?? prodottoDiRilievo(v);
    let x = gruppi.get(nome);
    if (!x) gruppi.set(nome, (x = { g: { prodotto: nome, piuGrave: "Low", conta: { Critical: 0, High: 0, Medium: 0, Low: 0 }, apparati: 0, conExploit: 0, vulns: [] }, host: new Set() }));
    x.g.vulns.push(v);
    x.g.conta[v.severity]++;
    if (RANGO[v.severity] > RANGO[x.g.piuGrave]) x.g.piuGrave = v.severity;
    if (v.exploit) x.g.conExploit++;
    for (const id of v.host_ids ?? []) x.host.add(`h:${id}`);
    for (const h of v.hosts_preview) x.host.add(h.host_id != null ? `h:${h.host_id}` : `ip:${h.ip}`);
  }
  return [...gruppi.values()]
    .map(({ g, host }) => ({ ...g, apparati: host.size }))
    .sort((a, b) => RANGO[b.piuGrave] - RANGO[a.piuGrave] || b.conta.Critical - a.conta.Critical || b.vulns.length - a.vulns.length || a.prodotto.localeCompare(b.prodotto));
}

/** Cosa c'è dentro una riga aperta: si legge al primo clic e resta finché non cambia l'elenco. */
type Dentro = { stato: "carico" } | { stato: "errore"; messaggio: string } | { stato: "ok"; apparati?: AggregatedVulnHostRef[]; vulns?: VulnDiHost[] };

/** La freccia che apre la riga: la forma dice se è aperta, non il colore. */
function Apri({ aperta, cosa }: { aperta: boolean; cosa: string }) {
  const Icona = aperta ? ChevronDown : ChevronRight;
  return <span className="mr-1.5 inline-grid size-5 place-items-center rounded border align-middle" aria-label={aperta ? `Chiudi ${cosa}` : `Mostra ${cosa}`}><Icona className="size-3.5" /></span>;
}
const CELLA_DENTRO = "px-3 py-1.5";

/** Un campo del file CSV: fra virgolette, con le virgolette raddoppiate; niente formule per chi lo apre in Excel. */
function campo(v: string | number | null | undefined): string {
  const t = v == null ? "" : String(v);
  return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
}

const NOME_GRAVITA: Record<Gravita, string> = { Critical: "Critica", High: "Alta", Medium: "Media", Low: "Bassa" };
/** Esiti della sonda che non sono una scansione finita bene. */
const ESITO_NON_BUONO: Record<string, string> = { error: "fallita", failed: "fallita", stopped: "fermata", cancelled: "annullata", parziale: "parziale" };

interface Ordine { col: string; dir: "asc" | "desc" }
/** Cosa c'è sotto il tasto destro: il valore da copiare e, se la colonna si può filtrare, il filtro da mettere. */
interface Bersaglio { filtro: "rete" | "scansione" | "gravita" | "cerca" | null; valore: string; mostrato: string }

/** Intestazione su cui si clicca per ordinare: la freccia dice il verso, la colonna scelta è in grassetto. */
function Th({ col, ordine, onOrdina, destra, children }: { col?: string; ordine: Ordine | null; onOrdina: (col: string) => void; destra?: boolean; children: React.ReactNode }) {
  if (!col) return <th className={cn("px-3 py-2 font-medium", destra && "text-right")}>{children}</th>;
  const mio = ordine?.col === col;
  const Freccia = !mio ? ArrowUpDown : ordine.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={cn("px-3 py-2 font-medium", destra && "text-right")} aria-sort={mio ? (ordine.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={cn("inline-flex items-center gap-1 hover:text-foreground", mio && "font-bold text-foreground")} title="Ordina per questa colonna" onClick={() => onOrdina(col)}>
        {children}<Freccia className={cn("size-3.5", !mio && "opacity-40")} />
      </button>
    </th>
  );
}

interface Risposta {
  data: Array<AggregatedVuln | VulnHostRow>;
  total: number;
  totalPages: number;
  severity_rollup: Record<Gravita, number>;
}

export function RapportoVaClient() {
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [edge, setEdge] = useState<QuadroScansioni | null>(null);
  const [edgeLetto, setEdgeLetto] = useState(false);
  const [gravita, setGravita] = useState<Gravita | null>(null);
  const [cerca, setCerca] = useState("");
  const [pagina, setPagina] = useState(1);
  const [vista, setVista] = useState<Vista>("vulnerabilita");
  const [apparati, setApparati] = useState<number | null>(null);
  const [scarico, setScarico] = useState<"fermo" | "in_corso" | "errore">("fermo");
  const { data: session } = useSession();
  const ruolo = (session?.user as { role?: string } | undefined)?.role;
  const amministratore = ruolo === "admin" || ruolo === "superadmin";
  const [sblocco, setSblocco] = useState<number | null>(null);
  const [rete, setRete] = useState<number | null>(null);
  const [scansione, setScansione] = useState<number | null>(null);
  const [ordine, setOrdine] = useState<Ordine | null>(null);
  const [giri, setGiri] = useState<ScansioneVaConRilievi[]>([]);
  const bersaglioRef = useRef<Bersaglio | null>(null);
  const [menu, setMenu] = useState<Bersaglio | null>(null);

  /** I filtri e l'ordine di adesso, per la lettura e per lo scarico. */
  const parametri = useCallback((p: number, quante: number) => {
    const sp = new URLSearchParams({ motore: "edge", page: String(p), pageSize: String(quante) });
    if (gravita) sp.set("severity", gravita);
    if (cerca.trim()) sp.set("search", cerca.trim());
    if (rete != null) sp.set("rete", String(rete));
    if (scansione != null) sp.set("scansione", String(scansione));
    if (ordine) { sp.set("sortBy", ordine.col); sp.set("sortDir", ordine.dir); }
    return sp;
  }, [gravita, cerca, rete, scansione, ordine]);

  const [aperte, setAperte] = useState<ReadonlySet<string>>(new Set());
  const [dentro, setDentro] = useState<Record<string, Dentro>>({});
  const [prodotti, setProdotti] = useState<GruppoProdotto[] | null>(null);

  const leggi = useCallback(async () => {
    setCaricamento(true);
    setAperte(new Set());
    setDentro({});
    if (vista === "prodotto") {
      // Il gruppo si fa su tutte le vulnerabilità dei filtri di adesso, non sulla pagina: si leggono tutte.
      const tutte: AggregatedVuln[] = [];
      let prima: Risposta | null = null;
      for (let p = 1; p <= 50; p++) {
        const r = await fetchJson<Risposta>(`${ROTTA.prodotto}?${parametri(p, 200).toString()}`);
        if (!r.ok) { setErrore(r.message); setCaricamento(false); return; }
        prima ??= r.data;
        tutte.push(...(r.data.data as AggregatedVuln[]));
        if (p >= r.data.totalPages) break;
      }
      const gruppi = raggruppaPerProdotto(tutte);
      setProdotti(gruppi);
      if (prima) setDati({ ...prima, data: tutte, total: gruppi.length, totalPages: 1 });
      setErrore(null);
      setCaricamento(false);
      return;
    }
    const r = await fetchJson<Risposta>(`${ROTTA[vista]}?${parametri(pagina, PER_PAGINA).toString()}`);
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
    setCaricamento(false);
  }, [pagina, parametri, vista]);

  // Le scansioni che hanno lasciato rilievi, per il filtro «Scansione».
  useEffect(() => {
    void fetchJson<{ giri: ScansioneVaConRilievi[] }>("/api/vulnerabilities/scansioni/giri").then((r) => setGiri(r.ok ? r.data.giri : []));
  }, []);

  // Quanti apparati hanno almeno una vulnerabilità del VA: il totale della vista per apparato, senza filtri.
  useEffect(() => {
    void fetchJson<Risposta>("/api/vulnerabilities/per-host?motore=edge&pageSize=1").then((r) => setApparati(r.ok ? r.data.total : null));
  }, []);

  /** Apre o chiude una riga; al primo clic legge cosa c'è dentro (gli apparati di una vulnerabilità, o le vulnerabilità di un apparato). */
  const apri = useCallback((chiave: string, leggiDentro?: () => Promise<Dentro>) => {
    setAperte((a) => { const n = new Set(a); if (n.has(chiave)) n.delete(chiave); else n.add(chiave); return n; });
    if (!leggiDentro) return;
    setDentro((d) => {
      if (d[chiave] && d[chiave].stato !== "errore") return d;
      void leggiDentro().then((esito) => setDentro((x) => ({ ...x, [chiave]: esito })));
      return { ...d, [chiave]: { stato: "carico" } };
    });
  }, []);
  const leggiApparati = (v: AggregatedVuln) => async (): Promise<Dentro> => {
    const r = await fetchJson<{ hosts: AggregatedVulnHostRef[] }>(`/api/vulnerabilities/${encodeURIComponent(v.key)}/hosts`);
    if (!r.ok) return { stato: "errore", messaggio: r.message };
    // Solo ciò che dice Edge, e solo la rete scelta: come la riga da cui si apre.
    const visti = new Set<string>();
    const apparati = r.data.hosts.filter((h) => {
      if (!h.source.startsWith("Edge") || (rete != null && h.network_id !== rete)) return false;
      const k = h.host_id != null ? `h:${h.host_id}` : `ip:${h.ip}`;
      if (visti.has(k)) return false;
      visti.add(k);
      return true;
    });
    return { stato: "ok", apparati };
  };
  const leggiVulns = (h: VulnHostRow) => async (): Promise<Dentro> => {
    const r = await fetchJson<{ vulns: VulnDiHost[] }>(`/api/vulnerabilities/per-host/dettaglio?host=${encodeURIComponent(h.host_key)}`);
    if (!r.ok) return { stato: "errore", messaggio: r.message };
    return { stato: "ok", vulns: r.data.vulns.filter((v) => v.sources.some((f) => f.startsWith("Edge"))) };
  };
  const statoDentro = (chiave: string, colonne: number) => {
    const d = dentro[chiave];
    if (!d || d.stato === "carico") return <tr className="border-b bg-muted/40"><td colSpan={colonne} className="px-10 py-2 text-muted-foreground">Lettura in corso…</td></tr>;
    if (d.stato === "errore") return <tr className="border-b bg-muted/40"><td colSpan={colonne} className="px-10 py-2 font-semibold">✕ Non letto: {d.messaggio}</td></tr>;
    return null;
  };
  /** Gli apparati che hanno una vulnerabilità, sotto la sua riga. */
  const rigaApparati = (v: AggregatedVuln, chiave: string, colonne: number) => {
    const d = dentro[chiave];
    if (!d || d.stato !== "ok") return statoDentro(chiave, colonne);
    const lista = d.apparati ?? [];
    return (
      <tr className="border-b bg-muted/40">
        <td colSpan={colonne} className="py-2 pl-10 pr-3">
          {lista.length === 0 ? <span className="text-muted-foreground">Nessun apparato letto per questa vulnerabilità.</span> : (
            <table className="w-full max-w-[72rem] text-[13px]">
              <thead className="text-left text-muted-foreground"><tr><th className={cn(CELLA_DENTRO, "font-medium")}>Apparato</th><th className={cn(CELLA_DENTRO, "font-medium")}>Indirizzo</th><th className={cn(CELLA_DENTRO, "font-medium")}>Rete</th><th className={cn(CELLA_DENTRO, "font-medium")}>Gravità qui</th><th className={cn(CELLA_DENTRO, "font-medium")}>Vista il</th></tr></thead>
              <tbody>
                {lista.map((h) => (
                  <tr key={`${h.host_id ?? ""}-${h.ip}`} className="border-t">
                    <td className={cn(CELLA_DENTRO, "font-semibold")}>{h.host_id != null ? <Link href={`/hosts/${h.host_id}`} className="hover:underline">{h.hostname ?? h.ip}</Link> : h.hostname ?? "non in inventario"}</td>
                    <td className={cn(CELLA_DENTRO, "font-mono")}>{h.ip}</td>
                    <td className={CELLA_DENTRO}>{h.network_name ?? "—"}</td>
                    <td className={CELLA_DENTRO}>{(GRAVITA.some((g) => g.id === h.severity)) ? <BadgeGravita gravita={h.severity as Gravita} /> : h.severity}</td>
                    <td className={cn(CELLA_DENTRO, "whitespace-nowrap")}>{dataOra(h.scanned_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </td>
      </tr>
    );
  };

  /** Scarica tutto ciò che la vista mostra con i filtri di adesso, non solo la pagina aperta. */
  const scarica = useCallback(async () => {
    setScarico("in_corso");
    const righe: string[] = [];
    if (vista === "prodotto") {
      righe.push(["Prodotto", "Più grave", "Vulnerabilità", "Critiche", "Alte", "Medie", "Basse", "Apparati", "CVE"].map(campo).join(";"));
      for (const g of prodotti ?? []) righe.push([g.prodotto, g.piuGrave, g.vulns.length, g.conta.Critical, g.conta.High, g.conta.Medium, g.conta.Low, g.apparati, g.vulns.map((v) => v.cve_id ?? "senza CVE").join(" ")].map(campo).join(";"));
    } else {
    righe.push((vista === "vulnerabilita"
      ? ["Gravità", "CVSS", "CVE", "Cosa riguarda", "Apparati", "Exploit noto", "Vista il"]
      : ["Apparato", "Indirizzo", "Rete", "Più grave", "Critiche", "Alte", "Medie", "Basse", "Totale", "Vista il"]).map(campo).join(";"));
    for (let p = 1; p <= 50; p++) {
      const r = await fetchJson<Risposta>(`${ROTTA[vista]}?${parametri(p, 200).toString()}`);
      if (!r.ok) { setScarico("errore"); return; }
      for (const x of r.data.data) {
        if (vista === "vulnerabilita") {
          const v = x as AggregatedVuln;
          righe.push([v.severity, v.cvss_score, v.cve_id, v.package_label, v.host_count, v.exploit ? "sì" : "no", dataOra(v.latest_scanned_at)].map(campo).join(";"));
        } else {
          const h = x as VulnHostRow;
          righe.push([h.hostname, h.ip, h.network_name, h.top_severity, h.counts.Critical, h.counts.High, h.counts.Medium, h.counts.Low, h.vuln_count, dataOra(h.latest_scanned_at)].map(campo).join(";"));
        }
      }
      if (p >= r.data.totalPages) break;
    }
    }
    const url = URL.createObjectURL(new Blob(["\uFEFF" + righe.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `rapporto-va-${vista === "vulnerabilita" ? "vulnerabilita" : vista === "prodotto" ? "prodotti" : "apparati"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setScarico("fermo");
  }, [vista, parametri, prodotti]);

  useEffect(() => {
    const t = setTimeout(() => void leggi(), 250);
    return () => clearTimeout(t);
  }, [leggi]);

  // Lo stato di Edge e l'ultima scansione: una lettura sola; se non riesce la riga di stato lo dice, il rapporto resta.
  // Edge risponde in secondi (chiede rete per rete): prima l'ultimo quadro tenuto dal server, poi quello fresco.
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const r = await fetchJson<QuadroScansioni & { _memoria?: boolean }>("/api/vulnerabilities/scansioni?memoria=1");
      if (!vivo) return;
      setEdge(r.ok ? r.data : null);
      if (!r.ok) { setEdgeLetto(true); return; }
      if (r.data._memoria) {
        const f = await fetchJson<QuadroScansioni>("/api/vulnerabilities/scansioni");
        if (vivo && f.ok) setEdge(f.data);
      }
      if (vivo) setEdgeLetto(true);
    })();
    return () => { vivo = false; };
  }, []);

  const ultima = edge?.reti.map((r) => r.ultimaVa).filter((d): d is string => !!d).sort().at(-1) ?? null;
  const statoEdge = edge?.edge.stato;
  const rollup = dati?.severity_rollup;
  const filtrata = gravita !== null || cerca.trim() !== "" || rete !== null || scansione !== null;
  // Le reti che hanno perso una scansione: bloccate dalla sentinella, o con l'ultima non finita bene (Riccardo,
  // 03/12/2026: «se si verifica un blocco deve essere chiaramente indicato cosa è successo»).
  const daGuardare = (edge?.reti ?? []).filter((r) => reteDaGuardare(r.copertura?.stato));
  const sblocca = async (id: number, nome: string) => {
    setSblocco(id);
    const r = await fetchJson<{ ok: boolean }>(`/api/networks/${id}/blocco-va`, { method: "DELETE" });
    if (r.ok) {
      toast.success(`${nome} sbloccata: la prossima scansione pianificata parte, oppure lanciala da Nuova scansione`);
      const q = await fetchJson<QuadroScansioni>("/api/vulnerabilities/scansioni");
      if (q.ok) setEdge(q.data);
    } else toast.error(r.message);
    setSblocco(null);
  };
  const ordina = (col: string) => {
    setOrdine((o) => (o?.col === col ? (o.dir === "desc" ? { col, dir: "asc" } : null) : { col, dir: "desc" }));
    setPagina(1);
  };
  const togliFiltri = () => { setGravita(null); setCerca(""); setRete(null); setScansione(null); setPagina(1); };
  const applica = (b: Bersaglio) => {
    if (b.filtro === "rete") setRete(Number(b.valore));
    else if (b.filtro === "scansione") setScansione(Number(b.valore));
    else if (b.filtro === "gravita") setGravita(b.valore as Gravita);
    else if (b.filtro === "cerca") setCerca(b.valore);
    setPagina(1);
  };
  const punta = (filtro: Bersaglio["filtro"], valore: string | number | null | undefined, mostrato: string | number | null | undefined) => () => {
    bersaglioRef.current = { filtro: valore == null || valore === "" ? null : filtro, valore: valore == null ? "" : String(valore), mostrato: mostrato == null ? "" : String(mostrato) };
  };
  const nomeGiro = (g: ScansioneVaConRilievi) => `${dataOra(g.started_at)} · ${g.rete ?? "rete non nota"} · ${g.apparati} apparati${g.status && ESITO_NON_BUONO[g.status.toLowerCase()] ? ` · ${ESITO_NON_BUONO[g.status.toLowerCase()]}` : ""}`;
  const scelta = "h-9 max-w-[22rem] rounded-md border bg-background px-2 text-[13px]";
  const menuTastoDestro = (
    <ContextMenuContent>
      {menu && (
        <>
          <ContextMenuLabel className="max-w-80 truncate">{menu.mostrato || "—"}</ContextMenuLabel>
          {menu.filtro && <ContextMenuItem onClick={() => applica(menu)}><Filter className="h-3.5 w-3.5" />Mostra solo questo valore</ContextMenuItem>}
          {menu.mostrato.trim() !== "" && (
            <ContextMenuItem onClick={() => { void navigator.clipboard?.writeText(menu.mostrato).then(() => toast.success("Copiato")).catch(() => toast.error("Il browser non permette di copiare")); }}>
              <Copy className="h-3.5 w-3.5" />Copia il valore
            </ContextMenuItem>
          )}
        </>
      )}
    </ContextMenuContent>
  );
  const apriMenu = (a: boolean) => { setMenu(a ? bersaglioRef.current : null); if (!a) bersaglioRef.current = null; };

  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">VA: rapporto delle vulnerabilità</h1>
      <BarraStato
        acceso={statoEdge === "acceso"}
        titolo="Edge"
        stato={statoEdge === "acceso" ? "collegato" : statoEdge === "non_risponde" ? "non risponde" : statoEdge === "spento" ? "spento" : edgeLetto ? "stato non letto" : "lettura in corso…"}
        dettagli={[edge?.edge.nome ?? null, ultima ? `ultima scansione ${dataOra(ultima)}` : edge ? "nessuna scansione fatta" : null].filter((d): d is string => !!d)}
        azioni={
          <>
            <Button size="sm" variant="ghost" disabled={caricamento} onClick={() => void leggi()}>
              {caricamento ? <Loader2 className="size-4 animate-spin" /> : <RotateCw className="size-4" />} Rileggi
            </Button>
            <Button size="sm" variant="outline" disabled={scarico === "in_corso" || !dati || dati.total === 0} onClick={() => void scarica()} title="Un file CSV con tutte le righe dei filtri di adesso">
              {scarico === "in_corso" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} {scarico === "errore" ? "Scarico non riuscito: riprova" : "Scarica rapporto"}
            </Button>
            <Button size="sm" nativeButton={false} render={<Link href={NUOVA} />}>Nuova scansione</Button>
          </>
        }
      />

      {daGuardare.length > 0 && (
        <div role="alert" className="rounded-xl border-2 border-foreground bg-card p-3">
          <p className="text-sm font-bold">▲ {daGuardare.length === 1 ? "Una rete non ha una scansione buona" : `${daGuardare.length} reti non hanno una scansione buona`}: i dati qui sotto, per quelle reti, sono dell&apos;ultima scansione riuscita.</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
            {daGuardare.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold">{r.nome}</span>
                {r.copertura?.stato === "bloccata"
                  ? <Stato tono="errore">✕ Bloccata{r.blocco ? ` dal ${dataOra(r.blocco.bloccata_at)}: ${r.blocco.motivo}` : ""}. Non parte più finché non si sblocca.</Stato>
                  : r.copertura?.stato === "scaduta"
                    ? <Stato tono="errore">✕ Scaduta: il giro previsto il {dataOra(r.copertura.ultimoPrevisto)} non c&apos;è stato{r.ultimaVaErrore ? ` (${r.ultimaVaErrore})` : ""}</Stato>
                    : <Stato tono="avviso">▲ Ultima scansione {ESITO_NON_BUONO[(r.ultimaVaStato ?? "").toLowerCase()] ?? "non riuscita"} il {dataOra(r.ultimaVa)}{r.ultimaVaErrore ? `: ${r.ultimaVaErrore}` : ""}</Stato>}
                <span className="text-muted-foreground">{r.copertura?.ultimaBuona ? `ultima buona ${dataOra(r.copertura.ultimaBuona)}, ${r.copertura.giorniDallaBuona} giorni fa` : "nessuna scansione buona"}</span>
                {r.copertura?.stato === "bloccata" && amministratore
                  ? <Button size="sm" variant="outline" disabled={sblocco !== null} onClick={() => void sblocca(r.id, r.nome)}>{sblocco === r.id ? "Sblocco…" : "Sblocca la rete"}</Button>
                  : <Link href={NUOVA} className="font-semibold text-cian-testo hover:underline">Vai a Nuova scansione ›</Link>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {GRAVITA.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={gravita === g.id}
            title={gravita === g.id ? "Togli il filtro" : `Mostra solo le ${g.nome.toLowerCase()}`}
            className={cn("rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", gravita === g.id && "ring-2 ring-foreground")}
            onClick={() => { setGravita(gravita === g.id ? null : g.id); setPagina(1); }}
          >
            <TesseraNumero titolo={g.nome} valore={rollup ? rollup[g.id] : null} icona={<BadgeGravita gravita={g.id} />} />
          </button>
        ))}
        <TesseraNumero titolo="Apparati colpiti" valore={apparati} />
      </div>

      <Pannello
        titolo={vista === "vulnerabilita" ? "Vulnerabilità trovate dal VA" : vista === "prodotto" ? "Prodotti con vulnerabilità trovate dal VA" : "Apparati con vulnerabilità trovate dal VA"}
        conteggio={dati?.total}
        sottotitolo={vista === "prodotto" ? "Il prodotto è il programma dei pacchetti che dice l'avviso, o è ricavato dal nome del controllo di Edge. Clic su una riga: le sue vulnerabilità e gli apparati." : vista === "apparato" ? "Dell'ultima scansione di ogni rete. Clic su una riga: i prodotti e le CVE di quell'apparato." : "Dell'ultima scansione di ogni rete, con la gravità che dà Edge. Clic su una riga: gli apparati che ce l'hanno."}
        azioni={
          <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex" role="group" aria-label="Come raggruppare">
            {([["vulnerabilita", "Per vulnerabilità"], ["prodotto", "Per prodotto"], ["apparato", "Per apparato"]] as const).map(([id, nome], i) => (
              <button
                key={id}
                type="button"
                aria-pressed={vista === id}
                className={cn("h-9 border px-3 text-[13px] font-semibold", i === 0 ? "rounded-l-md" : i === 2 ? "-ml-px rounded-r-md" : "-ml-px", vista === id ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted")}
                onClick={() => { if (vista !== id) { setDati(null); setProdotti(null); setVista(id); setOrdine(null); setPagina(1); } }}
              >
                {nome}
              </button>
            ))}
          </span>
          <select aria-label="Rete" value={rete ?? ""} onChange={(e) => { setRete(e.target.value ? Number(e.target.value) : null); setPagina(1); }} className={scelta}>
            <option value="">Rete: tutte</option>
            {(edge?.reti ?? []).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
          <select aria-label="Scansione" value={scansione ?? ""} onChange={(e) => { setScansione(e.target.value ? Number(e.target.value) : null); setPagina(1); }} className={scelta}>
            <option value="">Scansione: l&apos;ultima di ogni rete</option>
            {giri.map((g) => <option key={g.id} value={g.id}>{nomeGiro(g)}</option>)}
          </select>
          {filtrata && <Button size="sm" variant="outline" onClick={togliFiltri}>Togli i filtri</Button>}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Cerca" placeholder="CVE, nome o indirizzo" className="h-9 w-56 pl-8" value={cerca} onChange={(e) => { setCerca(e.target.value); setPagina(1); }} />
          </div>
          </div>
        }
        piede={
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-muted-foreground">Clic su una riga: mostra cosa contiene. Clic su un&apos;intestazione: ordina. Tasto destro su una cella: mostra solo quel valore, o copialo. Queste righe sono anche in Findings.</span>
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={IN_FINDINGS} />}>Apri in Findings ›</Button>
          </div>
        }
        corpoClassName="p-0"
      >
        {errore ? (
          <div className="p-3"><LoadError what="il rapporto del VA" message={errore} onRetry={() => void leggi()} /></div>
        ) : !dati ? (
          <p className="p-4 text-[13px] text-muted-foreground">Lettura in corso…</p>
        ) : dati.data.length === 0 ? (
          <div className="p-3">
            <Vuoto
              titolo={filtrata ? "Nessuna vulnerabilità con questo filtro" : "Il VA non ha ancora trovato niente"}
              testo={filtrata ? "Togli il filtro o cambia la ricerca." : "Il rapporto si riempie dopo la prima scansione."}
              azione={filtrata ? undefined : <Link href={NUOVA} className="text-sm font-semibold text-cian-testo hover:underline">Nuova scansione ›</Link>}
            />
          </div>
        ) : vista === "prodotto" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Prodotto</th>
                  <th className="px-3 py-2 font-medium">Più grave</th>
                  <th className="px-3 py-2 text-right font-medium">Vulnerabilità</th>
                  <th className="px-3 py-2 text-right font-medium">Critiche</th>
                  <th className="px-3 py-2 text-right font-medium">Alte</th>
                  <th className="px-3 py-2 text-right font-medium">Medie</th>
                  <th className="px-3 py-2 text-right font-medium">Basse</th>
                  <th className="px-3 py-2 text-right font-medium">Apparati</th>
                  <th className="px-3 py-2 text-right font-medium">Con exploit noto</th>
                </tr>
              </thead>
              <tbody>
                {(prodotti ?? []).map((g) => {
                  const kp = `p:${g.prodotto}`;
                  return (
                    <Fragment key={kp}>
                      <tr className="cursor-pointer border-b hover:bg-muted/50" aria-expanded={aperte.has(kp)} onClick={() => apri(kp)}>
                        <td className="px-3 py-2 font-semibold"><Apri aperta={aperte.has(kp)} cosa="le vulnerabilità del prodotto" />{g.prodotto}</td>
                        <td className="px-3 py-2"><BadgeGravita gravita={g.piuGrave} /></td>
                        <td className="px-3 py-2 text-right font-mono">{g.vulns.length}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.conta.Critical}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.conta.High}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.conta.Medium}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.conta.Low}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.apparati}</td>
                        <td className="px-3 py-2 text-right font-mono">{g.conExploit}</td>
                      </tr>
                      {aperte.has(kp) && (
                        <tr className="border-b bg-muted/40">
                          <td colSpan={9} className="py-2 pl-10 pr-3">
                            <table className="w-full text-[13px]">
                              <thead className="text-left text-muted-foreground"><tr><th className={cn(CELLA_DENTRO, "font-medium")}>Gravità</th><th className={cn(CELLA_DENTRO, "font-medium")}>CVSS</th><th className={cn(CELLA_DENTRO, "font-medium")}>Vulnerabilità</th><th className={cn(CELLA_DENTRO, "font-medium")}>Pacchetti</th><th className={cn(CELLA_DENTRO, "font-medium")}>Cosa riguarda</th><th className={cn(CELLA_DENTRO, "text-right font-medium")}>Apparati</th><th className={cn(CELLA_DENTRO, "font-medium")}>Exploit noto</th></tr></thead>
                              <tbody>
                                {g.vulns.map((v) => {
                                  const kv = `${kp}|${v.key}`;
                                  return (
                                    <Fragment key={kv}>
                                      <tr className="cursor-pointer border-t hover:bg-muted" aria-expanded={aperte.has(kv)} onClick={() => apri(kv, leggiApparati(v))}>
                                        <td className={cn(CELLA_DENTRO, "whitespace-nowrap")}><Apri aperta={aperte.has(kv)} cosa="gli apparati" /><BadgeGravita gravita={v.severity} /></td>
                                        <td className={cn(CELLA_DENTRO, "font-mono")}>{v.cvss_score != null ? v.cvss_score.toFixed(1) : "—"}</td>
                                        <td className={cn(CELLA_DENTRO, "font-mono")}>{v.cve_id ?? "senza CVE"}</td>
                                        <td className={cn(CELLA_DENTRO, "max-w-[30rem] truncate")} title={v.pacchetti?.join(", ")}>{v.pacchetti?.length ? nomeProdotto(v) : "—"}</td>
                                        <td className={cn(CELLA_DENTRO, "max-w-[30rem] truncate")} title={v.package_label ?? undefined}>{v.package_label ?? "—"}</td>
                                        <td className={cn(CELLA_DENTRO, "text-right font-mono")}>{v.host_count}</td>
                                        <td className={CELLA_DENTRO}>{v.exploit ? "sì" : "—"}</td>
                                      </tr>
                                      {aperte.has(kv) && rigaApparati(v, kv, 7)}
                                    </Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : vista === "apparato" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <Th col="hostname" ordine={ordine} onOrdina={ordina}>Apparato</Th>
                  <Th col="ip" ordine={ordine} onOrdina={ordina}>Indirizzo</Th>
                  <Th col="network" ordine={ordine} onOrdina={ordina}>Rete</Th>
                  <Th col="severity" ordine={ordine} onOrdina={ordina}>Più grave</Th>
                  <Th col="critical" ordine={ordine} onOrdina={ordina} destra>Critiche</Th>
                  <Th col="high" ordine={ordine} onOrdina={ordina} destra>Alte</Th>
                  <Th col="medium" ordine={ordine} onOrdina={ordina} destra>Medie</Th>
                  <Th col="low" ordine={ordine} onOrdina={ordina} destra>Basse</Th>
                  <Th col="vuln_count" ordine={ordine} onOrdina={ordina} destra>Totale</Th>
                  <Th col="latest_scanned_at" ordine={ordine} onOrdina={ordina}>Vista il</Th>
                </tr>
              </thead>
              <ContextMenu open={menu !== null} onOpenChange={apriMenu}>
                <ContextMenuTrigger render={<tbody />}>
                  {(dati.data as VulnHostRow[]).map((h) => (
                    <Fragment key={h.host_key}>
                    <tr className="cursor-pointer border-b hover:bg-muted/50" aria-expanded={aperte.has(h.host_key)} onClick={() => apri(h.host_key, leggiVulns(h))}>
                      <td className="px-3 py-2 font-semibold" onContextMenu={punta("cerca", h.hostname ?? h.ip, h.hostname ?? h.ip)}>
                        <Apri aperta={aperte.has(h.host_key)} cosa="le vulnerabilità dell'apparato" />
                        {h.host_id != null ? <Link href={`/hosts/${h.host_id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{h.hostname ?? h.ip}</Link> : h.hostname ?? "non in inventario"}
                      </td>
                      <td className="px-3 py-2 font-mono" onContextMenu={punta("cerca", h.ip, h.ip)}>{h.ip}</td>
                      <td className="px-3 py-2" onContextMenu={punta("rete", h.network_id, h.network_name)}>{h.network_name ?? "—"}</td>
                      <td className="px-3 py-2" onContextMenu={punta("gravita", h.top_severity, NOME_GRAVITA[h.top_severity])}><BadgeGravita gravita={h.top_severity} /></td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, h.counts.Critical)}>{h.counts.Critical}</td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, h.counts.High)}>{h.counts.High}</td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, h.counts.Medium)}>{h.counts.Medium}</td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, h.counts.Low)}>{h.counts.Low}</td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, h.vuln_count)}>{h.vuln_count}</td>
                      <td className="px-3 py-2 whitespace-nowrap" onContextMenu={punta("scansione", h.scan_run_id, dataOra(h.latest_scanned_at))} title={h.scan_run_id != null ? "Tasto destro: solo questa scansione" : undefined}>{dataOra(h.latest_scanned_at)}</td>
                    </tr>
                    {aperte.has(h.host_key) && (() => {
                      const d = dentro[h.host_key];
                      if (!d || d.stato !== "ok") return statoDentro(h.host_key, 10);
                      const lista = d.vulns ?? [];
                      return (
                        <tr className="border-b bg-muted/40">
                          <td colSpan={10} className="py-2 pl-10 pr-3">
                            {lista.length === 0 ? <span className="text-muted-foreground">Nessuna vulnerabilità del VA letta per questo apparato.</span> : (
                              <table className="w-full text-[13px]">
                                <thead className="text-left text-muted-foreground"><tr><th className={cn(CELLA_DENTRO, "font-medium")}>Gravità</th><th className={cn(CELLA_DENTRO, "font-medium")}>CVSS</th><th className={cn(CELLA_DENTRO, "font-medium")}>Prodotto</th><th className={cn(CELLA_DENTRO, "font-medium")}>Vulnerabilità</th><th className={cn(CELLA_DENTRO, "font-medium")}>Cosa riguarda</th><th className={cn(CELLA_DENTRO, "font-medium")}>Porte</th><th className={cn(CELLA_DENTRO, "font-medium")}>Exploit noto</th></tr></thead>
                                <tbody>
                                  {lista.map((v) => (
                                    <tr key={v.key} className="border-t">
                                      <td className={CELLA_DENTRO}><BadgeGravita gravita={v.severity} /></td>
                                      <td className={cn(CELLA_DENTRO, "font-mono")}>{v.cvss_score != null ? v.cvss_score.toFixed(1) : "—"}</td>
                                      <td className={cn(CELLA_DENTRO, "font-semibold")} title={v.pacchetti?.join(", ")}>{nomeProdotto(v)}</td>
                                      <td className={cn(CELLA_DENTRO, "font-mono")}>{v.cve_id ?? "senza CVE"}</td>
                                      <td className={cn(CELLA_DENTRO, "max-w-[34rem] truncate")} title={v.package_label ?? undefined}>{v.package_label ?? "—"}</td>
                                      <td className={cn(CELLA_DENTRO, "font-mono")}>{v.ports.length > 0 ? v.ports.join(", ") : "—"}</td>
                                      <td className={CELLA_DENTRO}>{v.exploit ? "sì" : "—"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      );
                    })()}
                    </Fragment>
                  ))}
                </ContextMenuTrigger>
                {menuTastoDestro}
              </ContextMenu>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <Th col="severity" ordine={ordine} onOrdina={ordina}>Gravità</Th>
                  <Th col="cvss" ordine={ordine} onOrdina={ordina}>CVSS</Th>
                  <Th col="cve_id" ordine={ordine} onOrdina={ordina}>Vulnerabilità</Th>
                  <Th col="package" ordine={ordine} onOrdina={ordina}>Prodotto</Th>
                  <Th ordine={ordine} onOrdina={ordina}>Cosa riguarda</Th>
                  <Th col="host_count" ordine={ordine} onOrdina={ordina} destra>Apparati</Th>
                  <Th col="exploit" ordine={ordine} onOrdina={ordina}>Exploit noto</Th>
                  <Th col="latest_scanned_at" ordine={ordine} onOrdina={ordina}>Vista il</Th>
                </tr>
              </thead>
              <ContextMenu open={menu !== null} onOpenChange={apriMenu}>
                <ContextMenuTrigger render={<tbody />}>
                  {(dati.data as AggregatedVuln[]).map((v) => (
                    <Fragment key={v.key}>
                    <tr className="cursor-pointer border-b hover:bg-muted/50" aria-expanded={aperte.has(v.key)} onClick={() => apri(v.key, leggiApparati(v))}>
                      <td className="whitespace-nowrap px-3 py-2" onContextMenu={punta("gravita", v.severity, NOME_GRAVITA[v.severity])}><Apri aperta={aperte.has(v.key)} cosa="gli apparati" /><BadgeGravita gravita={v.severity} /></td>
                      <td className="px-3 py-2 font-mono" onContextMenu={punta(null, null, v.cvss_score != null ? v.cvss_score.toFixed(1) : "")}>{v.cvss_score != null ? v.cvss_score.toFixed(1) : "—"}</td>
                      <td className="px-3 py-2 font-mono" onContextMenu={punta("cerca", v.cve_id, v.cve_id)}>{v.cve_id ?? "senza CVE"}</td>
                      <td className="px-3 py-2 font-semibold" title={v.pacchetti?.join(", ")} onContextMenu={punta("cerca", prodottoDiRilievo(v), prodottoDiRilievo(v))}>{nomeProdotto(v)}</td>
                      <td className="max-w-[32rem] truncate px-3 py-2" title={v.package_label ?? undefined} onContextMenu={punta("cerca", v.package_label, v.package_label)}>{v.package_label ?? "—"}</td>
                      <td className="px-3 py-2 text-right font-mono" onContextMenu={punta(null, null, v.host_count)}>{v.host_count}</td>
                      <td className="px-3 py-2" onContextMenu={punta(null, null, v.exploit ? "sì" : "no")}>{v.exploit ? "sì" : "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap" onContextMenu={punta(null, null, dataOra(v.latest_scanned_at))}>{dataOra(v.latest_scanned_at)}</td>
                    </tr>
                    {aperte.has(v.key) && rigaApparati(v, v.key, 8)}
                    </Fragment>
                  ))}
                </ContextMenuTrigger>
                {menuTastoDestro}
              </ContextMenu>
            </table>
          </div>
        )}
      </Pannello>
      {dati && dati.totalPages > 1 && <Pagination page={pagina} totalPages={dati.totalPages} onPageChange={setPagina} />}
    </div>
  );
}
