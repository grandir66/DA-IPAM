"use client";

/**
 * Gli apparati che mandano i flussi ai collector (NetFlow, IPFIX, sFlow), nella scheda «Collector e controlli»:
 * l'elenco, le interfacce di quello scelto e il pannello che prepara i comandi per un MikroTik.
 * IPAM propone il testo: sull'apparato non scrive niente. Proposta approvata da Riccardo il 01/12/2026
 * (tavola in `docs/superpowers/plans/2026-12-01-flussi-apparati-tavola.html`, oggetti 2-5).
 */
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";
import { formattaByte } from "@/lib/traffico/frasi";
import type { ApparatoFlussi, PortaApparato } from "@/lib/traffico/apparati";
import { BarraTipi, NomeTipo } from "./tipi";
import type { CollectorTraffico } from "@/lib/traffico/lettura";
import type { PropostaApparato } from "@/lib/traffico/proposta-apparato";
import type { GiudizioFlussi } from "@/lib/traffico/traffic-flow-mikrotik";

export interface MikrotikInventario { id: number; nome: string; indirizzo: string }

const SEGNO = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";
const OK = "border-[#1F7A4D] bg-[#1F7A4D] text-white";
const ATTENZIONE = "border-[#C9A800] bg-[#FFD400] text-[#0D2537]";
const ERRORE = "border-[#8E1B20] bg-[#8E1B20] text-white";
const NEUTRO = "border-[#5B6B77] bg-[#5B6B77] text-white";
const PERIODI = [{ giorni: 1, testo: "Oggi" }, { giorni: 7, testo: "7 giorni" }, { giorni: 30, testo: "30 giorni" }];

const giorno = (data: string): string => new Date(`${data.replace(" ", "T")}Z`).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
const numero = (n: number): string => n.toLocaleString("it-IT");
const chiave = (a: { collector_id: number; indirizzo: string; fonte: string }): string => `${a.collector_id}|${a.indirizzo}|${a.fonte}`;

export function protocollo(a: { fonte: string; versione: number }): string {
  if (a.fonte === "sflow") return "sFlow";
  if (a.versione === 10) return "IPFIX";
  return a.versione > 0 ? `NetFlow v${a.versione}` : "NetFlow";
}

const GIUDIZIO: Record<GiudizioFlussi, { classe: string; testo: string }> = {
  spento: { classe: NEUTRO, testo: "● Spento" },
  verso_altri: { classe: ATTENZIONE, testo: "▲ Acceso verso altri" },
  verso_collector: { classe: OK, testo: "✓ Manda già a questo collector" },
  timeout_lungo: { classe: ATTENZIONE, testo: "▲ Manda, ma a blocchi" },
  destinazione_disattivata: { classe: ATTENZIONE, testo: "▲ Destinazione disattivata" },
};

function Comandi({ titolo, nota, righe }: { titolo: string; nota: string; righe: string[] }) {
  const copia = async () => {
    try {
      await navigator.clipboard.writeText(righe.join("\n"));
      toast.success("Copiato");
    } catch {
      toast.error("Non riesco a copiare: seleziona il testo a mano");
    }
  };
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="font-semibold">{titolo}</span>
        <span className="text-sm text-muted-foreground">{nota}</span>
        <span className="flex-1" />
        <Button size="sm" variant="outline" onClick={() => void copia()}>Copia</Button>
      </div>
      <pre className="rounded-lg bg-[#0D2537] px-3 py-2.5 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-white">{righe.join("\n")}</pre>
    </div>
  );
}

