"use client";

/**
 * Pagina «Regole» (09/12/2026, tavola approvata da Riccardo): le sonde e il loro stato, le fonti, le nostre scelte, la ricerca di una firma.
 * Ogni modifica si salva subito (`PUT /api/traffico/regole`); l'invio alle sonde parte solo dal pulsante, con conferma.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock, Lock, Minus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { NOME_FONTE_REGOLE, NOME_STATO_FIRMA, NOME_STATO_REGOLE, statoFirma, type StatoRegoleCollector } from "@/lib/traffico/frasi";
import type { FirmaRiga, Scelte, StatoRegoleCompleto } from "@/lib/traffico/regole";
import { cn } from "@/lib/utils";

const JSON_H = { "Content-Type": "application/json" };
const ICONA_STATO: Record<StatoRegoleCollector, ReactNode> = {
  allineato: <Check aria-hidden className="size-4" />,
  da_allineare: <Clock aria-hidden className="size-4" />,
  in_applicazione: <Clock aria-hidden className="size-4 animate-pulse motion-reduce:animate-none" />,
  errore: <TriangleAlert aria-hidden className="size-4" />,
  senza_suricata: <Minus aria-hidden className="size-4" />,
  non_accetta: <Lock aria-hidden className="size-4" />,
};
const NOME_ESITO: Record<string, string> = {
  in_applicazione: "inviate, la sonda le sta applicando", riprova_dopo: "sta già applicando, riprova fra poco", rifiutato: "regole rifiutate dalla sonda",
  non_accetta: "non accetta modifiche", versione_non_maggiore: "ha già questa versione o una più recente", gettone_rifiutato: "ha rifiutato l'autorizzazione",
  senza_gettone: "manca l'autorizzazione per scrivere", senza_suricata: "analisi spenta", senza_scelte: "non c'è ancora niente da inviare",
  non_trovato: "sonda non trovata", errore: "invio non riuscito",
};
interface EsitoInvio { collector_id: number; esito: string; errore?: string; motivi?: string[] }
type Elenco = "spente" | "accese" | "soglie" | "soppressioni" | "nostre";
const RIGHE: { chiave: Elenco; titolo: string }[] = [
  { chiave: "spente", titolo: "Spente" },
  { chiave: "accese", titolo: "Riaccese" },
  { chiave: "soglie", titolo: "Una volta all'ora" },
  { chiave: "soppressioni", titolo: "Mai per un host" },
  { chiave: "nostre", titolo: "Regole scritte da noi" },
];
const SID_NOSTRA = /(?<![A-Za-z0-9_])sid\s*:\s*(\d+)\s*;/i;
const tronca = (t: string, n = 70): string => (t.length > n ? `${t.slice(0, n)}…` : t);
const durata = (s: number): string => (s === 3600 ? "ora" : s % 3600 === 0 ? `${s / 3600} ore` : s % 60 === 0 ? `${s / 60} minuti` : `${s} secondi`);

export function RegoleClient({ admin }: { admin: boolean }) {
  const [stato, setStato] = useState<StatoRegoleCompleto | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [motivi, setMotivi] = useState<string[]>([]);
  const [occupato, setOccupato] = useState(false);
  const [conferma, setConferma] = useState(false);
  const [esiti, setEsiti] = useState<EsitoInvio[] | null>(null);
  const [cambiaReti, setCambiaReti] = useState<string | null>(null);
  const [aperto, setAperto] = useState<Elenco | null>(null);
  const [testi, setTesti] = useState<Record<number, string>>({});
  const [nuovaRegola, setNuovaRegola] = useState("");
  // cerca una firma
  const [cerca, setCerca] = useState("");
  const [scritto, setScritto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [firme, setFirme] = useState<{ righe: FirmaRiga[]; totale: number; per_pagina: number } | null>(null);
  const [erroreFirme, setErroreFirme] = useState<string | null>(null);

  const carica = useCallback(async () => {
    const r = await fetchJson<StatoRegoleCompleto>("/api/traffico/regole", { cache: "no-store" });
    if (r.ok) { setStato(r.data); setErrore(null); } else setErrore(r.message);
  }, []);
  useEffect(() => { void carica(); }, [carica]);

  const caricaFirme = useCallback(async () => {
    if (!cerca) { setFirme(null); return; }
    const r = await fetchJson<{ righe: FirmaRiga[]; totale: number; per_pagina: number }>(`/api/traffico/firme?${new URLSearchParams({ cerca, pagina: String(pagina) })}`, { cache: "no-store" });
    if (r.ok) { setFirme(r.data); setErroreFirme(null); } else setErroreFirme(r.message);
  }, [cerca, pagina]);
  useEffect(() => { void caricaFirme(); }, [caricaFirme]);

  // Mentre una sonda applica le regole la tabella si rilegge ogni 10 secondi.
  const inApplicazione = stato?.collector.some((c) => c.stato === "in_applicazione") ?? false;
  useEffect(() => {
    if (!inApplicazione) return;
    const t = setInterval(() => void carica(), 10_000);
    return () => clearInterval(t);
  }, [inApplicazione, carica]);

  // Il testo delle firme nominate nelle scelte che si stanno guardando (una lettura per numero, solo a elenco aperto).
  useEffect(() => {
    if (!stato || !aperto || aperto === "nostre") return;
    const l = stato.scelte[aperto] as (string | { sid: number })[];
    const sids = [...new Set(l.map((v) => (typeof v === "string" ? Number(v) : v.sid)).filter((n) => Number.isInteger(n) && n > 0))].filter((n) => !(n in testi)).slice(0, 40);
    if (sids.length === 0) return;
    let vivo = true;
    void Promise.all(sids.map(async (n) => {
      const r = await fetchJson<{ righe: FirmaRiga[] }>(`/api/traffico/firme?cerca=${n}`, { cache: "no-store" });
      return [n, r.ok ? (r.data.righe.find((f) => f.sid === n)?.testo ?? "") : ""] as const;
    })).then((coppie) => { if (vivo) setTesti((t) => ({ ...t, ...Object.fromEntries(coppie) })); });
    return () => { vivo = false; };
  }, [stato, aperto, testi]);

  /** Salva le scelte subito; mostra i motivi dell'API se le rifiuta. Vero se salvate. */
  const salva = async (nuove: Scelte): Promise<boolean> => {
    setOccupato(true);
    const r = await fetchJson<{ ok: boolean; versione: number }>("/api/traffico/regole", { method: "PUT", headers: JSON_H, body: JSON.stringify(nuove) });
    setOccupato(false);
    if (!r.ok) {
      const m = (r.body as { motivi?: string[] } | null | undefined)?.motivi;
      setMotivi(Array.isArray(m) && m.length > 0 ? m : [r.message]);
      return false;
    }
    setMotivi([]);
    await Promise.all([carica(), caricaFirme()]);
    return true;
  };
  const cambia = (f: (s: Scelte) => Scelte) => { if (stato) void salva(f(structuredClone(stato.scelte))); };
  const toglieSid = (s: Scelte, sid: number): Scelte => ({ ...s, spente: s.spente.filter((x) => x !== String(sid)), accese: s.accese.filter((x) => x !== String(sid)) });
  const spegni = (sid: number) => cambia((s) => ({ ...toglieSid(s, sid), spente: [...toglieSid(s, sid).spente, String(sid)] }));
  const riaccendi = (sid: number) => cambia((s) => ({ ...toglieSid(s, sid), accese: [...toglieSid(s, sid).accese, String(sid)] }));

  const invia = async () => {
    setConferma(false);
    setOccupato(true);
    const r = await fetchJson<{ esiti: EsitoInvio[] }>("/api/traffico/regole/invia", { method: "POST", headers: JSON_H, body: JSON.stringify({}) });
    setOccupato(false);
    if (!r.ok) { toast.error(r.message); return; }
    setEsiti(r.data.esiti);
    await carica();
  };

  if (errore !== null) return <LoadError what="le regole" message={errore} onRetry={() => void carica()} />;
  if (!stato) return <p className="text-sm text-muted-foreground" role="status">Carico le regole…</p>;

  const sc = stato.scelte;
  const conSuricata = stato.collector.filter((c) => c.stato !== "senza_suricata");
  const daAllineare = stato.collector.some((c) => c.stato === "da_allineare");
  const nomeSonda = (id: number): string => stato.collector.find((c) => c.id === id)?.nome ?? `Sonda ${id}`;
  const conta = (k: Elenco): number => sc[k].length;
  const descrivi = (sid: number): ReactNode => (
    <>
      <span className="font-mono font-semibold">{sid}</span>
      {testi[sid] && <span className="ml-2 text-muted-foreground">{testi[sid]}</span>}
    </>
  );
  const cercaOra = (e: FormEvent) => { e.preventDefault(); setCerca(scritto.trim()); setPagina(1); };

  return (
    <div className="space-y-4">
      <Pannello
        titolo="Regole"
        sottotitolo="Quali avvisi di rete le sonde devono segnalare. Le modifiche valgono dopo «Invia alle sonde»."
        azioni={
          <>
            <span className="rounded-md bg-muted px-2 py-1 font-mono text-[13px] font-semibold">Versione {stato.versione}</span>
            {daAllineare && <span className="rounded-md border-2 border-foreground px-2 py-0.5 text-[13px] font-semibold">modificata e non ancora inviata</span>}
            {admin && <Button size="sm" disabled={occupato || conSuricata.length === 0 || stato.versione === 0} onClick={() => { setEsiti(null); setConferma(true); }}>Invia alle sonde</Button>}
          </>
        }
      >
        {conferma && (
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-foreground px-3 py-2 text-sm" role="alertdialog" aria-label="Conferma dell'invio">
            <span className="font-semibold">Mandare le regole a tutte le sonde? Le sonde riavviano l&apos;analisi: circa un minuto senza avvisi.</span>
            <Button size="sm" disabled={occupato} onClick={() => void invia()}>Invia</Button>
            <Button size="sm" variant="outline" onClick={() => setConferma(false)}>Annulla</Button>
          </div>
        )}
        {esiti && (
          <ul className="mb-3 space-y-1 rounded-lg border px-3 py-2 text-sm" aria-label="Esito dell'invio">
            {esiti.length === 0 && <li>Nessuna sonda a cui mandare le regole.</li>}
            {esiti.map((e) => (
              <li key={e.collector_id}>
                <span className="font-semibold">{nomeSonda(e.collector_id)}</span>: {NOME_ESITO[e.esito] ?? e.esito}
                {e.errore && e.esito !== "riprova_dopo" && <span className="text-muted-foreground"> ({tronca(e.errore, 120)})</span>}
                {e.motivi && e.motivi.length > 0 && <span className="block text-[13px] text-muted-foreground">{e.motivi.join(" · ")}</span>}
              </li>
            ))}
          </ul>
        )}
        {stato.collector.length === 0 ? (
          <Vuoto titolo="Nessuna sonda registrata" testo="Le regole arrivano alle sonde registrate nella pagina Traffico, scheda «Collector e controlli»." />
        ) : conSuricata.length === 0 ? (
          <Vuoto titolo="Nessuna sonda ha l'analisi attiva" testo="Finché una sonda non ha l'analisi degli avvisi accesa, queste regole non hanno a chi arrivare." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sonda</TableHead><TableHead>Stato</TableHead>
                <TableHead className="text-right">Caricate</TableHead><TableHead className="text-right">Fallite</TableHead><TableHead>Ultima applicazione</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stato.collector.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold">{c.nome}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap">{ICONA_STATO[c.stato]}{NOME_STATO_REGOLE[c.stato]}</span>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{c.caricate ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{c.fallite ?? "—"}</TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    {c.stato === "errore" && c.errore ? (
                      <span title={c.errore}>regole di prima tenute: <span className="text-muted-foreground">{tronca(c.errore)}</span></span>
                    ) : <TempoRelativo data={c.applicata_il} />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>

      {motivi.length > 0 && (
        <div className="rounded-lg border-2 border-foreground px-3 py-2 text-sm" role="alert">
          <p className="flex items-center gap-1.5 font-semibold"><TriangleAlert aria-hidden className="size-4" />Le regole non sono state salvate</p>
          <ul className="mt-1 list-disc pl-5">{motivi.map((m, i) => <li key={`${i}-${m}`}>{m}</li>)}</ul>
        </div>
      )}

      <Pannello titolo="Fonti e reti interne" sottotitolo="Da dove arrivano le regole e quali reti si considerano «di casa».">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="mb-2 text-sm font-semibold">Fonti</p>
            <ul className="space-y-1.5">
              {Object.entries(NOME_FONTE_REGOLE).map(([k, nome]) => (
                <li key={k}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={sc.fonti.includes(k)} disabled={!admin || occupato}
                      onCheckedChange={(v) => cambia((s) => ({ ...s, fonti: v ? [...s.fonti, k] : s.fonti.filter((x) => x !== k) }))} />
                    {nome}
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Reti interne: {sc.home_net.length === 0 ? "prese da IPAM" : "scritte a mano"}</p>
            {cambiaReti === null ? (
              <>
                <p className="font-mono text-[13px] break-all">{stato.home_net_effettiva.join(", ")}</p>
                {admin && <Button size="sm" variant="outline" className="mt-2" onClick={() => setCambiaReti(sc.home_net.join("\n"))}>cambia</Button>}
              </>
            ) : (
              <div className="space-y-2">
                <Textarea value={cambiaReti} onChange={(e) => setCambiaReti(e.target.value)} rows={5} className="font-mono" aria-label="Reti interne, una per riga" />
                <p className="text-[13px] text-muted-foreground">Una rete per riga. Vuoto: si tornano a usare quelle di IPAM.</p>
                <div className="flex gap-2">
                  <Button size="sm" disabled={occupato} onClick={async () => {
                    const reti = cambiaReti.split("\n").map((x) => x.trim()).filter(Boolean);
                    if (await salva({ ...sc, home_net: reti })) setCambiaReti(null);
                  }}>Salva le reti</Button>
                  <Button size="sm" variant="outline" onClick={() => setCambiaReti(null)}>Annulla</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Pannello>

      <Pannello titolo="Le nostre scelte" sottotitolo="Quello che abbiamo cambiato rispetto alle regole di serie." corpoClassName="p-0">
        <ul className="divide-y">
          {RIGHE.map(({ chiave, titolo }) => (
            <li key={chiave} className="px-3.5 py-2.5">
              <div className="flex items-center gap-3 text-sm">
                <span className="w-56 font-semibold">{titolo}</span>
                <span className="w-12 font-mono tabular-nums">{conta(chiave)}</span>
                {conta(chiave) > 0 && (
                  <Button size="sm" variant="link" className="h-auto p-0 text-cian-testo underline" onClick={() => setAperto(aperto === chiave ? null : chiave)} aria-expanded={aperto === chiave}>
                    {aperto === chiave ? "chiudi" : "vedi"}
                  </Button>
                )}
              </div>
              {aperto === chiave && conta(chiave) > 0 && (
                <ul className="mt-2 space-y-1 border-l-2 pl-3 text-sm">
                  {chiave === "spente" || chiave === "accese" ? sc[chiave].map((v) => (
                    <li key={v} className="flex items-center justify-between gap-3">
                      <span>{/^\d+$/.test(v) ? descrivi(Number(v)) : <span className="font-mono">{v}</span>}</span>
                      {admin && <Button size="sm" variant="outline" disabled={occupato} onClick={() => cambia((s) => ({ ...s, [chiave]: s[chiave].filter((x) => x !== v) }))}>Togli</Button>}
                    </li>
                  )) : chiave === "soglie" ? sc.soglie.map((v, i) => (
                    <li key={`${v.sid}-${v.tipo}-${v.per}-${i}`} className="flex items-center justify-between gap-3">
                      <span>{descrivi(v.sid)}<span className="ml-2 text-muted-foreground">{v.volte} {v.volte === 1 ? "volta" : "volte"} ogni {durata(v.secondi)}, {v.per === "by_src" ? "per chi la apre" : "per chi la riceve"}</span></span>
                      {admin && <Button size="sm" variant="outline" disabled={occupato} onClick={() => cambia((s) => ({ ...s, soglie: s.soglie.filter((_, j) => j !== i) }))}>Togli</Button>}
                    </li>
                  )) : chiave === "soppressioni" ? sc.soppressioni.map((v, i) => (
                    <li key={`${v.sid}-${v.per}-${v.ip}-${i}`} className="flex items-center justify-between gap-3">
                      <span>{descrivi(v.sid)}<span className="ml-2 text-muted-foreground">mai per <span className="font-mono">{v.ip}</span>, {v.per === "by_src" ? "quando la apre" : "quando la riceve"}</span></span>
                      {admin && <Button size="sm" variant="outline" disabled={occupato} onClick={() => cambia((s) => ({ ...s, soppressioni: s.soppressioni.filter((_, j) => j !== i) }))}>Togli</Button>}
                    </li>
                  )) : sc.nostre.map((r, i) => {
                    const sid = Number(SID_NOSTRA.exec(r)?.[1]);
                    return (
                      <li key={`${sid}-${i}`} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 font-mono text-[13px] break-all" title={r}>{r}</span>
                        {admin && <Button size="sm" variant="outline" disabled={occupato} onClick={() => cambia((s) => ({ ...s, nostre: s.nostre.filter((_, j) => j !== i) }))}>Togli</Button>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {chiave === "nostre" && admin && (
                <div className="mt-2 flex items-start gap-2">
                  <Textarea value={nuovaRegola} onChange={(e) => setNuovaRegola(e.target.value)} rows={2} className="font-mono text-[13px]" placeholder="Una regola scritta da noi, su una riga sola" aria-label="Nuova regola scritta da noi" />
                  <Button size="sm" disabled={occupato || !nuovaRegola.trim()} onClick={async () => { if (await salva({ ...sc, nostre: [...sc.nostre, nuovaRegola.trim()] })) { setNuovaRegola(""); setAperto("nostre"); } }}>Aggiungi</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Pannello>

      <Pannello
        titolo="Cerca una firma"
        sottotitolo="Una firma è un controllo che la sonda fa sul traffico. Cerca per numero o per testo."
        corpoClassName="p-0"
        azioni={
          <>
            <form onSubmit={cercaOra} className="flex items-center gap-1.5">
              <Input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Numero o testo" aria-label="Cerca una firma per numero o testo" className="h-7 w-64" />
              <Button type="submit" size="sm" variant="outline">Cerca</Button>
            </form>
            <Pagination inTesta page={pagina} totalPages={Math.max(1, Math.ceil((firme?.totale ?? 0) / (firme?.per_pagina ?? 50)))} onPageChange={setPagina} total={firme?.totale ?? 0} />
          </>
        }
      >
        {erroreFirme !== null ? (
          <div className="p-3"><LoadError what="le firme" message={erroreFirme} onRetry={() => void caricaFirme()} /></div>
        ) : !cerca ? (
          <p className="p-3 text-sm text-muted-foreground">Scrivi un numero o una parola per vedere le firme.</p>
        ) : firme === null ? (
          <p className="p-3 text-sm text-muted-foreground" role="status">Cerco…</p>
        ) : firme.righe.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessuna firma trovata" testo="Le firme arrivano dalle sonde con l'analisi attiva, dopo che hanno caricato le regole." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Numero</TableHead><TableHead>Testo</TableHead><TableHead>Stato</TableHead>{admin && <TableHead className="text-right"> </TableHead>}</TableRow>
            </TableHeader>
            <TableBody>
              {firme.righe.map((f) => {
                const st = statoFirma(f);
                return (
                  <TableRow key={f.sid}>
                    <TableCell className="font-mono font-semibold">{f.sid}</TableCell>
                    <TableCell className={cn("max-w-xl whitespace-normal")}>{f.testo}</TableCell>
                    <TableCell className="whitespace-nowrap">{NOME_STATO_FIRMA[st]}</TableCell>
                    {admin && (
                      <TableCell className="text-right">
                        {st === "accesa" ? <Button size="sm" variant="outline" disabled={occupato} onClick={() => spegni(f.sid)}>Spegni</Button>
                          : st === "spenta_di_serie" ? <Button size="sm" variant="outline" disabled={occupato} onClick={() => riaccendi(f.sid)}>Riaccendi</Button>
                          : <Button size="sm" variant="outline" disabled={occupato} onClick={() => cambia((s) => toglieSid(s, f.sid))}>Togli la scelta</Button>}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
