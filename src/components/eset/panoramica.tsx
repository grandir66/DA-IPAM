"use client";

/**
 * «ESET → Panoramica» (02/12/2026, Task E4; tavola del 01/12, oggetti 2-14): testata, cinque riquadri, andamento nel
 * tempo col clic sul giorno, le due tabelle «cosa guardare adesso». Mai uno zero che non è uno zero (casi 11-14).
 */
import { useState, type ReactNode } from "react";
import Link from "@/components/link";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pannello, Vuoto } from "@/components/shared/console";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { tipoRilevamento } from "@/lib/integrations/eset-parole";
import type { DettaglioGiorno, GiornoStorico, PanoramicaEset as Dati } from "@/lib/integrations/eset-pannello";
import { Gravita, NomeMacchina, Scelte, StatoLettura, TestataEset, giorniDa, quando, useDatiEset } from "./pezzi";

const num = (x: number) => x.toLocaleString("it-IT");

function Riquadro({ numero, titolo, href, grande, sotto, avviso }: { numero: number; titolo: string; href: string; grande: ReactNode; sotto?: ReactNode; avviso?: ReactNode }) {
  return (
    <Link href={href} className="block rounded-xl border bg-card p-3 transition-colors hover:border-primary">
      <p className="text-[12.5px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="sr-only">{numero}. </span>
        {titolo}
      </p>
      <div className="mt-1 text-[22px] font-bold leading-tight tabular-nums">{grande}</div>
      {sotto && <div className="mt-0.5 text-[13px] text-muted-foreground">{sotto}</div>}
      {avviso && <div className="mt-1.5 text-[13px] font-semibold">{avviso}</div>}
    </Link>
  );
}

const NON_ATTIVO = <span className="text-base font-semibold text-muted-foreground">modulo di ESET non attivo su questo cliente</span>;

