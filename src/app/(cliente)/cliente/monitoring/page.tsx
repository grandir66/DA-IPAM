import { Wrench } from "lucide-react";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { GrigliaCasa, type ContenutoRiquadro } from "@/components/cliente/griglia-casa";
import { GestioneVisibilita } from "@/components/cliente/monitoring/gestione-visibilita";
import { Apparati } from "@/components/cliente/monitoring/apparati";
import { AzioniProblema } from "@/components/cliente/monitoring/azioni-problema";
import { ApparatiPerStato, GraficoDisponibilita, GraficoIncidenti, numeriDelMese, SpazioPiuPieno } from "@/components/cliente/monitoring/kpi";
import { ICONA_STATO as ICONA, Stato, TONO_STATO as TONO } from "@/components/cliente/monitoring/stato";
import { leggiDisposizione, disposizionePredefinita, type VoceDisposizione } from "@/lib/cliente/casa";
import { CHIAVE_MONITORING, RIQUADRI_MONITORING } from "@/lib/cliente/monitoring-riquadri";
import { nelCliente } from "@/lib/cliente/contesto";
import { PaginaModulo } from "@/components/cliente/pagina-modulo";
import { Pannello, Vuoto } from "@/components/shared/console";
import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import { contestoCliente } from "@/lib/cliente/contesto";
import { testoMisura, type FamigliaMostrata, type Monitoring, type OggettoMostrato, type StatoOggetto } from "@/lib/cliente/monitoring";
import { leggiMonitoring, schedaMonitoring, TITOLO_MONITORING } from "@/lib/cliente/schede/monitoring";
import { daQuanto } from "@/lib/cliente/testi";
import { FUSO_UTENTI } from "@/lib/db-date";

export const dynamic = "force-dynamic";