function PannelloComandi({ mikrotik, collector, apparati, iniziale, onChiudi }: {
  mikrotik: MikrotikInventario[]; collector: CollectorTraffico[]; apparati: ApparatoFlussi[];
  iniziale: { device: number | null; collector: number | null }; onChiudi: () => void;
}) {
  const [device, setDevice] = useState<string>(iniziale.device ? String(iniziale.device) : mikrotik[0] ? String(mikrotik[0].id) : "");
  const [coll, setColl] = useState<string>(iniziale.collector ? String(iniziale.collector) : collector[0] ? String(collector[0].id) : "");
  const [dati, setDati] = useState<PropostaApparato | null>(null);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    if (!device || !coll) return;
    let vivo = true;
    void fetchJson<PropostaApparato>(`/api/traffico/apparati/proposta?device=${device}&collector=${coll}`, { cache: "no-store" }).then((r) => {
      if (!vivo) return;
      if (r.ok) { setDati(r.data); setErrore(null); } else { setDati(null); setErrore(r.message); }
    });
    return () => { vivo = false; };
  }, [device, coll]);

  // La riga per il collector tiene anche chi gli manda già: ESPORTATORI è un elenco solo.
  const giaDichiarati = apparati.filter((a) => String(a.collector_id) === coll);
  const esportatori = dati ? [...new Set([...giaDichiarati.map((a) => a.indirizzo), dati.proposta.esportatori.replace(/^ESPORTATORI=/, "")])] : [];
  const fonti = [...new Set(["netflow", ...giaDichiarati.map((a) => a.fonte)])].filter((f) => f === "netflow" || f === "sflow");
  const g = dati ? GIUDIZIO[dati.proposta.giudizio] : null;

  return (
    <Pannello
      titolo="Far mandare i flussi a un collector"
      sottotitolo="IPAM prepara i comandi: li dai tu sull'apparato, lui non scrive niente."
      azioni={<Button size="sm" variant="outline" onClick={onChiudi}>✕ Chiudi</Button>}
    >
      {mikrotik.length === 0 ? (
        <Vuoto titolo="Nessun MikroTik fra gli apparati" testo="I comandi pronti ci sono per i MikroTik in inventario. Per gli altri apparati (Stormshield, switch con sFlow) la destinazione si imposta dalla loro interfaccia, verso la porta UDP 2055 (IPFIX, NetFlow) o 6343 (sFlow) del collector." />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
          <div className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block text-muted-foreground">Apparato</span>
              <Select value={device} onValueChange={(v) => setDevice(v ?? "")}>
                <SelectTrigger className="w-full" aria-label="Apparato"><SelectValue /></SelectTrigger>
                <SelectContent>{mikrotik.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.nome} · {m.indirizzo}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted-foreground">Collector</span>
              <Select value={coll} onValueChange={(v) => setColl(v ?? "")}>
                <SelectTrigger className="w-full" aria-label="Collector"><SelectValue /></SelectTrigger>
                <SelectContent>{collector.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.nome}{c.sede ? ` · ${c.sede}` : ""}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {dati && g && (
              <dl className="text-sm">
                <div className="flex items-center justify-between gap-3 border-b py-1.5"><dt>Traffic Flow oggi</dt><dd><span className={cn(SEGNO, g.classe)}>{g.testo}</span></dd></div>
                <div className="flex items-center justify-between gap-3 border-b py-1.5"><dt>Manda già a</dt>
                  <dd className="font-mono text-[13px]">{dati.stato.destinazioni.length === 0 ? "—" : dati.stato.destinazioni.map((d) => d.indirizzo).join(", ")}</dd></div>
                <div className="flex items-center justify-between gap-3 border-b py-1.5"><dt>Durata massima di un flusso</dt><dd className="font-mono text-[13px]">{dati.stato.timeoutAttivoS} s</dd></div>
                <div className="flex items-center justify-between gap-3 py-1.5"><dt>Letto dalla copia del</dt><dd><TempoRelativo data={dati.copiaDel} /></dd></div>
              </dl>
            )}
          </div>
          <div className="space-y-3">
            {errore !== null ? (
              <Vuoto titolo="Comandi non disponibili" testo={errore} />
            ) : dati === null ? (
              <p className="text-sm text-muted-foreground" role="status">{"Leggo la configurazione dell'apparato…"}</p>
            ) : (
              <>
                {dati.proposta.accendi.length > 0 ? (
                  <Comandi titolo="1. Sul router" nota={dati.proposta.accendi.length === 1 ? "— solo la destinazione: è già acceso, il resto non si tocca" : "— prima la destinazione, poi l'accensione"} righe={dati.proposta.accendi} />
                ) : (
                  <p className="rounded-lg border bg-muted px-3 py-2 text-sm"><span className="font-semibold">1. Sul router</span> — niente da fare: manda già a questo collector.</p>
                )}
                <Comandi titolo="2. Sul collector" nota="— in /etc/collector-traffico/collector.env, poi si rilancia installa.sh" righe={[`FLUSSI=${fonti.join(",")}`, `ESPORTATORI=${esportatori.join(",")}`]} />
                <div className="rounded-lg border-2 border-dashed border-[#0D2537] bg-[#FFF6BF] px-3 py-2 text-sm text-[#0D2537]">
                  <span className="font-semibold">▲ Una destinazione non si disattiva e non si riattiva mai.</span>{" Su RouterOS l'invio continua e riattivarla lo raddoppia."}
                  {dati.proposta.avvertenze.map((a) => <span key={a} className="mt-1 block">{a}</span>)}
                </div>
                <details className="rounded-lg border px-3 py-2 text-sm">
                  <summary className="cursor-pointer font-semibold">Comandi per togliere</summary>
                  <div className="mt-2"><Comandi titolo="Sul router" nota="— toglie la destinazione, poi spegne e riaccende Traffic Flow" righe={dati.proposta.togli} /></div>
                </details>
                <p className="text-sm text-muted-foreground">Per i primi 14 giorni questi flussi non fanno avvisi: IPAM impara. Resta solo «host non censito».</p>
              </>
            )}
          </div>
        </div>
      )}
    </Pannello>
  );
}

