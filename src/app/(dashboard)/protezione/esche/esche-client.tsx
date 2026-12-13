"use client";

/**
 * «Esche»: i finti servizi che l'installazione presenta alla rete (Protezione, tappa 5; tavola del 25/11, oggetto
 * 15). Si scelgono qui e si applicano con un pulsante solo; finché non si preme «Applica» niente cambia.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Pannello, Vuoto } from "@/components/shared/console";
import { RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK } from "@/components/shared/riquadro-testata";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno } from "@/components/protezione/pezzi";
import { ESCHE, NOMI_ESCHE, SERVE_OPENCANARY, SOLO_OPENCANARY, type ConfEsche, type NomeEsca } from "@/lib/protezione/esche-elenco";

interface Quadro {
  conf: ConfEsche;
  attivo: boolean | null;
  disponibile: boolean;
  motivo: string | null;
}

export function EscheClient({ contatti }: { contatti: Partial<Record<number, { quanti: number; indirizzi: number }>> }) {
  const [quadro, setQuadro] = useState<Quadro | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [bozza, setBozza] = useState<ConfEsche | null>(null);
  const [inCorso, setInCorso] = useState(false);

  const carica = useCallback(async () => {
    try {
      const r = await fetch("/api/protezione/esche", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Stato non letto");
      setQuadro(d);
      setBozza(d.conf);
      setErrore(null);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Stato non letto");
    }
  }, []);
  useEffect(() => {
    void carica();
  }, [carica]);

  if (errore && !quadro) return <Vuoto titolo="Stato delle esche non letto" testo={errore} />;
  if (!quadro || !bozza) return <Vuoto titolo="Lettura in corso…" />;

  const cambiata = JSON.stringify({ ...bozza, accese: [...bozza.accese].sort() }) !== JSON.stringify({ ...quadro.conf, accese: [...quadro.conf.accese].sort() });
  const scambia = (n: NomeEsca) => setBozza({ ...bozza, accese: bozza.accese.includes(n) ? bozza.accese.filter((x) => x !== n) : [...bozza.accese, n] });
  const applica = async () => {
    setInCorso(true);
    if (bozza.motore === "opencanary" && quadro.conf.motore !== "opencanary") toast.info("Se OpenCanary non c'è ancora lo installo adesso: ci vogliono un paio di minuti.");
    try {
      const r = await fetch("/api/protezione/esche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bozza) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) toast.success(String(d.messaggio ?? "Fatto"));
      else toast.error(String(d.messaggio ?? d.error ?? "Non riuscito"));
      await carica();
    } finally {
      setInCorso(false);
    }
  };
  const accese = quadro.conf.accese.length;

  return (
    <>
      {/* Due riquadri a parole (Riccardo, 02/12/2026): prima una riga «Esche · accese · 1» con tre note in monospazio. */}
      <div className="grid gap-3 xl:grid-cols-2">
        <RiquadroTestata titolo="Finti servizi accesi" grande={`${accese} di ${NOMI_ESCHE.length}`}>
          {accese === 0 ? <span className="text-muted-foreground">Nessuno: alla rete non è presentato nessun finto servizio.</span>
            : quadro.attivo === false ? <span className={SEGNO_ATTENZIONE}>▲ accesi, ma il servizio delle esche è fermo</span>
            : <span className={SEGNO_OK}>✓ il servizio delle esche risponde</span>}
        </RiquadroTestata>
        <RiquadroTestata titolo="Come rispondono" grande={quadro.conf.motore === "opencanary" ? "OpenCanary" : quadro.conf.lente ? "Lente: fanno perdere tempo a chi prova" : "Normali"}>
          <span className="text-muted-foreground">
            {quadro.conf.motore === "opencanary"
              ? `Le fa OpenCanary (SMB resta al servizio di DA-IPAM), senza privilegi. ${quadro.conf.password ? "Le password provate si conservano cifrate: si vedono in «Chi ha provato a entrare»." : "Le password provate non si conservano: si accende in «Chi ha provato a entrare»."}`
              : "Girano in un servizio a parte, senza privilegi. Le password provate non si conservano mai."}
          </span>
        </RiquadroTestata>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Motore OpenCanary (Riccardo, 08/12/2026). Le risposte lente le sa fare solo il servizio di DA-IPAM. */}
        <Button variant="outline" disabled={inCorso || !quadro.disponibile} onClick={() => setBozza(bozza.motore === "opencanary" ? { ...bozza, motore: "nostro", accese: bozza.accese.filter((n) => !SOLO_OPENCANARY.includes(n)) } : { ...bozza, motore: "opencanary" })}>
          {bozza.motore === "opencanary" ? "Torna al servizio di DA-IPAM" : "Fai rispondere OpenCanary"}
        </Button>
        {bozza.motore !== "opencanary" && (
          <Button variant="outline" disabled={inCorso || !quadro.disponibile} onClick={() => setBozza({ ...bozza, lente: !bozza.lente })}>
            {bozza.lente ? "Torna alle risposte normali" : "Passa alle risposte lente"}
          </Button>
        )}
        <Button disabled={inCorso || !quadro.disponibile || !cambiata} onClick={() => void applica()}>Applica</Button>
        {cambiata && <span className={SEGNO_ATTENZIONE}>▲ scelte cambiate: premi «Applica»</span>}
      </div>
      {!quadro.disponibile && <Vuoto titolo="Le esche non si possono accendere da questa macchina" testo={quadro.motivo ?? ""} />}
      <Pannello
        titolo="Finti servizi presentati alla rete"
        conteggio={NOMI_ESCHE.length}
        sottotitolo="Ognuno si accende e si spegne da qui. Nessuno ha un motivo buono per collegarsi a queste porte: chi lo fa compare in «Chi ha provato a entrare»."
        corpoClassName="p-0"
        piede={cambiata ? "▲ Le scelte sono cambiate: premi «Applica» per renderle vere." : "Un'esca non prende mai una porta già usata da un servizio vero: in quel caso «Applica» si rifiuta e dice quale. Di OpenCanary non sono collegati: HTTPS e HTTP (porte di DA-IPAM), il suo SMB (vuole Samba vero), il rilevatore di scansioni (usa iptables: qui lo fa il filtro), LLMNR."}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Esca</TableHead>
              <TableHead>Porta</TableHead>
              <TableHead>Chi risponde</TableHead>
              <TableHead>Cosa fa</TableHead>
              <TableHead>Registra</TableHead>
              <TableHead>Adesso</TableHead>
              <TableHead>Contatti (24 ore)</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {NOMI_ESCHE.map((n) => {
              const vera = quadro.conf.accese.includes(n);
              const scelta = bozza.accese.includes(n);
              const c = contatti[ESCHE[n].porta];
              const oc = bozza.motore === "opencanary" && SERVE_OPENCANARY.includes(n);
              const soloOc = SOLO_OPENCANARY.includes(n) && bozza.motore !== "opencanary";
              return (
                <TableRow key={n}>
                  <TableCell className="font-semibold">{ESCHE[n].nome}</TableCell>
                  <TableCell className="font-mono">{ESCHE[n].porta}/{ESCHE[n].udp ? "udp" : "tcp"}</TableCell>
                  <TableCell className="text-[13px]">{soloOc ? <span className="text-muted-foreground">solo con OpenCanary</span> : oc ? "OpenCanary" : "servizio di DA-IPAM"}</TableCell>
                  <TableCell className="text-[13px] text-muted-foreground">{ESCHE[n].cosa}</TableCell>
                  <TableCell className="text-[13px] text-muted-foreground">{oc ? ESCHE[n].registra : SOLO_OPENCANARY.includes(n) || n === "iis" || n === "php" || n === "java" || n === "fortimanager" ? ESCHE[n].registra : n === "smb" || n === "rdp" || n === "ssh" ? "solo il contatto" : "nome"}</TableCell>
                  <TableCell>{vera ? <Segno tono="pieno" segno="●">accesa</Segno> : <Segno tono="vuoto" segno="○">spenta</Segno>}</TableCell>
                  <TableCell className="font-mono">{c ? `${c.quanti} da ${c.indirizzi}` : "—"}</TableCell>
                  <TableCell className="text-right">
                    <span className="inline-flex items-center gap-2">
                      {scelta !== vera && <Segno tono="avviso" segno="▲">{scelta ? "da accendere" : "da spegnere"}</Segno>}
                      <Button size="sm" variant={scelta ? "outline" : "default"} disabled={inCorso || !quadro.disponibile || soloOc} onClick={() => scambia(n)}>{scelta ? "Spegni" : "Accendi"}</Button>
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Pannello>
    </>
  );
}
