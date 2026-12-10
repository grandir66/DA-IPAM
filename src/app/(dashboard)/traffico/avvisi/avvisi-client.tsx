"use client";

/**
 * Pagina «Avvisi di rete» (09/12/2026, tavola approvata da Riccardo): gli avvisi di Suricata, tre viste, tre pulsanti di stato
 * e tre pulsanti che scrivono una scelta nelle regole (senza mandare niente alle sonde: l'invio sta nella pagina «Regole»).
 * Dal 10/12 (seconda tavola): periodi a ore e tre riquadri (tipologia, chi li genera, sonda) che fanno da filtro.
 */
import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import Link from "@/components/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { EsportaElenco, colonnaCella, dataOraReport, leggiTuttePagine, type CelleElenco, type ColonnaEsporta } from "@/components/shared/esporta-elenco";
import { Pannello, TempoRelativo, TesseraNumero, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { NOME_STATO_AVVISO, protoPorta } from "@/lib/traffico/frasi";
import type { NomeDiIp } from "@/lib/traffico/quadro";
import type { RigaAvviso, RiepilogoAvvisi, RiquadriAvvisi, Tipologia } from "@/lib/traffico/avvisi";
import type { Scelte } from "@/lib/traffico/regole";
import { cn } from "@/lib/utils";
import { GravitaAvviso } from "../gravita-avviso";
import { Indirizzo } from "../pezzi";

type Vista = "da_guardare" | "informative" | "chiusi";
interface Risposta {
  righe: RigaAvviso[]; totale: number; pagina: number; perPagina: number; giorni: number;
  nomi: Record<string, NomeDiIp>; riepilogo: RiepilogoAvvisi; riquadri: RiquadriAvvisi;
}
type StatoNuovo = "visto" | "falso_positivo" | "chiuso";

type Periodo = "1h" | "6h" | "1g" | "7g" | "30g";
const PERIODI: { chiave: Periodo; testo: string; param: [string, string] }[] = [
  { chiave: "1h", testo: "Ultima ora", param: ["ore", "1"] },
  { chiave: "6h", testo: "Ultime 6 ore", param: ["ore", "6"] },
  { chiave: "1g", testo: "Oggi", param: ["giorni", "1"] },
  { chiave: "7g", testo: "Ultimi 7 giorni", param: ["giorni", "7"] },
  { chiave: "30g", testo: "Ultimi 30 giorni", param: ["giorni", "30"] },
];
/** Copia per il browser dei nomi di `TIPOLOGIE` (`avvisi.ts` tocca il database e non entra nel bundle). */
const NOME_TIPOLOGIA: Record<Tipologia, string> = {
  scansioni: "Scansioni", attacchi: "Tentativi di attacco", malware: "Malware e phishing", fama: "Indirizzi di cattiva fama",
  policy: "Uso della rete", dns: "Nomi e DNS", info: "Informazioni", altro: "Altro",
};
const NOME_VISTA: Record<Vista, string> = { da_guardare: "Da guardare", informative: "Informative", chiusi: "Chiusi" };
const NOME_GRAVITA = (g: number): string => (g <= 1 ? "Alta" : g === 2 ? "Media" : "Bassa");
const COLONNE_REPORT: ColonnaEsporta<CelleElenco>[] = [
  colonnaCella("Gravità", 0), colonnaCella("Cosa è stato visto", 1), colonnaCella("Tipologia", 2), colonnaCella("Chi", 3), colonnaCella("Verso", 4),
  colonnaCella("Sonda", 5), colonnaCella("Volte", 6, { dx: true }), colonnaCella("Ultima", 7), colonnaCella("Stato", 8),
];
const cosa = (r: RigaAvviso): string => r.testo || `Firma ${r.sid}`;
const JSON_H = { "Content-Type": "application/json" };

interface Voce { chiave: string; nome: string; sotto?: string; n: number }
/** Un riquadro di riepilogo: ogni riga è un pulsante che filtra l'elenco; la barra dice il peso (lunghezza, non colore). */
function Riquadro({ titolo, voci, scelta, onScegli, coda }: { titolo: string; voci: Voce[]; scelta: string | null; onScegli: (c: string | null) => void; coda?: string }) {
  const massimo = Math.max(1, ...voci.map((v) => v.n));
  return (
    <Pannello titolo={titolo} corpoClassName="p-2">
      {voci.length === 0 ? <p className="px-1 py-2 text-sm text-muted-foreground">Niente nel periodo.</p> : (
        <ul className="space-y-0.5">
          {voci.map((v) => {
            const attiva = scelta === v.chiave;
            return (
              <li key={v.chiave}>
                <button type="button" aria-pressed={attiva} onClick={() => onScegli(attiva ? null : v.chiave)}
                  title={attiva ? "Togli il filtro" : `Mostra solo: ${v.nome}`}
                  className={cn("flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-muted", attiva && "bg-muted font-semibold ring-1 ring-foreground/40")}>
                  <span className="w-44 shrink-0 truncate">{v.nome}{v.sotto && <span className="ml-1 text-[13px] font-normal text-muted-foreground">{v.sotto}</span>}</span>
                  <span className="h-2.5 flex-1"><span className="block h-full rounded-sm bg-foreground/55" style={{ width: `${Math.max(2, Math.round((v.n / massimo) * 100))}%` }} /></span>
                  <span className="w-10 shrink-0 text-right font-mono tabular-nums">{v.n.toLocaleString("it-IT")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {coda && <p className="px-1.5 pt-1 text-[13px] text-muted-foreground">{coda}</p>}
    </Pannello>
  );
}

export function AvvisiClient({ admin }: { admin: boolean }) {
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>("7g");
  const [tipologia, setTipologia] = useState<Tipologia | null>(null);
  const [origine, setOrigine] = useState<string | null>(null);
  const [sonda, setSonda] = useState<number | null>(null);
  const [vista, setVista] = useState<Vista>("da_guardare");
  const [cerca, setCerca] = useState("");
  const [scritto, setScritto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aperta, setAperta] = useState<number | null>(null);
  const [inCorso, setInCorso] = useState(false);

  const query = useCallback((p: number) => {
    const q = new URLSearchParams({ vista, pagina: String(p) });
    q.set(...(PERIODI.find((x) => x.chiave === periodo) ?? PERIODI[3]).param);
    if (cerca) q.set("cerca", cerca);
    if (tipologia) q.set("tipologia", tipologia);
    if (origine) q.set("origine", origine);
    if (sonda) q.set("sonda", String(sonda));
    return `/api/traffico/avvisi?${q.toString()}`;
  }, [periodo, vista, cerca, tipologia, origine, sonda]);

  const carica = useCallback(async () => {
    const r = await fetchJson<Risposta>(query(pagina), { cache: "no-store" });
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
  }, [query, pagina]);
  useEffect(() => { void carica(); }, [carica]);

  const cercaOra = (e: FormEvent) => { e.preventDefault(); setCerca(scritto.trim()); setPagina(1); setAperta(null); };
  const scegli = <T,>(set: (v: T) => void, v: T) => { set(v); setPagina(1); setAperta(null); };

  const segna = async (id: number, stato: StatoNuovo) => {
    setInCorso(true);
    const r = await fetchJson<{ ok: boolean }>("/api/traffico/avvisi", { method: "PUT", headers: JSON_H, body: JSON.stringify({ id, stato }) });
    setInCorso(false);
    if (!r.ok) { toast.error(r.message); return; }
    toast.success(stato === "visto" ? "Segnato come visto" : stato === "chiuso" ? "Avviso chiuso" : "Segnato come falso positivo");
    setAperta(null);
    await carica();
  };

  /** Aggiunge una voce alle scelte delle regole: legge quelle correnti, non crea doppioni, salva. Non invia niente alle sonde. */
  const nelleRegole = async (cambia: (s: Scelte) => Scelte | null) => {
    setInCorso(true);
    const lette = await fetchJson<{ scelte: Scelte }>("/api/traffico/regole", { cache: "no-store" });
    if (!lette.ok) { setInCorso(false); toast.error(lette.message); return; }
    const nuove = cambia(structuredClone(lette.data.scelte));
    if (nuove === null) { setInCorso(false); toast.message("Questa scelta c'è già nelle regole."); return; }
    const r = await fetchJson<{ ok: boolean; motivi?: string[] }>("/api/traffico/regole", { method: "PUT", headers: JSON_H, body: JSON.stringify(nuove) });
    setInCorso(false);
    if (!r.ok) {
      const m = (r.body as { motivi?: string[] } | null | undefined)?.motivi;
      toast.error(Array.isArray(m) && m.length > 0 ? m.join(" · ") : r.message);
      return;
    }
    toast.success(
      <span>
        Salvato nelle regole. Vale dopo “Invia alle sonde”. <Link href="/traffico/regole" className="font-semibold underline">Vai alle regole</Link>
      </span>,
    );
  };

  const spegni = (sid: number) => nelleRegole((s) => {
    const v = String(sid);
    if (s.spente.includes(v)) return null;
    return { ...s, spente: [...s.spente, v], accese: s.accese.filter((x) => x !== v) };
  });
  const unaVoltaOra = (sid: number) => nelleRegole((s) => {
    if (s.soglie.some((x) => x.sid === sid && x.tipo === "limit" && x.per === "by_src")) return null;
    return { ...s, soglie: [...s.soglie, { sid, tipo: "limit", per: "by_src", volte: 1, secondi: 3600 }] };
  });
  const maiPerHost = (sid: number, ip: string) => nelleRegole((s) => {
    if (s.soppressioni.some((x) => x.sid === sid && x.per === "by_src" && x.ip === ip)) return null;
    return { ...s, soppressioni: [...s.soppressioni, { sid, per: "by_src", ip }] };
  });

  const r = dati?.riepilogo;
  const q = dati?.riquadri;
  const nomeHost = (ip: string): string => dati?.nomi[ip]?.nome ?? ip;
  const nomeSonda = (id: number): string => q?.sonde.find((x) => x.chiave === id)?.nome ?? `Sonda ${id}`;
  const filtriAttivi: { testo: string; togli: () => void }[] = [
    ...(tipologia ? [{ testo: `Tipologia: ${NOME_TIPOLOGIA[tipologia]}`, togli: () => scegli(setTipologia, null) }] : []),
    ...(origine ? [{ testo: `Da: ${nomeHost(origine)}`, togli: () => scegli(setOrigine, null) }] : []),
    ...(sonda ? [{ testo: `Sonda: ${nomeSonda(sonda)}`, togli: () => scegli(setSonda, null) }] : []),
  ];
  const pagine = dati ? Math.max(1, Math.ceil(dati.totale / dati.perPagina)) : 1;
  const conta = (v: Vista): number | undefined => (r ? (v === "da_guardare" ? r.da_guardare : v === "informative" ? r.informative : r.chiusi) : undefined);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Avvisi di rete</h2>
        <div className="flex flex-wrap items-center gap-2">
          {PERIODI.map((p) => (
            <Button key={p.chiave} size="sm" variant={periodo === p.chiave ? "default" : "outline"} onClick={() => scegli(setPeriodo, p.chiave)}>{p.testo}</Button>
          ))}
          <EsportaElenco<CelleElenco>
            titolo="Avvisi di rete"
            nomeFile="traffico-avvisi"
            colonne={COLONNE_REPORT}
            righe={async () => {
              const nomi: Record<string, NomeDiIp> = {};
              const capo = (ip: string): string => (nomi[ip]?.nome ? `${nomi[ip].nome} (${ip})` : ip);
              const tutte = await leggiTuttePagine<RigaAvviso>(query, (json) => { const d = json as Risposta; Object.assign(nomi, d.nomi); return { righe: d.righe, totale: d.totale }; });
              return tutte.map((a) => [NOME_GRAVITA(a.gravita), cosa(a), NOME_TIPOLOGIA[a.tipologia], capo(a.client), `${capo(a.server)}${a.porta ? `:${a.porta}` : ""}`, a.sonde.map(nomeSonda).join(", "), a.volte, dataOraReport(a.ultima_vista), NOME_STATO_AVVISO[a.stato] ?? a.stato]);
            }}
            filtri={[PERIODI.find((p) => p.chiave === periodo)?.testo, NOME_VISTA[vista], cerca && `Ricerca: ${cerca}`, ...filtriAttivi.map((f) => f.testo)]}
            ordinamento="Gravità, poi ultima vista (più recente prima)"
          />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <TesseraNumero titolo="Da guardare" valore={r?.da_guardare ?? null} nota="avvisi nuovi o visti" />
        <TesseraNumero titolo="Gravità alta" valore={r?.gravita_alta ?? null} nota="fra quelli da guardare" />
        <TesseraNumero titolo="Informative" valore={r?.informative ?? null} nota="da leggere con calma" />
        <TesseraNumero titolo="Pacchetti persi" valore={r ? (r.persi_percentuale === null ? null : `${r.persi_percentuale.toLocaleString("it-IT")}%`) : null}
          nota={r && r.persi_percentuale === null ? "nessuna sonda con l'analisi attiva" : "sulle sonde con l'analisi attiva"} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Riquadro titolo="Per tipologia" scelta={tipologia} onScegli={(c) => scegli(setTipologia, c as Tipologia | null)}
          voci={(q?.tipologie ?? []).map((x) => ({ chiave: x.chiave, nome: NOME_TIPOLOGIA[x.chiave], n: x.n }))} />
        <Riquadro titolo="Chi li genera di più" scelta={origine} onScegli={(c) => scegli(setOrigine, c)}
          voci={(q?.origini ?? []).map((x) => ({ chiave: x.chiave, nome: nomeHost(x.chiave), sotto: dati?.nomi[x.chiave]?.nome ? x.chiave : undefined, n: x.n }))}
          coda={q && q.altre > 0 ? `Altri ${q.altre.toLocaleString("it-IT")} indirizzi: ${q.altreN.toLocaleString("it-IT")} avvisi` : undefined} />
        <Riquadro titolo="Sonda che li ha visti" scelta={sonda === null ? null : String(sonda)} onScegli={(c) => scegli(setSonda, c === null ? null : Number(c))}
          voci={(q?.sonde ?? []).map((x) => ({ chiave: String(x.chiave), nome: x.nome, n: x.n }))} />
      </div>

      {filtriAttivi.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Filtri attivi:</span>
          {filtriAttivi.map((f) => (
            <Button key={f.testo} size="sm" variant="outline" onClick={f.togli} title="Togli questo filtro">{f.testo} <span aria-hidden className="ml-1.5">✕</span></Button>
          ))}
          {filtriAttivi.length > 1 && (
            <Button size="sm" variant="outline" onClick={() => { setTipologia(null); setOrigine(null); scegli(setSonda, null); }}>Togli tutti</Button>
          )}
        </div>
      )}

      <Pannello
        titolo={NOME_VISTA[vista]}
        conteggio={dati?.totale}
        corpoClassName="p-0"
        azioni={
          <>
            {(Object.keys(NOME_VISTA) as Vista[]).map((v) => (
              <Button key={v} size="sm" variant={vista === v ? "default" : "outline"} onClick={() => scegli(setVista, v)}>
                {NOME_VISTA[v]}{conta(v) !== undefined && <span className="ml-1.5 font-mono">{conta(v)}</span>}
              </Button>
            ))}
            <span aria-hidden className="h-6 w-px bg-border" />
            <form onSubmit={cercaOra} className="flex items-center gap-1.5">
              <Input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Host o testo" aria-label="Cerca per host o testo dell'avviso" className="h-7 w-56" />
              <Button type="submit" size="sm" variant="outline">Cerca</Button>
              {cerca && <Button type="button" size="sm" variant="outline" onClick={() => { setScritto(""); scegli(setCerca, ""); }}>Togli</Button>}
            </form>
            <Pagination inTesta page={pagina} totalPages={pagine} onPageChange={(p) => { setPagina(p); setAperta(null); }} total={dati?.totale ?? 0} />
          </>
        }
      >
        {errore !== null ? (
          <div className="p-3"><LoadError what="gli avvisi di rete" message={errore} onRetry={() => void carica()} /></div>
        ) : dati === null ? (
          <p className="p-3 text-sm text-muted-foreground" role="status">Carico gli avvisi…</p>
        ) : dati.righe.length === 0 ? (
          <div className="p-3">
            <Vuoto
              titolo={filtriAttivi.length > 0 ? "Niente con questi filtri" : cerca ? "Niente con questa ricerca" : vista === "da_guardare" ? "Niente da guardare" : vista === "informative" ? "Nessuna informativa nel periodo" : "Nessun avviso chiuso nel periodo"}
              testo="Gli avvisi arrivano dalle sonde con l'analisi attiva: IPAM le legge ogni 5 minuti."
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Gravità</TableHead><TableHead>Cosa è stato visto</TableHead><TableHead>Tipologia</TableHead><TableHead>Chi</TableHead><TableHead>Verso</TableHead>
                <TableHead>Sonda</TableHead><TableHead className="text-right">Volte</TableHead><TableHead>Ultima</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.righe.map((a) => {
                const aperto = aperta === a.id;
                return (
                  <Fragment key={a.id}>
                    <TableRow className={cn("cursor-pointer", aperto && "bg-muted/50")} onClick={() => setAperta(aperto ? null : a.id)} aria-expanded={aperto}>
                      <TableCell><GravitaAvviso gravita={a.gravita} /></TableCell>
                      <TableCell className="max-w-lg font-medium whitespace-normal">{cosa(a)}</TableCell>
                      <TableCell>{NOME_TIPOLOGIA[a.tipologia]}</TableCell>
                      <TableCell><Indirizzo ip={a.client} nomi={dati.nomi} /></TableCell>
                      <TableCell>
                        <div className="flex items-baseline gap-0.5">
                          <Indirizzo ip={a.server} nomi={dati.nomi} />
                          {a.porta > 0 && <span className="font-mono text-[13px] text-muted-foreground">:{a.porta}</span>}
                        </div>
                      </TableCell>
                      <TableCell className="text-[13px]">{a.sonde.length === 0 ? "—" : a.sonde.map(nomeSonda).join(", ")}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{a.volte.toLocaleString("it-IT")}</TableCell>
                      <TableCell><TempoRelativo data={a.ultima_vista} /></TableCell>
                    </TableRow>
                    {aperto && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={8} className="whitespace-normal">
                          <dl className="grid grid-cols-5 gap-3 text-sm">
                            <div><dt className="text-[13px] text-muted-foreground">Numero della firma</dt><dd className="font-mono font-semibold">{a.sid}</dd></div>
                            <div><dt className="text-[13px] text-muted-foreground">Categoria</dt><dd>{a.gruppo === "avviso" ? "Avviso" : "Informativa"}</dd></div>
                            <div><dt className="text-[13px] text-muted-foreground">Protocollo</dt><dd className="font-mono">{a.app_proto || protoPorta(a.proto, a.porta)}</dd></div>
                            <div><dt className="text-[13px] text-muted-foreground">Prima e ultima volta</dt><dd><TempoRelativo data={a.prima_vista} /> · <TempoRelativo data={a.ultima_vista} /></dd></div>
                            <div><dt className="text-[13px] text-muted-foreground">Stato attuale</dt><dd className="font-semibold">{NOME_STATO_AVVISO[a.stato]}</dd></div>
                          </dl>
                          {admin && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <Button size="sm" variant="outline" disabled={inCorso || a.stato === "visto"} onClick={() => void segna(a.id, "visto")}>Visto</Button>
                              <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void segna(a.id, "falso_positivo")}>Falso positivo</Button>
                              <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void segna(a.id, "chiuso")}>Chiudi</Button>
                              <span aria-hidden className="h-6 w-px bg-border" />
                              <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void spegni(a.sid)}>Spegni questa regola</Button>
                              <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void unaVoltaOra(a.sid)}>Solo una volta all&apos;ora</Button>
                              <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void maiPerHost(a.sid, a.client)}>Mai per questo host</Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
