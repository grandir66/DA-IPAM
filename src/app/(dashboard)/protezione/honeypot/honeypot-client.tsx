"use client";

/**
 * «Honeypot distribuiti» (Riccardo, 28/12/2026, tavola approvata): l'elenco degli honeypot è il centro della pagina; sotto, le
 * reti che non ne hanno uno e le sonde che li ospitano. Lo stato è sempre segno + parola (Riccardo è daltonico).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import Link from "@/components/link";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Segno } from "@/components/protezione/pezzi";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchJson } from "@/lib/fetch-json";
import { PROFILI, SERVIZI_FINTI, soloIp, STATI_HONEYPOT, STATI_SONDA, type HoneypotVisto, type QuadroHoneypot, type SondaVista } from "@/lib/honeypot/forma";
import { Contatti } from "./contatti";
import { ModuloHoneypot, type Apertura } from "./modulo-honeypot";
import { Prepara } from "./prepara";

const RETI_IN_VISTA = 15;
const tono = (segno: "●" | "▲" | "○") => (segno === "●" ? "pieno" : segno === "▲" ? "avviso" : "vuoto") as "pieno" | "avviso" | "vuoto";

export function HoneypotClient() {
  const [q, setQ] = useState<QuadroHoneypot | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [modulo, setModulo] = useState<Apertura | null>(null);
  const [contatti, setContatti] = useState<HoneypotVisto | null>(null);
  const [prepara, setPrepara] = useState<SondaVista | null>(null);
  const [inCorso, setInCorso] = useState<number | null>(null);
  const [tutteLeReti, setTutteLeReti] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const carica = useCallback(async () => {
    const r = await fetchJson<QuadroHoneypot>("/api/protezione/honeypot", { cache: "no-store" });
    if (r.ok) { setQ(r.data); setErrore(null); } else setErrore(r.message);
  }, []);
  useEffect(() => { void carica(); }, [carica]);
  // Mentre una sonda si prepara si rilegge ogni 10 secondi; altrimenti ogni minuto.
  const siPrepara = q?.sonde.some((s) => s.preparazione?.aperta) ?? false;
  useEffect(() => {
    timer.current = setInterval(() => void carica(), siPrepara ? 10_000 : 60_000);
    return () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  }, [siPrepara, carica]);

  if (!q) {
    return errore
      ? <Vuoto titolo="Honeypot non letti" testo={errore} azione={<Button variant="outline" onClick={() => void carica()}>Riprova</Button>} />
      : <p className="p-4 text-sm text-muted-foreground" role="status">Chiedo lo stato alle sonde…</p>;
  }

  const accendi = async (h: HoneypotVisto) => {
    setInCorso(h.id);
    const r = await fetchJson<{ applicato: boolean }>(`/api/protezione/honeypot/${h.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acceso: !h.acceso }) });
    setInCorso(null);
    if (!r.ok) { toast.error(r.message); return; }
    toast.success(r.data.applicato ? `${h.nome}: ${h.acceso ? "spento" : "acceso"}` : `${h.nome}: la sonda lo sta applicando`);
    await carica();
  };

  const pronte = q.sonde.filter((s) => s.stato === "pronta");
  const daGuardare = q.honeypot.filter((h) => STATI_HONEYPOT[h.stato].segno === "▲").length;
  const accesi = q.honeypot.filter((h) => h.acceso);
  const senza = q.reti.filter((r) => !r.coperta).sort((a, b) => Number(b.sonde.length > 0) - Number(a.sonde.length > 0) || b.dispositivi - a.dispositivi || a.nome.localeCompare(b.nome, "it"));
  const coperte = q.reti.length - senza.length;
  const nomeSonda = new Map(q.sonde.map((s) => [s.id, s.nome]));

  return (
    <>
      <div className="grid gap-3 xl:grid-cols-3">
        <RiquadroTestata titolo="Honeypot in rete" grande={accesi.length === 0 ? "Nessuno" : `${accesi.length} su ${conta(new Set(accesi.map((h) => h.collector_id)).size, "sonda", "sonde")}`}>
          {daGuardare > 0 ? <span className={SEGNO_ATTENZIONE}>▲ {daGuardare === 1 ? "1 non risponde" : `${daGuardare} non rispondono`}</span>
            : accesi.length > 0 ? <span className={SEGNO_OK}>✓ rispondono tutti</span>
            : <span className="text-muted-foreground">{pronte.length > 0 ? "Premi «Aggiungi honeypot» per metterne uno." : "Prima va preparata una sonda, in fondo alla pagina."}</span>}
        </RiquadroTestata>
        <RiquadroTestata titolo="Reti coperte" grande={`${coperte} di ${q.reti.length}`}>
          <span className="text-muted-foreground">{senza.length === 0 ? "Ogni rete ha un honeypot acceso." : `${conta(senza.filter((r) => r.sonde.length > 0).length, "altra è raggiunta", "altre sono raggiunte")} da una sonda.`}</span>
        </RiquadroTestata>
        <RiquadroTestata titolo="Contatti negli ultimi 7 giorni" grande={q.contatti.quanti === 0 ? "Nessuno" : `${q.contatti.quanti.toLocaleString("it-IT")}, da ${conta(q.contatti.indirizzi, "indirizzo", "indirizzi")}`}>
          <span className="text-muted-foreground">Le scansioni di DA-IPAM non si contano.</span>{" "}
          <Link href="/protezione/tentativi" className={COLLEGAMENTO_TESTATA}>Chi ha provato ▸</Link>
        </RiquadroTestata>
      </div>

      <Pannello titolo="Honeypot" conteggio={q.honeypot.length} sottotitolo="Un clic su una riga apre i contatti ricevuti." corpoClassName="p-0"
        azioni={<Button disabled={pronte.length === 0} title={pronte.length === 0 ? "Prima va preparata una sonda" : undefined} onClick={() => setModulo({ tipo: "nuovo", rete: null })}>Aggiungi honeypot</Button>}>
        {q.honeypot.length === 0 ? (
          <div className="p-3"><Vuoto titolo="Nessun honeypot sulle sonde" testo="Un honeypot è una macchina finta: nessuno ha un motivo buono per collegarsi. Chi lo fa sta esplorando la rete." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead><TableHead>Rete</TableHead><TableHead>VLAN</TableHead><TableHead>Indirizzo</TableHead><TableHead>Sembra</TableHead>
                <TableHead>Finti servizi</TableHead><TableHead>Sonda</TableHead><TableHead>Stato</TableHead><TableHead>Ultimo contatto</TableHead><TableHead>Contatti (7 giorni)</TableHead><TableHead>Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.honeypot.map((h) => {
                const s = STATI_HONEYPOT[h.stato];
                return (
                  <TableRow key={h.id} className="cursor-pointer" onClick={() => setContatti(h)}>
                    <TableCell><button type="button" className="font-semibold hover:underline" onClick={(e) => { e.stopPropagation(); setContatti(h); }}>{h.nome}</button></TableCell>
                    <TableCell>{h.rete ?? <span className="text-muted-foreground">non in elenco</span>}</TableCell>
                    <TableCell className="font-mono">{h.vlan ?? "—"}</TableCell>
                    <TableCell className="font-mono">{soloIp(h.indirizzo)}</TableCell>
                    <TableCell>{PROFILI[h.profilo].nome}</TableCell>
                    <TableCell className="font-mono" title={h.servizi.map((x) => SERVIZI_FINTI[x].nome).join(", ")}>{h.servizi.length}</TableCell>
                    <TableCell>{h.sonda}</TableCell>
                    <TableCell><Segno tono={tono(s.segno)} segno={s.segno}>{s.testo}</Segno></TableCell>
                    <TableCell><TempoRelativo data={h.ultimo} /></TableCell>
                    <TableCell className="font-mono font-semibold">{h.contatti.toLocaleString("it-IT")}</TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <span className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={inCorso !== null} onClick={() => setModulo({ tipo: "modifica", honeypot: h })}>Modifica</Button>
                        <Button size="sm" variant="outline" disabled={inCorso !== null} onClick={() => void accendi(h)}>{inCorso === h.id ? "Aspetto la sonda…" : h.acceso ? "Spegni" : "Accendi"}</Button>
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>

      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Pannello titolo="Reti senza honeypot" conteggio={senza.length} corpoClassName="p-0"
          piede={senza.length > RETI_IN_VISTA ? <Button size="sm" variant="outline" onClick={() => setTutteLeReti((v) => !v)}>{tutteLeReti ? "Mostra le prime" : `Mostra tutte (${senza.length})`}</Button> : undefined}>
          {senza.length === 0 ? <div className="p-3"><Vuoto titolo={q.reti.length === 0 ? "Nessuna rete in DA-IPAM" : "Ogni rete ha il suo honeypot"} /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>Rete</TableHead><TableHead>VLAN</TableHead><TableHead>Dispositivi</TableHead><TableHead>Sonda che ci arriva</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {(tutteLeReti ? senza : senza.slice(0, RETI_IN_VISTA)).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell><span className="font-semibold">{r.nome}</span><span className="block font-mono text-[13px] text-muted-foreground">{r.cidr}</span></TableCell>
                    <TableCell className="font-mono">{r.vlan ?? "—"}</TableCell>
                    <TableCell className="font-mono">{r.dispositivi.toLocaleString("it-IT")}</TableCell>
                    <TableCell>{r.sonde.length === 0 ? <span className="text-muted-foreground">nessuna</span> : r.sonde.map((id) => <span key={id} className="block">{nomeSonda.get(id)}</span>)}</TableCell>
                    <TableCell>
                      {r.sonde.length === 0 ? <span className="text-[13px] text-muted-foreground">serve una sonda</span>
                        : r.sonde.some((id) => pronte.some((s) => s.id === id)) ? <Button size="sm" variant="outline" onClick={() => setModulo({ tipo: "nuovo", rete: r })}>Metti un honeypot</Button>
                        : <span className="text-[13px] text-muted-foreground">la sonda va preparata</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Pannello>

        <Pannello titolo="Sonde" conteggio={q.sonde.length} corpoClassName="p-0">
          {q.sonde.length === 0 ? <div className="p-3"><Vuoto titolo="Nessuna sonda" testo="Gli honeypot stanno sulle sonde di traffico: aggiungine una dalla pagina Traffico, con «Ospita anche honeypot»." azione={<Link href="/traffico" className={COLLEGAMENTO_TESTATA}>Vai a Traffico ▸</Link>} /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>Sonda</TableHead><TableHead>Versione</TableHead><TableHead>Honeypot</TableHead><TableHead>Pronta</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {q.sonde.map((s) => {
                  const st = STATI_SONDA[s.stato];
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-semibold">{s.nome}</TableCell>
                      <TableCell className="font-mono">{s.versione ?? "—"}</TableCell>
                      <TableCell className="font-mono">{s.honeypot}</TableCell>
                      <TableCell className="whitespace-normal">
                        <Segno tono={tono(st.segno)} segno={st.segno}>{st.testo}</Segno>
                        {s.preparazione && <span className="mt-1 block text-[13px]">{s.preparazione.errore ? `▲ Ferma: ${s.preparazione.errore}` : s.preparazione.aperta ? "Comando generato: aspetto che venga incollato sulla sonda." : "Il comando è scaduto: premi «Prepara» per uno nuovo."}</span>}
                      </TableCell>
                      <TableCell>{(s.stato === "da_preparare" || s.stato === "da_aggiornare") && <Button size="sm" variant="outline" onClick={() => setPrepara(s)}>Prepara</Button>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Pannello>
      </div>

      {modulo && <ModuloHoneypot apertura={modulo} quadro={q} onChiudi={() => setModulo(null)} onFatto={carica} />}
      {contatti && <Contatti honeypot={contatti} password={q.password} onChiudi={() => setContatti(null)} />}
      {prepara && <Prepara sonda={prepara} onChiudi={() => { setPrepara(null); void carica(); }} />}
    </>
  );
}
