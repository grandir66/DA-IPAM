"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { formattaByte, nomePaese } from "@/lib/traffico/frasi";
import type { EsternoTraffico, RigaVista } from "@/lib/traffico/esterno";
import { SegniListe } from "./liste-dageo";
import { DaiUnNome } from "./reti-viste";

/** Che cosa aprire: un host interno (con un servizio) oppure una rete intera. */
export interface SceltaDestinazioni { titolo: string; interno?: string; rete?: string; proto?: number; porta?: number }

const Trattino = () => <span className="text-muted-foreground">—</span>;

/**
 * Le destinazioni vere dietro «fuori dalla rete» (05/12/2026, Riccardo: «fuori dalla rete non vuol dire assolutamente
 * niente se non posso vedere le destinazioni e poter correggere, ad esempio, se è una rete nota»). Stesse righe di
 * «Verso l'esterno › Per destinazione», ristrette a un host e a un servizio, o a una rete; «Dai un nome» come là.
 */
export function Destinazioni({ scelta, giorni, admin, onChiudi }: { scelta: SceltaDestinazioni; giorni: number; admin: boolean; onChiudi: () => void }) {
  const [dati, setDati] = useState<EsternoTraffico | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [daNominare, setDaNominare] = useState<RigaVista | null>(null);

  const carica = useCallback(async () => {
    // le destinazioni si tengono per giorno: «Ultima ora» vale «oggi»
    const q = new URLSearchParams({ giorni: String(Math.max(1, giorni)), per: "destinazione", pagina: String(pagina) });
    if (scelta.interno) q.set("interno", scelta.interno);
    if (scelta.rete) q.set("rete", scelta.rete);
    if (scelta.proto !== undefined) q.set("proto", String(scelta.proto));
    if (scelta.porta !== undefined) q.set("porta", String(scelta.porta));
    const r = await fetchJson<EsternoTraffico>(`/api/traffico/esterno?${q.toString()}`, { cache: "no-store" });
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
  }, [scelta, giorni, pagina]);

  useEffect(() => { void carica(); }, [carica]);
  useEffect(() => { setPagina(1); }, [scelta]);

  return (
    <Pannello
      titolo={`Destinazioni · ${scelta.titolo}`}
      conteggio={dati?.totale}
      sottotitolo={`Chi c'è davvero dietro «fuori dalla rete»${giorni === 0 ? " (oggi: le destinazioni si tengono per giorno)" : ""}. «Dai un nome» rende riconoscibile un indirizzo o una rete intera, da qui in poi in tutte le schede.`}
      corpoClassName="p-0"
      azioni={<Button size="sm" variant="outline" onClick={onChiudi}>✕ Chiudi</Button>}
      piede={dati?.altri && dati.altri.host > 0 ? `Il collector tiene le 50 destinazioni più pesanti per host: altri ${dati.altri.indirizzi} indirizzi (${formattaByte(dati.altri.byte)}) non sono elencati.` : undefined}
    >
      {errore !== null ? (
        <div className="p-3"><LoadError what="le destinazioni" message={errore} onRetry={() => void carica()} /></div>
      ) : dati === null ? (
        <p className="p-3 text-sm text-muted-foreground" role="status">Carico le destinazioni…</p>
      ) : dati.totale === 0 ? (
        <div className="p-3"><Vuoto titolo="Nessuna destinazione registrata" testo="Il collector non ha mandato le destinazioni di questo traffico: un collector prima della 0.5.0 le manda solo dalla copia del traffico, non dai flussi di router e firewall." /></div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Destinazione</TableHead><TableHead>Paese</TableHead><TableHead>Fornitore</TableHead>
                <TableHead className="text-right">Host interni</TableHead><TableHead className="text-right">Volume</TableHead><TableHead>Ultima volta</TableHead>
                {admin && <TableHead className="text-right">Nome</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {dati.righe.map((r) => (
                <TableRow key={r.chiave}>
                  <TableCell className="max-w-sm whitespace-normal">
                    {r.nome && <span className="block font-semibold">{r.nome}{r.a_mano && <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">nome dato a mano</span>}</span>}
                    <span className={r.nome ? "font-mono text-[13px] text-muted-foreground" : "font-mono font-semibold"}>{r.chiave}</span>
                    <SegniListe liste={r.liste} />
                  </TableCell>
                  <TableCell>{r.paese ? <>{nomePaese(r.paese)} <span className="font-mono text-[13px] text-muted-foreground">{r.paese}</span></> : <Trattino />}</TableCell>
                  <TableCell className="max-w-xs whitespace-normal">{r.fornitore ?? <Trattino />}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{r.host}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(r.byte)}</TableCell>
                  <TableCell><TempoRelativo data={r.ultima_vista} /></TableCell>
                  {admin && (
                    <TableCell className="text-right">
                      {r.chiave.includes(":") ? <Trattino /> : <Button size="sm" variant="outline" onClick={() => setDaNominare(r)}>{r.a_mano ? "Cambia nome" : "Dai un nome"}</Button>}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {dati.totale > dati.perPagina && <div className="p-3"><Pagination page={pagina} totalPages={Math.ceil(dati.totale / dati.perPagina)} onPageChange={setPagina} total={dati.totale} /></div>}
        </>
      )}
      {daNominare && (
        <DaiUnNome
          rete={{ chiave: `${daNominare.chiave}/32`, nome: daNominare.a_mano ? daNominare.nome : null, nota: "" }}
          onChiudi={() => setDaNominare(null)}
          onFatto={() => { setDaNominare(null); void carica(); }}
        />
      )}
    </Pannello>
  );
}
