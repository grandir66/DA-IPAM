"use client";

/**
 * «Dove stanno le esche» (13/12/2026, tavola approvata, oggetti 1-4): l'appliance e ogni sonda, con indirizzi esca,
 * esche accese, stato e contatti delle ultime 24 ore. Un clic su una sonda apre indirizzi ed esche; «Applica» li manda
 * alla sonda, che li applica da sé (root).
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Pannello } from "@/components/shared/console";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno } from "@/components/protezione/pezzi";
import { ESCHE_SONDA, indirizziDaTesto, validaScelteSonda, type EscaSonda, type PostoEsche } from "@/lib/protezione/esche-sonde-forma";

const STATO: Record<PostoEsche["stato"], { tono: "pieno" | "vuoto" | "avviso"; segno: string; testo: string }> = {
  accese: { tono: "pieno", segno: "●", testo: "accese" },
  spente: { tono: "vuoto", segno: "○", testo: "spente" },
  assenti: { tono: "vuoto", segno: "○", testo: "assenti" },
  non_raggiungibile: { tono: "avviso", segno: "▲", testo: "non risponde" },
};

const testoIndirizzi = (p: PostoEsche) => p.indirizzi.map((r) => (r.vlan ? `${r.vlan} ${r.indirizzo}` : r.indirizzo)).join("\n");

export function PostiEsche({ appliance }: { appliance: { esche: string[]; contatti24h: number; attivo: boolean | null } }) {
  const [posti, setPosti] = useState<PostoEsche[] | null>(null);
  const [aperta, setAperta] = useState<number | null>(null);
  const [esche, setEsche] = useState<EscaSonda[]>([]);
  const [testo, setTesto] = useState("");
  const [errori, setErrori] = useState<string[]>([]);
  const [inCorso, setInCorso] = useState(false);

  const carica = useCallback(async () => {
    try {
      const r = await fetch("/api/protezione/esche/sonde", { cache: "no-store" });
      const j = (await r.json()) as { posti?: PostoEsche[]; error?: string };
      if (!r.ok) throw new Error(j.error ?? `risposta ${r.status}`);
      setPosti(j.posti ?? []);
    } catch (e) {
      toast.error(`Esche delle sonde non lette: ${e instanceof Error ? e.message : "errore"}`);
      setPosti([]);
    }
  }, []);
  useEffect(() => { void carica(); }, [carica]);

  const apri = (p: PostoEsche) => {
    if (aperta === p.id) { setAperta(null); return; }
    setAperta(p.id); setEsche(p.esche); setTesto(testoIndirizzi(p)); setErrori([]);
  };
  const applica = async (id: number) => {
    const scelte = { esche, indirizzi: indirizziDaTesto(testo) };
    const motivi = validaScelteSonda(scelte);
    setErrori(motivi);
    if (motivi.length) return;
    setInCorso(true);
    try {
      const r = await fetch(`/api/protezione/esche/sonde/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scelte) });
      const j = (await r.json()) as { error?: string; motivi?: string[] };
      if (!r.ok) { setErrori([j.error ?? `risposta ${r.status}`, ...(j.motivi ?? [])]); return; }
      toast.success("Mandate alla sonda: le applica in qualche secondo");
      setAperta(null);
      setTimeout(() => void carica(), 5000);
    } finally {
      setInCorso(false);
    }
  };

  return (
    <Pannello titolo="Dove stanno le esche" conteggio={posti ? posti.length + 1 : undefined} sottotitolo="Questa appliance e le sonde. Un clic su una sonda apre indirizzi ed esche; «Applica» li manda alla sonda." corpoClassName="p-0">
      <Table>
        <TableHeader>
          <TableRow><TableHead>Posto</TableHead><TableHead>Indirizzi esca</TableHead><TableHead>Esche accese</TableHead><TableHead>Stato</TableHead><TableHead>Contatti (24 ore)</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell><span className="font-semibold">Questa appliance</span><span className="block text-[13px] text-muted-foreground">porte alte, accanto all&apos;IPAM</span></TableCell>
            <TableCell className="text-[13px]">il suo indirizzo</TableCell>
            <TableCell className="text-[13px]">{appliance.esche.length ? appliance.esche.join(", ") : "—"}</TableCell>
            <TableCell>{appliance.esche.length ? <Segno tono="pieno" segno="●">accese</Segno> : <Segno tono="vuoto" segno="○">spente</Segno>}</TableCell>
            <TableCell className="font-mono">{appliance.contatti24h}</TableCell>
          </TableRow>
          {posti === null && <TableRow><TableCell colSpan={5} className="text-[13px] text-muted-foreground">Chiedo alle sonde…</TableCell></TableRow>}
          {posti?.map((p) => {
            const s = STATO[p.stato];
            return [
              <TableRow key={p.id} className={p.stato === "non_raggiungibile" ? "" : "cursor-pointer"} onClick={() => p.stato !== "non_raggiungibile" && p.stato !== "assenti" && apri(p)}>
                <TableCell><span className="font-semibold">{p.nome}</span><span className="block text-[13px] text-muted-foreground">sonda{p.stato === "assenti" ? ", esche non installate" : p.trunk ? ` · trunk ${p.trunk}` : ""}</span></TableCell>
                <TableCell className="text-[13px]">{p.indirizzi.length ? p.indirizzi.map((r) => <span key={r.indirizzo} className="block">{r.vlan ? `VLAN ${r.vlan} · ` : "senza VLAN · "}{r.indirizzo.split("/")[0]}</span>) : "—"}</TableCell>
                <TableCell className="text-[13px]">{p.esche.length ? p.esche.join(", ") : "—"}</TableCell>
                <TableCell>
                  <Segno tono={s.tono} segno={s.segno}>{s.testo}</Segno>
                  {p.applicazione.esito && p.applicazione.esito !== "applicata" && <span className="block text-[13px]">▲ ultima scelta {p.applicazione.esito}{p.applicazione.errore ? `: ${p.applicazione.errore}` : ""}</span>}
                </TableCell>
                <TableCell className="font-mono">{p.stato === "assenti" ? "—" : p.contatti24h}</TableCell>
              </TableRow>,
              aperta === p.id && (
                <TableRow key={`${p.id}-modifica`}>
                  <TableCell colSpan={5} className="bg-muted/40">
                    <div className="grid gap-4 xl:grid-cols-2">
                      <div>
                        <p className="mb-1 text-[13px] font-semibold">Indirizzi esca, uno per riga: «VLAN indirizzo/maschera» o solo «indirizzo/maschera» per la rete senza VLAN</p>
                        <Textarea rows={5} className="font-mono" value={testo} onChange={(e) => setTesto(e.target.value)} placeholder={"10 192.168.10.250/24\n20 192.168.20.250/24"} />
                        <p className="mt-1 text-[13px] text-muted-foreground">Senza gateway: ogni indirizzo risponde solo nella sua rete.</p>
                      </div>
                      <div>
                        <p className="mb-1 text-[13px] font-semibold">Esche accese</p>
                        <div className="flex flex-wrap gap-2">
                          {ESCHE_SONDA.map((n) => {
                            const si = esche.includes(n);
                            return <Button key={n} size="sm" variant={si ? "default" : "outline"} onClick={() => setEsche(si ? esche.filter((x) => x !== n) : [...esche, n])}>{si ? "● " : "○ "}{n}</Button>;
                          })}
                        </div>
                      </div>
                    </div>
                    {errori.length > 0 && <ul className="mt-2 text-[13px] font-semibold">{errori.map((e) => <li key={e}>▲ {e}</li>)}</ul>}
                    <div className="mt-3 flex gap-2">
                      <Button disabled={inCorso} onClick={() => void applica(p.id)}>Applica</Button>
                      <Button variant="outline" disabled={inCorso} onClick={() => setAperta(null)}>Annulla</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ),
            ];
          })}
        </TableBody>
      </Table>
    </Pannello>
  );
}
