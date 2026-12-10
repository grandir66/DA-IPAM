"use client";

/**
 * «SIEM → <area>» (05/12/2026, tavola oggetto 6): gli eventi dell'area dall'indexer di Wazuh, ognuno col suo host di
 * IPAM (per IP di provenienza, o per l'agente). Schede per le voci dell'area, filtro di livello, ricerca, pagine da 100.
 */
import { Fragment, useState } from "react";
import Link from "@/components/link";
import { IntestazionePagina, Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco, leggiTuttePagine } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DettaglioEvento, EventoSiem } from "@/lib/siem/indexer";
import type { TonoFamiglia } from "@/lib/siem/stormshield";
import type { TunnelSdwan } from "@/lib/siem/paloalto";
import { cn } from "@/lib/utils";
import { Andamento, Cerca, Livello, PERIODI, Pagine, Scelte, StatoLettura, num, quando, useDatiSiem } from "./pezzi";

type EventoConHost = EventoSiem & { host: { hostId: number; nome: string } | null };

interface Dati {
  area: { id: string; nome: string; descrizione: string; voci: Array<{ id: string; nome: string; tessera?: { nota: string; tono: TonoFamiglia; marca: string } }>; nascosti: string | null };
  totale: number;
  eventi: EventoConHost[];
  /** `soglia` null: importanti per significato (Firewall), spiegati da `testo`. */
  importanti: { n: number; soglia: number | null; testo: string | null; eventi: EventoConHost[] };
  messaggi: Array<{ tipo: string; n: number; sorgenti: number; passati: number; bloccati: number; significato: string | null }>;
  tipi: Array<{ id: string; n: number; andamento: number[] }>;
  agenti: Array<{ nome: string; n: number }>;
  regole: Array<{ nome: string; n: number }>;
  livelli: Array<{ id: string; n: number }>;
  tunnel?: TunnelSdwan[];
}

/** Tetto del report: ogni pagina è una lettura dell'indexer di Wazuh, duemila eventi sono venti letture. */
const MAX_EVENTI_REPORT = 2000;

const LIVELLI: Array<["0" | "7" | "10" | "12", string]> = [["0", "Tutti i livelli"], ["7", "7 e oltre"], ["10", "10 e oltre"], ["12", "12 e oltre"]];

