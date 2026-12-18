"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Segno } from "@/components/protezione/pezzi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Esito, Gruppi } from "@/lib/agenti/installa-wazuh";
import { MINUTI_ATTESA } from "@/lib/agenti/installa-wazuh-soglie";
import { parseDbDate } from "@/lib/db-date";
import { gruppiDi, nomeBase, type Profilo } from "@/lib/agenti/gruppo-wazuh";
import { SceltaGruppo, comandoPer } from "./comandi-wazuh";

type Quadro = Gruppi & { server: string | null; esiti: Esito[]; gruppiServer: string[] | null; versione: string | null };
const NOMI = { linux: "Linux", windows: "Windows", macos: "macOS" } as const;
export const APERTI = new Set<Esito["stato"]>(["attesa", "in_corso", "da_sentire"]);

const ms = (v: string | null): number | null => { const t = v ? parseDbDate(v).getTime() : NaN; return Number.isNaN(t) ? null : t; };
const ora = (v: string | null) => { const t = ms(v); return t === null ? "" : new Date(t).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }); };
const giorno = (t: number) => new Date(t).toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
const quando = (v: string | null) => { const t = ms(v); return t === null ? "mai" : `${giorno(t) === giorno(Date.now()) ? "oggi" : giorno(t)} ${ora(v)}`; };
const giorni = (v: string | null) => { const t = ms(v); return t === null ? "mai" : `${Math.floor((Date.now() - t) / 86_400_000)} giorni fa`; };

export async function chiama<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, corpo === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok || !j) throw new Error(j?.error ?? `Errore ${r.status}`);
  return j;
}
export const avvisa = (e: unknown) => toast.error(e instanceof Error ? e.message : "Non riuscito");

/** `di`: per Sysmon «attivo» vuol dire che arrivano i suoi eventi. */
export function Stato({ e, di = "wazuh" }: { e: Esito; di?: "wazuh" | "sysmon" }) {
  const t = di === "sysmon"
    ? { si: "attivo, gli eventi arrivano", ultimo: "ultimo evento", muto: "installato, aspetto il primo evento", no: "non arrivano eventi" }
    : { si: "attivo in Wazuh", ultimo: "contatto", muto: "installato, non si è ancora sentito", no: "non arriva a Wazuh" };
  const [segno, sotto] =
    e.stato === "attivo" ? [<Segno key="s" tono="ok" segno="✓">{t.si}</Segno>, `installato ${ora(e.fine)}, ${t.ultimo} ${ora(e.contatto)}`]
    : e.stato === "da_sentire" ? [<Segno key="s" tono="avviso" segno="◐">{t.muto}</Segno>, `installato alle ${ora(e.fine)}; dopo ${MINUTI_ATTESA} minuti diventa «${t.no}»`]
    : e.stato === "in_corso" ? [<Segno key="s" tono="avviso" segno="◔">in corso</Segno>, `da ${ora(e.inizio)}`]
    : e.stato === "attesa" ? [<Segno key="s" tono="vuoto" segno="○">in attesa</Segno>, ""]
    : e.stato === "tolto" ? [<Segno key="s" tono="vuoto" segno="–">tolto dalla coda</Segno>, ""]
    : [<Segno key="s" tono="pieno" segno="✕">{e.stato === "non_arriva" ? t.no : "non riuscito"}</Segno>, e.motivo ?? ""];
  return <>{segno}{sotto && <span className="mt-0.5 block text-[13px] whitespace-normal text-muted-foreground">{sotto}</span>}</>;
}

