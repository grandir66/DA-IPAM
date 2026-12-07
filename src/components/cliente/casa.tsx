import { Suspense } from "react";
import Link from "@/components/link";
import { LegendaGravita, Pannello } from "@/components/shared/console";
import { ElencoAttenzione } from "@/components/cliente/elenco-attenzione";
import { AccessiDaDove, AccessiPerUtente, AndamentoAccessi, AnelloRischio } from "@/components/cliente/grafici-casa";
import { BarreSubnet, LegendaSubnet } from "@/components/dashboard/barre-subnet";
import { ModuliCompatti } from "@/components/dashboard/moduli-compatti";
import { BarreRilieviPerRete, FilaIndicatori, RigaSicurezza, type Dove } from "@/components/dashboard/widget";
import { StatusChangeFeed } from "@/components/shared/status-change-feed";
import { StatusOverTimeChart } from "@/components/shared/status-over-time-chart";
import { datiDashboard, moduliDashboard, type DatiDashboard } from "@/lib/dashboard/dati";
import { ApparatiNuovi, Certificati, Disponibilita, ImportantiSpenti, SistemiOperativi } from "@/components/cliente/riquadri-altri";
import { RiquadroPiccolo } from "@/components/cliente/riquadro-piccolo";
import { RiquadroPorte } from "@/components/cliente/riquadro-porte";
import { RiquadroTopologia } from "@/components/cliente/riquadro-topologia";
import { apparatiConPorte, type ApparatoConPorte } from "@/lib/cliente/schede/apparati";
import { GrigliaCasa, type ContenutoRiquadro } from "@/components/cliente/griglia-casa";
import { RIGA_PX, RIQUADRI_CASA, leggiDisposizione, disposizionePredefinita, libreriaPer, riquadriSpenti, type VoceDisposizione } from "@/lib/cliente/casa";
import { daAttivareDaiRiquadri, hrefDaAttivare } from "@/lib/modules/da-attivare";
import { RiquadroNumeri } from "@/components/cliente/riquadro-numeri";
import { moduliAccesi, type NumeriModulo } from "@/lib/dashboard/moduli";
import { graficiCasaInMemoria, numeriModuliInMemoria } from "@/lib/cliente/casa-memoria";
import { nelCliente, type ContestoCliente } from "@/lib/cliente/contesto";
import { ordinaAttenzione, schedeAttive, type RiquadroCliente, type VoceAttenzione } from "@/lib/cliente/registro";

function Apri({ href, testo }: { href: string; testo: string }) {
  return (
    <Link href={href} className="nascosto-stampa text-[13px] font-medium text-cian-testo hover:underline">
      {testo} →
    </Link>
  );
}

/** Dove porta «Apri →» di ogni riquadro: nella Dashboard alle pagine di gestione, in /cliente alle sue pagine. */
const APRI: Record<string, Record<Dove, { href: string; testo: string }>> = {
  indirizzi: { dashboard: { href: "/networks", testo: "Reti" }, cliente: { href: "/cliente/reti", testo: "Reti" } },
  transizioni: { dashboard: { href: "/discovery", testo: "Apparati" }, cliente: { href: "/cliente/apparati", testo: "Apparati" } },
  dominio: { dashboard: { href: "/sicurezza-dominio?tab=health", testo: "Dominio e accessi" }, cliente: { href: "/cliente/dominio", testo: "Dominio e accessi" } },
  log: { dashboard: { href: "/security-alerts", testo: "Alert" }, cliente: { href: "/cliente/log-sicurezza", testo: "Log di sicurezza" } },
  reti: { dashboard: { href: "/networks", testo: "Vedi tutte" }, cliente: { href: "/cliente/reti", testo: "Vedi tutte" } },
  apparati: { dashboard: { href: "/discovery", testo: "Apparati" }, cliente: { href: "/cliente/apparati", testo: "Apparati" } },
  monitorati: { dashboard: { href: "/monitoring/known-hosts", testo: "Monitorati" }, cliente: { href: "/cliente/apparati", testo: "Apparati" } },
  sistemi: { dashboard: { href: "/vulnerabilities", testo: "Findings" }, cliente: { href: "/cliente/da-sistemare", testo: "Da sistemare" } },
  certificati: { dashboard: { href: "/networks", testo: "Reti" }, cliente: { href: "/cliente/reti", testo: "Reti" } },
};

