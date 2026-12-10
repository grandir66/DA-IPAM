"use client";

/**
 * Pagina «Valori riservati» (10/12/2026, tavola approvata da Riccardo). Solo amministratori. Lo stato e l'interruttore, le sonde,
 * l'elenco dei valori visti in chiaro (MAI il valore né l'impronta intera), la finestra «Mostra» (con motivo) e il registro delle richieste.
 * Di `riservati.ts` si importano solo i TIPI: la logica tocca il database e non entra nel browser.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock, Lock, LockOpen, Minus, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { Pannello, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { parseDbDate, FUSO_UTENTI } from "@/lib/db-date";
import {
  cosaMancaRiservati, ETICHETTA_BREVE_RISERVATI, FRASI_RISERVATI, NOME_AZIONE_RICHIESTA, RAGIONE_NON_MOSTRABILE, siglaTipoRiservato,
  stessoValoreSu, type StatoRiservatiCollector,
} from "@/lib/traffico/frasi";
import type { Richiesta, RigaRiservato, RiepilogoPagina, StatoRiservatiCompleto } from "@/lib/traffico/riservati";
import { CambioDialog } from "./cambio-dialog";
import { MostraDialog } from "./mostra-dialog";

type Risposta = StatoRiservatiCompleto & RiepilogoPagina & { righe: RigaRiservato[]; totale: number; pagina: number; per_pagina: number };
interface RispostaRegistro { righe: Richiesta[]; totale: number; pagina: number; per_pagina: number }

const ICONA_SONDA: Record<StatoRiservatiCollector, ReactNode> = {
  acceso: <Check aria-hidden className="size-4" />,
  spento: <Minus aria-hidden className="size-4" />,
  da_accendere: <Clock aria-hidden className="size-4" />,
  da_spegnere: <TriangleAlert aria-hidden className="size-4" />,
};

/** Un orario del database (UTC, senza fuso) in ora italiana. */
function ora(s: string): string {
  const d = parseDbDate(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function RiservatiClient({ admin }: { admin: boolean }) {
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [cerca, setCerca] = useState("");
  const [scritto, setScritto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [registro, setRegistro] = useState<RispostaRegistro | null>(null);
  const [erroreRegistro, setErroreRegistro] = useState<string | null>(null);
  const [paginaRegistro, setPaginaRegistro] = useState(1);
  const [cambio, setCambio] = useState<"accendi" | "spegni" | null>(null);
  const [mostra, setMostra] = useState<RigaRiservato | null>(null);

  const carica = useCallback(async () => {
    if (!admin) return;
    const q = new URLSearchParams({ pagina: String(pagina) });
    if (cerca) q.set("cerca", cerca);
    const r = await fetchJson<Risposta>(`/api/traffico/riservati?${q.toString()}`, { cache: "no-store" });
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
  }, [admin, cerca, pagina]);
  useEffect(() => { void carica(); }, [carica]);

  const caricaRegistro = useCallback(async () => {
    if (!admin) return;
    const r = await fetchJson<RispostaRegistro>(`/api/traffico/riservati/richieste?pagina=${paginaRegistro}`, { cache: "no-store" });
    if (r.ok) { setRegistro(r.data); setErroreRegistro(null); } else setErroreRegistro(r.message);
  }, [admin, paginaRegistro]);
  useEffect(() => { void caricaRegistro(); }, [caricaRegistro]);

  const ricarica = () => { void carica(); void caricaRegistro(); };

  if (!admin) return <Vuoto titolo={FRASI_RISERVATI.riservata} />;
  if (errore !== null && dati === null) return <LoadError what="i valori riservati" message={errore} onRetry={() => void carica()} />;
  if (!dati) return <p className="text-sm text-muted-foreground" role="status">Carico i valori riservati…</p>;

  const accesi = dati.collector.filter((c) => c.stato === "acceso").length;
  const daAccendere = dati.collector.filter((c) => c.stato === "da_accendere").length;
  const daSpegnere = dati.collector.filter((c) => c.stato === "da_spegnere").length;
  const stato = dati.stato;
  const pieno = stato === "acceso";
  const cercaOra = (e: FormEvent) => { e.preventDefault(); setCerca(scritto.trim()); setPagina(1); };
  const pagine = Math.max(1, Math.ceil(dati.totale / (dati.per_pagina || 1)));
  const pagineRegistro = registro ? Math.max(1, Math.ceil(registro.totale / (registro.per_pagina || 1))) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3.5 py-3">
        <span className={`inline-flex items-center gap-1.5 rounded-md border-2 border-foreground px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${pieno ? "bg-foreground text-background" : ""}`}>
          {stato === "acceso" ? <LockOpen aria-hidden className="size-4" /> : stato === "spento" ? <Lock aria-hidden className="size-4" />
            : stato === "da_completare" ? <TriangleAlert aria-hidden className="size-4" /> : <Clock aria-hidden className="size-4" />}
          {ETICHETTA_BREVE_RISERVATI[stato]}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {dati.acceso && dati.ultima_accensione && <>Acceso il {ora(dati.ultima_accensione.quando)} da {dati.ultima_accensione.utente_nome}. </>}
          {dati.acceso && <>{accesi} {accesi === 1 ? "sonda accesa" : "sonde accese"}, {daAccendere} da accendere.</>}
          {!dati.acceso && daSpegnere > 0 && <>{daSpegnere} {daSpegnere === 1 ? "sonda" : "sonde"} da spegnere.</>}
          {stato === "spento" && FRASI_RISERVATI.spentoNiente}
        </span>
        <div className="ml-auto">
          {dati.acceso
            ? <Button variant="outline" onClick={() => setCambio("spegni")}>{FRASI_RISERVATI.spegni}</Button>
            : <Button disabled={stato === "in_spegnimento"} onClick={() => setCambio("accendi")}>{FRASI_RISERVATI.accendi}</Button>}
        </div>
      </div>

      <Pannello titolo="Sonde" corpoClassName="p-0">
        {dati.collector.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessuna sonda registrata" /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sonda</TableHead><TableHead>Sede</TableHead><TableHead>Stato</TableHead><TableHead>Cosa manca</TableHead>
                <TableHead className="text-right">Non cifrati</TableHead><TableHead className="text-right">Scartati</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.collector.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold">{c.nome}</TableCell>
                  <TableCell>{c.sede || "—"}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap">{ICONA_SONDA[c.stato]}{c.etichetta}</span>
                  </TableCell>
                  <TableCell className="whitespace-normal">{cosaMancaRiservati(c) ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{c.falliti ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{c.scartati ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>

      {dati.acceso && (
        <Pannello
          titolo="Valori visti in chiaro sulla rete"
          sottotitolo="Il valore si vede solo con «Mostra», dopo aver detto perché."
          conteggio={dati.totale}
          corpoClassName="p-0"
          azioni={
            <>
              <form onSubmit={cercaOra} className="flex items-center gap-1.5">
                <Input value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder="Indirizzo o protocollo" aria-label="Cerca per indirizzo o protocollo" className="h-7 w-64" />
                <Button type="submit" size="sm" variant="outline">Cerca</Button>
              </form>
              <Pagination inTesta page={pagina} totalPages={pagine} onPageChange={setPagina} total={dati.totale} />
            </>
          }
        >
          {dati.righe.length === 0 ? (
            <div className="p-3"><Vuoto titolo={cerca ? "Nessun valore corrisponde alla ricerca" : "Nessun valore visto finora"} /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Protocollo</TableHead><TableHead>Da</TableHead><TableHead>Verso</TableHead><TableHead className="text-right">Porta</TableHead>
                  <TableHead className="text-right">Volte</TableHead><TableHead>Prima volta</TableHead><TableHead>Ultima volta</TableHead><TableHead>Stesso su</TableHead><TableHead>{" "}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dati.righe.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-normal">
                      <span className="font-semibold">{r.etichetta}</span>
                      {r.noto && <span className="ml-2 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[12px] font-semibold whitespace-nowrap"><Lock aria-hidden className="size-3" />di serie</span>}
                    </TableCell>
                    <TableCell className="font-mono">{r.client}</TableCell>
                    <TableCell className="font-mono">{r.server}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.porta}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{r.volte.toLocaleString("it-IT")}</TableCell>
                    <TableCell className="whitespace-nowrap">{ora(r.prima_vista)}</TableCell>
                    <TableCell className="whitespace-nowrap">{ora(r.ultima_vista)}</TableCell>
                    <TableCell className="whitespace-nowrap">{stessoValoreSu(r.stesso_valore_su)}</TableCell>
                    <TableCell className="text-right">
                      {r.mostrabile
                        ? <Button size="sm" variant="outline" onClick={() => setMostra(r)}>Mostra</Button>
                        : <span className="text-[13px] text-muted-foreground">{r.troppo_lungo ? RAGIONE_NON_MOSTRABILE.troppo_lungo : RAGIONE_NON_MOSTRABILE.chiave_vecchia}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Pannello>
      )}

      <Pannello
        titolo="Registro delle richieste"
        sottotitolo={FRASI_RISERVATI.registroSottotitolo}
        conteggio={registro?.totale}
        corpoClassName="p-0"
        azioni={<Pagination inTesta page={paginaRegistro} totalPages={pagineRegistro} onPageChange={setPaginaRegistro} total={registro?.totale ?? 0} />}
      >
        {erroreRegistro !== null ? (
          <div className="p-3"><LoadError what="il registro" message={erroreRegistro} onRetry={() => void caricaRegistro()} /></div>
        ) : registro === null ? (
          <p className="p-3 text-sm text-muted-foreground" role="status">Carico il registro…</p>
        ) : registro.righe.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessuna richiesta nel registro" /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Quando</TableHead><TableHead>Chi</TableHead><TableHead>Azione</TableHead><TableHead>Esito</TableHead><TableHead>Su cosa</TableHead><TableHead>Motivo</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {registro.righe.map((q) => (
                <TableRow key={q.id}>
                  <TableCell className="whitespace-nowrap">{ora(q.quando)}</TableCell>
                  <TableCell>{q.utente_nome}</TableCell>
                  <TableCell className="whitespace-nowrap">{NOME_AZIONE_RICHIESTA[q.azione] ?? q.azione}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap">
                      {q.esito === "riuscita" ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />}
                      {q.esito === "riuscita" ? "Riuscita" : "Fallita"}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono whitespace-nowrap">{q.azione === "mostra" ? `${siglaTipoRiservato(q.tipo)} · ${q.client} → ${q.server}:${q.porta}` : "—"}</TableCell>
                  <TableCell className="max-w-xl whitespace-normal">
                    {q.motivo}
                    {q.esito === "fallita" && q.errore && q.errore !== q.motivo && <span className="text-muted-foreground"> ({q.errore})</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>

      {cambio && <CambioDialog azione={cambio} onChiudi={() => setCambio(null)} onFatto={() => { setCambio(null); setPagina(1); setPaginaRegistro(1); ricarica(); }} />}
      {mostra && <MostraDialog riga={mostra} fatte={dati.mostra_recenti} massimo={dati.mostra_massimo} onChiudi={() => setMostra(null)} onMostrato={ricarica} />}
    </div>
  );
}
