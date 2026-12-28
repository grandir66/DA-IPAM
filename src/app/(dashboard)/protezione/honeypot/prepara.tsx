"use client";

/** «Prepara»: un comando solo, da incollare una volta sulla sonda (tavola del 28/12/2026, oggetto 6). Il codice si vede solo qui. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchJson } from "@/lib/fetch-json";
import type { SondaVista } from "@/lib/honeypot/forma";

export function Prepara({ sonda, onChiudi }: { sonda: SondaVista; onChiudi: () => void }) {
  const [comando, setComando] = useState<{ testo: string; minuti: number } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const genera = async () => {
    setInCorso(true);
    const r = await fetchJson<{ comando: string; minuti: number }>(`/api/protezione/honeypot/sonde/${sonda.id}/prepara`, { method: "POST" });
    setInCorso(false);
    if (r.ok) { setComando({ testo: r.data.comando, minuti: r.data.minuti }); setErrore(null); } else setErrore(r.message);
  };
  const copia = async () => {
    if (!comando) return;
    try {
      await navigator.clipboard.writeText(comando.testo);
      toast.success("Comando copiato");
    } catch {
      toast.error("Copia non riuscita: seleziona il comando e copialo a mano");
    }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Prepara {sonda.nome}</DialogTitle>
          <DialogDescription>Il comando porta la sonda alla versione di DA-IPAM e le permette di ospitare honeypot. Dati e honeypot che ci sono già restano.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Alla sonda serve una scheda di rete libera, attaccata alle reti con le VLAN. Se è una VM di Proxmox, sul nodo: <code className="font-mono text-[13px]">qm set &lt;id&gt; --net2 virtio,bridge=&lt;bridge&gt;</code></li>
          <li>Incolla il comando sulla sonda «{sonda.nome}», da root.</li>
          <li>Torna qui: la riga della sonda passa a «● sì» da sola.</li>
        </ol>
        {comando ? (
          <div className="space-y-2">
            <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[13px] break-all whitespace-pre-wrap">{comando.testo}</pre>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void copia()}>Copia il comando</Button>
              <Button variant="outline" onClick={onChiudi}>Chiudi</Button>
              <span className="text-[13px] text-muted-foreground">Vale {comando.minuti} minuti e si vede solo adesso.</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={inCorso} onClick={() => void genera()}>{inCorso ? "Genero…" : "Genera il comando"}</Button>
            <Button variant="outline" onClick={onChiudi}>Annulla</Button>
          </div>
        )}
        {errore && <p role="alert" className="text-sm font-semibold">▲ {errore}</p>}
      </DialogContent>
    </Dialog>
  );
}
