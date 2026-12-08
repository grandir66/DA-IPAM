"use client";

/**
 * Findings — vista «Tabella completa» (Riccardo, 02/12/2026: «una tabella aggiuntiva che mostra tutto quanto, con la
 * possibilità di filtrare con il tasto destro… e con anche una ricerca completa per un valore qualunque»; tavola
 * `docs/superpowers/plans/2026-12-02-findings-tabella-tavola.html`).
 *
 * Una riga = un rilievo su una macchina. Ricerca, filtri, ordine e pagine li fa il server (`GET /api/rilievi?tabella=1`,
 * `lib/rilievi/tabella.ts`): le righe sono decine di migliaia. Il tasto destro su una cella è lo stesso gesto di «Porte
 * degli switch»: «Mostra solo», «Nascondi», «Copia», e dove serve un collegamento.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { Copy, EyeOff, Filter, Search, X } from "lucide-react";
import { fetchJson } from "@/lib/fetch-json";
import type { ElencoRilievi } from "@/lib/rilievi/tipi";
import type { ColonnaTabella, FiltroTabella, OrdineTabella, RigaTabella } from "@/lib/rilievi/tabella";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { EsportaElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { BadgeTriage, TRIAGE_UI } from "@/components/shared/triage-riga";
import { SortableTableHead, type SortDirection } from "@/components/shared/sortable-table-head";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const PER_PAGINA = 100;

const NOME_COLONNA: Record<ColonnaTabella, string> = {
  programma: "Programma", versione: "Versione", macchina: "Macchina", rete: "Rete", cve: "CVE", gravita: "Gravità", sfruttata: "Sfruttata", fonte: "Vista da", stato: "A che punto",
};
const GRAVITA: Record<string, string> = { Critical: "Critica", High: "Alta", Medium: "Media", Low: "Bassa" };
const SFRUTTATA: Record<string, string> = { kev: "sfruttata attivamente", edb: "exploit pubblico", "": "né sfruttata né con exploit" };

/** Il valore di un filtro com'è scritto a schermo: i codici diventano parole, il vuoto si dice. */
function aParole(colonna: ColonnaTabella, valore: string): string {
  if (colonna === "gravita") return GRAVITA[valore] ?? valore;
  if (colonna === "sfruttata") return SFRUTTATA[valore] ?? valore;
  if (colonna === "stato") return TRIAGE_UI[valore as keyof typeof TRIAGE_UI]?.parola ?? valore;
  return valore === "" ? "(nessuno)" : valore;
}

interface Bersaglio {
  riga: RigaTabella;
  colonna: ColonnaTabella | null;
  valore: string;
  mostrato: string;
}

