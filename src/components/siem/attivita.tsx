"use client";

/**
 * «SIEM → Attività dei computer» (Riccardo, 17/12/2026, tavola approvata, oggetti 8-10): cosa hanno fatto i Windows con
 * Sysmon. Il clic su un programma apre cosa ha avviato e dove si è collegato.
 */
import { Fragment, useState } from "react";
import Link from "@/components/link";
import { IntestazionePagina, Pannello, Vuoto } from "@/components/shared/console";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PER_PAGINA, TIPI, type Attivita, type TipoAttivita } from "@/lib/siem/sysmon";
import { cn } from "@/lib/utils";
import { Cerca, PERIODI, Pagine, Scelte, Stato, StatoLettura, num, quando, useDatiSiem } from "./pezzi";

type Riga = Attivita & { host: { hostId: number; nome: string } | null };
interface Dati { computer: Array<{ id: string; nome: string; in24h: number }>; conti: Record<TipoAttivita, number>; righe: Riga[] }

const COSA: Record<TipoAttivita, string> = { programmi: "Programma e comando", connessioni: "Programma e destinazione", nomi: "Programma e nome cercato", avvio: "Programma e voce di avvio" };
const VERBO: Record<TipoAttivita, string> = { programmi: "ha avviato", connessioni: "si è collegato a", nomi: "ha cercato", avvio: "ha messo in avvio automatico" };

function Dopo({ a }: { a: Riga }) {
  const { dati, errore } = useDatiSiem<{ righe: Riga[] }>(new URLSearchParams({ vista: "processo", agente: a.agenteId, processo: a.processo ?? "" }).toString());
  return (
    <div className="space-y-2 text-[13.5px]">
      {a.percorso && <p className="break-all font-mono text-[13px]">{a.percorso}</p>}
      {a.cosa && <p className="break-all font-mono text-[13px] whitespace-pre-wrap">{a.cosa}</p>}
      <p className="font-bold">Dopo l&apos;avvio</p>
      {errore ? <p>▲ Non letto: {errore}</p> : !dati ? <p className="text-muted-foreground">Lettura in corso…</p>
      : dati.righe.length === 0 ? <p className="text-muted-foreground">Non ha avviato altri programmi e non si è collegato a niente.</p> : (
        <ul className="space-y-1">
          {dati.righe.map((r, i) => (
            <li key={`${r.id}-${i}`} className="flex gap-3"><span className="shrink-0 font-mono text-[13px] text-muted-foreground">{quando(r.quando)}</span><span className="break-all">{VERBO[r.tipo]} <b>{r.tipo === "programmi" ? r.programma : r.cosa}</b>{r.tipo === "programmi" && r.cosa && <span className="ml-2 font-mono text-[13px] text-muted-foreground">{r.cosa}</span>}</span></li>
          ))}
        </ul>
      )}
      {a.host && <p><Link href={`/hosts/${a.host.hostId}`} className="font-semibold text-cian-testo underline underline-offset-2">Scheda di {a.host.nome}</Link></p>}
    </div>
  );
}