function Classifica({ titolo, voci, onScegli }: { titolo: string; voci: Array<{ nome: string; n: number }>; onScegli: (nome: string) => void }) {
  return (
    <Pannello titolo={titolo} corpoClassName="p-2">
      {voci.length === 0 ? <p className="p-1.5 text-[13px] text-muted-foreground">Nessuno nel periodo.</p> : (
        <ul className="space-y-0.5">
          {voci.map((v) => (
            <li key={v.nome}>
              <button type="button" onClick={() => onScegli(v.nome)} className="flex w-full justify-between gap-2 rounded-md px-1.5 py-1 text-left text-[13.5px] hover:bg-muted" title="Cerca solo questo">
                <span className="truncate">{v.nome}</span>
                <span className="shrink-0 font-mono text-[13px] tabular-nums">{num(v.n)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Pannello>
  );
}

/** 07/12, Riccardo: «per ndr contano i rilievi importanti». Gli ultimi eventi dalla soglia dell'area in su. */
function RilieviImportanti({ dati, onTutti }: { dati: Dati["importanti"]; onTutti: () => void }) {
  return (
    <Pannello titolo="Rilievi importanti" conteggio={num(dati.n)} sottotitolo={dati.soglia == null ? `${dati.testo ?? "Per significato"}; i più recenti.` : `Livello ${dati.soglia} e oltre, i più recenti.`}
      azioni={dati.n > 0 ? <button type="button" onClick={onTutti} className="text-[13px] text-cian-testo underline underline-offset-2">Vedi tutti</button> : undefined} corpoClassName="p-2">
      {dati.eventi.length === 0 ? <p className="p-1.5 text-[13px] text-muted-foreground">Nessun rilievo importante nel periodo.</p> : (
        <ul className="space-y-1">
          {dati.eventi.map((e, i) => (
            <li key={`${e.quando}-${i}`} className="rounded-md px-1.5 py-1 hover:bg-muted">
              <div className="flex items-start gap-2">
                <Livello livello={e.livello} />
                <span className="line-clamp-2 text-[13.5px]" title={e.descrizione}>{e.descrizione}</span>
              </div>
              <div className="mt-0.5 flex justify-between gap-2 pl-1 font-mono text-[13px] text-muted-foreground">
                <span className="truncate">{e.host ? <Link href={`/hosts/${e.host.hostId}`} className="text-cian-testo underline underline-offset-2">{e.host.nome}</Link> : (e.ip ?? e.agente ?? "—")}</span>
                <span className="shrink-0">{quando(e.quando)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Pannello>
  );
}

// Tono della famiglia con doppio segnale (Riccardo è daltonico): colore del bordo in alto E forma accanto al nome.
const TONI: Record<TonoFamiglia, { bordo: string; testo: string; forma: string }> = {
  rosso: { bordo: "border-t-[#8E1B20]", testo: "text-[#8E1B20]", forma: "h-2.5 w-2.5 rotate-45 bg-[#8E1B20]" },
  ambra: { bordo: "border-t-[#8A5A00]", testo: "text-[#8A5A00]", forma: "h-0 w-0 border-x-[6px] border-b-[10px] border-x-transparent border-b-[#8A5A00]" },
  blu: { bordo: "border-t-cian-testo", testo: "text-cian-testo", forma: "h-2.5 w-2.5 bg-cian-testo" },
  grigio: { bordo: "border-t-[#9AA7B1]", testo: "text-muted-foreground", forma: "h-2.5 w-2.5 rounded-full bg-[#9AA7B1]" },
};

/** 09/12, tavola Stormshield oggetto 2: una tessera per famiglia, col suo numero; il clic sceglie la famiglia. */
function TessereFamiglie({ voci, tipi, scelta, onScegli }: { voci: Dati["area"]["voci"]; tipi: Dati["tipi"]; scelta: string; onScegli: (id: string) => void }) {
  const perId = new Map(tipi.map((t) => [t.id, t.n]));
  // Una riga per marca (10/12/2026, Palo Alto accanto a Stormshield); una marca senza eventi non si mostra, a meno
  // che la scelta sia una delle sue famiglie. Se nessuna ha eventi resta la prima, così la pagina dice cosa cerca.
  const marche = [...new Set(voci.filter((v) => v.tessera).map((v) => v.tessera!.marca))];
  const famiglieDi = (m: string) => voci.filter((v) => v.tessera?.marca === m);
  const conEventi = marche.filter((m) => famiglieDi(m).some((v) => (perId.get(v.id) ?? 0) > 0 || v.id === scelta));
  const mostrate = conEventi.length ? conEventi : marche.slice(0, 1);
  return (
    <div className="space-y-2.5">
      {mostrate.map((m) => (
        <div key={m}>
          {marche.length > 1 && <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">{m}</div>}
          <RigaFamiglie famiglie={famiglieDi(m)} perId={perId} scelta={scelta} onScegli={onScegli} />
        </div>
      ))}
    </div>
  );
}

function RigaFamiglie({ famiglie, perId, scelta, onScegli }: { famiglie: Dati["area"]["voci"]; perId: Map<string, number>; scelta: string; onScegli: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
      {famiglie.map((v) => {
        const tono = TONI[v.tessera!.tono];
        return (
          <button key={v.id} type="button" onClick={() => onScegli(scelta === v.id ? "" : v.id)} title={scelta === v.id ? "Torna a tutta l'area" : "Mostra solo questa famiglia"}
            className={cn("rounded-xl border border-t-[5px] bg-card px-3 py-2.5 text-left", tono.bordo, scelta === v.id && "outline outline-[3px] outline-foreground")}>
            <span className={cn("flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wide", tono.testo)}><span className={cn("inline-block shrink-0", tono.forma)} />{v.nome.replace(/^Palo Alto · /, "")}</span>
            <span className="mt-0.5 block font-mono text-[26px] font-bold tabular-nums">{num(perId.get(v.id) ?? 0)}</span>
            <span className="block text-[13px] leading-snug text-muted-foreground">{v.tessera!.nota}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 09/12, tavola Stormshield oggetto 3: i tipi (messaggi del firewall) della scelta, con cosa vogliono dire e l'esito. */
function TipiDelFirewall({ titolo, messaggi, onScegli }: { titolo: string; messaggi: Dati["messaggi"]; onScegli: (tipo: string) => void }) {
  if (messaggi.length === 0) return null;
  const esito = (m: Dati["messaggi"][number]) => {
    if (m.passati === 0 && m.bloccati === 0) return <span className="text-muted-foreground">—</span>;
    if (m.passati === 0) return <span className="whitespace-nowrap rounded-md border border-[#1F7A4D] bg-[#E6F2EC] px-1.5 text-[13px] font-semibold text-[#1F7A4D]">✓ bloccati</span>;
    if (m.bloccati === 0) return <span className="whitespace-nowrap rounded-md border border-[#5E1115] bg-[#8E1B20] px-1.5 text-[13px] font-semibold text-white">✕ passati</span>;
    return <span className="whitespace-nowrap rounded-md border border-[#8A5A00] bg-[#FFF4D6] px-1.5 text-[13px] font-semibold text-[#8A5A00]">▲ {num(m.passati)} passati</span>;
  };
  return (
    <Pannello titolo={titolo} conteggio={num(messaggi.length)} sottotitolo="I tipi del firewall nel periodo. Clic su un tipo: solo i suoi eventi." corpoClassName="p-0">
      <Table>
        <TableHeader><TableRow><TableHead>Tipo (dal firewall)</TableHead><TableHead>Cosa vuol dire</TableHead><TableHead className="text-right">Eventi</TableHead><TableHead className="text-right">Sorgenti</TableHead><TableHead>Esito</TableHead></TableRow></TableHeader>
        <TableBody>
          {messaggi.map((m) => (
            <TableRow key={m.tipo} className="cursor-pointer" onClick={() => onScegli(m.tipo)}>
              <TableCell className="font-mono text-[13px]">{m.tipo}</TableCell>
              <TableCell className="text-[13.5px]">{m.significato ?? <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell className="text-right font-mono text-[13px] tabular-nums">{num(m.n)}</TableCell>
              <TableCell className="text-right font-mono text-[13px] tabular-nums">{num(m.sorgenti)}</TableCell>
              <TableCell>{esito(m)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Pannello>
  );
}

/** 07/12, Riccardo: «l'andamento nel tempo dei vari tipi». Una riga per voce dell'area: andamento e totale. */
function AndamentoPerTipo({ voci, tipi, onScegli }: { voci: Dati["area"]["voci"]; tipi: Dati["tipi"]; onScegli: (id: string) => void }) {
  const perId = new Map(tipi.map((t) => [t.id, t]));
  return (
    <Pannello titolo="Andamento per tipo" corpoClassName="p-2">
      <ul className="space-y-0.5">
        {voci.map((v) => {
          const t = perId.get(v.id);
          return (
            <li key={v.id}>
              <button type="button" onClick={() => onScegli(v.id)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[13.5px] hover:bg-muted" title="Mostra solo questo tipo">
                <span className="min-w-0 flex-1 truncate">{v.nome}</span>
                {t && t.n > 0 ? <Andamento punti={t.andamento} className="h-5 w-20" /> : <span className="w-20" />}
                <span className="w-12 shrink-0 text-right font-mono text-[13px] tabular-nums">{num(t?.n ?? 0)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Pannello>
  );
}

/** Secondi in parole brevi: «8 s», «3 min», «2 h 10 min». */
function durata(s: number): string {
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/**
 * I tunnel SD-WAN Palo Alto (10/12/2026): ogni caduta («down») con il suo ritorno («up») sullo stesso tunnel. Sul primo
 * cliente tornavano su in 2-20 secondi; da guardare è il tunnel ancora giù da più di 5 minuti.
 */
function TunnelTraSedi({ tunnel }: { tunnel: TunnelSdwan[] }) {
  // L'ora si prende una volta, all'apertura: letta a ogni resa è una funzione impura (regola di lint di React).
  const [ora] = useState(() => Date.now());
  return (
    <Pannello titolo="Tunnel tra sedi" conteggio={num(tunnel.length)} sottotitolo="Cadute dei tunnel SD-WAN nel periodo, con quanto sono durate. In cima quelli che non sono ancora tornati su." corpoClassName="p-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Stato</TableHead>
            <TableHead>Sede</TableHead>
            <TableHead>Tunnel</TableHead>
            <TableHead>Firewall</TableHead>
            <TableHead className="text-right">Cadute</TableHead>
            <TableHead className="text-right" title="Fra la caduta e il ritorno dello stesso tunnel">Durata media</TableHead>
            <TableHead className="text-right">Più lunga</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tunnel.map((t) => {
            const giu = t.giuDa ? Math.round((ora - Date.parse(t.giuDa)) / 1000) : null;
            return (
              <TableRow key={t.tunnel}>
                <TableCell className="whitespace-nowrap">
                  {giu === null ? <span className="text-[13px] text-muted-foreground">● su</span>
                    : giu > 300 ? <span className="rounded-md border border-[#5E1115] bg-[#8E1B20] px-1.5 text-[13px] font-semibold text-white">✕ giù da {durata(giu)}</span>
                    : <span className="rounded-md border border-[#8A5A00] bg-[#FFF4D6] px-1.5 text-[13px] font-semibold text-[#8A5A00]">▲ giù da {durata(giu)}</span>}
                </TableCell>
                <TableCell className="text-[13.5px]">{t.sede ?? "—"}</TableCell>
                <TableCell className="max-w-[260px] truncate font-mono text-[13px]" title={t.tunnel}>{t.tunnel}</TableCell>
                <TableCell className="font-mono text-[13px]">{t.firewall ?? "—"}</TableCell>
                <TableCell className="text-right font-mono text-[13px] tabular-nums">{num(t.cadute)}</TableCell>
                <TableCell className="text-right font-mono text-[13px] tabular-nums">{t.durataMedia === null ? "—" : durata(t.durataMedia)}</TableCell>
                <TableCell className="text-right font-mono text-[13px] tabular-nums">{t.durataMax === null ? "—" : durata(t.durataMax)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Pannello>
  );
}

/** Il dettaglio di un evento sotto la sua riga (10/12/2026): testo ricevuto da Wazuh e campi del decoder. */
function DettaglioRiga({ id }: { id: string }) {
  const { dati, errore } = useDatiSiem<DettaglioEvento>(new URLSearchParams({ vista: "evento", id }).toString());
  if (errore) return <p className="text-[13.5px] text-muted-foreground">Dettaglio non letto: {errore}</p>;
  if (!dati) return <p className="text-[13.5px] text-muted-foreground">Lettura in corso…</p>;
  return (
    <div className="space-y-2.5">
      <div>
        <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">Testo ricevuto{dati.decoder ? ` · decoder ${dati.decoder}` : ""}</div>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-card p-2 font-mono text-[13px]">{dati.testo ?? "— (l'evento non porta il testo originale)"}</pre>
      </div>
      {dati.campi.length > 0 && (
        <div>
          <div className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">Campi ({dati.campi.length})</div>
          <dl className="grid grid-cols-[minmax(160px,max-content)_1fr] gap-x-4 gap-y-0.5 text-[13px] md:grid-cols-[minmax(160px,max-content)_1fr_minmax(160px,max-content)_1fr]">
            {dati.campi.map(([k, v]) => (
              <Fragment key={k}><dt className="font-mono text-muted-foreground">{k}</dt><dd className="break-all font-mono">{v}</dd></Fragment>
            ))}
          </dl>
        </div>
      )}
      {dati.gruppi.length > 0 && <p className="text-[13px] text-muted-foreground">Gruppi della regola: {dati.gruppi.join(", ")}</p>}
    </div>
  );
}

export function AreaEventiSiem({ id }: { id: string }) {
  const [periodo, setPeriodo] = useState<"24h" | "7g" | "30g">("7g");
  const [voce, setVoce] = useState("");
  // Di serie dal 10 in su (09/12/2026, Riccardo: «non serve vedere il rumore»); «Tutti i livelli» resta un clic.
  const [livello, setLivello] = useState<"0" | "7" | "10" | "12">("10");
  const [cerca, setCerca] = useState("");
  const [pagina, setPagina] = useState(0);
  const [tutti, setTutti] = useState(false);
  const [aperto, setAperto] = useState<string | null>(null);
  const p = new URLSearchParams({ vista: "area", id, periodo, livello, pagina: String(pagina) });
  if (voce) p.set("voce", voce);
  if (cerca) p.set("cerca", cerca);
  if (tutti) p.set("tutti", "1");
  const { dati, errore, carica } = useDatiSiem<Dati>(p.toString());
  const reimposta = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPagina(0); };
  const azioni = <Scelte voci={PERIODI} valore={periodo} onCambia={reimposta(setPeriodo)} />;
  if (!dati) return <div className="space-y-4"><IntestazionePagina titolo="SIEM" azioni={azioni} /><StatoLettura errore={errore} /></div>;
  const { area } = dati;
  return (
    <div className="space-y-4">
      <IntestazionePagina titolo={`SIEM · ${area.nome}`} sottotitolo={area.descrizione} azioni={azioni} />
      <div className="flex flex-wrap items-center gap-3">
        <Scelte voci={[["", "Tutta l'area"], ...area.voci.map((v): [string, string] => [v.id, v.nome])]} valore={voce} onCambia={reimposta(setVoce)} />
        <span className="h-6 w-px bg-border" />
        <Scelte voci={LIVELLI} valore={livello} onCambia={reimposta(setLivello)} />
        {area.nascosti && (
          <label className="flex items-center gap-1.5 text-[13.5px]" title="Di serie sono nascoste perché sono la gran parte degli eventi e non dicono niente da sole">
            <input type="checkbox" checked={tutti} onChange={(e) => reimposta(setTutti)(e.target.checked)} />
            Mostra anche le {area.nascosti}
          </label>
        )}
        <span className="ml-auto"><Cerca valore={cerca} onCerca={reimposta(setCerca)} segnaposto="utente, host, IP, file, regola…" /></span>
      </div>
      {errore && <Vuoto titolo="Eventi non aggiornati" testo={errore} />}
      {area.voci.some((v) => v.tessera) && <TessereFamiglie voci={area.voci} tipi={dati.tipi} scelta={voce} onScegli={reimposta(setVoce)} />}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-9">
          {area.voci.some((v) => v.tessera) && <TipiDelFirewall titolo={area.voci.find((v) => v.id === voce)?.nome ?? "Tipi Stormshield"} messaggi={dati.messaggi} onScegli={(tipo) => { setCerca(`"${tipo}"`); setPagina(0); }} />}
          {dati.tunnel && dati.tunnel.length > 0 && <TunnelTraSedi tunnel={dati.tunnel} />}
          <Pannello
            titolo="Eventi"
            conteggio={num(dati.totale)}
            sottotitolo={carica ? "Lettura in corso…" : "I più recenti in cima; host e utente già legati a IPAM dove si trovano. Senza gli eventi che partono da IPAM e dall'Edge."}
            azioni={
              <div className="flex items-center gap-2">
                <Pagine pagina={pagina} perPagina={100} totale={Math.min(dati.totale, 5000)} onPagina={setPagina} />
                <EsportaElenco<EventoConHost> compatto titolo={`SIEM: eventi di ${area.nome}`} nomeFile={`siem-${id}`} ordinamento="Dal più recente"
                  filtri={[
                    `Periodo: ${PERIODI.find(([k]) => k === periodo)?.[1] ?? periodo}`,
                    voce && `Tipo: ${area.voci.find((v) => v.id === voce)?.nome ?? voce}`,
                    livello !== "0" && `Livello ${livello} e oltre`,
                    cerca && `Ricerca: ${cerca}`,
                    tutti && area.nascosti && `Comprese le ${area.nascosti}`,
                    dati.totale > MAX_EVENTI_REPORT && `Solo i ${MAX_EVENTI_REPORT.toLocaleString("it-IT")} più recenti di ${dati.totale.toLocaleString("it-IT")}: restringi periodo o filtri per averli tutti`,
                  ]}
                  righe={() => leggiTuttePagine<EventoConHost>(
                    (n) => { const q = new URLSearchParams(p); q.set("pagina", String(n - 1)); return `/api/siem?${q.toString()}`; },
                    (j) => { const d = j as Dati; return { righe: d.eventi, totale: Math.min(d.totale, MAX_EVENTI_REPORT) }; },
                    MAX_EVENTI_REPORT / 100,
                  )}
                  colonne={[
                    { titolo: "Quando", valore: (e) => quando(e.quando) },
                    { titolo: "Livello", valore: (e) => e.livello, allinea: "dx" },
                    { titolo: "Evento", valore: (e) => (e.messaggio ? `${e.descrizione} — ${e.messaggio}` : e.descrizione) },
                    { titolo: "Host", valore: (e) => e.host?.nome ?? e.agente },
                    { titolo: "IP", valore: (e) => e.ip, mono: true },
                    { titolo: "Utente", valore: (e) => e.utente },
                    { titolo: "Oggetto", valore: (e) => e.oggetto },
                  ]}
                  colonneCsv={[
                    { titolo: "Quando", valore: (e) => quando(e.quando) },
                    { titolo: "Livello", valore: (e) => e.livello },
                    { titolo: "Evento", valore: (e) => (e.messaggio ? `${e.descrizione} — ${e.messaggio}` : e.descrizione) },
                    { titolo: "Host in IPAM", valore: (e) => e.host?.nome },
                    { titolo: "Agente", valore: (e) => e.agente },
                    { titolo: "IP", valore: (e) => e.ip },
                    { titolo: "Utente", valore: (e) => e.utente },
                    { titolo: "Oggetto", valore: (e) => e.oggetto },
                    { titolo: "MITRE", valore: (e) => e.tattiche.join(", ") },
                  ]} />
              </div>
            }
            corpoClassName="p-0 max-h-[72vh] overflow-auto"
          >
            {dati.eventi.length === 0 ? (
              <div className="p-3"><Vuoto titolo="Nessun evento" testo={cerca || voce || livello !== "0" ? "Nessun evento con questi filtri nel periodo scelto." : "Wazuh non ha ricevuto eventi di quest'area nel periodo scelto: o il sistema non manda log, o non è collegato."} /></div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quando</TableHead>
                    <TableHead title="Livello della regola Wazuh: ✕ 12 e oltre, ▲ 10-11, ● sotto">Livello</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead>Host</TableHead>
                    <TableHead>IP</TableHead>
                    <TableHead>Utente</TableHead>
                    <TableHead>Oggetto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dati.eventi.map((e, i) => (
                    <Fragment key={`${e.id ?? e.quando}-${i}`}>
                    <TableRow className={cn(e.id && "cursor-pointer", aperto === (e.id ?? "") && e.id && "bg-muted/60")} onClick={() => e.id && setAperto(aperto === e.id ? null : e.id)} title={e.id ? "Clic: il testo ricevuto e tutti i campi" : undefined}>
                      <TableCell className="whitespace-nowrap font-mono text-[13px]">{quando(e.quando)}</TableCell>
                      <TableCell><Livello livello={e.livello} /></TableCell>
                      <TableCell className="max-w-[520px] text-[13.5px]" title={e.tattiche.length ? `${e.descrizione}\nMITRE: ${e.tattiche.join(", ")}` : e.descrizione}>
                        <span className="block truncate">{e.descrizione}</span>
                        {e.messaggio && <span className="line-clamp-2 block text-[13px] text-muted-foreground">{e.messaggio}</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[13.5px]">
                        {e.host ? <Link href={`/hosts/${e.host.hostId}`} className="text-cian-testo underline underline-offset-2">{e.host.nome}</Link> : <span className="font-mono text-[13px] text-muted-foreground">{e.agente ?? "—"}</span>}
                      </TableCell>
                      <TableCell className="font-mono text-[13px]">{e.ip ?? "—"}</TableCell>
                      <TableCell className="font-mono text-[13px]">{e.utente ?? "—"}</TableCell>
                      <TableCell className="max-w-[320px] truncate font-mono text-[13px]" title={e.oggetto ?? undefined}>{e.oggetto ?? "—"}</TableCell>
                    </TableRow>
                    {e.id && aperto === e.id && (
                      <TableRow className="hover:bg-transparent"><TableCell colSpan={7} className="bg-muted/30 p-3"><DettaglioRiga id={e.id} /></TableCell></TableRow>
                    )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            )}
          </Pannello>
        </div>
        <div className="space-y-4 lg:col-span-3">
          <RilieviImportanti dati={dati.importanti} onTutti={() => (dati.importanti.soglia == null
            ? reimposta(setVoce)(area.voci.find((v) => v.tessera?.tono === "rosso")?.id ?? "")
            : reimposta(setLivello)(String(dati.importanti.soglia) as "7" | "10" | "12"))} />
          {area.voci.length > 1 && <AndamentoPerTipo voci={area.voci} tipi={dati.tipi} onScegli={reimposta(setVoce)} />}
          <Classifica titolo="Agenti con più eventi" voci={dati.agenti} onScegli={reimposta(setCerca)} />
          <Classifica titolo="Regole più frequenti" voci={dati.regole} onScegli={(n) => { setCerca(`"${n}"`); setPagina(0); }} />
        </div>
      </div>
    </div>
  );
}
