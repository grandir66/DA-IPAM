"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Esito } from "@/lib/agenti/installa-wazuh";
import type { GruppiSysmon } from "@/lib/agenti/installa-sysmon";
import { APERTI, avvisa, chiama, Stato } from "./installa-wazuh";

type Quadro = GruppiSysmon & { comando: string; esiti: Esito[] };

/** «Installa Sysmon» (Riccardo, 17/12/2026, tavola approvata, oggetti 3-7). Non parte da solo: i server si spuntano a mano. */
export function InstallaSysmon() {
  const router = useRouter();
  const [aperta, setAperta] = useState(false);
  const [q, setQ] = useState<Quadro | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [scelti, setScelti] = useState<Set<number>>(new Set());
  const [vista, setVista] = useState<"scelta" | "esiti">("scelta");
  const [avvio, setAvvio] = useState(false);
  const [registro, setRegistro] = useState<{ nome: string; righe: string[] } | null>(null);
  const cambiato = useRef(false);

  const leggi = useCallback(async (prima: boolean) => {
    try {
      const n = await chiama<Quadro>("/api/agenti/sysmon");
      setQ(n);
      setErrore(null);
      if (prima) {
        setScelti(new Set(n.pronti.filter((p) => !p.server).map((p) => p.hostId)));
        setVista(n.esiti.some((e) => APERTI.has(e.stato)) ? "esiti" : "scelta");
      }
    } catch (e) {
      if (prima) setErrore(e instanceof Error ? e.message : "Elenco non letto");
    }
  }, []);

  const apri = () => { setQ(null); setErrore(null); setRegistro(null); setAperta(true); void leggi(true); };
  const chiudi = () => { setAperta(false); if (cambiato.current) { cambiato.current = false; router.refresh(); } };

  const gira = aperta && (q?.esiti.some((e) => APERTI.has(e.stato)) ?? false);
  useEffect(() => {
    if (!gira) return;
    const t = setInterval(() => void leggi(false), 5000);
    return () => clearInterval(t);
  }, [gira, leggi]);

  async function installa(hostIds: number[]) {
    setAvvio(true);
    try {
      const r = await chiama<{ esiti: Esito[] }>("/api/agenti/sysmon", { hostIds });
      cambiato.current = true;
      setQ((v) => (v ? { ...v, esiti: r.esiti } : v));
      setVista("esiti");
    } catch (e) { avvisa(e); } finally { setAvvio(false); }
  }

  async function togli(e: Esito) {
    try { await chiama(`/api/patch/operations/${e.operationId}/cancel`, {}); } catch (x) { avvisa(x); }
    void leggi(false);
  }

  async function apriRegistro(e: Esito) {
    try {
      const r = await chiama<{ lines: Array<{ line: string }> }>(`/api/patch/operations/${e.operationId}/logs?after_log_id=0`);
      setRegistro({ nome: e.nome, righe: r.lines.map((l) => l.line) });
    } catch (x) { avvisa(x); }
  }

  async function copia(testo: string) {
    try {
      await navigator.clipboard.writeText(testo);
      toast.success("Copiato: incollalo in PowerShell aperto come amministratore");
    } catch (e) { avvisa(e); }
  }

  function scarica(testo: string) {
    const url = URL.createObjectURL(new Blob(["﻿", testo], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "installa-sysmon.ps1";
    a.click();
    URL.revokeObjectURL(url);
  }

  const conta = (s: Esito["stato"][]) => q?.esiti.filter((e) => s.includes(e.stato)).length ?? 0;
  const pronto = (id: number) => q?.pronti.some((p) => p.hostId === id) ?? false;

  return (
    <>
      <Button onClick={apri} variant="outline" className="font-semibold">Installa Sysmon…</Button>
      <Dialog open={aperta} onOpenChange={(o) => { if (!o) chiudi(); }}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-[920px]">
          <div className="flex items-baseline gap-3 border-b px-4 py-3 pr-12">
            <DialogTitle className="text-[17px] font-bold">Installa Sysmon</DialogTitle>
            <DialogDescription className="text-[14px]">
              {vista === "esiti" ? "un computer alla volta · puoi chiudere, continua da sola" : q ? `${q.pronti.length + q.comandi.length + q.senzaWazuh.length} Windows senza` : ""}
            </DialogDescription>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {errore ? <p className="p-4 text-[14px]">▲ {errore}</p> : !q ? <p className="p-4 text-[14px] text-muted-foreground">Lettura in corso…</p>
            : registro ? (
              <div className="p-4">
                <p className="mb-2 font-semibold">Registro di {registro.nome}</p>
                <pre className="max-h-[55vh] overflow-auto rounded-md border bg-muted p-3 text-[12.5px] whitespace-pre-wrap">{registro.righe.length > 0 ? registro.righe.join("\n") : "Il computer non ha risposto niente: il motivo è nella colonna «Esito»."}</pre>
              </div>
            ) : vista === "esiti" ? (
              <Table>
                <TableHeader><TableRow><TableHead>Computer</TableHead><TableHead>Esito</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {q.esiti.map((e) => (
                    <TableRow key={e.operationId}>
                      <TableCell className="font-semibold">{e.nome}</TableCell>
                      <TableCell className="max-w-[460px]"><Stato e={e} di="sysmon" /></TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {(e.stato === "non_riuscito" || e.stato === "non_arriva") && pronto(e.hostId) && <Button variant="outline" disabled={avvio} onClick={() => void installa([e.hostId])}>Riprova</Button>}
                          {e.stato === "attesa" && <Button variant="outline" onClick={() => void togli(e)}>Togli</Button>}
                          {e.stato !== "attesa" && e.stato !== "in_corso" && e.stato !== "tolto" && <Button variant="outline" onClick={() => void apriRegistro(e)}>Registro</Button>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <>
                <div className="px-4 pt-3 pb-2">
                  <h3 className="text-[16px] font-bold">Può farlo IPAM · {q.pronti.length}</h3>
                  <p className="text-[14px] text-muted-foreground">{q.pronti.length > 0 ? "Solo computer con Wazuh acceso e una credenziale già verificata. I server si spuntano a mano." : "Nessun Windows con Wazuh acceso ha una credenziale WinRM già verificata."}</p>
                </div>
                {q.pronti.length > 0 && (
                  <Table>
                    <TableHeader><TableRow><TableHead className="w-10" /><TableHead>Computer</TableHead><TableHead>Sistema</TableHead><TableHead>Da dove arriva Sysmon</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {q.pronti.map((p) => (
                        <TableRow key={p.hostId}>
                          <TableCell><input type="checkbox" className="size-[18px] accent-[#0D2537] dark:accent-sky-300" aria-label={`Scegli ${p.nome}`} checked={scelti.has(p.hostId)}
                            onChange={(ev) => setScelti((v) => { const n = new Set(v); if (ev.target.checked) n.add(p.hostId); else n.delete(p.hostId); return n; })} /></TableCell>
                          <TableCell><span className="font-semibold">{p.nome}</span><span className="block text-[13px] text-muted-foreground">{p.server ? "server" : "client"} · <span className="font-mono">{p.ip}</span></span></TableCell>
                          <TableCell className="text-[14px]">{p.sistema ?? "non letto"}</TableCell>
                          <TableCell className="text-[14px]">{p.origine === "funzione" ? "funzione di Windows" : "scaricato da Microsoft"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {q.comandi.length > 0 && (
                  <div className="border-t px-4 py-3">
                    <h3 className="text-[16px] font-bold">Serve un comando sul computer · {q.comandi.length}</h3>
                    <p className="mb-2 text-[14px] text-muted-foreground">Lo stesso per tutti. Va lanciato in PowerShell aperto come amministratore.</p>
                    <div className="flex items-start gap-3 text-[14px]">
                      <span className="flex-1">{q.comandi.join(", ")}</span>
                      <Button variant="outline" onClick={() => void copia(q.comando)}>Copia comando</Button>
                      <Button variant="outline" onClick={() => scarica(q.comando)}>Scarica</Button>
                    </div>
                  </div>
                )}
                {q.senzaWazuh.length > 0 && (
                  <div className="border-t px-4 py-3 text-[14px]">
                    <h3 className="text-[16px] font-bold">Prima serve Wazuh acceso · {q.senzaWazuh.length}</h3>
                    {(["Wazuh fermo", "senza Wazuh"] as const).map((m) => {
                      const nomi = q.senzaWazuh.filter((x) => x.motivo === m).map((x) => x.nome);
                      return nomi.length > 0 && <p key={m}><b>{m} · {nomi.length}</b> <span className="text-muted-foreground">{nomi.join(", ")}</span></p>;
                    })}
                  </div>
                )}
                <div className="border-t px-4 py-3 text-[14px]">
                  <p><b>Cosa registra:</b> programmi avviati, connessioni, nomi cercati, avvio automatico, con l&apos;utente. Non il contenuto dei file né gli appunti. Gli eventi restano 30 giorni.</p>
                  <p className="text-muted-foreground">Installandolo si accetta la licenza di Microsoft Sysinternals.</p>
                </div>
              </>
            )}
          </div>

          {q && !errore && (
            <div className="flex items-center gap-2 border-t px-4 py-3">
              {registro ? <Button variant="outline" onClick={() => setRegistro(null)}>Torna agli esiti</Button>
              : vista === "esiti" ? <>
                <span className="text-[14px] text-muted-foreground">{conta(["attivo"])} attivi · {conta(["da_sentire"])} da sentire · {conta(["non_riuscito", "non_arriva"])} non riusciti · {conta(["attesa", "in_corso"])} da finire</span>
                <Button variant="outline" className="ml-auto" onClick={() => setVista("scelta")}>Scegli altri</Button>
                <Button variant="outline" onClick={chiudi}>Chiudi</Button>
              </> : <>
                <span className="text-[14px] text-muted-foreground">{scelti.size === 1 ? "Scelto 1 computer" : `Scelti ${scelti.size} computer`}</span>
                {q.esiti.length > 0 && <Button variant="outline" onClick={() => setVista("esiti")}>Esiti di oggi ({q.esiti.length})</Button>}
                <Button variant="outline" className="ml-auto" onClick={chiudi}>Annulla</Button>
                <Button className="font-semibold" disabled={scelti.size === 0 || avvio} onClick={() => void installa([...scelti])}>{avvio ? "Avvio…" : `Installa su ${scelti.size} computer`}</Button>
              </>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
