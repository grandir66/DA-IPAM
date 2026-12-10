"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { EsportaElenco, colonnaCella, dataOraReport, type CelleElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { Etichetta, Pannello, TempoRelativo, TesseraNumero, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { formattaByte, protoPorta } from "@/lib/traffico/frasi";
import type { FonteVista, InsiemeTraffico, RigaCoppia, Servizio, Vista } from "@/lib/traffico/insieme";
import { chiaveDestinazioni } from "@/lib/traffico/destinazioni-chiave";
import { tipoDi, tipoTraffico } from "@/lib/traffico/tipi-traffico";
import { cn } from "@/lib/utils";
import { BarraTipi, NomeTipo, RaccoltoDa, TasselloTipo, quotaTipo } from "./tipi";
import { Indirizzo } from "./pezzi";
import { Andamento } from "./andamento";
import { Destinazioni, type SceltaDestinazioni } from "./destinazioni";

const TUTTE = "tutte";
const OGNI_FONTE = "tutto";
/** Quanti tipi stanno sempre in vista; gli altri si aprono a richiesta. */
const TIPI_IN_VISTA = 8;
const PERIODI: { giorni: number; testo: string }[] = [
  { giorni: 0, testo: "Ultima ora" },
  { giorni: 1, testo: "Oggi" },
  { giorni: 7, testo: "7 giorni" },
  { giorni: 30, testo: "30 giorni" },
];
const NOME_VISTA: Record<Vista, string> = { reti: "Fra reti", host: "Per host", coppie: "Per coppia" };
const PAROLE_RETE: Record<string, string> = { esterno: "Fuori dalla rete", diffusione: "A tutti (diffusione)", nessuna: "Rete non censita" };

function Servizi({ servizi }: { servizi: Servizio[] }) {
  if (servizi.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {servizi.map((s) => (
        <span key={`${s.proto}/${s.porta}`} className="rounded-md border bg-muted/50 px-1.5 py-0.5 font-mono text-[13px]" title={formattaByte(s.byte)}>
          {protoPorta(s.proto, s.porta)}
        </span>
      ))}
    </span>
  );
}

const col = colonnaCella;
/** Colonne del report per ogni vista: il volume a parole e, accanto, i byte per chi ordina in Excel. */
const COLONNE_REPORT: Record<Vista, ColonnaEsporta<CelleElenco>[]> = {
  reti: [col("Da", 0), col("Verso", 1), col("Host", 2, { dx: true }), col("Coppie", 3, { dx: true }), col("Volume", 4, { dx: true }), col("Byte", 5, { dx: true }),
    col("Pacchetti", 6, { dx: true }), col("Connessioni", 7, { dx: true }), col("Tipo più grosso", 8)],
  host: [col("Host", 0), col("IP", 1, { mono: true }), col("Ne contatta", 2, { dx: true }), col("Lo contattano", 3, { dx: true }), col("Volume aperto da lui", 4, { dx: true }),
    col("Volume verso di lui", 5, { dx: true }), col("Pacchetti", 6, { dx: true }), col("Connessioni", 7, { dx: true }), col("Esterni (almeno)", 8, { dx: true }), col("Servizi che offre", 9, { mono: true })],
  coppie: [col("Chi", 0), col("Verso chi", 1), col("Servizio", 2, { mono: true }), col("Tipo", 3), col("Volume", 4, { dx: true }), col("Byte", 5, { dx: true }),
    col("Pacchetti", 6, { dx: true }), col("Connessioni", 7, { dx: true }), col("Ultima volta", 8)],
};

