"use client";

/**
 * Le quattro pagine «ESVA» (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task V3; tavola
 * `docs/superpowers/tavole/2026-12-02-esva-pannello.html`, oggetti 2-13): Panoramica, Messaggi fermati, Quarantena,
 * Domini. I dati da `/api/esva`. Solo lettura: rilascio dalla quarantena, liste e domini si gestiscono sull'ESVA.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Filter } from "lucide-react";
import { BarraStato, Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco, leggiTuttePagine, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FUSO_UTENTI } from "@/lib/db-date";
import { cn } from "@/lib/utils";
import { esitoInItaliano, type FaseEsva, type FaseRiepilogo } from "@/lib/integrations/esva-dalink";
import type { PanoramicaEsva as DatiPanoramica, QuarantenaEsva as RigaQuarantena, RigaDominio, RigaFermato, TestataEsva as DatiTestata } from "@/lib/integrations/esva-dalink";

const num = (x: number) => x.toLocaleString("it-IT");

/** Legge una vista di `/api/esva`. `spento` = il modulo non è acceso per il cliente (404 della rotta). */
function useDatiEsva<T>(parametri: string): { dati: T | null; errore: string | null; spento: boolean } {
  const [stato, setStato] = useState<{ dati: T | null; errore: string | null; spento: boolean }>({ dati: null, errore: null, spento: false });
  useEffect(() => {
    let vivo = true;
    fetch(`/api/esva?${parametri}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.status === 404) return setStato({ dati: null, errore: String(d.error ?? "modulo spento"), spento: true });
        if (!r.ok) throw new Error(String(d.error ?? `risposta ${r.status}`));
        setStato({ dati: d as T, errore: null, spento: false });
      })
      .catch((e: unknown) => vivo && setStato({ dati: null, errore: e instanceof Error ? e.message : "dati non letti", spento: false }));
    return () => {
      vivo = false;
    };
  }, [parametri]);
  return stato;
}

/** Le date di DA-Link sono UTC «AAAA-MM-GG HH:MM:SS»; quelle di IPAM ISO. A schermo sempre ora italiana. */
function quando(testo: string | null | undefined, conOra = true): string {
  if (!testo) return "—";
  const iso = testo.length === 10 ? `${testo}T12:00:00Z` : testo.includes("T") ? testo : `${testo.replace(" ", "T")}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return testo;
  return d.toLocaleString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", ...(conOra ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

function daQuanto(iso: string | null): string {
  if (!iso) return "—";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `${min} minuti fa`;
  const ore = Math.round(min / 60);
  return ore < 48 ? `${ore} ore fa` : `${Math.round(ore / 24)} giorni fa`;
}

/** Modulo spento o non collegato: la pagina dice cosa manca e, a chi può, dà il pulsante (tavola, oggetto 13). */
function ModuloSpento() {
  const router = useRouter();
  const [info, setInfo] = useState<{ collegataADalink: boolean } | null>(null);
  const [occupato, setOccupato] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch("/api/esva?vista=stato", { cache: "no-store" }).then((r) => r.json()).then((d) => vivo && setInfo(d as { collegataADalink: boolean })).catch(() => vivo && setInfo({ collegataADalink: true }));
    return () => {
      vivo = false;
    };
  }, []);
  const accendi = async () => {
    setOccupato(true);
    try {
      const r = await fetch("/api/esva", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: "accendi" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 403 ? "Solo un amministratore può accendere il modulo" : String(d.error ?? `risposta ${r.status}`));
      if (d.esito?.esito === "errore") toast.warning(`Modulo acceso, ma la prima lettura non è riuscita: ${String(d.esito.dettaglio)}`);
      else toast.success("Modulo ESVA acceso");
      window.location.reload();
    } catch (e) {
      toast.error(`Errore: ${e instanceof Error ? e.message : "non acceso"}`);
      setOccupato(false);
      router.refresh();
    }
  };
  if (info && !info.collegataADalink) {
    return <Vuoto titolo="ESVA: questa installazione non è collegata a DA-Link" testo="I dati dell'ESVA arrivano da DA-Link, con la chiave dell'installazione. Senza quel collegamento non c'è niente da leggere." />;
  }
  return (
    <Vuoto titolo="Il modulo ESVA è spento per questo cliente"
      testo="Acceso, IPAM legge da DA-Link la posta filtrata dall'ESVA per i domini del cliente: messaggi fermati, quarantena, protezioni dei domini. Sola lettura."
      azione={<Button onClick={accendi} disabled={occupato}>{occupato ? "Accensione e prima lettura…" : "Accendi il modulo ESVA"}</Button>} />
  );
}

function Attesa({ errore, spento }: { errore: string | null; spento: boolean }) {
  if (spento) return <ModuloSpento />;
  return errore ? <Vuoto titolo="Dati ESVA non letti" testo={errore} /> : <Vuoto titolo="Lettura in corso…" />;
}

/** Testata (oggetto 2): da quando sono i dati e quanti domini. I dati vecchi si dicono in chiaro. */
function Testata({ t, azioni }: { t: DatiTestata; azioni?: ReactNode }) {
  const vecchi = t.oreDaUltimoOk != null && t.oreDaUltimoOk >= 6;
  const stato = !t.ultimoOk ? "nessuna lettura riuscita da DA-Link" : vecchi ? `▲ dati di ${daQuanto(t.ultimoOk)}: DA-Link non risponde` : `dati letti da DA-Link ${daQuanto(t.ultimoOk)}`;
  const dettagli = [`${num(t.domini)} ${t.domini === 1 ? "dominio" : "domini"} del cliente`, t.letturaEsva ? `ESVA letto da DA-Link il ${quando(t.letturaEsva)}` : "ESVA mai letto da DA-Link"];
  return (
    <div className="space-y-2">
      <BarraStato acceso={!!t.ultimoOk && !vecchi} titolo="Mail Security" stato={stato} dettagli={dettagli} azioni={azioni} />
      {t.ultimoErrore && <p className="rounded-lg border border-[#C9A800] bg-[#FFD400]/25 px-3 py-1.5 text-[13px]">▲ L&apos;ultima lettura non è riuscita: {t.ultimoErrore}. I numeri sono quelli della lettura precedente.</p>}
      {t.avvisoLink && <p className="rounded-lg border border-[#C9A800] bg-[#FFD400]/25 px-3 py-1.5 text-[13px]">▲ L&apos;ultimo giro di DA-Link sull&apos;ESVA non è riuscito del tutto: {t.avvisoLink}</p>}
      {t.ultimoOk && t.domini === 0 && <p className="rounded-lg border bg-card px-3 py-1.5 text-[13px]">Sull&apos;ESVA non c&apos;è un dominio legato a questo cliente: i domini si legano al cliente in DA-Link.</p>}
    </div>
  );
}

// Tipo del messaggio: luminanza e segno, non solo colore (Riccardo è daltonico).
const TIPO: Record<string, { parola: string; segno: string; stile: string }> = {
  virus: { parola: "virus", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  phishing: { parola: "phishing", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  malevoli: { parola: "malevolo", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  allegati: { parola: "allegato bloccato", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  rbl_locale: { parola: "RBL locale", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  ripulite: { parola: "ripulita", segno: "✓", stile: "bg-card text-muted-foreground border-border" },
  bloccate: { parola: "bloccata", segno: "✕", stile: "bg-[#0D2537] text-white border-[#0D2537]" },
  high_spam: { parola: "spam grave", segno: "▲", stile: "bg-[#FFD400] text-[#0D2537] border-[#C9A800]" },
  spam: { parola: "spam", segno: "●", stile: "bg-[#5B6B77] text-white border-[#5B6B77]" },
  altro: { parola: "altro", segno: "●", stile: "bg-card text-foreground border-foreground/40" },
  pulite: { parola: "pulita", segno: "✓", stile: "bg-card text-muted-foreground border-border" },
};
function Tipo({ gruppo }: { gruppo: string }) {
  const t = TIPO[gruppo] ?? TIPO.altro;
  return <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold leading-none whitespace-nowrap", t.stile)}><span aria-hidden>{t.segno}</span>{t.parola}</span>;
}

function Protezioni({ d }: { d: RigaDominio }) {
  if (!d.sull_esva) return <span className="text-muted-foreground">non è sull&apos;ESVA</span>;
  // Avvisa solo la RBL spenta: l'opzione «antispoofing» del dominio è spenta quasi ovunque sull'ESVA e non è un difetto
  // (02/12/2026, Riccardo: «No, controlla»). Il suo valore resta nella colonna della pagina Domini.
  if (d.rbl === false) return <span className="inline-flex items-center gap-1 rounded-md border border-[#C9A800] bg-[#FFD400] px-1.5 py-0.5 text-[13px] font-semibold leading-none text-[#0D2537]">▲ RBL spenta</span>;
  if (d.rbl === null) return <span className="text-muted-foreground">—</span>;
  return <span className="inline-flex items-center gap-1 rounded-md bg-[#1F7A4D] px-1.5 py-0.5 text-[13px] font-semibold leading-none text-white">✓ RBL accesa</span>;
}

// ─────────────────────────── Panoramica (oggetti 2-9) ───────────────────────────

function Riquadro({ titolo, href, grande, sotto, avviso }: { titolo: string; href: string; grande: ReactNode; sotto?: ReactNode; avviso?: ReactNode }) {
  return (
    <Link href={href} className="block rounded-xl border bg-card p-3 transition-colors hover:border-primary">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{titolo}</p>
      <div className="mt-1 text-[22px] font-bold leading-tight tabular-nums">{grande}</div>
      {sotto && <div className="mt-0.5 text-[13px] text-muted-foreground">{sotto}</div>}
      {avviso && <div className="mt-1.5 text-[13px] font-semibold">{avviso}</div>}
    </Link>
  );
}

const PERIODI: Array<[string, string]> = [["14", "14 giorni"], ["30", "30 giorni"], ["90", "90 giorni"], ["365", "1 anno"], ["0", "Dall'inizio"]];

function SceltaPeriodo({ valore, onCambia }: { valore: string; onCambia: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {PERIODI.map(([k, testo]) => (
        <button key={k} type="button" onClick={() => onCambia(k)}
          className={cn("rounded-md border px-2.5 py-1 text-[13px]", valore === k ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-muted")}>
          {testo}
        </button>
      ))}
    </div>
  );
}

/**
 * Le tre fasi della posta (06/12/2026), ognuna col suo segno: distinguibili per luminanza e motivo, non solo per tinta
 * (Riccardo è daltonico). Ingresso scuro pieno, motori a righe gialle, consegnati chiaro.
 */
const RIGHE_GIALLE = "repeating-linear-gradient(45deg,#FFD400 0 4px,#fff 4px 7px)";
const FASE: Record<FaseEsva, { titolo: string; breve: string; spiega: string; campione: string; stile?: CSSProperties }> = {
  ingresso: { titolo: "Rifiutati in ingresso", breve: "rifiutati in ingresso", spiega: "Fermati dalle regole di connessione prima dell'analisi del contenuto: DNS, SPF, destinatario, liste nere.", campione: "bg-[#0D2537]" },
  motori: { titolo: "Fermati dai motori", breve: "fermati dai motori", spiega: "Analizzati e fermati da antispam, antivirus, antiphishing e controllo degli allegati.", campione: "border border-[#0D2537]", stile: { backgroundImage: RIGHE_GIALLE } },
  consegnati: { titolo: "Consegnati", breve: "consegnati", spiega: "Arrivati alle caselle, anche quelli ripuliti o in lista bianca.", campione: "bg-[#cfd8de]" },
};

function Campione({ fase, className }: { fase: FaseEsva; className?: string }) {
  return <i aria-hidden className={cn("inline-block shrink-0", FASE[fase].campione, className)} style={FASE[fase].stile} />;
}

/** Una colonna per giorno, una fascia per fase (06/12/2026). */
function Andamento({ giorni }: { giorni: DatiPanoramica["andamento"] }) {
  if (giorni.length === 0) return <Vuoto titolo="Nessun giorno registrato ancora" testo="Lo storico parte dalla prima lettura riuscita dei dati dell'ESVA." />;
  const massimo = Math.max(1, ...giorni.map((g) => g.consegnati + g.motori + g.ingresso));
  const alto = 150;
  return (
    <>
      <div className="flex items-end gap-[3px]" style={{ height: alto }}>
        {giorni.map((g) => {
          const px = (n: number) => (n === 0 ? 0 : Math.max(2, Math.round((n / massimo) * alto)));
          return (
            <Link key={g.giorno} href={`/esva/fermati?giorno=${g.giorno}`} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-px hover:opacity-75"
              title={`${quando(g.giorno, false)} · ${num(g.ingresso)} rifiutati in ingresso · ${num(g.motori)} fermati dai motori · ${num(g.consegnati)} consegnati — clic: i fermati del giorno`}>
              <span style={{ height: px(g.ingresso) }} className="block bg-[#0D2537]" />
              <span style={{ height: px(g.motori), backgroundImage: RIGHE_GIALLE }} className="block border border-[#0D2537]" hidden={g.motori === 0} />
              <span style={{ height: px(g.consegnati) }} className="block bg-[#cfd8de]" />
            </Link>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[13px] text-muted-foreground"><span>{quando(giorni[0].giorno, false)}</span><span>{quando(giorni[giorni.length - 1].giorno, false)}</span></div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        {(["consegnati", "motori", "ingresso"] as const).map((f) => <span key={f} className="flex items-center gap-1.5"><Campione fase={f} className="h-3 w-7" />{FASE[f].breve}</span>)}
        <span className="ml-auto">i giorni sono contati in UTC; passa sopra una colonna per i numeri</span>
      </div>
    </>
  );
}

const percento = (n: number, su: number) => {
  if (su <= 0) return "—";
  const p = Math.round((n / su) * 1000) / 10;
  return p === 0 && n > 0 ? "<0,1%" : `${p.toLocaleString("it-IT")}%`;
};

/** Il percorso della posta: ricevuti, poi le tre fasi con numero e quota (06/12/2026). */
function Percorso({ totale, fasi }: { totale: number; fasi: FaseRiepilogo[] }) {
  return (
    <div className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
      <div className="rounded-lg border bg-muted/40 p-3">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">Ricevuti dall&apos;ESVA</p>
        <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums">{num(totale)}</p>
        <p className="text-[13px] text-muted-foreground">in entrata e in uscita, nel periodo</p>
      </div>
      {fasi.map((f) => (
        <div key={f.fase} className="contents">
          <span aria-hidden className="hidden self-center text-[20px] text-muted-foreground xl:block">→</span>
          <div className="rounded-lg border p-3">
            <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground"><Campione fase={f.fase} className="h-3.5 w-3.5" />{FASE[f.fase].titolo}</p>
            <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums">{num(f.messaggi)} <span className="text-[15px] font-semibold text-muted-foreground">{percento(f.messaggi, totale)}</span></p>
            <p className="text-[13px] text-muted-foreground">{FASE[f.fase].spiega}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Una fase, esito per esito: il nome in italiano, cosa vuol dire, quanti, e l'elenco dei messaggi (06/12/2026). */
function TabellaFase({ f }: { f: FaseRiepilogo }) {
  const elenco = f.fase !== "consegnati";
  return (
    <Pannello titolo={FASE[f.fase].titolo} conteggio={num(f.messaggi)}
      sottotitolo={elenco ? "Esito per esito, nel periodo scelto. «Quali» apre i messaggi di quell'esito (ultimi 31 giorni)." : "Esito per esito, nel periodo scelto. Dei consegnati non si tiene l'elenco."} corpoClassName="p-0">
      {f.esiti.length === 0 && f.senzaDettaglio === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessun messaggio nel periodo.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Esito</TableHead><TableHead className="text-right">Messaggi</TableHead><TableHead className="text-right">Della fase</TableHead>{elenco && <TableHead />}</TableRow></TableHeader>
          <TableBody>
            {f.esiti.map((e) => (
              <TableRow key={e.esito}>
                <TableCell className="whitespace-normal">
                  <span className="font-semibold" title={`Esito dell'ESVA: ${e.esito}`}>{e.nome}</span>
                  {e.spiega && <span className="block text-[13px] text-muted-foreground">{e.spiega}</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{num(e.messaggi)}</TableCell>
                <TableCell className="text-right tabular-nums">{percento(e.messaggi, f.messaggi)}</TableCell>
                {elenco && <TableCell className="text-right"><Link className="text-[13px] text-cian-testo hover:underline" href={`/esva/fermati?esito=${encodeURIComponent(e.esito)}`}>Quali ▸</Link></TableCell>}
              </TableRow>
            ))}
            {f.senzaDettaglio > 0 && (
              <TableRow>
                <TableCell className="whitespace-normal text-muted-foreground">Senza dettaglio<span className="block text-[13px]">giorni letti prima che DA-Link mandasse gli esiti</span></TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{num(f.senzaDettaglio)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{percento(f.senzaDettaglio, f.messaggi)}</TableCell>
                {elenco && <TableCell />}
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </Pannello>
  );
}

const siNoEsva = (x: boolean | null) => (x === null ? "" : x ? "Sì" : "No");

const COLONNE_REPORT_DOMINI: ColonnaEsporta<RigaDominio>[] = [
  { titolo: "Dominio", valore: (d) => d.dominio, mono: true },
  { titolo: "Consegna a", valore: (d) => d.relay_a, mono: true },
  { titolo: "Opzione antispoofing", valore: (d) => (d.antispoofing === null ? "" : d.antispoofing ? "accesa" : "spenta") },
  { titolo: "RBL", valore: (d) => siNoEsva(d.rbl) },
  { titolo: "Caselle", valore: (d) => d.account, allinea: "dx" },
  { titolo: "Indirizzi", valore: (d) => d.indirizzi, allinea: "dx" },
  { titolo: "Alias", valore: (d) => d.alias, allinea: "dx" },
  { titolo: "Messaggi (31 giorni)", valore: (d) => d.messaggi, allinea: "dx" },
  { titolo: "Fermati", valore: (d) => d.fermati, allinea: "dx" },
  { titolo: "In quarantena", valore: (d) => d.in_quarantena, allinea: "dx" },
];

const COLONNE_REPORT_FERMATI: ColonnaEsporta<RigaFermato>[] = [
  { titolo: "Quando", valore: (r) => quando(r.ricevuto) },
  { titolo: "Tipo", valore: (r) => (TIPO[r.gruppo] ?? TIPO.altro).parola },
  { titolo: "Mittente", valore: (r) => r.mittente, mono: true },
  { titolo: "Dominio del cliente", valore: (r) => r.domini.split(",").join(", "), mono: true },
  { titolo: "Verso", valore: (r) => (r.verso === "uscita" ? "in uscita" : "in entrata") },
  { titolo: "Esito dell'ESVA", valore: (r) => esitoInItaliano(r.esito).nome },
  { titolo: "In quarantena", valore: (r) => (r.in_quarantena ? "Sì" : "No") },
];

function TabellaDomini({ righe, completa }: { righe: RigaDominio[]; completa: boolean }) {
  if (righe.length === 0) return <p className="p-3 text-[13px] text-muted-foreground">Nessun dominio legato a questo cliente.</p>;
  const n = (x: number | null) => (x === null ? "—" : num(x));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Dominio</TableHead>
          {completa && <TableHead>Consegna a</TableHead>}
          {completa && <TableHead title="Opzione del dominio sull'ESVA: spenta non vuol dire senza protezione, l'ESVA ferma comunque i messaggi falsificati.">Opzione antispoofing</TableHead>}
          {completa && <TableHead>RBL</TableHead>}
          <TableHead className="text-right">Caselle</TableHead>
          {completa && <TableHead className="text-right">Indirizzi</TableHead>}
          {completa && <TableHead className="text-right">Alias</TableHead>}
          <TableHead className="text-right">Messaggi</TableHead>
          <TableHead className="text-right">Fermati</TableHead>
          <TableHead className="text-right">In quarantena</TableHead>
          <TableHead>Protezioni</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {righe.map((d) => (
          <TableRow key={d.dominio}>
            <TableCell className="font-mono text-[13px] font-semibold">{d.dominio}</TableCell>
            {completa && <TableCell className="font-mono text-[13px]">{d.relay_a ?? "—"}</TableCell>}
            {completa && <TableCell>{d.antispoofing === null ? "—" : d.antispoofing ? "accesa" : "spenta"}</TableCell>}
            {completa && <TableCell>{d.rbl === null ? "—" : d.rbl ? "✓ sì" : "✕ no"}</TableCell>}
            <TableCell className="text-right tabular-nums">{n(d.account)}</TableCell>
            {completa && <TableCell className="text-right tabular-nums">{n(d.indirizzi)}</TableCell>}
            {completa && <TableCell className="text-right tabular-nums">{n(d.alias)}</TableCell>}
            <TableCell className="text-right tabular-nums">{num(d.messaggi)}</TableCell>
            <TableCell className="text-right tabular-nums">{d.fermati ? <Link className="text-cian-testo hover:underline" href={`/esva/fermati?dominio=${encodeURIComponent(d.dominio)}`}>{num(d.fermati)}</Link> : "—"}</TableCell>
            <TableCell className="text-right tabular-nums">{d.in_quarantena ? num(d.in_quarantena) : "—"}</TableCell>
            <TableCell><Protezioni d={d} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function PanoramicaEsva() {
  const [periodo, setPeriodo] = useState("14");
  const { dati, errore, spento } = useDatiEsva<DatiPanoramica>(`vista=panoramica&giorni=${periodo}`);
  if (!dati) return <Attesa errore={errore} spento={spento} />;
  const nel = periodo === "0" ? "dall'inizio dello storico" : `in ${PERIODI.find(([k]) => k === periodo)?.[1] ?? ""}`;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESVA — Panoramica</h1>
      <Testata t={dati.testata} azioni={<SceltaPeriodo valore={periodo} onCambia={setPeriodo} />} />
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <Riquadro titolo="Posta passata" href="/esva/domini" grande={num(dati.passati)} sotto={<>messaggi {nel} · {num(dati.entrata)} in entrata, {num(dati.uscita)} in uscita</>} />
        <Riquadro titolo="Fermati" href="/esva/fermati" grande={num(dati.fermati)}
          sotto={dati.percentualeFermati === null ? "nessun messaggio in entrata nel periodo" : `il ${dati.percentualeFermati}% della posta in entrata`} avviso={dati.fermati > 0 ? <>Quali ▸</> : undefined} />
        <Riquadro titolo="Virus" href="/esva/fermati?gruppo=virus" grande={num(dati.virus)} sotto="messaggi con un allegato infetto" avviso={dati.virus > 0 ? <>✕ {num(dati.virus)} da guardare ▸</> : undefined} />
        <Riquadro titolo="In quarantena" href="/esva/quarantena" grande={num(dati.inQuarantena)} sotto="trattenuti negli ultimi 31 giorni" avviso={dati.inQuarantena > 0 ? <>Apri ▸</> : undefined} />
        <Riquadro titolo="Domini" href="/esva/domini" grande={num(dati.domini.length)} sotto={dati.caselle === null ? "caselle non lette" : `${num(dati.caselle)} caselle in tutto`}
          avviso={dati.senzaProtezione > 0 ? <>▲ {num(dati.senzaProtezione)} con la RBL spenta</> : undefined} />
      </div>
      <Pannello titolo="Il percorso della posta" sottotitolo="Ogni messaggio passa prima dalle regole di connessione, poi dai motori di analisi. Le percentuali sono sul totale ricevuto.">
        <Percorso totale={dati.passati} fasi={dati.fasi} />
      </Pannello>
      <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-3">
        {dati.fasi.map((f) => <TabellaFase key={f.fase} f={f} />)}
      </div>
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
        <Pannello titolo="Andamento, giorno per giorno" className="xl:col-span-2" sottotitolo="Tenuto in IPAM da quando il modulo è acceso. Un giorno senza dati resta vuoto, non vale zero. Clic su un giorno: i suoi messaggi fermati.">
          <Andamento giorni={dati.andamento} />
        </Pannello>
        <Pannello titolo="Per dominio" sottotitolo="Messaggi degli ultimi 31 giorni." className="xl:col-span-2" azioni={<Link href="/esva/domini" className="text-[13px] text-cian-testo hover:underline">Tutti i domini ▸</Link>} corpoClassName="p-0">
          <TabellaDomini righe={dati.domini} completa={false} />
        </Pannello>
      </div>
    </div>
  );
}

// ─────────────────────────── Messaggi fermati (oggetto 10) ───────────────────────────

interface DatiFermati { testata: DatiTestata; domini: string[]; righe: RigaFermato[]; totale: number; troncati: boolean }
interface Bersaglio { colonna: "gruppo" | "esito" | "dominio" | "cerca" | null; valore: string; mostrato: string }

export function FermatiEsva() {
  const iniziali = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const [scritto, setScritto] = useState("");
  const [cerca, setCerca] = useState("");
  const [gruppo, setGruppo] = useState(iniziali.get("gruppo") ?? "");
  const [dominio, setDominio] = useState(iniziali.get("dominio") ?? "");
  const [esito, setEsito] = useState(iniziali.get("esito") ?? "");
  const [giorno, setGiorno] = useState(/^\d{4}-\d{2}-\d{2}$/.test(iniziali.get("giorno") ?? "") ? iniziali.get("giorno")! : "");
  const [pagina, setPagina] = useState(1);
  const bersaglioRef = useRef<Bersaglio | null>(null);
  const [menu, setMenu] = useState<Bersaglio | null>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      if (scritto !== cerca) { setCerca(scritto); setPagina(1); }
    }, 400);
    return () => clearTimeout(id);
  }, [scritto, cerca]);
  const sp = new URLSearchParams({ vista: "fermati", pagina: String(pagina) });
  if (cerca.trim()) sp.set("cerca", cerca.trim());
  if (gruppo) sp.set("gruppo", gruppo);
  if (dominio) sp.set("dominio", dominio);
  if (esito) sp.set("esito", esito);
  if (giorno) sp.set("giorno", giorno);
  const { dati, errore, spento } = useDatiEsva<DatiFermati>(sp.toString());
  if (!dati) return <Attesa errore={errore} spento={spento} />;
  const pagine = Math.max(1, Math.ceil(dati.totale / 100));
  const tutte = sp.toString();
  const filtrato = Boolean(cerca.trim() || gruppo || dominio || giorno || esito);
  const scelta = "h-8 rounded-md border bg-background px-2 text-sm";
  const applica = (b: Bersaglio) => {
    if (b.colonna === "gruppo") setGruppo(b.valore);
    else if (b.colonna === "dominio") setDominio(b.valore);
    else if (b.colonna === "esito") setEsito(b.valore);
    else if (b.colonna === "cerca") { setScritto(b.valore); setCerca(b.valore); }
    setPagina(1);
  };
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESVA — Messaggi fermati</h1>
      <Testata t={dati.testata} />
      <Pannello titolo="Messaggi fermati" conteggio={num(dati.totale)} sottotitolo="Spam, virus, phishing e bloccati degli ultimi 31 giorni, per i domini del cliente. Del messaggio si vedono ora, tipo, mittente e dominio: non oggetto né testo."
        corpoClassName="p-0"
        azioni={
          <div className="flex flex-wrap items-center gap-2">
            <input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Cerca mittente, dominio, esito…" className="h-8 w-64 rounded-md border bg-background px-2.5 text-sm outline-none focus:border-primary" />
            <select aria-label="Tipo" value={gruppo} onChange={(e) => { setGruppo(e.target.value); setPagina(1); }} className={scelta}>
              <option value="">Tipo: tutti</option>
              {(["virus", "phishing", "malevoli", "allegati", "rbl_locale", "bloccate", "high_spam", "spam", "altro"] as const).map((g) => <option key={g} value={g}>{TIPO[g].parola}</option>)}
            </select>
            <select aria-label="Dominio" value={dominio} onChange={(e) => { setDominio(e.target.value); setPagina(1); }} className={scelta}>
              <option value="">Dominio: tutti</option>
              {dati.domini.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            {esito && <Button variant="outline" size="sm" aria-label="Togli l'esito" onClick={() => { setEsito(""); setPagina(1); }}>Esito: {esitoInItaliano(esito).nome} ✕</Button>}
            {giorno && <Button variant="outline" size="sm" aria-label="Togli il giorno" onClick={() => { setGiorno(""); setPagina(1); }}>Giorno: {quando(giorno, false)} ✕</Button>}
            {filtrato && <Button variant="outline" size="sm" onClick={() => { setScritto(""); setCerca(""); setGruppo(""); setDominio(""); setGiorno(""); setEsito(""); setPagina(1); }}>Togli i filtri</Button>}
            <EsportaElenco<RigaFermato> titolo="Mail Security: messaggi fermati (ultimi 31 giorni)" nomeFile="esva-fermati" colonne={COLONNE_REPORT_FERMATI}
              ordinamento="Dal più recente"
              filtri={[
                cerca.trim() && `Ricerca: ${cerca.trim()}`,
                gruppo && `Tipo: ${(TIPO[gruppo] ?? TIPO.altro).parola}`,
                dominio && `Dominio: ${dominio}`,
                esito && `Esito: ${esitoInItaliano(esito).nome}`,
                giorno && `Giorno: ${quando(giorno, false)}`,
                dati.troncati && "DA-Link ha mandato solo i 5.000 messaggi più recenti",
              ]}
              righe={() => leggiTuttePagine<RigaFermato>(
                (n) => { const q = new URLSearchParams(tutte); q.set("pagina", String(n)); return `/api/esva?${q.toString()}`; },
                (j) => { const d = j as DatiFermati; return { righe: d.righe, totale: d.totale }; },
                60,
              )} />
          </div>
        }
        piede={
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
            <span>{dati.troncati ? "▲ DA-Link ha mandato solo i 5.000 messaggi più recenti: i più vecchi del periodo non ci sono. " : ""}Tasto destro su una cella: mostra solo quel valore, o copialo.</span>
            <span className="flex items-center gap-2">
              pagina {pagina} di {pagine}
              <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Precedente</Button>
              <Button variant="outline" size="sm" disabled={pagina >= pagine} onClick={() => setPagina(pagina + 1)}>Successiva</Button>
            </span>
          </div>
        }>
        {dati.righe.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">{filtrato ? "Nessun messaggio con questi filtri." : "Nessun messaggio fermato negli ultimi 31 giorni."}</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Tipo</TableHead><TableHead>Mittente</TableHead><TableHead>Dominio del cliente</TableHead><TableHead>Verso</TableHead><TableHead>Esito dell&apos;ESVA</TableHead><TableHead>In quarantena</TableHead></TableRow></TableHeader>
            <ContextMenu open={menu !== null} onOpenChange={(a) => { setMenu(a ? bersaglioRef.current : null); if (!a) bersaglioRef.current = null; }}>
              <ContextMenuTrigger render={<TableBody />}>
                {dati.righe.map((r) => {
                  const punta = (colonna: Bersaglio["colonna"], valore: string, mostrato: string) => () => { bersaglioRef.current = { colonna, valore, mostrato }; };
                  const primo = r.domini.split(",")[0] ?? "";
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap" onContextMenu={punta(null, "", quando(r.ricevuto))}>{quando(r.ricevuto)}</TableCell>
                      <TableCell onContextMenu={punta("gruppo", r.gruppo, (TIPO[r.gruppo] ?? TIPO.altro).parola)}><Tipo gruppo={r.gruppo} /></TableCell>
                      <TableCell className="max-w-[26rem] truncate font-mono text-[13px]" title={r.mittente ?? undefined} onContextMenu={punta("cerca", r.mittente ?? "", r.mittente ?? "")}>{r.mittente ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="font-mono text-[13px]" onContextMenu={punta("dominio", primo, primo)}>{r.domini.split(",").join(", ")}</TableCell>
                      <TableCell onContextMenu={punta(null, "", r.verso)}>{r.verso === "uscita" ? "in uscita" : "in entrata"}</TableCell>
                      <TableCell className="max-w-[18rem] truncate" title={`Esito dell'ESVA: ${r.esito}`} onContextMenu={punta("esito", r.esito, esitoInItaliano(r.esito).nome)}>{esitoInItaliano(r.esito).nome}</TableCell>
                      <TableCell onContextMenu={punta(null, "", r.in_quarantena ? "sì" : "no")}>{r.in_quarantena ? "sì" : "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </ContextMenuTrigger>
              <ContextMenuContent>
                {menu && (
                  <>
                    <ContextMenuLabel className="max-w-80 truncate">{menu.mostrato || "—"}</ContextMenuLabel>
                    {menu.colonna && menu.valore && <ContextMenuItem onClick={() => applica(menu)}><Filter className="h-3.5 w-3.5" />Mostra solo questo valore</ContextMenuItem>}
                    {menu.mostrato.trim() !== "" && (
                      <ContextMenuItem onClick={() => { void navigator.clipboard?.writeText(menu.mostrato).then(() => toast.success("Copiato")).catch(() => toast.error("Il browser non permette di copiare")); }}>
                        <Copy className="h-3.5 w-3.5" />Copia il valore
                      </ContextMenuItem>
                    )}
                  </>
                )}
              </ContextMenuContent>
            </ContextMenu>
          </Table>
        )}
      </Pannello>
    </div>
  );
}

// ─────────────────────────── Quarantena (oggetto 11) e Domini (oggetto 12) ───────────────────────────

export function QuarantenaEsva() {
  const { dati, errore, spento } = useDatiEsva<{ testata: DatiTestata; righe: RigaQuarantena[] }>("vista=quarantena");
  if (!dati) return <Attesa errore={errore} spento={spento} />;
  const totale = dati.righe.reduce((s, r) => s + r.in_quarantena, 0);
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESVA — Quarantena</h1>
      <Testata t={dati.testata} />
      <Pannello titolo="Trattenuti in quarantena" conteggio={num(totale)} sottotitolo="Messaggi degli ultimi 31 giorni che l'ESVA ha trattenuto. Se nel frattempo sono stati rilasciati, qui restano contati." corpoClassName="p-0"
        azioni={<EsportaElenco compatto titolo="Mail Security: trattenuti in quarantena (ultimi 31 giorni)" nomeFile="esva-quarantena" righe={dati.righe}
          colonne={[
            { titolo: "Dominio", valore: (r) => r.dominio, mono: true },
            { titolo: "Trattenuti", valore: (r) => r.in_quarantena, allinea: "dx" },
            { titolo: "Mittenti più frequenti", valore: (r) => r.mittenti.map((m) => `${m.mittente} (${m.messaggi})`).join(", ") },
          ]} />}
        piede="Solo lettura: il rilascio di un messaggio si fa dall'ESVA.">
        {dati.righe.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessun messaggio trattenuto negli ultimi 31 giorni.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Dominio</TableHead><TableHead className="text-right">Trattenuti</TableHead><TableHead>Mittenti più frequenti</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {dati.righe.map((r) => (
                <TableRow key={r.dominio}>
                  <TableCell className="font-mono text-[13px] font-semibold">{r.dominio}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.in_quarantena)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {r.mittenti.map((m) => <span key={m.mittente} className="rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[13px]">{m.mittente} <b>{num(m.messaggi)}</b></span>)}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right"><Link className="text-[13px] text-cian-testo hover:underline" href={`/esva/fermati?dominio=${encodeURIComponent(r.dominio)}`}>I messaggi ▸</Link></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}

export function DominiEsva() {
  const { dati, errore, spento } = useDatiEsva<{ testata: DatiTestata; righe: RigaDominio[] }>("vista=domini");
  if (!dati) return <Attesa errore={errore} spento={spento} />;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESVA — Domini</h1>
      <Testata t={dati.testata} />
      <Pannello titolo="Domini del cliente sull'ESVA" conteggio={dati.righe.length} sottotitolo="La configurazione letta dall'ESVA e i messaggi degli ultimi 31 giorni. Solo lettura." corpoClassName="p-0"
        azioni={<EsportaElenco compatto titolo="Mail Security: domini del cliente sull'ESVA" nomeFile="esva-domini" righe={dati.righe} colonne={COLONNE_REPORT_DOMINI} />}
        piede="I domini si legano al cliente in DA-Link; consegna, antispoofing e RBL si cambiano sull'ESVA.">
        <TabellaDomini righe={dati.righe} completa />
      </Pannello>
    </div>
  );
}
