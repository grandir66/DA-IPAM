"use client";

/** Chi ha toccato un honeypot negli ultimi 7 giorni: gli ultimi 100 contatti, il più recente in cima. */
import { useEffect, useState } from "react";
import Link from "@/components/link";
import { TempoRelativo, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA } from "@/components/shared/riquadro-testata";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchJson } from "@/lib/fetch-json";
import { SERVIZI_FINTI, soloIp, type Contatto, type HoneypotVisto, type ServizioFinto } from "@/lib/honeypot/forma";

export function Contatti({ honeypot, password, onChiudi }: { honeypot: HoneypotVisto; password: boolean; onChiudi: () => void }) {
  const [righe, setRighe] = useState<Contatto[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void fetchJson<{ contatti: Contatto[] }>(`/api/protezione/honeypot/${honeypot.id}/contatti`, { cache: "no-store" }).then((r) => {
      if (!vivo) return;
      if (r.ok) setRighe(r.data.contatti); else setErrore(r.message);
    });
    return () => { vivo = false; };
  }, [honeypot.id]);
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{honeypot.nome} · {soloIp(honeypot.indirizzo)}</DialogTitle>
          <DialogDescription>
            Finti servizi: {honeypot.servizi.map((s) => SERVIZI_FINTI[s].nome).join(", ")}. {honeypot.contatti > 100 ? `Gli ultimi 100 contatti di ${honeypot.contatti.toLocaleString("it-IT")}.` : ""}
          </DialogDescription>
        </DialogHeader>
        {errore ? <p className="text-sm font-semibold" role="alert">▲ {errore}</p>
          : righe === null ? <p className="text-sm text-muted-foreground" role="status">Leggo i contatti…</p>
          : righe.length === 0 ? <Vuoto titolo="Nessun contatto negli ultimi 7 giorni" testo="Le scansioni di DA-IPAM non si contano." />
          : (
            <Table>
              <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Indirizzo</TableHead><TableHead>Chi è</TableHead><TableHead>Finto servizio</TableHead><TableHead>Nome provato</TableHead><TableHead>Cosa cercava</TableHead></TableRow></TableHeader>
              <TableBody>
                {righe.map((r, i) => (
                  <TableRow key={`${r.il}|${r.indirizzo ?? ""}|${i}`}>
                    <TableCell><TempoRelativo data={r.il} /></TableCell>
                    <TableCell className="font-mono font-semibold">{r.indirizzo ?? "non noto"}</TableCell>
                    <TableCell>{r.chi ?? <span className="text-muted-foreground">sconosciuto</span>}</TableCell>
                    <TableCell>{Object.hasOwn(SERVIZI_FINTI, r.servizio) ? SERVIZI_FINTI[r.servizio as ServizioFinto].nome : r.servizio || "—"}{r.porta ? <span className="font-mono text-[13px] text-muted-foreground"> {r.porta}</span> : null}</TableCell>
                    <TableCell className="font-mono">{r.utente ?? "—"}</TableCell>
                    <TableCell className="text-[13px] whitespace-normal">{r.cosa || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        <p className="text-[13px] text-muted-foreground">
          {password ? "Le password provate sono in " : "Le password provate non si conservano: si accende in "}
          <Link href="/protezione/tentativi" className={COLLEGAMENTO_TESTATA}>Chi ha provato a entrare ▸</Link>
        </p>
      </DialogContent>
    </Dialog>
  );
}