/** Il traffico sulla rete intera: fra reti, per host, per coppia. */
export function Insieme({ conCollector, reteIniziale, raccoltoIniziale, admin = false }: { conCollector: boolean; reteIniziale?: string; raccoltoIniziale?: string; admin?: boolean }) {
  const [dati, setDati] = useState<InsiemeTraffico | null>(null);
  const [destinazioni, setDestinazioni] = useState<SceltaDestinazioni | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [giorni, setGiorni] = useState(1);
  const [vista, setVista] = useState<Vista>(reteIniziale ? "coppie" : "reti");
  const [rete, setRete] = useState(reteIniziale ?? TUTTE);
  const [verso, setVerso] = useState<{ da: string; a: string } | null>(null);
  const [cerca, setCerca] = useState("");
  const [scritto, setScritto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [hostAndamento, setHostAndamento] = useState<string | null>(null);
  const [tipo, setTipo] = useState<string | null>(null);
  const [fonte, setFonte] = useState<FonteVista | null>(null);
  const [raccolto, setRaccolto] = useState<string | null>(raccoltoIniziale ?? null);
  const [tuttiTipi, setTuttiTipi] = useState(false);

  const carica = useCallback(async () => {
    const q = new URLSearchParams({ giorni: String(giorni), vista, pagina: String(pagina) });
    if (rete !== TUTTE) q.set("rete", rete);
    if (verso) { q.set("da", verso.da); q.set("a", verso.a); }
    if (cerca) q.set("cerca", cerca);
    if (tipo) q.set("tipo", tipo);
    if (fonte) q.set("fonte", fonte);
    if (raccolto) q.set("raccolto", raccolto);
    const r = await fetchJson<InsiemeTraffico>(`/api/traffico/insieme?${q.toString()}`, { cache: "no-store" });
    if (r.ok) {
      setDati(r.data);
      setErrore(null);
    } else setErrore(r.message);
  }, [giorni, vista, rete, verso, cerca, pagina, tipo, fonte, raccolto]);

  useEffect(() => { void carica(); }, [carica]);

  /** Report: tutte le righe della vista coi filtri attivi, in una lettura sola (`tutte=1`), al clic. */
  const righeReport = async (): Promise<CelleElenco[]> => {
    const q = new URLSearchParams({ giorni: String(giorni), vista, tutte: "1" });
    if (rete !== TUTTE) q.set("rete", rete);
    if (verso) { q.set("da", verso.da); q.set("a", verso.a); }
    if (cerca) q.set("cerca", cerca);
    if (tipo) q.set("tipo", tipo);
    if (fonte) q.set("fonte", fonte);
    if (raccolto) q.set("raccolto", raccolto);
    const r = await fetchJson<InsiemeTraffico>(`/api/traffico/insieme?${q.toString()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(r.message);
    const d = r.data;
    const reteDi = (chiave: string): string => {
      const x = d.reti_censite.find((y) => y.chiave === chiave);
      return x ? `${x.nome} (${x.cidr})` : PAROLE_RETE[chiave] ?? "Rete tolta dal censimento";
    };
    const capo = (ip: string): string => (ip === "esterno" ? "fuori dalla rete" : ip === "diffusione" || ip === "" ? "a tutti (diffusione)" : d.nomi[ip]?.nome ? `${d.nomi[ip].nome} (${ip})` : ip);
    if (vista === "reti") return d.reti.map((x) => [reteDi(x.da), reteDi(x.a), x.host, x.coppie, formattaByte(x.byte), x.byte, x.pacchetti, x.flussi, x.tipi[0] ? tipoTraffico(x.tipi[0].tipo).nome : null]);
    if (vista === "host") return d.host.map((h) => [d.nomi[h.ip]?.nome ?? null, h.ip, h.contatta, h.contattato_da, formattaByte(h.byte_client), formattaByte(h.byte_server), h.pacchetti, h.flussi, h.esterni || null, h.servizi.map((x) => protoPorta(x.proto, x.porta)).join(" ")]);
    return d.coppie.map((c) => [capo(c.client), capo(c.server), protoPorta(c.proto, c.porta), tipoTraffico(c.tipo ?? tipoDi(c.proto, c.porta)).nome, formattaByte(c.byte), c.byte, c.pacchetti, c.flussi, dataOraReport(c.ultima_vista)]);
  };

  const nomeRete = (chiave: string): { nome: string; cidr: string } => {
    const r = dati?.reti_censite.find((x) => x.chiave === chiave);
    return r ? { nome: r.nome, cidr: r.cidr } : { nome: PAROLE_RETE[chiave] ?? "Rete tolta dal censimento", cidr: "" };
  };
  const Rete = ({ chiave }: { chiave: string }) => {
    const r = nomeRete(chiave);
    return (
      <span className="block">
        <span className="block font-semibold">{r.nome}</span>
        {r.cidr && <span className="font-mono text-[13px] text-muted-foreground">{r.cidr}</span>}
      </span>
    );
  };
  const cambia = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(1); };
  const cercaOra = (e: FormEvent) => { e.preventDefault(); setCerca(scritto.trim()); setPagina(1); };
  const apriVerso = (da: string, a: string) => { setVerso({ da, a }); setVista("coppie"); setPagina(1); };
  const apriDestinazioni = (scelta: SceltaDestinazioni) => {
    setDestinazioni(scelta);
    // il pannello sta sotto l'elenco: lo si porta in vista
    window.setTimeout(() => document.getElementById("destinazioni-traffico")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  /** «fuori dalla rete» con le destinazioni vere: quante, la più grossa, e il pulsante che le apre. */
  const Fuori = ({ c, interno }: { c: RigaCoppia; interno: string }) => {
    const r = dati?.destinazioni[chiaveDestinazioni(interno, c.proto, c.porta)];
    const nomeInterno = dati?.nomi[interno]?.nome || interno;
    return (
      <span className="block">
        <span className="block">fuori dalla rete</span>
        {r ? (
          <button type="button" className="text-left text-[13px] text-cian-testo underline underline-offset-2" onClick={() => apriDestinazioni({ titolo: `${nomeInterno}, ${protoPorta(c.proto, c.porta)}`, interno, proto: c.proto, porta: c.porta })}>
            {r.n === 1 ? (r.nome ?? r.ip) : `${r.n} destinazioni · ${r.nome ?? r.ip}`} ▸
          </button>
        ) : <span className="block text-[13px] text-muted-foreground">destinazioni non mandate dal collector</span>}
      </span>
    );
  };

  const t = dati?.tessere;
  const quota = t && t.byte > 0 ? Math.round((t.byte_esterno / t.byte) * 100) : null;
  const pagine = dati ? Math.max(1, Math.ceil(dati.totale / dati.perPagina)) : 1;
  const periodo = PERIODI.find((p) => p.giorni === giorni)?.testo.toLowerCase() ?? "";
  const nomiRaccoglitori = useMemo(() => new Map((dati?.raccoglitori ?? []).map((r) => [r.chiave, r.nome])), [dati?.raccoglitori]);
  const filtrato = rete !== TUTTE || verso !== null || cerca !== "" || tipo !== null || fonte !== null || raccolto !== null;
  const tipi = dati?.tipi ?? [];
  const byteTipi = tipi.reduce((s, x) => s + x.byte, 0);
  const tipiMostrati = tuttiTipi ? tipi : tipi.slice(0, TIPI_IN_VISTA);
  const numero = (n: number): string => n.toLocaleString("it-IT");
  const dalle = dati?.dalle ? new Date(`${dati.dalle.replace(" ", "T")}Z`).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : null;
  const diCosa = hostAndamento ? `Host ${dati?.nomi[hostAndamento]?.nome ?? hostAndamento}` : rete !== TUTTE ? nomeRete(rete).nome : "Tutta la rete";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        <TesseraNumero titolo="Host che parlano" valore={t?.host ?? null} nota="indirizzi interni visti nel periodo" />
        <TesseraNumero titolo="Coppie" valore={t?.coppie ?? null} nota="chi ha aperto un collegamento verso chi" />
        <TesseraNumero titolo="Volume" valore={t ? formattaByte(t.byte) : null} nota={t ? `${numero(t.pacchetti)} pacchetti · ${numero(t.flussi)} connessioni` : "tutto il traffico contato"} />
        <TesseraNumero titolo="Verso l'esterno" valore={quota === null ? null : `${quota}%`} qualifica={t ? formattaByte(t.byte_esterno) : undefined} nota="del volume, da o verso fuori" />
      </div>

      {conCollector && <Andamento rete={rete === TUTTE ? null : rete} host={hostAndamento} descrizione={diCosa} onTogliHost={() => setHostAndamento(null)} />}

      {tipi.length > 0 && (
        <Pannello titolo="Tipi di traffico" conteggio={tipi.length} sottotitolo="Che cosa è passato, non solo quanto: riconosciuto da protocollo e porta. Un clic su un tipo filtra reti, host e coppie qui sotto.">
          <BarraTipi tipi={tipi} grande />
          <div className="mt-2.5 flex flex-wrap gap-2">
            {tipiMostrati.map((x) => (
              <button key={x.tipo} type="button" aria-pressed={tipo === x.tipo} onClick={() => cambia(setTipo)(tipo === x.tipo ? null : x.tipo)}
                className={cn("inline-flex items-center gap-2 rounded-lg border bg-card px-2.5 py-1 text-sm hover:bg-muted", tipo === x.tipo && "border-2 border-foreground bg-primary/10 font-semibold")}>
                <TasselloTipo id={x.tipo} />
                {tipoTraffico(x.tipo).nome}
                <span className="font-mono text-[13px] font-semibold">{formattaByte(x.byte)}</span>
                <span className="text-[13px] text-muted-foreground">{quotaTipo(x.byte, byteTipi)}</span>
              </button>
            ))}
            {tipi.length > TIPI_IN_VISTA && (
              <Button size="sm" variant="outline" onClick={() => setTuttiTipi((v) => !v)}>{tuttiTipi ? "Solo i più grossi" : `+ ${tipi.length - TIPI_IN_VISTA} tipi`}</Button>
            )}
          </div>
        </Pannello>
      )}

      <Pannello
        titolo="Chi parla con chi"
        conteggio={dati?.totale}
        sottotitolo={
          (dalle ? `Dalle ${dalle}. ` : "") + (vista === "reti" ? "Una riga per verso: la rete di chi apre il collegamento e la rete di chi risponde."
            : vista === "host" ? "Una riga per host: quanti ne contatta, da quanti è contattato, cosa offre."
              : "Una riga per collegamento e servizio, i più pesanti in alto.")
        }
        corpoClassName="p-0"
        azioni={
          <>
            {PERIODI.map((p) => (
              <Button key={p.giorni} size="sm" variant={giorni === p.giorni ? "default" : "outline"} onClick={() => cambia(setGiorni)(p.giorni)}>{p.testo}</Button>
            ))}
            <span aria-hidden className="h-6 w-px bg-border" />
            {(Object.keys(NOME_VISTA) as Vista[]).map((v) => (
              <Button key={v} size="sm" variant={vista === v ? "default" : "outline"} onClick={() => cambia(setVista)(v)}>{NOME_VISTA[v]}</Button>
            ))}
            <span aria-hidden className="h-6 w-px bg-border" />
            <Select value={rete} onValueChange={(v) => cambia(setRete)(v ?? TUTTE)}>
              <SelectTrigger className="h-7 w-56" aria-label="Rete"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TUTTE}>Tutte le reti</SelectItem>
                {(dati?.reti_censite ?? []).filter((r) => !r.oggetto).map((r) => <SelectItem key={r.chiave} value={r.chiave}>{r.nome} · {r.cidr}</SelectItem>)}
                {Object.entries(PAROLE_RETE).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                {(dati?.reti_censite ?? []).some((r) => r.oggetto) && (
                  <SelectGroup>
                    <SelectLabel>Reti con nome, non censite</SelectLabel>
                    {(dati?.reti_censite ?? []).filter((r) => r.oggetto).map((r) => <SelectItem key={r.chiave} value={r.chiave}>{r.nome} · {r.cidr}</SelectItem>)}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
            <Select
              value={raccolto ?? fonte ?? OGNI_FONTE}
              onValueChange={(v) => {
                const valore = String(v);
                setPagina(1);
                setFonte(valore === "copia" || valore === "flussi" ? valore : null);
                setRaccolto(valore.startsWith("c:") || valore.startsWith("a:") ? valore : null);
              }}
            >
              <SelectTrigger className="h-7 w-60" aria-label="Raccolto da"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={OGNI_FONTE}>Raccolto da: tutti</SelectItem>
                <SelectGroup>
                  <SelectLabel>▣ Copia del traffico</SelectLabel>
                  <SelectItem value="copia">Ogni collector</SelectItem>
                  {(dati?.raccoglitori ?? []).filter((r) => r.tipo === "copia").map((r) => <SelectItem key={r.chiave} value={r.chiave}>▣ {r.nome}</SelectItem>)}
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel>⇄ Flussi dagli apparati</SelectLabel>
                  <SelectItem value="flussi">Ogni apparato</SelectItem>
                  {(dati?.raccoglitori ?? []).filter((r) => r.tipo === "flussi").map((r) => <SelectItem key={r.chiave} value={r.chiave}>⇄ {r.nome}{r.via ? ` (via ${r.via})` : ""}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
            <form onSubmit={cercaOra} className="flex items-center gap-1.5">
              <Input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Host, indirizzo o porta" aria-label="Cerca un host, un indirizzo o una porta" className="h-7 w-48" />
              <Button type="submit" size="sm" variant="outline">Cerca</Button>
            </form>
            <Pagination inTesta page={pagina} totalPages={pagine} onPageChange={setPagina} total={dati?.totale ?? 0} />
            <EsportaElenco<CelleElenco>
              titolo={`Traffico: chi parla con chi, ${NOME_VISTA[vista].toLowerCase()}`}
              nomeFile={`traffico-${vista}`}
              colonne={COLONNE_REPORT[vista]}
              righe={righeReport}
              filtri={[
                `Periodo: ${PERIODI.find((p) => p.giorni === giorni)?.testo ?? ""}`,
                rete !== TUTTE && `Rete: ${nomeRete(rete).nome}`,
                verso && `Da ${nomeRete(verso.da).nome} verso ${nomeRete(verso.a).nome}`,
                tipo && `Tipo: ${tipoTraffico(tipo).nome}`,
                (raccolto || fonte) && `Raccolto da: ${raccolto ? nomiRaccoglitori.get(raccolto) ?? raccolto : fonte === "copia" ? "copia del traffico" : "flussi dagli apparati"}`,
                cerca && `Ricerca: «${cerca}»`,
              ]}
              ordinamento="Volume, decrescente"
            />
          </>
        }
        piede={dati?.troncato ? "Le coppie del periodo sono moltissime: i numeri sono calcolati sulle 50.000 più pesanti." : undefined}
      >
        {(verso || cerca || tipo) && (
          <div className="flex flex-wrap items-center gap-2 border-b px-3.5 py-2 text-sm">
            {verso && (
              <>
                <Etichetta tono="ruolo" mono={false}>{nomeRete(verso.da).nome} → {nomeRete(verso.a).nome}</Etichetta>
                <Button size="sm" variant="outline" onClick={() => { setVerso(null); setVista("reti"); setPagina(1); }}>Torna alle reti</Button>
              </>
            )}
            {tipo && (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted px-1.5 py-0.5 text-[13px]"><NomeTipo id={tipo} /></span>
                <Button size="sm" variant="outline" onClick={() => cambia(setTipo)(null)}>Tutti i tipi</Button>
              </>
            )}
            {cerca && (
              <>
                <Etichetta mono={false}>cerca: {cerca}</Etichetta>
                <Button size="sm" variant="outline" onClick={() => { setCerca(""); setScritto(""); setPagina(1); }}>Togli la ricerca</Button>
              </>
            )}
          </div>
        )}
        {errore !== null ? (
          <div className="p-3"><LoadError what="il traffico" message={errore} onRetry={() => void carica()} /></div>
        ) : dati === null ? (
          <p className="p-3 text-sm text-muted-foreground" role="status">Carico il traffico…</p>
        ) : dati.totale === 0 ? (
          <div className="p-3">
            <Vuoto
              titolo={filtrato ? "Niente con questi filtri" : `Nessun traffico contato (${periodo})`}
              testo={conCollector ? "IPAM legge i collector ogni 5 minuti: le coppie compaiono qui dopo il primo giro." : "Senza un collector registrato non arriva traffico."}
            />
          </div>
        ) : vista === "reti" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Da</TableHead>
                <TableHead>Verso</TableHead>
                <TableHead className="text-right">Host</TableHead>
                <TableHead className="text-right">Coppie</TableHead>
                <TableHead className="text-right">Volume</TableHead>
                <TableHead className="text-right">Pacchetti</TableHead>
                <TableHead className="text-right">Connessioni</TableHead>
                <TableHead>Tipi di traffico</TableHead>
                <TableHead>Il più grosso</TableHead>
                <TableHead className="text-right">Dettaglio</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.reti.map((r) => (
                <TableRow key={`${r.da}>${r.a}`}>
                  <TableCell><Rete chiave={r.da} /></TableCell>
                  <TableCell><Rete chiave={r.a} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{r.host}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{r.coppie}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(r.byte)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(r.pacchetti)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(r.flussi)}</TableCell>
                  <TableCell><BarraTipi tipi={r.tipi} /></TableCell>
                  <TableCell>{r.tipi[0] ? <NomeTipo id={r.tipi[0].tipo} /> : "—"}</TableCell>
                  <TableCell className="text-right">
                    <span className="inline-flex flex-wrap justify-end gap-1.5">
                      {(r.da === "esterno") !== (r.a === "esterno") && (
                        <Button size="sm" variant="outline" onClick={() => { const rete = r.da === "esterno" ? r.a : r.da; apriDestinazioni({ titolo: nomeRete(rete).nome, rete }); }}>Destinazioni</Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => apriVerso(r.da, r.a)}>Vedi le coppie</Button>
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : vista === "host" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Host</TableHead>
                <TableHead className="text-right">Ne contatta</TableHead>
                <TableHead className="text-right">Lo contattano</TableHead>
                <TableHead className="text-right">Volume aperto da lui</TableHead>
                <TableHead className="text-right">Volume verso di lui</TableHead>
                <TableHead className="text-right">Pacchetti</TableHead>
                <TableHead className="text-right">Connessioni</TableHead>
                <TableHead className="text-right" title="Indirizzi esterni diversi contattati: sono almeno tanti">Esterni</TableHead>
                <TableHead>Servizi che offre</TableHead>
                <TableHead className="text-right">Andamento</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.host.map((h) => (
                <TableRow key={h.ip}>
                  <TableCell><Indirizzo ip={h.ip} nomi={dati.nomi} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{h.contatta}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{h.contattato_da}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(h.byte_client)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(h.byte_server)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(h.pacchetti)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(h.flussi)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{h.esterni > 0 ? `almeno ${numero(h.esterni)}` : "—"}</TableCell>
                  <TableCell><Servizi servizi={h.servizi} /></TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant={hostAndamento === h.ip ? "default" : "outline"} onClick={() => { setHostAndamento(h.ip); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Andamento</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chi</TableHead>
                <TableHead>Verso chi</TableHead>
                <TableHead>Servizio</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Volume</TableHead>
                <TableHead className="text-right">Pacchetti</TableHead>
                <TableHead className="text-right">Connessioni</TableHead>
                <TableHead>Raccolto da</TableHead>
                <TableHead>Ultima volta</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.coppie.map((c) => (
                <TableRow key={`${c.client}>${c.server}>${c.proto}/${c.porta}`}>
                  <TableCell>{c.client === "esterno" && c.server !== "esterno" ? <Fuori c={c} interno={c.server} /> : <Indirizzo ip={c.client} nomi={dati.nomi} />}</TableCell>
                  <TableCell>{c.server === "esterno" && c.client !== "esterno" ? <Fuori c={c} interno={c.client} /> : <Indirizzo ip={c.server} nomi={dati.nomi} />}</TableCell>
                  <TableCell className="font-mono">{protoPorta(c.proto, c.porta)}</TableCell>
                  <TableCell><NomeTipo id={c.tipo ?? tipoDi(c.proto, c.porta)} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(c.byte)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(c.pacchetti)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(c.flussi)}</TableCell>
                  <TableCell><RaccoltoDa fonti={c.fonti} collector={c.collector_copia} apparati={c.apparati} nomi={nomiRaccoglitori} /></TableCell>
                  <TableCell><TempoRelativo data={c.ultima_vista} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>

      {destinazioni && (
        <div id="destinazioni-traffico" className="scroll-mt-4">
          <Destinazioni scelta={destinazioni} giorni={giorni} admin={admin} onChiudi={() => setDestinazioni(null)} />
        </div>
      )}

      {dati !== null && dati.nomi_chiesti.length > 0 && (
        <Pannello titolo="Nomi più chiesti" conteggio={dati.nomi_chiesti.length} sottotitolo={dalle ? `Nomi visti dalle ${dalle}; le volte sono quelle di tutta la giornata.` : `Dalle richieste DNS e dall'inizio delle connessioni cifrate (${periodo}).`} corpoClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Visto in</TableHead>
                <TableHead className="text-right">Volte</TableHead>
                <TableHead className="text-right">Host che lo chiedono</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.nomi_chiesti.map((n) => (
                <TableRow key={`${n.tipo}:${n.nome}`}>
                  <TableCell className="font-mono">{n.nome}</TableCell>
                  <TableCell>{n.tipo === "dns" ? "richiesta DNS" : "connessione cifrata"}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{n.conteggio.toLocaleString("it-IT")}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{n.host}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Pannello>
      )}
    </div>
  );
}