function oraItaliana(iso: string | null): string {
  if (!iso) return "ora non nota";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "ora non nota";
  return d.toLocaleString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

function eta(s: number): string {
  if (s < 90) return "adesso";
  const minuti = Math.round(s / 60);
  return minuti < 60 ? `${minuti} minuti fa` : `${Math.round(minuti / 60)} ore fa`;
}

/** La fascia in cima: la frase di stato e, accanto, i numeri del mese (01/12/2026: una riga sola al posto di due). */
function Fascia({ m }: { m: Monitoring }) {
  const Icona = ICONA[m.stato];
  return (
    <section className="flex h-full items-stretch overflow-x-auto rounded-xl border bg-card">
      <div className="flex min-w-[18rem] flex-[1.6] items-center gap-3 px-4 py-2">
        <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg border ${STILE_STATO[TONO[m.stato]].classi}`}>
          <Icona className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold leading-tight">{m.frase}</p>
          {m.sottofrase && <p className="truncate text-[13px] text-muted-foreground">{m.sottofrase}</p>}
        </div>
      </div>
      {numeriDelMese(m).map((n) => (
        <div key={n.titolo} className="flex min-w-[11rem] flex-1 flex-col justify-center border-l px-4 py-1">
          <p className="truncate text-[13px] text-muted-foreground">{n.titolo}</p>
          <p className="truncate text-2xl font-bold leading-tight">{n.valore}</p>
          <p className="truncate text-[13px] text-muted-foreground">{n.sotto}</p>
        </div>
      ))}
    </section>
  );
}

function contoFamiglia(f: FamigliaMostrata): { stato: StatoOggetto; testo: string } {
  const tutti = f.oggetti.length;
  if (f.conta.fermo > 0) return { stato: "fermo", testo: `${f.conta.fermo} ${f.conta.fermo === 1 ? "fermo" : "fermi"} di ${tutti}` };
  if (f.conta.attenzione > 0) return { stato: "attenzione", testo: `${f.conta.attenzione} attenzione di ${tutti}` };
  // «Non so» qui non si scrive (Riccardo, 01/12/2026: «di 36 non so, su 80» porta a domande): si contano quelli
  // che funzionano. Chi gestisce li trova in DatIA Mon › Apparati, filtro «Non so».
  if (f.conta.funziona > 0) return { stato: "funziona", testo: f.conta.non_so > 0 ? `${f.conta.funziona} ${f.conta.funziona === 1 ? "funziona" : "funzionano"}` : `${tutti} di ${tutti}` };
  return { stato: "non_so", testo: "senza dati recenti" };
}

/** Per le famiglie senza numeri propri («Altro»): i nomi dei primi apparati, dal peggiore, col loro segno. */
function primiApparati(f: FamigliaMostrata): Array<{ riga: string; nome: string; segno: string }> {
  const peso: Record<StatoOggetto, number> = { fermo: 0, attenzione: 1, funziona: 2, non_so: 3 };
  return [...f.oggetti].sort((x, y) => peso[x.stato] - peso[y.stato]).slice(0, 2).map((o) => ({ riga: o.riga, nome: o.nome, segno: STILE_STATO[TONO[o.stato]].segno }));
}

const MINUTI_GIORNO = 1440;

/** Un riquadro stretto per famiglia: stato, due numeri e i suoi 30 giorni (un segmento per giorno). Un clic apre la famiglia in «Apparati». */
function RiquadroFamiglia({ f, giorni }: { f: FamigliaMostrata; giorni: string[] }) {
  const conto = contoFamiglia(f);
  return (
    <a href={`#famiglia-${f.codice}`} title={`Apri ${f.etichetta} in «Apparati»`} className="flex min-w-0 flex-col gap-1 overflow-hidden rounded-xl border bg-card px-3 py-1.5 hover:border-[var(--vc-cian)]">
      <p className="truncate text-sm font-bold leading-tight">{f.etichetta}</p>
      <div className="min-w-0"><Stato stato={conto.stato} testo={conto.testo} /></div>
      <dl className="text-[13px] leading-snug">
        {f.sintesi.slice(0, 2).map((r) => (
          <div key={r.etichetta} className="flex justify-between gap-2">
            <dt className="max-w-[60%] shrink-0 truncate text-muted-foreground" title={r.etichetta}>{r.etichetta}</dt>
            <dd className="truncate font-mono" title={r.valore}>{r.valore}</dd>
          </div>
        ))}
        {f.sintesi.length === 0 && primiApparati(f).map((o) => (
          <div key={o.riga} className="flex gap-1.5">
            <dt className="shrink-0 text-muted-foreground" aria-hidden>{o.segno}</dt>
            <dd className="truncate" title={o.nome}>{o.nome}</dd>
          </div>
        ))}
        {f.sintesi.length === 0 && f.oggetti.length > 2 && <div className="text-muted-foreground">e altri {f.oggetti.length - 2}</div>}
      </dl>
      {f.fermoPerGiorno && (
        <div className="mt-auto flex items-center gap-2" title="Ultimi 30 giorni: un segmento per giorno, scuro quando c'è stato un fermo">
          <div className="flex h-2 flex-1 gap-px">
            {f.fermoPerGiorno.map((minuti, i) => (
              // Luminanza: chiaro = nessun fermo, scuro pieno = fermo. Sotto 5 minuti resta chiaro.
              <span
                key={giorni[i] ?? i}
                title={`${giorni[i] ?? ""}: ${minuti === 0 ? "nessun fermo" : `${Math.min(minuti, MINUTI_GIORNO)} minuti di fermo`}`}
                className={`flex-1 rounded-[1px] ${minuti >= 5 ? "bg-[var(--vc-acceso)]" : "bg-[var(--vc-barra-fondo)]"}`}
              />
            ))}
          </div>
          <span className="shrink-0 font-mono text-[13px] text-muted-foreground">{f.disponibilita30 === null ? "–" : `${String(f.disponibilita30).replace(".", ",")}%`}</span>
        </div>
      )}
    </a>
  );
}

/** Le colonne della scheda: le misure che almeno un oggetto della famiglia ha, nell'ordine del centro. */
function colonne(f: FamigliaMostrata): Array<{ codice: string; etichetta: string }> {
  const viste = new Map<string, string>();
  for (const o of f.oggetti) for (const m of o.misure) if (!viste.has(m.codice)) viste.set(m.codice, m.etichetta);
  return [...viste].map(([codice, etichetta]) => ({ codice, etichetta }));
}

function RigaOggetto({ o, col }: { o: OggettoMostrato; col: Array<{ codice: string }> }) {
  return (
    <tr className="border-t align-top">
      <td className="py-1.5 pr-3"><Stato stato={o.stato} /></td>
      <td className="py-1.5 pr-3">
        <span className="font-medium">{o.nome}</span>
        {o.motivo && <span className="block text-[13px] text-muted-foreground">{o.motivo}</span>}
      </td>
      {col.map((c) => {
        const m = o.misure.find((x) => x.codice === c.codice);
        return (
          <td key={c.codice} className="py-1.5 pr-3 font-mono text-[13px]">
            {m ? (
              <span className={m.vecchio || o.stato === "non_so" ? "text-muted-foreground" : undefined}>
                {m.vecchio || o.stato === "non_so" ? "era " : ""}{testoMisura(m)}
              </span>
            ) : (
              <span className="text-muted-foreground">–</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

function SchedaFamiglia({ f }: { f: FamigliaMostrata }) {
  const col = colonne(f);
  return (
    <div id={`famiglia-${f.codice}`} className="scroll-mt-4">
      <Pannello titolo={f.etichetta} conteggio={f.oggetti.length}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[13px] text-muted-foreground">
                <th className="w-32 pb-1 pr-3 font-normal">Stato</th>
                <th className="pb-1 pr-3 font-normal">Apparato</th>
                {col.map((c) => <th key={c.codice} className="pb-1 pr-3 font-normal">{c.etichetta}</th>)}
              </tr>
            </thead>
            <tbody>
              {f.oggetti.map((o) => <RigaOggetto key={o.riga} o={o} col={col} />)}
            </tbody>
          </table>
        </div>
      </Pannello>
    </div>
  );
}

function Famiglie({ m }: { m: Monitoring }) {
  if (m.famiglie.length === 0) return null;
  return (
    // Due righe di riquadri larghi (Riccardo, 01/12/2026: su una riga sola «non si legge nulla»); fino a 7 famiglie, una.
    <div className="grid h-full auto-rows-fr gap-2 overflow-auto" style={{ gridTemplateColumns: `repeat(${m.famiglie.length > 7 ? Math.ceil(m.famiglie.length / 2) : m.famiglie.length}, minmax(9rem, 1fr))` }}>
      {m.famiglie.map((f) => <RiquadroFamiglia key={f.codice} f={f} giorni={m.giorni} />)}
    </div>
  );
}

/** Riga su due righe: il riquadro è largo un terzo (01/12/2026), il dettaglio va sotto. */
function Problemi({ m, ora, amministratore }: { m: Monitoring; ora: Date; amministratore: boolean }) {
  if (m.problemi.length === 0) return <p className="text-sm">Nessun problema aperto.</p>;
  return (
    <div>
      {m.problemi.map((p) => (
        <div key={p.eventid} className="flex items-start gap-2 border-b py-1.5 text-sm last:border-b-0">
          <span className="w-[4.75rem] shrink-0"><Stato stato={p.grave ? "fermo" : "attenzione"} testo={p.grave ? "Grave" : "Medio"} /></span>
          <span className="min-w-0 flex-1">
            <span className="font-medium">{p.nomeOggetto}</span>: {p.frase}
            {p.quante > 1 && <span className="text-muted-foreground"> · {p.quante} volte</span>}
            <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
              {p.famiglia}
              {p.dal && <span>· {daQuanto(new Date(p.dal), ora)}</span>}
              {p.presoInCarico ? (
                <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 text-[13px] ${STILE_STATO.da_verificare.classi}`}>
                  <Wrench className="size-3.5" aria-hidden />
                  Domarc ci sta lavorando
                </span>
              ) : (
                <span>· non ancora preso in carico</span>
              )}
            </span>
            {amministratore && <AzioniProblema eventids={p.eventids} presoInCarico={p.presoInCarico} />}
          </span>
        </div>
      ))}
    </div>
  );
}

export default async function PaginaMonitoring({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const componi = (await searchParams).componi === "1";
  const c = await contestoCliente();
  if (!(await schedaMonitoring.attiva(c))) redirect("/cliente");
  let esito: Awaited<ReturnType<typeof leggiMonitoring>>;
  try {
    esito = await leggiMonitoring(c);
  } catch (e) {
    console.error("[cliente] monitoring:", e instanceof Error ? e.message : String(e));
    esito = { ok: false, messaggio: "Dato non disponibile", ultimaLetturaOk: null };
  }
  if (!esito.ok) {
    return (
      <PaginaModulo titolo={TITOLO_MONITORING}>
        <Vuoto
          titolo={esito.messaggio}
          testo={esito.ultimaLetturaOk ? `Ultima lettura riuscita: ${oraItaliana(esito.ultimaLetturaOk)}. La pagina riprova da sola.` : "La pagina riprova da sola."}
        />
      </PaginaModulo>
    );
  }
  const m = esito.dati;
  const tutti = m.famiglie.reduce((s, f) => s + f.oggetti.length, 0);
  let disposizione: VoceDisposizione[] = disposizionePredefinita(RIQUADRI_MONITORING);
  try {
    disposizione = nelCliente(c, (db) => leggiDisposizione(db, CHIAVE_MONITORING, RIQUADRI_MONITORING));
  } catch (e) {
    console.error("[cliente] disposizione di monitoring:", e instanceof Error ? e.message : String(e));
  }
  const inModifica = c.amministratore && componi;
  // Cosa disegna ogni riquadro della libreria (`monitoring-riquadri.ts`); null = oggi non c'è niente da dire.
  const contenuti: ContenutoRiquadro[] = [
    { id: "fascia", titolo: "Stato e numeri del mese", azioni: null, nudo: true, contenuto: <Fascia m={m} /> },
    { id: "famiglie", titolo: "Famiglie", azioni: null, nudo: true, contenuto: m.famiglie.length ? <Famiglie m={m} /> : null },
    { id: "apparati", titolo: `Apparati · ${tutti}`, azioni: null, contenuto: tutti ? <Apparati famiglie={m.famiglie} /> : null },
    { id: "problemi", titolo: `Problemi aperti · ${m.problemi.length}`, azioni: null, contenuto: <Problemi m={m} ora={c.ora} amministratore={c.amministratore} /> },
    { id: "grafico-disponibilita", titolo: "Disponibilità per giorno", azioni: null, contenuto: m.serie ? <GraficoDisponibilita serie={m.serie} /> : null },
    { id: "grafico-incidenti", titolo: "Incidenti per settimana", azioni: null, contenuto: m.serie ? <GraficoIncidenti serie={m.serie} /> : null },
    { id: "stati", titolo: "Apparati per stato", azioni: null, contenuto: tutti ? <ApparatiPerStato m={m} /> : null },
    { id: "spazio", titolo: "Spazio più pieno", azioni: null, contenuto: m.spazio.length ? <SpazioPiuPieno m={m} /> : null },
  ];
  const uscita = "/cliente/monitoring";
  return (
    <PaginaModulo
      titolo={TITOLO_MONITORING}
      contesto={`${tutti} apparati sotto controllo · ultima lettura ${oraItaliana(m.lettoAlle)}, ${eta(m.etaS)}`}
      azioni={
        // Riccardo, 07/12/2026: IPAM tiene il suo Cruscotto e porta alla dashboard Grafana del cliente con un link.
        m.grafana ? (
          <a href={m.grafana} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-cian-testo hover:underline">
            Apri in Grafana ↗
          </a>
        ) : null
      }
    >
      <GrigliaCasa
        key={inModifica ? "modifica" : "vista"}
        iniziale={disposizione}
        riquadri={contenuti}
        libreria={RIQUADRI_MONITORING}
        modifica={inModifica}
        endpoint="/api/vista-cliente/monitoring"
        uscita={uscita}
      />
      {inModifica && <GestioneVisibilita famiglie={m.gestione} />}
      {c.amministratore && !componi && (
        <p className="nascosto-stampa text-[13px]">
          <Link href={`${uscita}?componi=1`} className="font-medium text-cian-testo hover:underline">
            Componi questa pagina
          </Link>
          <span className="ml-2 text-muted-foreground">Sposta, ridimensiona, nascondi i riquadri e scegli famiglie e apparati che vede il cliente. Lo vedi solo tu.</span>
        </p>
      )}
      {/* A schermo l'elenco è il riquadro «Apparati»; in stampa restano le tabelle per famiglia, intere. */}
      {!inModifica && <div className="solo-stampa space-y-4">{m.famiglie.map((f) => <SchedaFamiglia key={f.codice} f={f} />)}</div>}
    </PaginaModulo>
  );
}