export function PanoramicaEset() {
  const { dati, errore } = useDatiEset<Dati>("vista=panoramica");
  if (!dati) return <StatoLettura errore={errore} />;
  const { copertura: c, protezione: p, vulnerabilita: v, patch: pa, incidenti: i } = dati;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESET — Panoramica</h1>
      <TestataEset t={dati.testata} titolo="Endpoint Security" />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <Riquadro numero={3} titolo="Copertura" href="/eset/macchine"
          grande={<>{num(c.agganciate)} <span className="text-base font-normal text-muted-foreground">di {num(c.macchine)}</span></>}
          sotto="macchine ESET agganciate a un host"
          avviso={c.hostSenzaEset > 0 ? <>▲ {num(c.hostSenzaEset)} host senza ESET · Quali ▸</> : undefined} />
        <Riquadro numero={4} titolo="Protezione" href="/eset/macchine"
          grande={<>{num(p.conProblemi)} <span className="text-base font-normal text-muted-foreground">con problemi</span></>}
          sotto="ESET segnala attenzione richiesta"
          avviso={p.mute > 0 || p.isolate > 0 ? <>{p.mute > 0 && `${num(p.mute)} non si sentono da 7 giorni`}{p.mute > 0 && p.isolate > 0 && " · "}{p.isolate > 0 && `${num(p.isolate)} isolate dalla rete`}</> : undefined} />
        <Riquadro numero={5} titolo="Vulnerabilità" href="/eset/vulnerabilita"
          grande={v ? <>{num(v.totale)} <span className="text-base font-normal text-muted-foreground">· {num(v.alte)} alte</span></> : NON_ATTIVO}
          sotto={v ? "viste dall'agente sulle postazioni" : undefined}
          avviso={v ? <>+{num(v.entrate7)} in 7 giorni · −{num(v.chiuse7)} chiuse</> : undefined} />
        <Riquadro numero={6} titolo="Patch mancanti" href="/eset/patch"
          grande={pa ? <>{num(pa.mancanti)} <span className="text-base font-normal text-muted-foreground">su {num(pa.macchine)} macchine</span></> : NON_ATTIVO}
          sotto={pa ? `${num(pa.sicurezza)} di sicurezza · ${num(pa.riavvio)} chiedono il riavvio` : undefined}
          avviso={pa && pa.fallite > 0 ? <>▲ {num(pa.fallite)} applicate e fallite</> : undefined} />
        <Riquadro numero={7} titolo="Incidenti aperti" href="/eset/incidenti"
          grande={<>{num(i.aperti)} <span className="text-base font-normal text-muted-foreground">· {num(i.alti)} {i.alti === 1 ? "alto" : "alti"}</span></>}
          sotto={`più ${num(i.sitiBloccati30)} siti pericolosi bloccati in 30 giorni`}
          avviso={<>Apri l&apos;elenco ▸</>} />
      </div>

      <Andamento />

      <p className="pt-1 text-[12.5px] font-semibold uppercase tracking-wider text-muted-foreground">Cosa guardare adesso · ogni riquadro porta alla sua voce</p>
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
        <Pannello numero={9} titolo="Incidenti e rilevamenti recenti" azioni={<Link href="/eset/incidenti" className="text-[13px] text-cian-testo hover:underline">Tutti ▸</Link>}
          corpoClassName="p-0" piede="Indirizzo, utente e processo si leggono nel dettaglio, dall'elenco completo.">
          {dati.recenti.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessun incidente né rilevamento negli ultimi 90 giorni.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Cosa</TableHead><TableHead>Tipo</TableHead><TableHead>Macchina</TableHead><TableHead>Gravità</TableHead></TableRow></TableHeader>
              <TableBody>
                {dati.recenti.map((r, k) => (
                  <TableRow key={k}>
                    <TableCell className="whitespace-nowrap">{quando(r.quando)}</TableCell>
                    <TableCell className="max-w-[260px] truncate" title={r.cosa}>{r.cosa}</TableCell>
                    <TableCell>{r.incidente ? "Incidente" : tipoRilevamento(r.categoria)}</TableCell>
                    <TableCell><NomeMacchina nome={r.macchina} hostId={r.host_id} /></TableCell>
                    <TableCell><Gravita g={r.gravita} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Pannello>
        <Pannello numero={10} titolo="Le vulnerabilità più diffuse, con la patch che le chiude" azioni={<Link href="/eset/vulnerabilita" className="text-[13px] text-cian-testo hover:underline">Tutte ▸</Link>} corpoClassName="p-0">
          {!v ? <p className="p-3 text-[13px] text-muted-foreground">Il patch management di ESET non è attivo su questo cliente: le vulnerabilità non si sanno.</p>
            : dati.diffuse.length === 0 ? <p className="p-3 text-[13px] text-muted-foreground">Nessuna vulnerabilità vista dall&apos;agente.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Programma</TableHead><TableHead>CVE</TableHead><TableHead>Macchine</TableHead><TableHead>Patch</TableHead><TableHead>Aperta da</TableHead></TableRow></TableHeader>
              <TableBody>
                {dati.diffuse.map((g) => (
                  <TableRow key={`${g.oggetto}|${g.versione}`}>
                    <TableCell className="max-w-[240px] truncate" title={`${g.oggetto} ${g.versione}`}>{g.oggetto} <span className="text-muted-foreground">{g.versione}</span></TableCell>
                    <TableCell className="whitespace-nowrap">{g.cve.length === 1 ? <span className="font-mono text-[13px]">{g.cve[0]}</span> : `${g.cve.length} CVE`}{g.kev > 0 && <> · <b>{g.kev} KEV</b></>}</TableCell>
                    <TableCell className="tabular-nums">{g.macchine}</TableCell>
                    <TableCell className="whitespace-nowrap">{g.patch ? <>✓ {g.porta_a ?? "disponibile"}{g.riavvio === true ? ", con riavvio" : g.riavvio === false ? ", senza riavvio" : ""}</> : <span className="text-muted-foreground">nessuna patch</span>}</TableCell>
                    <TableCell className="whitespace-nowrap">{g.aperta_dal ? `${giorniDa(g.aperta_dal)} giorni` : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Pannello>
      </div>
    </div>
  );
}

// ─────────────────────────── andamento (oggetto 8) ───────────────────────────

type Periodo = "30" | "90" | "365" | "0";

// Righe diverse per spessore e tratto, non solo per colore (Riccardo è daltonico).
// Due scale (02/12/2026, visto coi dati veri): le vulnerabilità sono decine di migliaia, patch e incidenti centinaia;
// sulla stessa scala questi ultimi restavano schiacciati sullo zero. A sinistra le vulnerabilità, a destra il resto.
const SERIE: Array<{ chiave: keyof GiornoStorico; nome: string; colore: string; spessore: number; tratto?: string; asse: "sx" | "dx" }> = [
  { chiave: "vuln_alte", nome: "Vulnerabilità alte (scala a sinistra)", colore: "#0D2537", spessore: 3, asse: "sx" },
  { chiave: "vuln", nome: "Vulnerabilità, tutte (scala a sinistra)", colore: "#00A7E7", spessore: 2, asse: "sx" },
  { chiave: "patch_mancanti", nome: "Patch mancanti (scala a destra)", colore: "#4A6070", spessore: 2, tratto: "6 4", asse: "dx" },
  { chiave: "incidenti_aperti", nome: "Incidenti aperti nel giorno (scala a destra)", colore: "#C9A800", spessore: 2, tratto: "2 3", asse: "dx" },
];

function Andamento() {
  const [periodo, setPeriodo] = useState<Periodo>("30");
  const [scelto, setScelto] = useState<string | null>(null);
  const { dati, errore } = useDatiEset<{ giorni: GiornoStorico[] }>(`vista=andamento&giorni=${periodo}`);
  const giorni = dati?.giorni ?? [];
  return (
    <Pannello numero={8} titolo="Andamento nel tempo" sottotitolo="Una fotografia al giorno, tenuta in IPAM. Un giorno senza lettura riuscita resta vuoto, non vale zero."
      azioni={<Scelte voci={[["30", "30 giorni"], ["90", "90 giorni"], ["365", "1 anno"], ["0", "Dall'inizio"]]} valore={periodo} onCambia={(p) => { setPeriodo(p); setScelto(null); }} />}>
      {errore ? <p className="text-[13px] text-muted-foreground">{errore}</p> : giorni.length < 2 ? (
        // Con un giorno solo le righe non hanno niente da unire: il grafico era vuoto (Riccardo, 02/12/2026).
        <Vuoto titolo={giorni.length === 0 ? "Nessun giorno registrato ancora" : `Lo storico è partito il ${quando(giorni[0].giorno, false)}`}
          testo={giorni.length === 0 ? "Lo storico parte dalla prima lettura riuscita dei dati ESET." : "Il grafico si disegna dal secondo giorno registrato. I numeri di oggi sono nei riquadri qui sopra."} />
      ) : (
        <>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={giorni} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
                onClick={(e) => { const g = (e as { activeLabel?: string | number } | null)?.activeLabel; if (g != null) setScelto(String(g)); }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="giorno" tickFormatter={(g: string) => quando(g, false).slice(0, 5)} stroke="var(--muted-foreground)" fontSize={12} minTickGap={24} />
                <YAxis yAxisId="sx" stroke="var(--muted-foreground)" fontSize={12} allowDecimals={false} width={52} />
                <YAxis yAxisId="dx" orientation="right" stroke="var(--muted-foreground)" fontSize={12} allowDecimals={false} width={44} />
                <Tooltip labelFormatter={(g) => quando(String(g), false)} />
                {SERIE.map((s) => (
                  <Line key={s.chiave} yAxisId={s.asse} type="monotone" dataKey={s.chiave} name={s.nome} stroke={s.colore} strokeWidth={s.spessore}
                    strokeDasharray={s.tratto} dot={giorni.length < 3} isAnimationActive={false} connectNulls={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
            {SERIE.map((s) => (
              <span key={s.chiave} className="flex items-center gap-1.5">
                <svg width="28" height="8" aria-hidden><line x1="0" y1="4" x2="28" y2="4" stroke={s.colore} strokeWidth={s.spessore} strokeDasharray={s.tratto} /></svg>
                {s.nome}
              </span>
            ))}
            <span className="ml-auto">clic su un giorno: com&apos;era, cosa è entrato e cosa è uscito</span>
          </div>
          {scelto && <Giorno giorno={scelto} onChiudi={() => setScelto(null)} />}
        </>
      )}
    </Pannello>
  );
}

function Giorno({ giorno, onChiudi }: { giorno: string; onChiudi: () => void }) {
  const { dati, errore } = useDatiEset<DettaglioGiorno>(`vista=giorno&g=${giorno}`);
  const elenco = (titolo: string, righe: DettaglioGiorno["entrate"]) => (
    <div className="min-w-0">
      <p className="mb-1 text-[13px] font-semibold">{titolo} · {righe.length}</p>
      {righe.length === 0 ? <p className="text-[13px] text-muted-foreground">nessuna</p> : (
        <ul className="max-h-48 space-y-0.5 overflow-auto text-[13px]">
          {righe.map((r, k) => <li key={k}><span className="font-mono">{r.cve}</span> · {r.oggetto} {r.versione} · <span className="text-muted-foreground">{r.macchina}</span></li>)}
        </ul>
      )}
    </div>
  );
  return (
    <div className="mt-3 rounded-lg border bg-muted/30 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold">{quando(giorno, false)}</p>
        <button type="button" onClick={onChiudi} className="text-[13px] text-cian-testo hover:underline">Chiudi</button>
      </div>
      {!dati ? <p className="text-[13px] text-muted-foreground">{errore ?? "Lettura in corso…"}</p> : (
        <>
          {dati.numeri && (
            <p className="mb-2 text-[13px]">
              {num(dati.numeri.macchine)} macchine · {num(dati.numeri.vuln)} vulnerabilità ({num(dati.numeri.vuln_alte)} alte) · {num(dati.numeri.patch_mancanti)} patch mancanti ·{" "}
              {num(dati.numeri.incidenti_aperti)} incidenti aperti · {num(dati.numeri.rilevamenti)} rilevamenti, di cui {num(dati.numeri.siti_bloccati)} siti bloccati
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {elenco("Vulnerabilità entrate", dati.entrate)}
            {elenco("Vulnerabilità chiuse", dati.uscite)}
          </div>
        </>
      )}
    </div>
  );
}
