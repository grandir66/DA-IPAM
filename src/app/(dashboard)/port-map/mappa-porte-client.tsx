"use client";
/** Porte degli switch, già «Mappa porte» (piano 2026-11-07): cosa c'è sulla rete e su quale porta sta, con quanta certezza e perché. */
import Link from "@/components/link";
import { Copy, EyeOff, Filter, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { getClassificationLabel } from "@/lib/device-classifications";
import { aggiungiFiltroValore, togliFiltroValore, valoreLeggibile, type FiltroValore } from "@/lib/discovery/filtri-valore";
import { DatoDettaglio, Pannello, SchedaDettaglio, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { EsportaElenco, dataOraReport, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { LoadError } from "@/components/shared/load-error";
import { SkeletonTable } from "@/components/shared/skeleton-table";
import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLatestRequest } from "@/hooks/use-latest-request";
import { parseDbDate } from "@/lib/db-date";
import { fetchJson } from "@/lib/fetch-json";
import type { StatoCalcolo, VoceSpostamento } from "@/lib/mappa-porte/calcolo";
import { motivoSenzaPorta } from "@/lib/mappa-porte/motivo";
import type { PortaSwitch, RiepilogoPorte, VoceSwitch } from "@/lib/mappa-porte/viste";
import type { Confidenza, OggettoMappa } from "@/lib/mappa-porte/tipi";
import { Testata, TIPI_PORTA, type OrdinamentoTabella } from "@/components/mappa-porte/tabella-porte";
import type { SortDirection } from "@/components/shared/sortable-table-head";

type Vista = "switch" | "apparato";
interface Risposta<T> {
  righe: T[]; totale: number; dimensionePagina: number; calcolo: StatoCalcolo | null; apparati: Array<{ id: number; nome: string }>; vlan: number[];
  /** Filtrando per apparato: porte con più oggetti di quelli mostrati. */
  troncate?: Array<{ porta: string; mostrati: number; totale: number }>;
}

const CONFIDENZE: Record<Confidenza, { segno: string; testo: string; classi: string; spiega: string }> = {
  certa: { segno: "●", testo: "Certa", classi: STILE_STATO.ok.classi, spiega: "Lo dice il controller, oppure è l'unico MAC sulla porta" },
  spiegata: { segno: "◐", testo: "Spiegata", classi: STILE_STATO.da_verificare.classi, spiega: "Porta condivisa con un motivo: hypervisor, telefono + PC" },
  da_capire: { segno: "○", testo: "Da capire", classi: STILE_STATO.attenzione.classi, spiega: "Più MAC senza motivo, forse uno switch non gestito, o due porte insieme" },
  non_so: { segno: "✕", testo: "Non so", classi: STILE_STATO.grigio.classi, spiega: "Visto solo su porte di passaggio: si dice il ramo, non si indovina la porta" },
};
const CLASSE_SCELTA = "h-9 rounded-md border bg-background px-2 text-sm";

const quando = (s: string | null | undefined): string => (s ? parseDbDate(s).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—");

function SegnoConfidenza({ c }: { c: Confidenza }) {
  const v = CONFIDENZE[c];
  return (
    <span title={v.spiega} className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] leading-none font-semibold whitespace-nowrap ${v.classi}`}>
      <span aria-hidden>{v.segno}</span>
      {v.testo}
    </span>
  );
}

function Scelta({ valore, onCambia, etichetta, voci }: { valore: string; onCambia: (v: string) => void; etichetta: string; voci: Array<[string, string]> }) {
  return (
    <select aria-label={etichetta} value={valore} onChange={(e) => onCambia(e.target.value)} className={CLASSE_SCELTA}>
      <option value="">{etichetta}</option>
      {voci.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}

function Spunta({ acceso, onCambia, testo }: { acceso: boolean; onCambia: (v: boolean) => void; testo: string }) {
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" checked={acceso} onChange={(e) => onCambia(e.target.checked)} />
      {testo}
    </label>
  );
}

function Paginazione({ pagina, totale, dimensione, onPagina }: { pagina: number; totale: number; dimensione: number; onPagina: (p: number) => void }) {
  const da = totale === 0 ? 0 : pagina * dimensione + 1;
  const a = Math.min(totale, (pagina + 1) * dimensione);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-mono text-[13px] text-muted-foreground">{da.toLocaleString("it-IT")}–{a.toLocaleString("it-IT")} di {totale.toLocaleString("it-IT")}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={pagina === 0} onClick={() => onPagina(pagina - 1)}>Precedenti</Button>
        <Button variant="outline" size="sm" disabled={a >= totale} onClick={() => onPagina(pagina + 1)}>Successivi</Button>
      </div>
    </div>
  );
}

function Dettaglio({ chiave, onChiudi }: { chiave: string | null; onChiudi: () => void }) {
  const [dati, setDati] = useState<{ oggetto: OggettoMappa; spostamenti: VoceSpostamento[] } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const nextSignal = useLatestRequest();
  useEffect(() => {
    if (!chiave) return;
    const signal = nextSignal();
    void (async () => {
      setDati(null);
      setErrore(null);
      try {
        const r = await fetchJson<{ oggetto: OggettoMappa; spostamenti: VoceSpostamento[] }>(`/api/port-map?dettaglio=${encodeURIComponent(chiave)}`, { signal });
        if (signal.aborted) return;
        if (r.ok) setDati(r.data);
        else setErrore(r.message);
      } catch {
        /* richiesta superata */
      }
    })();
  }, [chiave, nextSignal]);
  const o = dati?.oggetto;
  return (
    <Sheet open={chiave != null} onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-xl">
        <SheetTitle className="sr-only">Dettaglio della posizione</SheetTitle>
        {errore && <LoadError what="il dettaglio" message={errore} />}
        {!errore && !o && <div className="p-4"><SkeletonTable rows={4} columns={2} /></div>}
        {o && (
          <div className="space-y-3 p-4">
            <SchedaDettaglio
              etichetta={o.categoria === "apparato" ? "Apparato" : "Oggetto"}
              titolo={o.nome ?? o.mac ?? o.chiave}
              vuoto=""
              azioni={
                <div className="flex flex-wrap gap-2">
                  {o.hostId != null && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/hosts/${o.hostId}`} />}>Scheda host</Button>}
                  {o.apparatoId != null && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/devices/${o.apparatoId}`} />}>Scheda apparato</Button>}
                  {o.deviceId != null && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/devices/${o.deviceId}`} />}>{o.apparato}</Button>}
                  <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/topology" />}>Topologia</Button>
                </div>
              }
            >
              <DatoDettaglio nome="Perché" valore={o.perche} />
              <DatoDettaglio nome="Confidenza" valore={<SegnoConfidenza c={o.confidenza} />} />
              <DatoDettaglio nome="Dove" valore={o.apparato ? `${o.apparato} · ${o.porta}` : o.ramo} mono />
              <DatoDettaglio nome={o.macs.length > 1 ? `MAC (${o.macs.length})` : "MAC"} valore={o.macs.length > 0 ? o.macs.join(" · ") : o.mac} mono />
              <DatoDettaglio nome={o.ips.length > 1 ? `IP (${o.ips.length})` : "IP"} valore={o.ips.length > 0 ? o.ips.join(" · ") : o.ip} mono />
              <DatoDettaglio nome="Fonti" valore={o.fonti.join(" · ") || null} />
              {o.dedotta && <DatoDettaglio nome="Nota" valore="Posizione dedotta dall'hypervisor, nessuna tabella l'ha vista" />}
            </SchedaDettaglio>
            <Pannello titolo="Prove" conteggio={o.prove.length} sottotitolo="Ogni porta dove è stato visto" corpoClassName="p-0">
              {o.prove.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessuna riga nelle tabelle degli apparati.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Apparato · porta</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">MAC</TableHead><TableHead>Fonte</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {o.prove.map((p) => (
                      <TableRow key={`${p.apparato}|${p.porta}`} title={p.visto ? `Visto ${quando(p.visto)}` : undefined}>
                        <TableCell className="font-mono text-[13px] whitespace-normal">{p.apparato} · {p.porta}</TableCell>
                        <TableCell className="text-[13px]">{p.tipo === "vista" ? "Solo vista" : TIPI_PORTA[p.tipo]}</TableCell>
                        <TableCell className="text-right font-mono text-[13px]">{p.nMac}</TableCell>
                        <TableCell className="text-[13px]">{p.fonte}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Pannello>
            {dati.spostamenti.length > 0 && (
              <Pannello titolo="Spostamenti" conteggio={dati.spostamenti.length} sottotitolo="Ultimi 90 giorni">
                <ul className="space-y-1.5 font-mono text-[13px]">
                  {dati.spostamenti.map((s) => <li key={`${s.il}|${s.aPorta}`}>{quando(s.il)}: {s.daApparato} · {s.daPorta} → {s.aApparato} · {s.aPorta}</li>)}
                </ul>
              </Pannello>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Il nome da mostrare: quello in archivio, poi l'indirizzo, poi il MAC. Un oggetto senza nome non resta una riga vuota. */
const nomeDi = (o: { nome: string | null; ip: string | null; mac: string | null }): string => o.nome && o.nome !== "(none)" ? o.nome : o.ip ?? o.mac ?? "senza nome";
const SEGNO_GRIGIO = "inline-flex items-center gap-1 rounded-md border border-[#5B6B77] bg-[#5B6B77] px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap text-white";
const SEGNO_VUOTO = "inline-flex items-center rounded-md border border-dashed border-muted-foreground px-1.5 py-0.5 text-[13px] whitespace-nowrap text-muted-foreground";
/** Il tipo di una porta con più cose sopra, a parole. */
const TIPO_A_PAROLE: Partial<Record<PortaSwitch["tipo"], string>> = { passaggio: "collegamento", condivisa: "da capire", wifi: "Wi-Fi", hypervisor: "hypervisor", telefono_pc: "telefono + PC" };
const E_SWITCH = new Set(["switch", "access_point"]);
const giornoDi = (s: string | null | undefined): string => (s ? parseDbDate(s).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" }) : "—");
/** Il tipo a parole, come nel resto del programma; qualche sigla della Mappa porte non ha un'etichetta sua. */
const TIPI_QUI: Record<string, string> = { vm: "Macchina virtuale", rete_ot: "Rete OT", voip: "Telefono", iot: "IoT" };
const tipoAParole = (t: string | null): string => (!t ? "Non classificato" : TIPI_QUI[t] ?? getClassificationLabel(t));
/** Le colonne che si filtrano col tasto destro (le stesse di `COLONNE_FILTRO` sul server), col nome a schermo. */
const COLONNE_DESTRO: Record<string, string> = { tipo: "Tipo", switch: "Switch", porta: "Porta", vlan: "VLAN" };
interface Bersaglio { o: OggettoMappa; colonna: string | null; valore: string; mostrato: string }
/** «10000 Mbps» → «10G», «2500 Mbps» → «2,5G», «100 Mbps» → «100M»; un testo che non è in Mbps resta com'è. */
function velocitaBreve(v: string): string {
  const m = /^(\d+)\s*(?:mbps)?$/i.exec(v.trim());
  if (!m) return v;
  const n = Number(m[1]);
  return n >= 1000 ? `${(n / 1000).toLocaleString("it-IT", { maximumFractionDigits: 1 })}G` : `${n}M`;
}

type Riepilogo = RiepilogoPorte & { calcolo: StatoCalcolo | null };

/**
 * «Porte degli switch» in due viste (Riccardo, 01/12/2026: «mi aspetterei un sistema che mi mostra gli apparati e la porta
 * dello switch a cui sono collegati, o gli switch e che device sono collegati»). Tavola:
 * `docs/superpowers/plans/2026-12-01-porte-switch-tavola.html`. Prima: un elenco di 851 «oggetti» (509 non più in rete) con
 * le sigle Certa / Spiegata / Da capire / Non so, e una scheda «Porte» col solo numero dei MAC.
 */
export function MappaPorteClient() {
  const [vista, setVista] = useState<Vista>("switch");
  const [riepilogo, setRiepilogo] = useState<Riepilogo | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [switchScelto, setSwitchScelto] = useState<number | null>(null);
  const [soloSenzaPorta, setSoloSenzaPorta] = useState(false);
  const [scelto, setScelto] = useState<string | null>(null);

  const carica = useCallback(async () => {
    const r = await fetchJson<Riepilogo>("/api/port-map?vista=riepilogo");
    if (!r.ok) { setErrore(r.message); return; }
    setErrore(null);
    setRiepilogo(r.data);
    // Si apre sullo switch con più apparati attaccati: è quello che di solito si cerca.
    setSwitchScelto((prima) => prima ?? [...r.data.switch].sort((a, b) => b.attaccati - a.attaccati)[0]?.id ?? null);
  }, []);
  useEffect(() => {
    // La vista sta nell'àncora, anche quando cambia a pagina già aperta (un collegamento da un'altra pagina, «indietro»).
    const leggi = () => setVista(window.location.hash === "#apparato" ? "apparato" : "switch");
    leggi();
    window.addEventListener("hashchange", leggi);
    void carica();
    return () => window.removeEventListener("hashchange", leggi);
  }, [carica]);
  const cambiaVista = (v: Vista) => {
    setVista(v);
    window.history.replaceState(null, "", `#${v}`);
  };

  if (errore) return <LoadError what="le porte degli switch" message={errore} onRetry={() => void carica()} />;
  const tutti = riepilogo?.switch ?? [];
  // Chi non si legge da più di una settimana è fuori dai conti: di solito è un apparato tolto dalla rete (gruppo «Non più letti»).
  const sw = tutti.filter((x) => !x.nonPiuLetto);
  const tolti = tutti.length - sw.length;
  // Letti tempo fa: le loro porte mostrano com'era allora (un nodo spento da due giorni). «Nessun dato» è solo chi non è
  // mai stato letto: uno spento che non ha più niente sulle porte ha comunque la data della sua ultima lettura.
  const vecchi = sw.filter((x) => x.letturaVecchia);
  const senzaDati = sw.filter((x) => x.senzaDati && !x.letturaVecchia);
  const daGuardare = [...vecchi, ...senzaDati];

  return (
    <div className="space-y-4">
      {/* Il nome lo dice già il menu: il titolo resta per i lettori di schermo. */}
      <h1 className="sr-only">Porte degli switch</h1>
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Apparati con le porte lette di recente" grande={riepilogo ? `${sw.length - daGuardare.length} di ${sw.length}` : "—"}>
          {!riepilogo ? null : riepilogo.calcolo === null ? (
            <span className={SEGNO_ATTENZIONE}>▲ Il calcolo non è ancora girato</span>
          ) : daGuardare.length === 0 ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={SEGNO_OK}>✓ Tutti letti di recente</span>
              {tolti > 0 && <span className="text-muted-foreground">più {conta(tolti, "non più letto", "non più letti")}</span>}
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {vecchi.length > 0 && <span className={SEGNO_ATTENZIONE} title={vecchi.map((x) => `${x.nome}: ${quando(x.ultimaLettura)}`).join("\n")}>▲ {vecchi.length} con dati vecchi</span>}
              {senzaDati.length > 0 && <span className={SEGNO_ATTENZIONE} title={senzaDati.map((x) => x.nome).join(", ")}>▲ {senzaDati.length} senza nessun dato</span>}
              <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => { cambiaVista("switch"); setSwitchScelto(daGuardare[0].id); }}>Quali ▸</button>
              {tolti > 0 && <span className="text-muted-foreground">più {conta(tolti, "non più letto", "non più letti")}</span>}
            </span>
          )}
        </RiquadroTestata>
        <RiquadroTestata titolo="In rete adesso, so la porta" grande={riepilogo ? conta(riepilogo.conPorta, "apparato", "apparati") : "—"}>
          <span className="text-muted-foreground">Visti di recente su una porta precisa di uno switch o di un access point.</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="In rete adesso, non so la porta" grande={riepilogo ? conta(riepilogo.senzaPorta, "apparato", "apparati") : "—"}>
          {riepilogo && riepilogo.senzaPorta > 0 && (
            <span>
              {riepilogo.motivoPrincipale && <span className="text-muted-foreground">{riepilogo.motivoPrincipale.quanti.toLocaleString("it-IT")} {riepilogo.motivoPrincipale.frase}. </span>}
              <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => { cambiaVista("apparato"); setSoloSenzaPorta(true); }}>Vedi ▸</button>
            </span>
          )}
        </RiquadroTestata>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Viste delle porte">
        {([["switch", "Per switch"], ["apparato", "Per apparato"]] as Array<[Vista, string]>).map(([v, t]) => (
          <Button key={v} variant={vista === v ? "default" : "outline"} aria-pressed={vista === v} onClick={() => cambiaVista(v)}>{t}</Button>
        ))}
        <span className="text-[13px] text-muted-foreground">
          {vista === "switch" ? "Uno switch, le sue porte, chi c'è attaccato." : "Cerca un apparato: la risposta è lo switch e la porta."}
          {riepilogo?.calcolo ? ` Calcolato ${quando(riepilogo.calcolo.il)}.` : ""}
        </span>
      </div>

      {!riepilogo ? <SkeletonTable rows={8} columns={6} />
        : vista === "switch" ? <VistaSwitch elenco={tutti} scelto={switchScelto} onScegli={setSwitchScelto} onDettaglio={setScelto} />
        : <VistaApparato onApriSwitch={(id) => { setSwitchScelto(id); cambiaVista("switch"); }} elenco={sw} nonPiuInRete={riepilogo.nonPiuInRete} senzaPorta={riepilogo.senzaPorta} soloSenzaPorta={soloSenzaPorta} onSoloSenzaPorta={setSoloSenzaPorta} onDettaglio={setScelto} />}
      <Dettaglio chiave={scelto} onChiudi={() => setScelto(null)} />
    </div>
  );
}

function VoceElenco({ s, scelto, onScegli }: { s: VoceSwitch; scelto: boolean; onScegli: (id: number) => void }) {
  return (
    <button
      type="button"
      aria-pressed={scelto}
      onClick={() => onScegli(s.id)}
      className={`flex w-full items-center justify-between gap-2 border-b border-l-4 px-3 py-1.5 text-left text-sm last:border-b-0 hover:bg-muted ${scelto ? "border-l-foreground bg-[#dff3fc] font-bold dark:bg-sky-950" : "border-l-transparent"}`}
    >
      <span className="min-w-0 truncate" title={s.nome}>{s.nome}</span>
      {s.letturaVecchia ? <span className={SEGNO_ATTENZIONE} title={`Ultima tabella dei MAC: ${quando(s.ultimaLettura)}`}>▲ letto il {giornoDi(s.ultimaLettura)}</span>
        : s.senzaDati ? <span className={SEGNO_ATTENZIONE}>▲ nessun dato</span>
        : <span className="text-[13px] font-normal whitespace-nowrap text-muted-foreground">{s.tipo === "access_point" ? `${s.attaccati} attaccati` : `${s.occupate} di ${s.porte} porte`}</span>}
    </button>
  );
}

/** Una porta nel report d'uso: lo switch accanto, perché il report le porta tutte in fila. */
type PortaReport = PortaSwitch & { apparato: string };
const STATO_PORTA: Record<string, string> = { up: "Su", down: "Giù", disabled: "Disabilitata" };
const COLONNE_REPORT_PORTE: ColonnaEsporta<PortaReport>[] = [
  { titolo: "Switch", valore: (p) => p.apparato },
  { titolo: "Porta", valore: (p) => p.nome },
  { titolo: "Stato", valore: (p) => (p.stato ? STATO_PORTA[p.stato] ?? p.stato : null) },
  { titolo: "Velocità", valore: (p) => p.velocita },
  { titolo: "Uso", valore: (p) => TIPI_PORTA[p.tipo] },
  { titolo: "VLAN", allinea: "dx", valore: (p) => p.pvid },
  { titolo: "Trunk", valore: (p) => (p.trunk ? "Sì" : "No") },
  { titolo: "Attaccati", allinea: "dx", valore: (p) => p.totale },
  { titolo: "Chi c'è", valore: (p) => p.attaccati.map((a) => a.nome ?? a.ip ?? a.mac ?? "?").join(" · ") + (p.totale > p.attaccati.length ? ` · altri ${p.totale - p.attaccati.length}` : "") },
  { titolo: "All'altro capo", valore: (p) => p.vicino },
  { titolo: "Ultimo visto", valore: (p) => (p.totale === 0 && p.ultimo ? [p.ultimo.nome ?? p.ultimo.ip, dataOraReport(p.ultimo.visto)].filter(Boolean).join(", ") : null) },
];
/** Nel CSV anche indirizzi e MAC di chi è attaccato, e le porte fisiche di un aggregato. */
const COLONNE_REPORT_PORTE_CSV: ColonnaEsporta<PortaReport>[] = [
  ...COLONNE_REPORT_PORTE,
  { titolo: "IP attaccati", valore: (p) => p.attaccati.map((a) => a.ip).filter(Boolean).join(" · ") },
  { titolo: "MAC attaccati", valore: (p) => p.attaccati.map((a) => a.mac).filter(Boolean).join(" · ") },
  { titolo: "Porte dell'aggregato", valore: (p) => p.membri.join(" · ") },
  { titolo: "Oggetti di passaggio", allinea: "dx", valore: (p) => p.passano },
];

function VistaSwitch({ elenco, scelto, onScegli, onDettaglio }: { elenco: VoceSwitch[]; scelto: number | null; onScegli: (id: number) => void; onDettaglio: (chiave: string) => void }) {
  const [dati, setDati] = useState<{ id: number; nome: string | null; porte: PortaSwitch[] } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [vuote, setVuote] = useState(false);
  const nextSignal = useLatestRequest();
  useEffect(() => {
    if (scelto == null) return;
    const signal = nextSignal();
    void (async () => {
      try {
        const r = await fetchJson<{ id: number; nome: string | null; porte: PortaSwitch[] }>(`/api/port-map?vista=switch&apparato=${scelto}`, { signal });
        if (signal.aborted) return;
        if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
      } catch {
        /* richiesta superata */
      }
    })();
  }, [scelto, nextSignal]);

  const switchVeri = elenco.filter((s) => !s.nonPiuLetto && E_SWITCH.has(s.tipo ?? ""));
  const altri = elenco.filter((s) => !s.nonPiuLetto && !E_SWITCH.has(s.tipo ?? ""));
  const tolti = elenco.filter((s) => s.nonPiuLetto);
  const voce = elenco.find((s) => s.id === scelto) ?? null;
  const pronto = dati && dati.id === scelto ? dati : null;
  const righe = pronto ? pronto.porte.filter((p) => vuote || !p.vuota) : [];
  const nascoste = pronto ? pronto.porte.filter((p) => p.vuota).length : 0;

  return (
    <div className="grid items-start gap-3 xl:grid-cols-[330px_1fr]">
      <div className="space-y-3">
        <Pannello
          titolo="Switch e access point"
          conteggio={switchVeri.length}
          corpoClassName="p-0"
          azioni={
            <EsportaElenco<PortaReport>
              titolo="Uso delle porte degli switch"
              nomeFile="porte-switch"
              colonne={COLONNE_REPORT_PORTE}
              colonneCsv={COLONNE_REPORT_PORTE_CSV}
              righe={async () => {
                // Tutti gli apparati con porte ancora letti, uno dopo l'altro: si legge al clic, non all'apertura.
                const tutte: PortaReport[] = [];
                for (const s of [...switchVeri, ...altri]) {
                  const r = await fetchJson<{ id: number; nome: string | null; porte: PortaSwitch[] }>(`/api/port-map?vista=switch&apparato=${s.id}`);
                  if (!r.ok) throw new Error(`${s.nome}: ${r.message}`);
                  for (const p of r.data.porte) tutte.push({ ...p, apparato: s.nome });
                }
                return tutte;
              }}
              filtri={["Tutte le porte, anche le vuote", tolti.length > 0 && `Esclusi ${tolti.length} apparati non più letti`]}
            />
          }
        >
          {switchVeri.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessuno switch letto.</p> : switchVeri.map((s) => <VoceElenco key={s.id} s={s} scelto={s.id === scelto} onScegli={onScegli} />)}
        </Pannello>
        {altri.length > 0 && (
          <Pannello titolo="Altri apparati con porte" sottotitolo="Router, firewall, hypervisor" conteggio={altri.length} corpoClassName="p-0">
            {altri.map((s) => <VoceElenco key={s.id} s={s} scelto={s.id === scelto} onScegli={onScegli} />)}
          </Pannello>
        )}
        {tolti.length > 0 && (
          // In fondo e a parte: restano consultabili (le porte com'erano l'ultimo giorno), ma non si mescolano con quelli vivi.
          <Pannello titolo="Non più letti" sottotitolo="Da più di una settimana: tolti dalla rete? Si cancellano da Apparati" conteggio={tolti.length} corpoClassName="p-0">
            {tolti.map((s) => <VoceElenco key={s.id} s={s} scelto={s.id === scelto} onScegli={onScegli} />)}
          </Pannello>
        )}
      </div>
      <Pannello
        titolo={voce?.nome ?? "Scegli uno switch"}
        sottotitolo={voce ? `${voce.porte} porte · ${voce.occupate} con qualcosa attaccato · ${voce.ultimaLettura ? `tabella dei MAC letta ${quando(voce.ultimaLettura)}` : "tabella dei MAC mai letta"}` : undefined}
        corpoClassName="p-0"
        azioni={voce && (
          <>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={vuote} onChange={(e) => setVuote(e.target.checked)} />
              Anche le porte vuote{nascoste > 0 ? ` (${nascoste})` : ""}
            </label>
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/devices/${voce.id}`} />}>Scheda dell&apos;apparato ▸</Button>
          </>
        )}
      >
        {errore ? <LoadError what="le porte" message={errore} />
          : !voce ? <Vuoto titolo="Nessuno switch scelto" testo="Scegli uno switch nell'elenco a sinistra." />
          : !pronto ? <div className="p-3"><SkeletonTable rows={8} columns={7} /></div>
          : voce.senzaDati && voce.letturaVecchia ? <Vuoto titolo="Niente sulle porte adesso" testo={`L'ultima lettura di questo apparato è del ${quando(voce.ultimaLettura)}: da allora non risponde (spento?) e quello che c'era sulle sue porte non si vede più in rete. Torna da solo alla prossima lettura riuscita.`} />
          : voce.senzaDati ? <Vuoto titolo="Nessun dato da questo apparato" testo="Nessuna porta ha un MAC o un apparato attaccato. O non c'è davvero niente, o manca la lettura: serve una credenziale che funzioni (SNMP, SSH o il controller) e un giro di lettura. Apri la scheda dell'apparato per vedere cosa è stato letto." />
          : righe.length === 0 ? <Vuoto titolo="Nessuna porta occupata" testo="Spunta «Anche le porte vuote» per vederle tutte." />
          : (
            <>
            {voce.letturaVecchia && (
              <p className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm">
                <span className={SEGNO_ATTENZIONE}>▲ Dati vecchi</span>
                L&apos;ultima tabella dei MAC di questo apparato è del {quando(voce.ultimaLettura)}: da allora la lettura non arriva. Quello che vedi sulle porte è com&apos;era quel giorno.
                {voce.nonPiuLetto && " Se l'apparato non c'è più, cancellalo da Apparati: sparisce da qui, dalla Mappa e dalla Tavola di cablaggio."}
              </p>
            )}
            <Table>
              <TableHeader>
                <TableRow><TableHead>Porta</TableHead><TableHead>Stato</TableHead><TableHead>Cosa c&apos;è attaccato</TableHead><TableHead>Tipo</TableHead><TableHead>IP</TableHead><TableHead>VLAN</TableHead><TableHead>Visto</TableHead></TableRow>
              </TableHeader>
              <TableBody>{righe.map((p) => <RigaPorta key={p.chiave} p={p} onScegli={onScegli} onDettaglio={onDettaglio} />)}</TableBody>
            </Table>
            </>
          )}
      </Pannello>
    </div>
  );
}

function Nome({ o, onDettaglio }: { o: PortaSwitch["attaccati"][number]; onDettaglio: (chiave: string) => void }) {
  return <button type="button" className="font-semibold hover:underline" onClick={() => onDettaglio(o.chiave)}>{nomeDi(o)}</button>;
}

function RigaPorta({ p, onScegli, onDettaglio }: { p: PortaSwitch; onScegli: (id: number) => void; onDettaglio: (chiave: string) => void }) {
  const uno = p.totale === 1 ? p.attaccati[0] : null;
  const altri = p.totale - p.attaccati.length;
  // Su una porta che va a un altro apparato, quell'apparato è già scritto dopo la freccia: non lo si ripete sotto.
  const vicino = p.tipo === "passaggio" ? p.vicino?.toLowerCase() ?? null : null;
  const nomi = p.attaccati.filter((o) => !vicino || nomeDi(o).toLowerCase() !== vicino).map((o, i) => (
    <span key={o.chiave}>{i > 0 && (p.tipo === "telefono_pc" ? <span className="text-muted-foreground"> e dietro </span> : ", ")}<Nome o={o} onDettaglio={onDettaglio} /></span>
  ));
  const su = p.stato === "up";
  const visto = p.attaccati[0]?.visto ?? p.ultimo?.visto ?? null;
  return (
    <TableRow className="align-top">
      <TableCell className="font-mono text-[13px] font-semibold whitespace-normal">
        {p.nome}
        {p.membri.length > 0 && <span className="block font-normal text-muted-foreground">{p.membri.join(", ")}</span>}
      </TableCell>
      <TableCell>
        {p.vuota && !su ? <span className={SEGNO_VUOTO}>vuota</span>
          : su ? <span className={SEGNO_OK}>✓ su{p.velocita ? ` · ${velocitaBreve(p.velocita)}` : ""}</span>
          : p.stato ? <span className={SEGNO_GRIGIO}>● {p.stato === "down" ? "giù" : p.stato}</span>
          : <span className="text-[13px] text-muted-foreground">non letto</span>}
      </TableCell>
      <TableCell className="text-sm whitespace-normal">
        {p.tipo === "passaggio" && p.vicino && (
          <span className="block">
            <span className="font-semibold">→ {p.vicino}</span>{" "}
            <span className="text-muted-foreground">(un altro apparato{p.passano > 0 ? `: ${conta(p.passano, "oggetto passa", "oggetti passano")} di qui` : ""})</span>{" "}
            {p.vicinoId != null && <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => onScegli(p.vicinoId as number)}>Apri ▸</button>}
          </span>
        )}
        {p.tipo === "condivisa" && p.totale > 1 && (
          <span className="mr-1.5"><span className={SEGNO_ATTENZIONE}>▲ {p.totale} apparati sulla stessa porta</span> <span className="text-muted-foreground">forse uno switch non gestito:</span></span>
        )}
        {p.tipo === "hypervisor" && p.totale > 1 && <span className="text-muted-foreground">Un hypervisor con le sue macchine virtuali: </span>}
        {nomi}
        {altri > 0 && <span className="text-muted-foreground">, altri {altri}</span>}
        {p.totale === 0 && p.ultimo && <span className="text-muted-foreground">l&apos;ultimo visto: {nomeDi({ ...p.ultimo, mac: null })}, {quando(p.ultimo.visto)}</span>}
        {p.vuota && <span className="text-muted-foreground">mai visto niente</span>}
      </TableCell>
      <TableCell className="text-[13px]">{uno?.tipo ?? TIPO_A_PAROLE[p.tipo] ?? "—"}</TableCell>
      <TableCell className="font-mono text-[13px]">{uno?.ip ?? "—"}</TableCell>
      <TableCell className="font-mono text-[13px] whitespace-nowrap">{uno?.vlan ?? (p.trunk ? <span className="font-sans">più VLAN</span> : p.pvid ?? "—")}</TableCell>
      <TableCell className="font-mono text-[13px] whitespace-nowrap">{quando(visto)}</TableCell>
    </TableRow>
  );
}

function VistaApparato({ elenco, senzaPorta, nonPiuInRete, soloSenzaPorta, onSoloSenzaPorta, onDettaglio, onApriSwitch }: {
  onApriSwitch: (id: number) => void;
  elenco: VoceSwitch[]; senzaPorta: number; nonPiuInRete: number; soloSenzaPorta: boolean; onSoloSenzaPorta: (v: boolean) => void; onDettaglio: (chiave: string) => void;
}) {
  const [testo, setTesto] = useState("");
  const [q, setQ] = useState("");
  const [apparato, setApparato] = useState("");
  const [vlan, setVlan] = useState("");
  const [ancheSenza, setAncheSenza] = useState(false);
  const [ancheVecchi, setAncheVecchi] = useState(false);
  const [pagina, setPagina] = useState(0);
  // Si apre ordinata per tipo: gli apparati dello stesso tipo stanno insieme (Riccardo, 01/12/2026: «servirebbe più chiaro il tipo»).
  const [ordinaPer, setOrdinaPer] = useState<string | null>("tipo");
  const [verso, setVerso] = useState<SortDirection>("asc");
  const [dati, setDati] = useState<(Risposta<OggettoMappa> & { tipi?: Array<{ tipo: string; quanti: number }> }) | null>(null);
  // Filtri dal tasto destro, come in Apparati (Riccardo, 01/12/2026: «l'uso del tasto destro per i filtri»): qui li applica
  // il server, perché l'elenco è a pagine. La tendina «Tutti i tipi» è lo stesso filtro, scelto da un elenco.
  const [filtri, setFiltri] = useState<FiltroValore[]>([]);
  const bersaglioRef = useRef<Bersaglio | null>(null);
  const [menu, setMenu] = useState<Bersaglio | null>(null);
  const filtra = (nuovo: FiltroValore) => { setFiltri((f) => aggiungiFiltroValore(f, nuovo)); setPagina(0); };
  const tipoScelto = filtri.find((f) => f.colonna === "tipo" && !f.escludi)?.valore;
  const scegliTipo = (v: string) => {
    setFiltri((f) => [...f.filter((x) => !(x.colonna === "tipo" && !x.escludi)), ...(v === "*" ? [] : [{ colonna: "tipo", valore: v, escludi: false }])]);
    setPagina(0);
  };
  const [errore, setErrore] = useState<string | null>(null);
  const nextSignal = useLatestRequest();

  useEffect(() => {
    const t = setTimeout(() => { setQ(testo.trim()); setPagina(0); }, 300);
    return () => clearTimeout(t);
  }, [testo]);

  const carica = useCallback(async () => {
    const signal = nextSignal();
    const u = new URLSearchParams({ vista: "oggetti", pagina: String(pagina) });
    if (q) u.set("q", q);
    if (apparato) u.set("apparato", apparato);
    if (vlan) u.set("vlan", vlan);
    if (!ancheVecchi) u.set("recenti", "1");
    if (soloSenzaPorta) u.set("confidenza", "non_so");
    else if (!ancheSenza) u.set("conPorta", "1");
    if (ordinaPer) { u.set("sortBy", ordinaPer); u.set("sortDir", verso); }
    for (const f of filtri) u.append("f", `${f.colonna}|${f.escludi ? "!" : "="}|${f.valore}`);
    try {
      const r = await fetchJson<Risposta<OggettoMappa> & { tipi?: Array<{ tipo: string; quanti: number }> }>(`/api/port-map?${u}`, { signal });
      if (signal.aborted) return;
      if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
    } catch {
      /* richiesta superata */
    }
  }, [nextSignal, pagina, q, apparato, vlan, ancheSenza, ancheVecchi, soloSenzaPorta, ordinaPer, verso, filtri]);
  useEffect(() => {
    void carica();
  }, [carica]);

  const conFiltro = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPagina(0); };
  const ordine: OrdinamentoTabella = {
    colonna: ordinaPer, verso,
    onOrdina: (c) => { if (c === ordinaPer) setVerso((v) => (v === "asc" ? "desc" : "asc")); else { setOrdinaPer(c); setVerso("asc"); } setPagina(0); },
  };

  return (
    <Pannello
      titolo={soloSenzaPorta ? "Apparati di cui non so la porta" : "Apparati"}
      conteggio={dati?.totale}
      corpoClassName="p-0"
      azioni={
        <>
          <Input aria-label="Cerca" placeholder="Nome, IP o MAC" value={testo} onChange={(e) => setTesto(e.target.value)} className="h-9 w-64" />
          <select aria-label="Tutti i tipi" value={tipoScelto ?? "*"} onChange={(e) => scegliTipo(e.target.value)} className={CLASSE_SCELTA}>
            <option value="*">Tutti i tipi</option>
            {(dati?.tipi ?? []).map((t) => <option key={t.tipo} value={t.tipo}>{tipoAParole(t.tipo || null)} ({t.quanti})</option>)}
          </select>
          <Scelta etichetta="Tutti gli switch" valore={apparato} onCambia={conFiltro(setApparato)} voci={elenco.map((a): [string, string] => [String(a.id), a.nome])} />
          <Scelta etichetta="Tutte le VLAN" valore={vlan} onCambia={conFiltro(setVlan)} voci={(dati?.vlan ?? []).map((v) => [String(v), `VLAN ${v}`])} />
          {soloSenzaPorta
            ? <Button variant="outline" size="sm" onClick={() => { onSoloSenzaPorta(false); setPagina(0); }}>✕ Torna a tutti</Button>
            : <Spunta testo={`Anche quelli di cui non so la porta (${senzaPorta.toLocaleString("it-IT")})`} acceso={ancheSenza} onCambia={conFiltro(setAncheSenza)} />}
          <Spunta testo={`Anche quelli non più in rete (${nonPiuInRete.toLocaleString("it-IT")})`} acceso={ancheVecchi} onCambia={conFiltro(setAncheVecchi)} />
        </>
      }
    >
      {filtri.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <span className="text-[13px] text-muted-foreground">Filtri:</span>
          {filtri.map((f, i) => (
            <Button key={`${f.colonna}:${f.valore}:${f.escludi}`} variant="outline" size="sm" className="h-7 gap-1.5 text-[13px]" title="Togli questo filtro" onClick={() => { setFiltri((p) => togliFiltroValore(p, i)); setPagina(0); }}>
              {f.escludi ? <EyeOff className="h-3.5 w-3.5" /> : <Filter className="h-3.5 w-3.5" />}
              {COLONNE_DESTRO[f.colonna]} {f.escludi ? "≠" : "="} <span className="font-semibold">{valoreLeggibile(f.colonna === "tipo" ? tipoAParole(f.valore || null) : f.valore)}</span>
              <X className="h-3.5 w-3.5" />
            </Button>
          ))}
          {filtri.length > 1 && <Button variant="ghost" size="sm" className="h-7 text-[13px]" onClick={() => { setFiltri([]); setPagina(0); }}>Togli tutti</Button>}
        </div>
      )}
      {errore ? <LoadError what="gli apparati" message={errore} onRetry={() => void carica()} />
        : !dati ? <div className="p-3"><SkeletonTable rows={8} columns={8} /></div>
        : dati.righe.length === 0 ? <Vuoto titolo="Nessun apparato" testo="Nessun risultato con questa ricerca e questi filtri. Se lo cerchi per nome e non c'è, prova con l'indirizzo o il MAC, togli i filtri, oppure spunta le due caselle qui sopra." />
        : (
          <div className="space-y-2 p-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <Testata id="tipo" ordine={ordine}>Tipo</Testata><Testata id="nome" ordine={ordine}>Apparato</Testata><Testata id="ip" ordine={ordine}>IP</Testata>
                  <Testata id="mac" ordine={ordine}>MAC</Testata><Testata id="switch" ordine={ordine}>Switch</Testata><Testata id="porta" ordine={ordine}>Porta</Testata>
                  <Testata id="vlan" ordine={ordine}>VLAN</Testata><Testata id="visto" ordine={ordine}>Visto</Testata>
                </TableRow>
              </TableHeader>
              <ContextMenu open={menu !== null} onOpenChange={(a) => { setMenu(a ? bersaglioRef.current : null); if (!a) bersaglioRef.current = null; }}>
                <ContextMenuTrigger render={<TableBody />}>
                  {dati.righe.map((o) => {
                    // Dove si preme il tasto destro: fissa riga, colonna e valore prima che il menu si apra.
                    const punta = (colonna: string | null, valore: string, mostrato: string) => () => { bersaglioRef.current = { o, colonna, valore, mostrato }; };
                    return (
                      <TableRow key={o.chiave} className={`cursor-pointer ${o.apparato ? "" : "bg-muted/40"}`} onClick={() => onDettaglio(o.chiave)}>
                        <TableCell onContextMenu={punta("tipo", o.tipo ?? "", tipoAParole(o.tipo))}>
                          <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[13px] whitespace-nowrap ${o.tipo ? "border-foreground/40 bg-card font-semibold" : "border-dashed text-muted-foreground"}`}>{tipoAParole(o.tipo)}</span>
                        </TableCell>
                        <TableCell className="max-w-56 truncate font-semibold" title={o.nome ?? undefined} onContextMenu={punta(null, nomeDi(o), nomeDi(o))}>
                          {nomeDi(o)}
                          {o.vecchio && <span className="block text-[13px] font-normal text-muted-foreground">◌ non più in rete</span>}
                        </TableCell>
                        <TableCell className="font-mono text-[13px]" onContextMenu={punta(null, o.ip ?? "", o.ip ?? "")}>{o.ip ?? "—"}{o.nIp > 1 ? ` +${o.nIp - 1}` : ""}</TableCell>
                        <TableCell className="font-mono text-[13px]" onContextMenu={punta(null, o.mac ?? "", o.mac ?? "")}>{o.mac ?? "—"}{o.macs.length > 1 ? ` +${o.macs.length - 1}` : ""}</TableCell>
                        {o.apparato ? (
                          <>
                            <TableCell className="max-w-48 truncate" title={o.apparato} onContextMenu={punta("switch", o.apparato, o.apparato)}>{o.apparato}</TableCell>
                            <TableCell className="whitespace-normal" onContextMenu={punta("porta", o.porta ?? "", o.porta ?? "")}>
                              <span className="font-mono text-[13px] font-semibold">{o.tipoPorta === "wifi" ? "Wi-Fi" : o.porta}</span>
                              {o.tipoPorta === "condivisa" && <span className={`ml-1.5 ${SEGNO_ATTENZIONE}`}>▲ con altri</span>}
                              {o.tipoPorta === "hypervisor" && <span className="ml-1.5 text-[13px] text-muted-foreground">· porta del suo hypervisor</span>}
                              {o.dedotta && <span className="ml-1.5 text-[13px] text-muted-foreground">· dedotta</span>}
                            </TableCell>
                          </>
                        ) : (
                          <TableCell colSpan={2} className="text-[13px] whitespace-normal" onContextMenu={punta("switch", "", "(nessuno)")}>
                            <span className={SEGNO_GRIGIO}>● non so</span> <span className="text-muted-foreground">{motivoSenzaPorta(o.ramo).testo}</span>
                          </TableCell>
                        )}
                        <TableCell className="font-mono text-[13px]" onContextMenu={punta("vlan", o.vlan == null ? "" : String(o.vlan), o.vlan == null ? "" : String(o.vlan))}>{o.vlan ?? "—"}</TableCell>
                        <TableCell className="font-mono text-[13px] whitespace-nowrap" onContextMenu={punta(null, "", "")}>{quando(o.visto)}</TableCell>
                      </TableRow>
                    );
                  })}
                </ContextMenuTrigger>
                <ContextMenuContent className="w-64">
                  {menu && (
                    <>
                      <ContextMenuLabel className="max-w-72 truncate">{nomeDi(menu.o)}</ContextMenuLabel>
                      <ContextMenuSeparator />
                      {menu.colonna && (
                        <>
                          <ContextMenuLabel className="max-w-72 truncate">{COLONNE_DESTRO[menu.colonna]}: <span className="font-mono text-foreground">{valoreLeggibile(menu.mostrato)}</span></ContextMenuLabel>
                          <ContextMenuItem onClick={() => filtra({ colonna: menu.colonna as string, valore: menu.valore, escludi: false })}><Filter className="h-3.5 w-3.5" />Mostra solo questo valore</ContextMenuItem>
                          <ContextMenuItem onClick={() => filtra({ colonna: menu.colonna as string, valore: menu.valore, escludi: true })}><EyeOff className="h-3.5 w-3.5" />Nascondi questo valore</ContextMenuItem>
                        </>
                      )}
                      {menu.mostrato.trim() !== "" && (
                        <ContextMenuItem onClick={() => { void navigator.clipboard?.writeText(menu.mostrato).then(() => toast.success("Copiato")).catch(() => toast.error("Il browser non permette di copiare")); }}>
                          <Copy className="h-3.5 w-3.5" />Copia il valore
                        </ContextMenuItem>
                      )}
                      <ContextMenuSeparator />
                      <ContextMenuItem onClick={() => onDettaglio(menu.o.chiave)}>Apri il dettaglio</ContextMenuItem>
                      {menu.o.deviceId != null && <ContextMenuItem onClick={() => onApriSwitch(menu.o.deviceId as number)}>Vedi le porte di {menu.o.apparato}</ContextMenuItem>}
                    </>
                  )}
                </ContextMenuContent>
              </ContextMenu>
            </Table>
            <Paginazione pagina={pagina} totale={dati.totale} dimensione={dati.dimensionePagina} onPagina={setPagina} />
          </div>
        )}
    </Pannello>
  );
}