export function AttivitaComputer() {
  const [periodo, setPeriodo] = useState<"24h" | "7g" | "30g">("24h");
  const [tipo, setTipo] = useState<TipoAttivita>("programmi");
  const [computer, setComputer] = useState("");
  const [cerca, setCerca] = useState("");
  const [pagina, setPagina] = useState(0);
  const [aperto, setAperto] = useState<string | null>(null);
  const p = new URLSearchParams({ vista: "attivita", periodo, tipo, pagina: String(pagina) });
  if (computer) p.set("computer", computer);
  if (cerca) p.set("cerca", cerca);
  const { dati, errore, carica } = useDatiSiem<Dati>(p.toString());
  const reimposta = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPagina(0); setAperto(null); };
  const azioni = <Scelte voci={PERIODI} valore={periodo} onCambia={reimposta(setPeriodo)} />;
  const testata = <IntestazionePagina titolo="SIEM · Attività dei computer" sottotitolo="Programmi, connessioni, nomi cercati e avvio automatico dei Windows con Sysmon. Gli eventi restano 30 giorni." azioni={azioni} />;
  if (!dati) return <div className="space-y-4">{testata}<StatoLettura errore={errore} /></div>;
  if (dati.computer.length === 0) return <div className="space-y-4">{testata}<Vuoto titolo="Nessun computer manda ancora eventi di Sysmon" testo="Si installa da Apparati › Agenti, pulsante «Installa Sysmon…». I primi eventi arrivano in pochi minuti." /></div>;
  const conPadre = tipo === "programmi";
  return (
    <div className="space-y-4">
      {testata}
      <div className="flex flex-wrap items-center gap-3">
        <Scelte voci={TIPI.map((t): [TipoAttivita, string] => [t.id, `${t.nome} ${num(dati.conti[t.id])}`])} valore={tipo} onCambia={reimposta(setTipo)} />
        <select value={computer} onChange={(e) => reimposta(setComputer)(e.target.value)} aria-label="Computer" className="h-8 rounded-md border bg-card px-2 text-[13px]">
          <option value="">Tutti i computer ({dati.computer.length})</option>
          {dati.computer.map((c) => <option key={c.id} value={c.id}>{c.nome} · {num(c.in24h)} in 24 ore</option>)}
        </select>
        <span className="ml-auto"><Cerca valore={cerca} onCerca={reimposta(setCerca)} segnaposto="programma, comando, utente, sito, IP…" /></span>
      </div>
      {errore && <Vuoto titolo="Eventi non aggiornati" testo={errore} />}
      <Pannello titolo={TIPI.find((t) => t.id === tipo)?.nome ?? ""} conteggio={num(dati.conti[tipo])}
        sottotitolo={carica ? "Lettura in corso…" : "I più recenti in cima. ▲ da guardare: comandi che un utente di solito non dà. Clic su una riga per cosa è successo dopo."}
        azioni={<Pagine pagina={pagina} perPagina={PER_PAGINA} totale={Math.min(dati.conti[tipo], 100 * PER_PAGINA)} onPagina={setPagina} />}
        corpoClassName="p-0 max-h-[72vh] overflow-auto">
        {dati.righe.length === 0 ? <div className="p-3"><Vuoto titolo="Nessun evento" testo="Niente con questi filtri nel periodo scelto." /></div> : (
          <Table>
            <TableHeader><TableRow><TableHead>Ora</TableHead><TableHead>Computer</TableHead><TableHead>Utente</TableHead><TableHead>{COSA[tipo]}</TableHead>{conPadre && <TableHead>Avviato da</TableHead>}</TableRow></TableHeader>
            <TableBody>
              {dati.righe.map((r, i) => {
                const id = `${r.id}-${i}`;
                const apribile = r.processo !== null;
                return (
                  <Fragment key={id}>
                    <TableRow className={cn(apribile && "cursor-pointer", aperto === id && "bg-muted/60")} onClick={() => apribile && setAperto(aperto === id ? null : id)}>
                      <TableCell className="font-mono text-[13px] whitespace-nowrap">{quando(r.quando)}</TableCell>
                      <TableCell className="text-[13.5px] whitespace-nowrap">{r.host?.nome ?? r.agente}</TableCell>
                      <TableCell className="text-[13.5px] whitespace-nowrap">{r.utente ?? "—"}</TableCell>
                      <TableCell className="max-w-[820px]">
                        <span className="flex items-center gap-2"><b className="text-[13.5px]">{r.programma ?? "—"}</b>{r.daGuardare && <Stato tono="attenzione" testo={`da guardare: ${r.daGuardare}`} />}</span>
                        {r.cosa && <span className="block truncate font-mono text-[13px] text-muted-foreground" title={r.cosa}>{r.cosa}</span>}
                      </TableCell>
                      {conPadre && <TableCell className="text-[13.5px]">{r.avviatoDa ?? "—"}</TableCell>}
                    </TableRow>
                    {aperto === id && <TableRow className="hover:bg-transparent"><TableCell colSpan={conPadre ? 5 : 4} className="bg-muted/30 p-3 whitespace-normal"><Dopo a={r} /></TableCell></TableRow>}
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