/**
 * I riquadri dei moduli (02/12/2026): «Apri →» alla pagina del modulo. L'utente «Cliente» non ha quelle pagine:
 * vede i numeri senza collegamento, tranne il cruscotto di DatIA Mon che sta in /cliente.
 */
const MODULI: ReadonlyArray<{ id: string; titolo: string; href: string; inCliente?: string }> = [
  { id: "mod-eset", titolo: "Endpoint Security", href: "/eset" },
  { id: "mod-esva", titolo: "Mail Security", href: "/esva" },
  { id: "mod-aggiornamenti", titolo: "Aggiornamenti", href: "/patch-management" },
  { id: "mod-va", titolo: "VA", href: "/vulnerabilities/scansioni/rapporto" },
  { id: "mod-dhcp", titolo: "DHCP", href: "/dhcp" },
  // Riccardo, 02/12/2026: il cruscotto è la pagina dedicata di DatIA Mon; qui solo la sintesi delle anomalie.
  { id: "mod-datiamon", titolo: "DatIA Mon", href: "/cliente/monitoring", inCliente: "/cliente/monitoring" },
  { id: "mod-honeypot", titolo: "Honeypot", href: "/protezione/esche" },
];

/** I riquadri piccoli in testa: nella Dashboard aprono la pagina di gestione del modulo (02/12/2026). */
const PICCOLO_IN_DASHBOARD: Record<string, string> = {
  reti: "/networks",
  apparati: "/discovery",
  dominio: "/sicurezza-dominio?tab=health",
  "da-sistemare": "/vulnerabilities",
  "log-sicurezza": "/security-alerts",
  monitoring: "/cliente/monitoring",
};

const apri = (chiave: string, dove: Dove) => {
  const a = APRI[chiave]?.[dove];
  return a ? <Apri href={a.href} testo={a.testo} /> : null;
};

/**
 * La casa a riquadri: dal 02/12/2026 è la Dashboard di tutti (`/`, `dove="dashboard"`) e resta la pagina
 * dell'utente «Cliente» (`/cliente`, `dove="cliente"`). Stessi riquadri, stessa disposizione salvata; cambia
 * solo dove portano i collegamenti. A destra «Cosa richiede attenzione» (Riccardo, 11/11/2026).
 */
/**
 * Le schede che si calcolano dopo il resto della pagina: «da sistemare» rilegge tutti i rilievi (3 s sull'hub 533),
 * «monitoring» chiede lo stato al centro di DatIA Mon (fino a 3,5 s sulle aperture di Riccardo del 05/12/2026).
 */
const SCHEDE_TARDIVE = new Set(["da-sistemare", "monitoring"]);

/**
 * Calcola `f` a pagina già partita: il `setTimeout` lascia mandare prima il resto (le letture di better-sqlite3
 * fermano il processo, quindi senza questo passo la pagina aspetterebbe comunque). Un errore si scrive nel
 * registro e la scheda risponde `riserva` (il riquadro sparisce, come prima di questa modifica).
 */
function dopo<T>(f: () => T | Promise<T>, cosa: string, riserva: T): Promise<T> {
  return new Promise<void>((r) => setTimeout(r, 0))
    .then(f)
    .catch((e) => {
      console.error("[casa]", cosa, e instanceof Error ? e.message : String(e));
      return riserva;
    });
}

async function RiquadroTardivo({ id, titolo, tardivo, href }: { id: string; titolo: string; tardivo: Promise<RiquadroCliente | null>; href?: string }) {
  const riquadro = await tardivo;
  return riquadro ? <RiquadroPiccolo id={id} titolo={titolo} riquadro={riquadro} href={href} /> : null;
}

function RiquadroInArrivo({ titolo }: { titolo: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card px-3 py-2.5 text-sm text-muted-foreground" aria-busy="true">
      <b className="block text-foreground">{titolo}</b>
      Sto contando…
    </div>
  );
}

function PannelloAttenzione({ voci, inArrivo = false }: { voci: VoceAttenzione[]; inArrivo?: boolean }) {
  const etichetta = voci.length === 1 ? "1 voce" : `${voci.length} voci`;
  return (
    <Pannello titolo="Cosa richiede attenzione" conteggio={inArrivo ? `${etichetta}, altre in arrivo` : etichetta}>
      <div className="scorre-attenzione xl:max-h-[calc(100vh-11rem)] xl:overflow-y-auto xl:pr-1">
        <ElencoAttenzione voci={voci} />
      </div>
    </Pannello>
  );
}