/** Le righe del CSV di `/api/rilievi` (ogni cella fra virgolette, `;`, CRLF); l'apostrofo anti-formula si toglie. */
function righeDaCsv(testo: string): string[][] {
  const righe: string[][] = [];
  for (const riga of testo.replace(/^\uFEFF/, "").split("\r\n")) {
    if (!riga) continue;
    const celle = riga.slice(1, -1).split('";"').map((c) => c.replace(/""/g, '"').replace(/^'(?=[=+\-@])/, ""));
    righe.push(celle);
  }
  return righe;
}

const COLONNE_REPORT: ColonnaEsporta<string[]>[] = [
  "Programma", "Versione", "Macchina", "IP", "Rete", "CVE o rilievo", "Gravità", "Sfruttata", "Vista da", "A che punto", "Vista",
].map((titolo, i) => ({ titolo, mono: titolo === "IP", valore: (r: string[]) => r[i] ?? null }));

export function TabellaCompleta({
  potenziali,
  onProgramma,
  onCve,
}: {
  potenziali: boolean;
  /** Apre «Cosa aggiornare» su un programma, e «Per CVE» su una CVE. */
  onProgramma: (nome: string) => void;
  onCve: (codice: string) => void;
}) {
  const [righe, setRighe] = useState<RigaTabella[] | null>(null);
  const [totale, setTotale] = useState(0);
  const [senzaFiltri, setSenzaFiltri] = useState(0);
  const [errore, setErrore] = useState<string | null>(null);
  const [scritto, setScritto] = useState("");
  const [cerca, setCerca] = useState("");
  const [filtri, setFiltri] = useState<FiltroTabella[]>([]);
  const [ordina, setOrdina] = useState<OrdineTabella | "">("");
  const [verso, setVerso] = useState<SortDirection>("desc");
  const [pagina, setPagina] = useState(1);
  const bersaglioRef = useRef<Bersaglio | null>(null);
  const [menu, setMenu] = useState<Bersaglio | null>(null);
  const richiesta = useRef(0);

  // La ricerca parte 400 ms dopo l'ultimo tasto e riporta alla prima pagina nello stesso passo.
  useEffect(() => {
    const id = setTimeout(() => {
      if (scritto !== cerca) { setCerca(scritto); setPagina(1); }
    }, 400);
    return () => clearTimeout(id);
  }, [scritto, cerca]);

  /** I parametri della richiesta: gli stessi per la pagina e per il CSV. */
  const parametri = useCallback((): URLSearchParams => {
    const sp = new URLSearchParams({ tabella: "1", pageSize: "1" });
    if (potenziali) sp.set("potenziali", "1");
    if (cerca.trim()) sp.set("tq", cerca.trim());
    for (const f of filtri) sp.append("tf", `${f.colonna}|${f.escludi ? "!" : "="}|${f.valore}`);
    if (ordina) { sp.set("tordina", ordina); sp.set("tverso", verso); }
    return sp;
  }, [potenziali, cerca, filtri, ordina, verso]);

  const leggi = useCallback(async () => {
    const id = ++richiesta.current;
    const sp = parametri();
    sp.set("tpage", String(pagina));
    const r = await fetchJson<ElencoRilievi>(`/api/rilievi?${sp}`, { cache: "no-store" });
    if (id !== richiesta.current) return;
    if (!r.ok) { setErrore(r.message); return; }
    setErrore(null);
    setRighe(r.data.tabella?.righe ?? []);
    setTotale(r.data.tabella?.totale ?? 0);
    setSenzaFiltri(r.data.tabella?.totaleSenzaFiltri ?? 0);
  }, [parametri, pagina]);

  useEffect(() => {
    void leggi();
    return () => { richiesta.current += 1; };
  }, [leggi]);

  function filtra(f: FiltroTabella) {
    setFiltri((prima) => [...prima.filter((x) => !(x.colonna === f.colonna && x.valore === f.valore)), f]);
    setPagina(1);
  }
  function togli(f: FiltroTabella) {
    setFiltri((prima) => prima.filter((x) => x !== f));
    setPagina(1);
  }
  function ordinaPer(colonna: string) {
    const c = colonna as OrdineTabella;
    if (c === ordina) setVerso((v) => (v === "asc" ? "desc" : "asc"));
    else {
      setOrdina(c);
      setVerso(c === "gravita" || c === "sfruttata" || c === "visto" ? "desc" : "asc");
    }
    setPagina(1);
  }

  const conFiltri = filtri.length > 0 || cerca.trim() !== "";
  const pagine = Math.max(1, Math.ceil(totale / PER_PAGINA));
  const testa = (id: OrdineTabella, nome: string, classe?: string) => (
    <SortableTableHead columnId={id} sortColumn={ordina} sortDirection={verso} onSort={ordinaPer} className={classe}>{nome}</SortableTableHead>
  );

  return (
    <Pannello
      titolo="Tabella completa"
      conteggio={totale}
      azioni={
        <div className="flex flex-wrap items-center gap-2">
          {conFiltri && <span className="text-[13px] text-muted-foreground">di {senzaFiltri.toLocaleString("it-IT")}</span>}
          <div className="relative">
            <Search className="absolute top-2 left-2 h-4 w-4 text-muted-foreground" />
            <Input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Cerca un valore qualunque: programma, macchina, IP, CVE…" aria-label="Cerca" className="h-8 w-96 pl-8" />
          </div>
          <EsportaElenco<string[]>
            titolo={potenziali ? "Vulnerabilità, con le CVE potenziali" : "Vulnerabilità"}
            nomeFile="vulnerabilita"
            colonne={COLONNE_REPORT}
            righe={async () => {
              // La rotta ha già la lettura di tutte le righe filtrate, con gli stati a parole: si riusa quella.
              const res = await fetch(`/api/rilievi?${parametri()}&formato=csv`, { cache: "no-store" });
              if (!res.ok) throw new Error(`lettura dell'elenco non riuscita (${res.status})`);
              return righeDaCsv(await res.text()).slice(1);
            }}
            filtri={[
              cerca.trim() && `Ricerca: «${cerca.trim()}»`,
              ...filtri.map((f) => `${NOME_COLONNA[f.colonna]}${f.escludi ? " diverso da" : ":"} ${aParole(f.colonna, f.valore)}`),
            ]}
            ordinamento={ordina ? `${NOME_COLONNA[ordina as keyof typeof NOME_COLONNA] ?? ordina}, ${verso === "asc" ? "crescente" : "decrescente"}` : null}
          />
        </div>
      }
    >
      <div className="space-y-3">
        {filtri.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {filtri.map((f) => (
              <button key={`${f.colonna}|${f.escludi}|${f.valore}`} type="button" onClick={() => togli(f)} className="inline-flex items-center gap-1.5 rounded-md border border-foreground bg-card px-2 py-0.5 font-semibold hover:bg-muted" title="Togli questo filtro">
                {NOME_COLONNA[f.colonna]}{f.escludi ? " diverso da" : ":"} {aParole(f.colonna, f.valore)}
                <X className="h-3.5 w-3.5" />
              </button>
            ))}
            <button type="button" className="font-semibold text-cian-testo underline underline-offset-2" onClick={() => { setFiltri([]); setPagina(1); }}>Togli i filtri</button>
          </div>
        )}

        {errore ? (
          <LoadError what="la tabella dei rilievi" message={errore} onRetry={() => void leggi()} />
        ) : righe === null ? (
          <p className="p-6 text-center text-[13px] text-muted-foreground">Caricamento…</p>
        ) : righe.length === 0 ? (
          <Vuoto
            titolo={conFiltri ? "Nessuna riga con questa ricerca e questi filtri" : "Nessun rilievo"}
            testo={conFiltri ? "Togli la ricerca o i filtri per rivederle tutte." : "Serve almeno un giro di rete o una scansione VA."}
          />
        ) : (
          <>
            <Pagination inTesta page={pagina} totalPages={pagine} onPageChange={setPagina} pageSize={PER_PAGINA} total={totale} />
            <Table fissa>
              <TableHeader>
                <TableRow>
                  {testa("programma", "Programma")}
                  <TableHead className="w-44">Versione</TableHead>
                  {testa("macchina", "Macchina", "w-64")}
                  <TableHead className="w-36">IP</TableHead>
                  {testa("rete", "Rete", "w-48")}
                  {testa("cve", "CVE o rilievo", "w-56")}
                  {testa("gravita", "Gravità", "w-28")}
                  {testa("sfruttata", "Sfruttata", "w-40")}
                  <TableHead className="w-32">Vista da</TableHead>
                  <TableHead className="w-36">A che punto</TableHead>
                  {testa("visto", "Vista", "w-28")}
                </TableRow>
              </TableHeader>
              <ContextMenu open={menu !== null} onOpenChange={(a) => { setMenu(a ? bersaglioRef.current : null); if (!a) bersaglioRef.current = null; }}>
                <ContextMenuTrigger render={<TableBody />}>
                  {righe.map((r) => {
                    const punta = (colonna: ColonnaTabella | null, valore: string, mostrato: string) => () => { bersaglioRef.current = { riga: r, colonna, valore, mostrato }; };
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="max-w-[22rem] truncate font-semibold" title={r.programma ?? undefined} onContextMenu={punta("programma", r.programma ?? "", r.programma ?? "")}>
                          {r.programma ?? <span className="font-normal text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="truncate font-mono text-[13px]" title={r.versione ?? undefined} onContextMenu={punta("versione", r.versione ?? "", r.versione ?? "")}>
                          {r.versione ?? <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell onContextMenu={punta("macchina", r.macchina ?? "", r.macchina ?? "")}>
                          {r.macchina == null ? <span className="text-muted-foreground">—</span> : r.host_id != null ? (
                            <Link href={`/hosts/${r.host_id}`} className="inline-flex max-w-full items-center truncate rounded-md border border-[#0D2537]/40 bg-card px-2 py-0.5 text-[13px] font-semibold hover:bg-muted" title={`Apri la scheda di ${r.macchina}`}>{r.macchina}</Link>
                          ) : (
                            <span className="inline-flex max-w-full items-center truncate rounded-md border border-[#0D2537]/40 bg-card px-2 py-0.5 text-[13px] font-semibold">{r.macchina}</span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-[13px]" onContextMenu={punta(null, r.ip ?? "", r.ip ?? "")}>{r.ip ?? "—"}</TableCell>
                        <TableCell className="truncate text-[13px]" title={r.rete ?? undefined} onContextMenu={punta("rete", r.rete ?? "", r.rete ?? "")}>{r.rete ?? <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="truncate font-mono text-[13px]" title={r.cve} onContextMenu={punta("cve", r.cve, r.cve)}>{r.cve}</TableCell>
                        <TableCell onContextMenu={punta("gravita", r.gravita, GRAVITA[r.gravita] ?? r.gravita)}>
                          <span className={cn("rounded-md px-1.5 py-0.5 text-[13px]", r.gravita === "Critical" && "bg-[#0D2537] font-bold text-white", r.gravita === "High" && "bg-[#FFD400] font-bold text-[#0D2537]")}>
                            {GRAVITA[r.gravita] ?? r.gravita}
                          </span>
                        </TableCell>
                        <TableCell className="text-[13px]" onContextMenu={punta("sfruttata", r.sfruttata, SFRUTTATA[r.sfruttata])}>
                          {r.sfruttata === "kev" ? <span className="rounded-md border border-[#C9A800] bg-[#FFD400] px-1.5 py-0.5 font-semibold whitespace-nowrap text-[#0D2537]">▲ sfruttata</span>
                            : r.sfruttata === "edb" ? "exploit pubblico"
                              : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-[13px]" onContextMenu={punta("fonte", r.fonti[0] ?? "", r.fonti.join(", "))}>{r.fonti.join(", ")}</TableCell>
                        <TableCell onContextMenu={punta("stato", r.stato, TRIAGE_UI[r.stato].parola)}><BadgeTriage stato={r.stato} /></TableCell>
                        <TableCell className="text-[13px]" onContextMenu={punta(null, "", "")}><TempoRelativo data={r.visto} /></TableCell>
                      </TableRow>
                    );
                  })}
                </ContextMenuTrigger>
                <ContextMenuContent>
                  {menu && (
                    <>
                      {menu.colonna ? (
                        <>
                          <ContextMenuLabel className="max-w-80 truncate">{NOME_COLONNA[menu.colonna]}: <span className="text-foreground">{aParole(menu.colonna, menu.valore)}</span></ContextMenuLabel>
                          <ContextMenuItem onClick={() => filtra({ colonna: menu.colonna as ColonnaTabella, valore: menu.valore, escludi: false })}><Filter className="h-3.5 w-3.5" />Mostra solo questo valore</ContextMenuItem>
                          <ContextMenuItem onClick={() => filtra({ colonna: menu.colonna as ColonnaTabella, valore: menu.valore, escludi: true })}><EyeOff className="h-3.5 w-3.5" />Nascondi questo valore</ContextMenuItem>
                        </>
                      ) : (
                        <ContextMenuLabel className="max-w-80 truncate">{menu.riga.macchina ?? menu.riga.cve}</ContextMenuLabel>
                      )}
                      {menu.mostrato.trim() !== "" && (
                        <ContextMenuItem onClick={() => { void navigator.clipboard?.writeText(menu.mostrato).then(() => toast.success("Copiato")).catch(() => toast.error("Il browser non permette di copiare")); }}>
                          <Copy className="h-3.5 w-3.5" />Copia il valore
                        </ContextMenuItem>
                      )}
                      <ContextMenuSeparator />
                      {menu.riga.programma && <ContextMenuItem onClick={() => onProgramma(menu.riga.programma as string)}>Apri {menu.riga.programma} in «Cosa aggiornare»</ContextMenuItem>}
                      <ContextMenuItem onClick={() => onCve(menu.riga.cve)}>Apri {menu.riga.cve} in «Per CVE»</ContextMenuItem>
                      {menu.riga.host_id != null && (
                        <ContextMenuItem render={<Link href={`/hosts/${menu.riga.host_id}`} />}>Apri la scheda di {menu.riga.macchina}</ContextMenuItem>
                      )}
                    </>
                  )}
                </ContextMenuContent>
              </ContextMenu>
            </Table>
            <p className="text-[13px] text-muted-foreground">
              Una riga = un rilievo su una macchina. In cima le sfruttate attivamente, poi per gravità. Tasto destro su una cella per filtrare. Valgono i
              rilievi critici, alti e medi degli ultimi 30 giorni.
            </p>
          </>
        )}
      </div>
    </Pannello>
  );
}
