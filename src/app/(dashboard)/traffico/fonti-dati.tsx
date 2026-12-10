"use client";

/**
 * Pannello «Da dove arrivano i dati» (10/12/2026, tavola approvata): una riga per sonda e per apparato che manda flussi.
 * Le due provenienze si distinguono per forma (riquadro vuoto ▣ / pieno ■), non per colore.
 */
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pannello, TempoRelativo } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { formattaByte } from "@/lib/traffico/frasi";
import type { FonteDati, FontiDati as Dati } from "@/lib/traffico/fonti";
import { cn } from "@/lib/utils";
import { protocollo } from "./apparati-flussi";

const PERIODI = [{ g: 0, testo: "Ultima ora" }, { g: 1, testo: "Oggi" }, { g: 7, testo: "7 giorni" }, { g: 30, testo: "30 giorni" }];
const SEGNO = "inline-flex items-center rounded-md border px-1.5 text-[13px] font-semibold whitespace-nowrap";

function cosaDa(f: FonteDati): string {
  if (f.tipo === "copia") return f.avvisi ? "Coppie, nomi, avvisi di rete" : "Coppie e nomi";
  return f.campionamento > 1 ? "Solo coppie e volumi (stimati)" : "Solo coppie e volumi";
}
const quota = (byte: number, totale: number): string => {
  const p = (byte / totale) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

export function FontiDatiPannello({ onVedi }: { onVedi: (raccolto: string) => void }) {
  const [giorni, setGiorni] = useState(1);
  const [dati, setDati] = useState<Dati | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const carica = useCallback(async () => {
    const r = await fetchJson<Dati>(`/api/traffico/fonti?giorni=${giorni}`, { cache: "no-store" });
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
  }, [giorni]);
  useEffect(() => { void carica(); }, [carica]);
  const massimo = Math.max(1, ...(dati?.fonti ?? []).map((f) => f.byte ?? 0));

  return (
    <Pannello
      titolo="Da dove arrivano i dati"
      conteggio={dati?.fonti.length}
      corpoClassName="p-0"
      sottotitolo="Le sonde ascoltano la copia del traffico; gli apparati raccontano i flussi (NetFlow, IPFIX, sFlow) a una sonda."
      azioni={PERIODI.map((p) => <Button key={p.g} size="sm" variant={giorni === p.g ? "default" : "outline"} onClick={() => setGiorni(p.g)}>{p.testo}</Button>)}
    >
      {errore !== null && dati === null ? (
        <div className="p-3"><LoadError what="le fonti dei dati" message={errore} onRetry={() => void carica()} /></div>
      ) : dati === null ? (
        <p className="p-3 text-sm text-muted-foreground" role="status">Carico le fonti…</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fonte</TableHead><TableHead>Come arriva</TableHead><TableHead>Cosa dà</TableHead>
                <TableHead className="w-[28%]">Volume nel periodo</TableHead><TableHead className="text-right">Quota</TableHead><TableHead>Ultimo dato</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.fonti.map((f) => (
                <TableRow key={`${f.collector_id}|${f.chiave}|${f.fonte}`} className={cn(!f.attivo && "text-muted-foreground")}>
                  <TableCell className={cn("font-semibold", f.tipo === "flussi" && "pl-8")}>
                    {f.tipo === "flussi" && <span aria-hidden className="mr-1.5 text-muted-foreground">↳</span>}
                    {f.nome}
                    {f.tipo === "flussi" && f.nome !== f.indirizzo && <span className="ml-1.5 font-mono text-[13px] font-normal text-muted-foreground">{f.indirizzo}</span>}
                    {!f.attivo && <span className="ml-1.5 text-[13px] font-normal">spenta a mano</span>}
                  </TableCell>
                  <TableCell>
                    {f.tipo === "copia"
                      ? <span className={cn(SEGNO, "border-foreground/70 bg-card")}>▣ Copia del traffico</span>
                      : <span className="flex flex-wrap items-center gap-1.5">
                          <span className={cn(SEGNO, "border-[#0D2537] bg-[#0D2537] text-white")}>■ Flussi da apparato</span>
                          <span className="text-[13px] text-muted-foreground">{protocollo(f)}{f.campionamento > 1 ? `, 1 su ${f.campionamento.toLocaleString("it-IT")}` : ""}</span>
                        </span>}
                  </TableCell>
                  <TableCell>{cosaDa(f)}</TableCell>
                  <TableCell>
                    {f.byte === null ? <span className="text-[13px] text-muted-foreground" title="I byte degli apparati si tengono per giorno: scegli «Oggi».">—</span> : (
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 flex-1"><span className="block h-full rounded-sm bg-foreground/55" style={{ width: `${f.byte > 0 ? Math.max(1, Math.round((f.byte / massimo) * 100)) : 0}%` }} /></span>
                        <span className="w-20 shrink-0 text-right font-mono tabular-nums">{formattaByte(f.byte)}</span>
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{f.byte === null || dati.totale <= 0 ? "—" : quota(f.byte, dati.totale)}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      {f.indietro && <span className={cn(SEGNO, "border-[#C9A800] bg-[#FFD400] text-[#0D2537]")} title={f.tipo === "copia" ? "IPAM non riesce a leggerla da più di 15 minuti." : "Non manda flussi da più di 15 minuti."}>▲</span>}
                      {f.ultimo ? <TempoRelativo data={f.ultimo} /> : "mai"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => onVedi(f.chiave)} title="Apre «Chi parla con chi» solo col traffico raccolto da questa fonte">Vedi il traffico</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="border-t px-3 py-2 text-[13px] text-muted-foreground">
            Lo stesso traffico visto da due fonti è contato una volta sola: per questo le quote, sommate, possono superare il 100%.
            {dati.totale > 0 && <> Totale del periodo: <span className="font-mono font-semibold text-foreground">{formattaByte(dati.totale)}</span>.</>}
          </p>
        </>
      )}
    </Pannello>
  );
}