async function AttenzioneTardiva({ voci, tardive }: { voci: VoceAttenzione[]; tardive: Array<Promise<VoceAttenzione[]>> }) {
  const altre = (await Promise.all(tardive)).flat();
  return <PannelloAttenzione voci={ordinaAttenzione([...voci, ...altre])} />;
}

export async function Casa({ c, dove, componi }: { c: ContestoCliente; dove: Dove; componi: boolean }) {
  // Tempi per pezzo (05/12/2026: la Dashboard dell'hub 533 teneva fermo il server 6-8 s). Nel journal una riga
  // «[casa] lenta» quando si superano 500 ms, coi pezzi oltre i 50 ms: dice quale riquadro correggere.
  const tempi: Array<[string, number]> = [];
  let t0 = performance.now();
  const segna = (pezzo: string) => {
    const ora = performance.now();
    tempi.push([pezzo, Math.round(ora - t0)]);
    t0 = ora;
  };
  const schede = await schedeAttive(c);
  segna("schede attive");
  const voci: VoceAttenzione[] = [];
  const riquadri: Array<{ id: string; titolo: string; riquadro?: RiquadroCliente; tardivo?: Promise<RiquadroCliente | null> }> = [];
  const vociTardive: Array<Promise<VoceAttenzione[]>> = [];
  for (const scheda of schede) {
    if (SCHEDE_TARDIVE.has(scheda.id)) {
      // Riccardo, 05/12/2026: «se è lento da sistemare, dovresti visualizzarlo quando arriva». Il resto si
      // manda subito; questa scheda si calcola dopo e compare quando è pronta.
      riquadri.push({ id: scheda.id, titolo: scheda.titolo, tardivo: dopo(() => scheda.riquadro(c), `riquadro ${scheda.id}`, null) });
      vociTardive.push(dopo(() => scheda.attenzione(c), `attenzione ${scheda.id}`, []));
      continue;
    }
    try {
      voci.push(...(await scheda.attenzione(c)));
    } catch (e) {
      console.error("[casa] attenzione", scheda.id, e instanceof Error ? e.message : String(e));
    }
    try {
      riquadri.push({ id: scheda.id, titolo: scheda.titolo, riquadro: await scheda.riquadro(c) });
    } catch (e) {
      console.error("[casa] riquadro", scheda.id, e instanceof Error ? e.message : String(e));
    }
    segna(`scheda ${scheda.id}`);
  }
  const ordinate = ordinaAttenzione(voci);
  const g = await graficiCasaInMemoria(c, new Set(schede.map((s) => s.id)));
  segna("grafici");
  // Quali riquadri, in che ordine e in che misura lo dice la disposizione del cliente (src/lib/cliente/casa.ts).
  let disposizione: VoceDisposizione[] = disposizionePredefinita();
  try {
    disposizione = nelCliente(c, (db) => leggiDisposizione(db));
  } catch (e) {
    console.error("[casa] disposizione:", e instanceof Error ? e.message : String(e));
  }
  // «Porte di rete»: solo con il modulo Apparati attivo e almeno un apparato con le porte lette.
  const conApparati = schede.some((s) => s.id === "apparati");
  let conPorte: ApparatoConPorte[] = [];
  if (conApparati) {
    try {
      conPorte = nelCliente(c, (db) => apparatiConPorte(db));
    } catch (e) {
      console.error("[casa] porte di rete:", e instanceof Error ? e.message : String(e));
    }
  }
  segna("disposizione e porte");
  // I widget di sempre: stessi dati, stessi componenti. Un guasto qui non fa cadere la casa.
  let dash: DatiDashboard | null = null;
  let moduli: Awaited<ReturnType<typeof moduliDashboard>> | null = null;
  try {
    dash = await datiDashboard(c.tenantCode, c.moduli);
    segna("dati dashboard");
    if (c.amministratore) moduli = await moduliDashboard(c.tenantCode, "admin");
    segna("moduli");
  } catch (e) {
    console.error("[casa] widget:", e instanceof Error ? e.message : String(e));
  }
  // I moduli accesi decidono quali riquadri dei moduli esistono; i numeri dalle loro panoramiche (lib/dashboard/moduli.ts).
  const accesi = moduliAccesi(c);
  let numeri: Record<string, NumeriModulo | null> = {};
  try {
    numeri = await numeriModuliInMemoria(c, accesi, dash?.sicurezza.cve ?? null);
  } catch (e) {
    console.error("[casa] riquadri dei moduli:", e instanceof Error ? e.message : String(e));
  }
  segna("numeri dei moduli");
  const totale = tempi.reduce((somma, [, ms]) => somma + ms, 0);
  if (totale > 500) {
    const pesanti = tempi.filter(([, ms]) => ms > 50).map(([pezzo, ms]) => `${pezzo} ${ms}`).join(", ");
    console.warn(`[casa] lenta: ${totale} ms (${dove}) — ${pesanti}`);
  }
  // Riccardo, 12/11/2026: alcuni riquadri sono solo per amministratori. Agli altri non si mostrano né si offrono.
  const libreria = libreriaPer(c.amministratore);
  const ammessi = new Set(libreria.map((r) => r.id));
  disposizione = disposizione.filter((v) => ammessi.has(v.id));
  // Il grafico vuole l'altezza in pixel: quella della sua casella, tolti titolo, tasti e legenda.
  const righeGrafico = disposizione.find((v) => v.id === "indirizzi")?.a ?? 5;
  const altezzaGrafico = Math.max(140, righeGrafico * RIGA_PX + (righeGrafico - 1) * 16 - 170);
  const apriAccessi = apri(g.accessi?.dettaglio ? "dominio" : "log", dove);
  const inDashboard = dove === "dashboard";
  const contenuti: ContenutoRiquadro[] = [
    { id: "indicatori", titolo: "Numeri della rete", azioni: null, nudo: true, contenuto: dash ? <div className="flex h-full flex-wrap items-stretch gap-2"><FilaIndicatori dati={dash} dove={dove} /></div> : null },
    { id: "sicurezza", titolo: "Sicurezza", azioni: null, nudo: true, contenuto: dash ? <div className="h-full [&>div]:h-full"><RigaSicurezza k={dash.sicurezza} accessi={dash.accessi} daSistemare={dash.daSistemare} dove={dove} accessiDominio={g.accessi?.dettaglio ? g.accessi.falliti : undefined} /></div> : null },
    { id: "indirizzi", titolo: "Stato host nel tempo", azioni: apri("indirizzi", dove), contenuto: <StatusOverTimeChart altezza={altezzaGrafico} /> },
    { id: "transizioni", titolo: "Transizioni recenti", azioni: apri("transizioni", dove), contenuto: <StatusChangeFeed hrefHost={inDashboard ? undefined : "/cliente/apparati"} /> },
    { id: "moduli", titolo: "Moduli", azioni: <Apri href="/settings/moduli" testo="Moduli" />, contenuto: moduli ? <ModuliCompatti riquadri={moduli.riquadri} /> : null },
    { id: "accessi-andamento", titolo: "Accessi falliti · ultime 24 ore", azioni: apriAccessi, contenuto: g.accessi ? <AndamentoAccessi dati={g.accessi} /> : null },
    { id: "accessi-utenti", titolo: "Accessi falliti per utente", azioni: apriAccessi, contenuto: g.accessi?.dettaglio ? <AccessiPerUtente dati={g.accessi} /> : null },
    { id: "accessi-origini", titolo: "Accessi falliti: da dove", azioni: apriAccessi, contenuto: g.accessi?.dettaglio && g.accessi.daDove.length > 0 ? <AccessiDaDove dati={g.accessi} /> : null },
    {
      id: "reti",
      titolo: "Subnet",
      azioni: apri("reti", dove),
      contenuto: dash && dash.networks.length > 0
        ? <div className="-m-3">{inDashboard ? <BarreSubnet reti={dash.networks} /> : <BarreSubnet reti={dash.networks} hrefRete={() => "/cliente/reti"} />}<LegendaSubnet /></div>
        : null,
    },
    { id: "rischio", titolo: "Rischio del dominio", azioni: apri("dominio", dove), contenuto: g.rischio ? <AnelloRischio dati={g.rischio} /> : null },
    { id: "per-rete", titolo: "Cose da sistemare per rete", azioni: <LegendaGravita />, contenuto: dash && dash.rilieviRete.length > 0 ? <div className="space-y-2"><BarreRilieviPerRete reti={dash.rilieviRete} dove={dove} /></div> : null },
    { id: "nuovi", titolo: "Apparati nuovi in rete", azioni: apri("apparati", dove), contenuto: g.nuovi ? <ApparatiNuovi dati={g.nuovi} /> : null },
    { id: "importanti", titolo: "Apparati importanti spenti", azioni: apri("monitorati", dove), contenuto: g.importanti ? <ImportantiSpenti dati={g.importanti} /> : null },
    { id: "disponibilita", titolo: "Disponibilità · ultimi 30 giorni", azioni: apri("monitorati", dove), contenuto: g.disponibilita ? <Disponibilita dati={g.disponibilita} /> : null },
    { id: "sistemi", titolo: "Sistemi operativi", azioni: apri("sistemi", dove), contenuto: g.sistemi ? <SistemiOperativi dati={g.sistemi} /> : null },
    { id: "certificati", titolo: "Certificati", azioni: apri("certificati", dove), contenuto: g.certificati ? <Certificati dati={g.certificati} /> : null },
    ...MODULI.map((m) => {
      const href = inDashboard ? m.href : m.inCliente;
      const dati = numeri[m.id];
      return { id: m.id, titolo: m.titolo, azioni: href ? <Apri href={href} testo="Apri" /> : null, contenuto: dati ? <RiquadroNumeri dati={dati} /> : null };
    }),
  ].filter((r) => ammessi.has(r.id));
  const spenti = riquadriSpenti(accesi);
  // Moduli non attivi in fondo, tratteggiati, con «Scopri ▸» (Riccardo, 05/12/2026, tavola 2026-12-05 oggetto 4).
  const daAttivare = daAttivareDaiRiquadri(spenti.filter((id) => ammessi.has(id)).map((id) => RIQUADRI_CASA.find((r) => r.id === id)?.modulo));
  const inModifica = c.amministratore && componi;
  const uscita = inDashboard ? "/" : "/cliente";
  const colonneStriscia = Math.max(1, riquadri.length + (conPorte.length > 0 ? 1 : 0) + (conApparati ? 1 : 0));

  // «Cosa richiede attenzione» sta in una colonna stretta a destra, con la sua barra di scorrimento:
  // in testa a tutta larghezza era la parte più grossa dello schermo (Riccardo, 11/11/2026).
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${colonneStriscia}, minmax(0, 1fr))` }}>
          {riquadri.map((r) =>
            r.riquadro ? (
              <RiquadroPiccolo key={r.id} id={r.id} titolo={r.titolo} riquadro={r.riquadro} href={inDashboard ? PICCOLO_IN_DASHBOARD[r.id] : undefined} />
            ) : r.tardivo ? (
              <Suspense key={r.id} fallback={<RiquadroInArrivo titolo={r.titolo} />}>
                <RiquadroTardivo id={r.id} titolo={r.titolo} tardivo={r.tardivo} href={inDashboard ? PICCOLO_IN_DASHBOARD[r.id] : undefined} />
              </Suspense>
            ) : null,
          )}
          {conPorte.length > 0 && <RiquadroPorte apparati={conPorte} />}
          {conApparati && <RiquadroTopologia apparatiDiRete={conPorte.length} />}
        </div>
        <GrigliaCasa key={inModifica ? "modifica" : "vista"} iniziale={disposizione} riquadri={contenuti} libreria={libreria} spenti={spenti} modifica={inModifica} uscita={uscita} />
        {daAttivare.length > 0 && !inModifica && (
          <div className="nascosto-stampa">
            <div className="mb-2 text-[13px] font-medium text-muted-foreground">Moduli da attivare</div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {daAttivare.map((p) => {
                const corpo = (
                  <>
                    <span className="min-w-0"><b className="block">{p.nome}</b><span className="block truncate text-[13px]">{p.vedresti}</span></span>
                    {inDashboard && <span className="shrink-0 rounded-md border border-muted-foreground bg-card px-2 py-0.5 text-[13px] text-foreground">Scopri ▸</span>}
                  </>
                );
                const classi = "flex items-center justify-between gap-3 rounded-xl border border-dashed border-muted-foreground/60 bg-muted/40 px-3 py-2.5 text-muted-foreground";
                return inDashboard
                  ? <Link key={p.chiave} href={hrefDaAttivare(p.chiave)} className={`${classi} hover:border-foreground`}>{corpo}</Link>
                  : <div key={p.chiave} className={classi}>{corpo}</div>;
              })}
            </div>
          </div>
        )}
      </div>
      <div className="xl:sticky xl:top-4">
        {vociTardive.length === 0 ? (
          <PannelloAttenzione voci={ordinate} />
        ) : (
          <Suspense fallback={<PannelloAttenzione voci={ordinate} inArrivo />}>
            <AttenzioneTardiva voci={voci} tardive={vociTardive} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