/** «Installa Wazuh» (Riccardo, 17/12/2026, tavola approvata): prima chi si può fare e come, poi l'esito di ognuno. */
export function InstallaWazuh() {
  const router = useRouter();
  const [aperta, setAperta] = useState(false);
  const [q, setQ] = useState<Quadro | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [scelti, setScelti] = useState<Set<number>>(new Set());
  const [vista, setVista] = useState<"scelta" | "esiti">("scelta");
  const [avvio, setAvvio] = useState(false);
  const [tutti, setTutti] = useState<string | null>(null);
  const [registro, setRegistro] = useState<{ nome: string; righe: string[] } | null>(null);
  // Il gruppo di Wazuh di ogni macchina (18/12/2026): proposto da IPAM, si cambia qui prima di installare.
  const [profili, setProfili] = useState<Record<string, Profilo | null>>({});
  const cambiato = useRef(false);

  const leggi = useCallback(async (prima: boolean) => {
    try {
      const n = await chiama<Quadro>("/api/agenti/wazuh");
      setQ(n);
      setErrore(null);
      if (prima) {
        setScelti(new Set(n.pronti.filter((p) => !p.lontano).map((p) => p.hostId)));
        setProfili(Object.fromEntries([...n.pronti.map((p) => [String(p.hostId), p.profilo]), ...n.comandi.map((c, i) => [`c${i}`, c.profilo])]));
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
      const r = await chiama<{ esiti: Esito[] }>("/api/agenti/wazuh", { hostIds, profili: Object.fromEntries(hostIds.map((id) => [String(id), profili[String(id)] ?? undefined])) });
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

  const profiloDi = (chiave: string) => profili[chiave] ?? null;
  const cambia = (chiave: string) => (p: Profilo | null) => setProfili((v) => ({ ...v, [chiave]: p }));
  const senzaGruppo = [...scelti].filter((id) => !profiloDi(String(id))).length;
  // Gruppi scelti che il server non ha: IPAM li toglie all'installazione (con loro l'agente non si registra).
  const mancanti = q?.gruppiServer ? [...new Set(Object.values(profili).flatMap((p) => (p ? gruppiDi(p).split(",") : [])))].filter((g) => !q.gruppiServer!.includes(g)) : [];

  const quanti = q ? q.pronti.length + q.comandi.reduce((n, c) => n + c.nomi.length, 0) + q.esclusi.length : 0;
  const conta = (s: Esito["stato"][]) => q?.esiti.filter((e) => s.includes(e.stato)).length ?? 0;
  const pronto = (id: number) => q?.pronti.some((p) => p.hostId === id) ?? false;

  return (
    <>
      <Button onClick={apri} className="font-semibold">Installa Wazuh…</Button>
      <Dialog open={aperta} onOpenChange={(o) => { if (!o) chiudi(); }}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-[920px]">
          <div className="flex items-baseline gap-3 border-b px-4 py-3 pr-12">
            <DialogTitle className="text-[17px] font-bold">Installa Wazuh</DialogTitle>
            <DialogDescription className="text-[14px]">
              {vista === "esiti" ? "una macchina alla volta · puoi chiudere, continua da sola" : q ? `${quanti} computer senza · server: ${q.server ?? "non configurato"}` : ""}
            </DialogDescription>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {errore ? <p className="p-4 text-[14px]">▲ {errore}</p> : !q ? <p className="p-4 text-[14px] text-muted-foreground">Lettura in corso…</p>
            : registro ? (
              <div className="p-4">
                <p className="mb-2 font-semibold">Registro di {registro.nome}</p>
                <pre className="max-h-[55vh] overflow-auto rounded-md border bg-muted p-3 text-[12.5px] whitespace-pre-wrap">{registro.righe.length > 0 ? registro.righe.join("\n") : "La macchina non ha risposto niente: il motivo è nella colonna «Esito»."}</pre>
              </div>
            ) : vista === "esiti" ? (
              <Table>
                <TableHeader><TableRow><TableHead>Computer</TableHead><TableHead>Esito</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {q.esiti.map((e) => (
                    <TableRow key={e.operationId}>
                      <TableCell className="font-semibold">{e.nome}</TableCell>
                      <TableCell className="max-w-[460px]"><Stato e={e} /></TableCell>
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
            ) : !q.server ? (
              <p className="p-4 text-[14px]">▲ Wazuh non è configurato in questa installazione: si imposta in Impostazioni › Moduli › Wazuh.</p>
            ) : (
              <>
                <div className="px-4 pt-3 pb-2">
                  <h3 className="text-[16px] font-bold">Può farlo IPAM · {q.pronti.length}</h3>
                  <p className="text-[14px] text-muted-foreground">{q.pronti.length > 0 ? "Solo macchine con una credenziale già verificata. IPAM non ne prova altre." : "Nessuna di queste macchine ha una credenziale WinRM o SSH già verificata."}</p>
                </div>
                {q.pronti.length > 0 && (
                  <Table>
                    <TableHeader><TableRow><TableHead className="w-10" /><TableHead>Computer</TableHead><TableHead>Gruppo di Wazuh</TableHead><TableHead>Come entra</TableHead><TableHead>Visto</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {q.pronti.map((p) => (
                        <TableRow key={p.hostId}>
                          <TableCell><input type="checkbox" className="size-[18px] accent-[#0D2537] dark:accent-sky-300" aria-label={`Scegli ${p.nome}`} checked={scelti.has(p.hostId)}
                            onChange={(ev) => setScelti((v) => { const n = new Set(v); if (ev.target.checked) n.add(p.hostId); else n.delete(p.hostId); return n; })} /></TableCell>
                          <TableCell><span className="font-semibold">{p.nome}</span><span className="block text-[13px] text-muted-foreground">{p.sistema} · <span className="font-mono">{p.ip}</span></span></TableCell>
                          <TableCell className="min-w-[220px]"><SceltaGruppo famiglia={p.famiglia} profilo={profiloDi(String(p.hostId))} cambia={cambia(String(p.hostId))} etichetta={p.nome} />{!p.profilo && <span className="mt-0.5 block text-[13px] text-muted-foreground">IPAM non sa che macchina è</span>}</TableCell>
                          <TableCell className="text-[14px]">{p.via}</TableCell>
                          <TableCell className="text-[14px]">{p.lontano ? <><Segno tono="avviso" segno="▲">{giorni(p.visto)}</Segno><span className="block text-[13px] text-muted-foreground">forse è spento</span></> : quando(p.visto)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {q.comandi.length > 0 && (
                  <div className="border-t px-4 py-3">
                    <h3 className="text-[16px] font-bold">Serve un comando sulla macchina · {q.comandi.reduce((n, c) => n + c.nomi.length, 0)}</h3>
                    <p className="mb-1 text-[14px] text-muted-foreground">Lo stesso comando vale per tutte le macchine di quel sistema e di quel gruppo. Va lanciato da amministratore.</p>
                    {q.comandi.map((c, i) => (
                      <div key={`${c.famiglia}:${c.profilo ? gruppiDi(c.profilo) : ""}`} className="grid grid-cols-[80px_200px_36px_1fr_auto] items-center gap-3 border-t py-2 text-[14px]">
                        <b>{NOMI[c.famiglia]}</b>
                        <SceltaGruppo famiglia={c.famiglia} profilo={profiloDi(`c${i}`)} cambia={cambia(`c${i}`)} etichetta={`${NOMI[c.famiglia]} ${c.profilo ? nomeBase(c.profilo.base) : ""}`} />
                        <b>{c.nomi.length}</b>
                        <span className="text-muted-foreground">
                          {tutti === c.famiglia ? c.nomi.join(", ") : c.nomi.slice(0, 5).join(", ")}
                          {c.nomi.length > 5 && <button type="button" className="ml-1.5 font-semibold text-[#006C96] underline underline-offset-2 dark:text-sky-300" onClick={() => setTutti(tutti === c.famiglia ? null : c.famiglia)}>{tutti === c.famiglia ? "meno" : "tutti"}</button>}
                        </span>
                        <span className="flex gap-2"><Button variant="outline" disabled={!profiloDi(`c${i}`)} onClick={() => { const p = profiloDi(`c${i}`); if (p) void comandoPer(p, false); }}>Copia comando</Button><Button variant="outline" disabled={!profiloDi(`c${i}`)} onClick={() => { const p = profiloDi(`c${i}`); if (p) void comandoPer(p, true); }}>Scarica</Button></span>
                      </div>
                    ))}
                  </div>
                )}
                {mancanti.length > 0 && <p className="border-t px-4 py-3 text-[14px]"><Segno tono="avviso" segno="▲">Sul server di Wazuh mancano i gruppi {mancanti.join(", ")}</Segno> <span className="text-muted-foreground">IPAM li toglie all&apos;installazione, e senza nessun gruppo usa default. Si creano da DA-Wazuh, pagina «Gruppi».</span></p>}
                {q.esclusi.length > 0 && <p className="border-t px-4 py-3 text-[14px]"><b>Esclusi · {q.esclusi.length}</b> <span className="text-muted-foreground">{q.esclusi.map((e) => `${e.nome}: ${e.motivo}`).join("; ")}.</span></p>}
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
                <span className="text-[14px] text-muted-foreground">{scelti.size === 1 ? "Scelto 1 computer" : `Scelti ${scelti.size} computer`}{senzaGruppo > 0 && ` · ${senzaGruppo} senza gruppo: sceglilo`}</span>
                {q.esiti.length > 0 && <Button variant="outline" onClick={() => setVista("esiti")}>Esiti di oggi ({q.esiti.length})</Button>}
                <Button variant="outline" className="ml-auto" onClick={chiudi}>Annulla</Button>
                <Button className="font-semibold" disabled={scelti.size === 0 || senzaGruppo > 0 || avvio || !q.server} onClick={() => void installa([...scelti])}>{avvio ? "Avvio…" : `Installa su ${scelti.size} computer`}</Button>
              </>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
