"use client";

/**
 * Le traduzioni (NAT) raccontate dal firewall, in Traffico › Verso internet (tavola del 01/12/2026, oggetti 3 e 4;
 * Riccardo: «Sì, scrivili»). Con che indirizzo pubblico si esce, e le pubblicazioni usate davvero, incrociate con
 * Sicurezza › Esposizione. Se nessun apparato manda le traduzioni i due riquadri non si disegnano.
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { Pannello, TempoRelativo } from "@/components/shared/console";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchJson } from "@/lib/fetch-json";
import { formattaByte } from "@/lib/traffico/frasi";
import type { QuadroNat } from "@/lib/traffico/nat";
import { tipoDi } from "@/lib/traffico/tipi-traffico";
import { Indirizzo } from "./pezzi";
import { NomeTipo } from "./tipi";

const numero = (n: number) => n.toLocaleString("it-IT");
const NOME_PROTO: Record<number, string> = { 6: "tcp", 17: "udp" };
const porta = (n: number, proto: number) => `${n}/${NOME_PROTO[proto] ?? proto}`;

export function Traduzioni({ giorni }: { giorni: number }) {
  const [dati, setDati] = useState<QuadroNat | null>(null);
  const [aperto, setAperto] = useState<string | null>(null);
  // «Ultima ora» non esiste per le traduzioni (si tengono per giorno): vale «oggi».
  const periodo = giorni === 0 ? 1 : giorni;

  const carica = useCallback(async () => {
    const r = await fetchJson<QuadroNat>(`/api/traffico/nat?giorni=${periodo}`, { cache: "no-store" });
    if (r.ok) setDati(r.data);
  }, [periodo]);
  useEffect(() => { void carica(); }, [carica]);

  if (!dati || (dati.uscite.length === 0 && dati.pubblicazioni.length === 0)) return null;
  const totale = dati.uscite.reduce((s, u) => s + u.byte, 0);
  const chi = dati.apparati.join(", ");
  const quando = periodo === 1 ? "oggi" : `ultimi ${periodo} giorni`;

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1.25fr]">
      <Pannello
        titolo="Con che indirizzo si esce" conteggio={dati.uscite.length}
        sottotitolo={`Raccontato da ${chi} · ${quando}. Un clic sulla riga apre le macchine.`}
        corpoClassName="p-0"
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Indirizzo pubblico d&apos;uscita</TableHead><TableHead className="text-right">Macchine interne</TableHead>
              <TableHead className="text-right">Volume</TableHead><TableHead>Quota</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dati.uscite.map((u) => {
              const q = totale > 0 ? (u.byte / totale) * 100 : 0;
              const scelto = aperto === u.pubblico;
              return (
                <Fragment key={u.pubblico}>
                  <TableRow
                    className={scelto ? "cursor-pointer bg-muted shadow-[inset_4px_0_0_#0D2537]" : "cursor-pointer"} tabIndex={0} aria-expanded={scelto}
                    onClick={() => setAperto(scelto ? null : u.pubblico)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAperto(scelto ? null : u.pubblico); } }}
                  >
                    <TableCell className="font-mono font-semibold">{scelto ? "▾" : "▸"} {u.pubblico}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{numero(u.macchine)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{formattaByte(u.byte)}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden className="inline-block h-2.5 rounded-sm bg-foreground" style={{ width: `${Math.max(2, q * 1.2)}px` }} />
                        <span className="font-mono text-[13px]">{q > 0 && q < 1 ? "<1%" : `${Math.round(q)}%`}</span>
                      </span>
                    </TableCell>
                  </TableRow>
                  {scelto && (
                    <TableRow>
                      <TableCell colSpan={4} className="whitespace-normal bg-muted/40">
                        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                          {u.interne.map((i) => (
                            <li key={i.ip} className="flex items-baseline justify-between gap-3 text-sm">
                              <Indirizzo ip={i.ip} nomi={dati.nomi} />
                              <span className="font-mono text-[13px] tabular-nums text-muted-foreground">{formattaByte(i.byte)}</span>
                            </li>
                          ))}
                        </ul>
                        {u.macchine > u.interne.length && <p className="mt-1 text-[13px] text-muted-foreground">e altre {numero(u.macchine - u.interne.length)}, più piccole.</p>}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </Pannello>

      <Pannello
        titolo="Pubblicazioni usate davvero" conteggio={dati.pubblicazioni.length}
        sottotitolo={`Chi da internet è arrivato a un server interno · ${quando}.`}
        corpoClassName="p-0"
        piede="«Dichiarata» = in Sicurezza › Esposizione c'è una pubblicazione su quella porta, letta dalla copia della configurazione. Le porte d'uscita non si tengono: sono casuali."
        azioni={<Link href="/esposizione" className="text-sm underline underline-offset-2">Apri Esposizione</Link>}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Da fuori si chiama</TableHead><TableHead>Arriva a</TableHead><TableHead>Tipo</TableHead>
              <TableHead className="text-right">Connessioni</TableHead><TableHead className="text-right">Volume</TableHead>
              <TableHead>In Esposizione</TableHead><TableHead>Ultima volta</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dati.pubblicazioni.map((p) => (
              <TableRow key={`${p.pubblico}:${p.proto}/${p.porta}>${p.interno}:${p.porta_interna}`}>
                <TableCell className="font-mono">{p.pubblico} : {porta(p.porta, p.proto)}</TableCell>
                <TableCell>
                  <span className="inline-flex items-baseline gap-2">→ <Indirizzo ip={p.interno} nomi={dati.nomi} /><span className="font-mono text-[13px] text-muted-foreground">: {p.porta_interna}</span></span>
                </TableCell>
                <TableCell><NomeTipo id={tipoDi(p.proto, p.porta_interna)} /></TableCell>
                <TableCell className="text-right font-mono tabular-nums">{numero(p.flussi)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{formattaByte(p.byte)}</TableCell>
                <TableCell>
                  {p.dichiarata === null ? <span className="text-[13px] text-muted-foreground">nessuna configurazione letta</span>
                    : p.dichiarata ? <span className="rounded-md border border-foreground/70 bg-card px-1.5 text-[13px] font-semibold whitespace-nowrap">✓ Dichiarata</span>
                      : <span className="rounded-md border-2 border-[#0D2537] bg-[#FFD400] px-1.5 text-[13px] font-semibold whitespace-nowrap text-[#0D2537]">▲ Non trovata nelle regole lette</span>}
                </TableCell>
                <TableCell><TempoRelativo data={p.ultima_vista} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Pannello>
    </div>
  );
}