function Interfacce({ apparato }: { apparato: ApparatoFlussi }) {
  const [giorni, setGiorni] = useState(7);
  const [porte, setPorte] = useState<PortaApparato[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);

  const carica = useCallback(async () => {
    const q = new URLSearchParams({ collector: String(apparato.collector_id), indirizzo: apparato.indirizzo, giorni: String(giorni) });
    const r = await fetchJson<{ porte: PortaApparato[] }>(`/api/traffico/apparati?${q.toString()}`, { cache: "no-store" });
    if (r.ok) { setPorte(r.data.porte); setErrore(null); } else setErrore(r.message);
  }, [apparato.collector_id, apparato.indirizzo, giorni]);
  useEffect(() => { void carica(); }, [carica]);

  const totale = (porte ?? []).reduce((s, p) => s + p.byte, 0);
  const Porta = ({ nome, indice }: { nome: string | null; indice: number }) => (
    <span>
      {indice === 0 ? "il router stesso" : nome ?? "interfaccia"} <span className="font-mono text-[13px] text-muted-foreground">{indice}</span>
    </span>
  );
  return (
    <Pannello
      titolo={`Interfacce di ${apparato.device_nome ?? apparato.indirizzo}`}
      conteggio={porte?.length}
      sottotitolo="Da dove a dove è passato il traffico. Il traffico commutato in hardware dall'apparato non compare."
      corpoClassName="p-0"
      azioni={PERIODI.map((p) => <Button key={p.giorni} size="sm" variant={giorni === p.giorni ? "default" : "outline"} onClick={() => setGiorni(p.giorni)}>{p.testo}</Button>)}
      piede="Il nome viene dalle porte già lette dell'apparato; dove manca resta il numero (ifIndex). I tipi di traffico sono una stima da protocollo e porta: li manda il collector dalla versione 0.3.0, prima la colonna resta vuota."
    >
      {errore !== null ? (
        <div className="p-3"><LoadError what="le interfacce" message={errore} onRetry={() => void carica()} /></div>
      ) : porte === null ? (
        <p className="p-3 text-sm text-muted-foreground" role="status">Carico le interfacce…</p>
      ) : porte.length === 0 ? (
        <div className="p-3"><Vuoto titolo="Nessun flusso nel periodo" testo="IPAM legge i collector ogni 5 minuti: le interfacce compaiono dopo il primo giro." /></div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Entra da</TableHead><TableHead>Esce da</TableHead><TableHead className="text-right">Byte</TableHead>
              <TableHead>Quota</TableHead><TableHead>Tipi di traffico</TableHead><TableHead className="text-right">Pacchetti</TableHead><TableHead className="text-right">Flussi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {porte.map((p) => {
              const q = totale > 0 ? (p.byte / totale) * 100 : 0;
              return (
                <TableRow key={`${p.if_in}>${p.if_out}`}>
                  <TableCell><Porta nome={p.nome_in} indice={p.if_in} /></TableCell>
                  <TableCell><Porta nome={p.nome_out} indice={p.if_out} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{formattaByte(p.byte)}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden className="inline-block h-2.5 rounded-sm bg-foreground" style={{ width: `${Math.max(2, q * 1.6)}px` }} />
                      <span className="font-mono text-[13px]">{q > 0 && q < 1 ? "<1%" : `${Math.round(q)}%`}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-2">
                      <BarraTipi tipi={p.tipi} />
                      {p.tipi.length > 0 && <NomeTipo id={p.tipi[0].tipo} className="text-[13px]" />}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(p.pacchetti)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{numero(p.flussi)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </Pannello>
  );
}

export function ApparatiFlussi({ apparati, mikrotik, collector }: { apparati: ApparatoFlussi[]; mikrotik: MikrotikInventario[]; collector: CollectorTraffico[] }) {
  const [scelto, setScelto] = useState<string | null>(null);
  const [comandi, setComandi] = useState<{ device: number | null; collector: number | null } | null>(null);
  const apparato = apparati.find((a) => chiave(a) === scelto) ?? null;

  return (
    <>
      <Pannello
        numero={2}
        titolo="Apparati che mandano i flussi"
        conteggio={apparati.length}
        sottotitolo="Router, firewall e switch che raccontano il traffico a un collector. Un clic sulla riga apre le sue interfacce."
        corpoClassName="p-0"
        azioni={<Button size="sm" variant={comandi ? "outline" : "default"} disabled={collector.length === 0} onClick={() => setComandi((c) => (c ? null : { device: null, collector: null }))}>{comandi ? "Chiudi i comandi" : "Collega un apparato"}</Button>}
        piede="«Tace» = nessun flusso da più di 15 minuti da un apparato che prima mandava."
      >
        {apparati.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessun apparato manda flussi" testo="Un router o un firewall può raccontare al collector il traffico che instrada (NetFlow, IPFIX, sFlow): si parte da «Collega un apparato»." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stato</TableHead><TableHead>Apparato</TableHead><TableHead>Indirizzo</TableHead><TableHead>Collector</TableHead><TableHead>Protocollo</TableHead>
                <TableHead>Campionamento</TableHead><TableHead>Ultimo flusso</TableHead><TableHead className="text-right">7 giorni</TableHead><TableHead>Avvisi dal</TableHead>
                <TableHead className="text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {apparati.map((a) => {
                const k = chiave(a);
                const eMikrotik = a.marca === "mikrotik" && a.device_id !== null;
                return (
                  <TableRow key={k} data-state={scelto === k ? "selected" : undefined} className="cursor-pointer" onClick={() => setScelto(scelto === k ? null : k)}>
                    <TableCell>
                      {!a.in_inventario ? <span className={cn(SEGNO, ERRORE)}>✕ Non in inventario</span>
                        : a.tace ? <span className={cn(SEGNO, ATTENZIONE)}>▲ Tace</span>
                          : <span className={cn(SEGNO, OK)}>✓ Manda</span>}
                    </TableCell>
                    <TableCell>
                      {a.device_nome ? <span className="font-semibold">{a.device_nome}</span> : <span className="text-muted-foreground">sconosciuto</span>}
                      {a.marca && <span className="ml-1.5 text-[13px] text-muted-foreground">{a.marca}{a.tipo_apparato ? ` · ${a.tipo_apparato}` : ""}</span>}
                    </TableCell>
                    <TableCell className="font-mono">{a.indirizzo}</TableCell>
                    <TableCell>{a.collector}</TableCell>
                    <TableCell>{protocollo(a)}</TableCell>
                    <TableCell>{a.campionamento > 1 ? `1 su ${numero(a.campionamento)}` : "No"}</TableCell>
                    <TableCell><TempoRelativo data={a.ultimo_visto} /></TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{formattaByte(a.byte_7g)}{a.campionamento > 1 && <span className="ml-1 text-[13px] text-muted-foreground">stima</span>}</TableCell>
                    <TableCell>
                      {a.apprendimento_fino_al
                        ? <><span className={cn(SEGNO, NEUTRO)}>● {giorno(a.apprendimento_fino_al)}</span> <span className="text-[13px] text-muted-foreground">in apprendimento</span></>
                        : "Attivi"}
                    </TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      {eMikrotik ? <Button size="sm" variant="outline" onClick={() => setComandi({ device: a.device_id, collector: a.collector_id })}>Comandi ▸</Button>
                        : !a.in_inventario ? <Button size="sm" variant="outline" render={<Link href="/devices" />}>Aggiungi agli apparati</Button>
                          : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
      {apparato && <Interfacce key={chiave(apparato)} apparato={apparato} />}
      {comandi && <PannelloComandi key={`${comandi.device}|${comandi.collector}`} mikrotik={mikrotik} collector={collector} apparati={apparati} iniziale={comandi} onChiudi={() => setComandi(null)} />}
    </>
  );
}
