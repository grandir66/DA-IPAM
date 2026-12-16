"use client";

/** Il dettaglio della macchina scelta (tavola, oggetto 13) e «Abbina», che dice a IPAM quale apparato è. */
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import Link from "@/components/link";
import { SEGNO_OK } from "@/components/shared/riquadro-testata";
import { seSiFerma, type Macchina, type Pagina } from "@/lib/macchine/componi";
import { NOME_PIATTAFORMA } from "@/lib/macchine/modello";
import { cn } from "@/lib/utils";
import { MOTIVI, schedaDi } from "./parole";

const TITOLO = "mt-3 mb-1 text-[13px] font-bold tracking-wide text-muted-foreground uppercase";
const BOTTONE = "block w-full rounded-md border px-3 py-1.5 text-left text-sm font-semibold hover:bg-muted";

function durata(s: number): string {
  const g = Math.floor(s / 86400);
  const o = Math.floor(s / 3600);
  return g > 0 ? `${g} ${g === 1 ? "giorno" : "giorni"}` : o > 0 ? `${o} ${o === 1 ? "ora" : "ore"}` : "meno di un'ora";
}
const quando = (iso: string): string => new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

interface Candidato { id: number; ip: string; nome: string | null }

function Abbina({ m, onFatto }: { m: Macchina; onFatto: () => Promise<void> }) {
  const [q, setQ] = useState(m.nome);
  const [trovati, setTrovati] = useState<Candidato[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [invio, setInvio] = useState(false);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      fetch(`/api/macchine/abbina?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ hosts: Candidato[] }>) : Promise.reject(new Error(`il server ha risposto ${r.status}`))))
        .then((d) => { if (vivo) { setTrovati(d.hosts); setErrore(null); } })
        .catch((e: unknown) => { if (vivo) setErrore(e instanceof Error ? e.message : "errore sconosciuto"); });
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);
  const salva = async (hostId: number | null) => {
    setInvio(true);
    try {
      const r = await fetch("/api/macchine/abbina", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chiave: m.chiave, host_id: hostId }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `il server ha risposto ${r.status}`);
      toast.success(hostId === null ? "Abbinamento a mano tolto" : `${m.nome} abbinata`);
      await onFatto();
    } catch (e) {
      toast.error(`Abbinamento non salvato: ${e instanceof Error ? e.message : "errore sconosciuto"}`);
    } finally {
      setInvio(false);
    }
  };
  return (
    <div className="mt-2 rounded-lg border p-2">
      <label className="text-[13px] font-semibold">Quale apparato è?
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome o indirizzo" className="mt-1 h-8 w-full rounded-md border bg-background px-2 text-sm font-normal" />
      </label>
      {errore && <p role="alert" className="mt-1 text-[13px]">▲ Elenco non letto: {errore}</p>}
      <ul className="mt-1 max-h-56 space-y-1 overflow-y-auto">
        {(trovati ?? []).map((h) => (
          <li key={h.id}><button type="button" disabled={invio} onClick={() => void salva(h.id)} className="w-full rounded border px-2 py-1 text-left text-[13px] hover:bg-muted disabled:opacity-50"><b>{h.nome ?? "senza nome"}</b> <span className="font-mono text-muted-foreground">{h.ip}</span></button></li>
        ))}
      </ul>
      {trovati?.length === 0 && <p className="mt-1 text-[13px] text-muted-foreground">Nessun apparato con questo nome o indirizzo.</p>}
      {m.come === "a mano" && <button type="button" disabled={invio} onClick={() => void salva(null)} className="mt-1.5 text-[13px] font-semibold underline">Togli l&apos;abbinamento a mano</button>}
    </div>
  );
}

function Riga({ nome, children, mono }: { nome: string; children: ReactNode; mono?: boolean }) {
  return <><dt className="text-muted-foreground">{nome}</dt><dd className={cn("min-w-0 break-words", mono && "font-mono")}>{children}</dd></>;
}
const nonLetto = <span className="text-muted-foreground">non letto</span>;

export function DettaglioMacchina({ m, pagina, admin, onChiudi, onCambiata }: { m: Macchina; pagina: Pagina; admin: boolean; onChiudi: () => void; onCambiata: () => Promise<void> }) {
  const [abbina, setAbbina] = useState(admin && m.motivo === "da-abbinare");
  const gruppo = pagina.gruppi.find((g) => g.nodi.some((n) => n.id === m.nodoId));
  const nodo = gruppo?.nodi.find((n) => n.id === m.nodoId);
  const ferma = seSiFerma(pagina, m.nodoId, m.chiave);
  const inCluster = (gruppo?.nodi.length ?? 0) > 1;
  const altri = m.ips.filter((ip) => ip !== m.indirizzo);
  return (
    <aside aria-label={`Dettaglio di ${m.nome}`} className="border-t p-3 text-sm lg:border-t-0 lg:border-l">
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 text-lg leading-tight font-bold break-words">{m.nome}</h2>
        <button type="button" onClick={onChiudi} aria-label="Chiudi il dettaglio" className="rounded px-1.5 hover:bg-muted">✕</button>
      </div>
      <p className="mt-1">{m.accesa ? <><span className={SEGNO_OK}>✓ accesa</span>{m.accesaDaSecondi !== null && ` da ${durata(m.accesaDaSecondi)}`}</> : <span className="rounded-md border px-1.5 py-0.5 text-[13px] font-semibold">■ spenta</span>}</p>
      {m.motivo && <p className="mt-2 rounded-lg border-2 border-dashed border-[#0D2537] bg-[#FFF6C2] p-2 text-[13px] text-[#0D2537]"><b>▲ {MOTIVI[m.motivo].nome}</b>: {MOTIVI[m.motivo].perche}. {MOTIVI[m.motivo].rimedio}</p>}

      <h3 className={TITOLO}>Dove sta</h3>
      <div className="border-l-[3px] border-foreground pl-2 leading-relaxed">
        {inCluster && <div>Cluster di {gruppo?.nodi.length} nodi</div>}
        <div className={inCluster ? "pl-2" : ""}>{inCluster && "└ "}{m.nodo}</div>
        <div className={inCluster ? "pl-6" : "pl-2"}>└ <b>{m.nome}</b>{m.numero !== null && ` · ${m.tipo === "lxc" ? "container" : "VM"} ${m.numero}`}</div>
      </div>
      <dl className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1">
        <Riga nome="Indirizzo" mono={m.indirizzo !== null}>{m.indirizzo ?? "non noto"}{m.dedotto && " ≈"}{altri.length > 0 && <span className="block text-[13px] text-muted-foreground">anche {altri.join(", ")}</span>}</Riga>
        <Riga nome="VLAN">{m.vlan.length === 0 && m.reti.length === 0 ? nonLetto : [m.vlan.join(", "), ...m.reti].filter(Boolean).join(" · ")}</Riga>
        <Riga nome="Scheda">{m.ponti.length > 0 ? `${m.ponti.length > 1 ? "reti" : nodo?.piattaforma === "vmware" ? "rete" : "ponte"} ${m.ponti.join(", ")}` : nonLetto}</Riga>
        <Riga nome="CPU">{m.cpu ?? nonLetto}</Riga>
        <Riga nome="RAM">{m.ramGb !== null ? `${m.ramGb.toLocaleString("it-IT")} GB` : nonLetto}</Riga>
        <Riga nome="Dischi">{m.dischi.length === 0 ? nonLetto : m.dischi.map((d, i) => <span key={i} className="block">{d.gb?.toLocaleString("it-IT")} GB{d.dove && ` su ${d.dove}`}</span>)}</Riga>
        {m.sistema && <Riga nome="Sistema">{m.sistema}</Riga>}
        <Riga nome="In IPAM">{m.hostId === null ? "non abbinata" : `abbinata per ${m.come === "a mano" ? "scelta a mano" : m.come}`}</Riga>
      </dl>

      <h3 className={TITOLO}>Cosa fa</h3>
      {m.funzioni.length > 0 ? <div className="flex flex-wrap gap-1">{m.funzioni.map((f) => <span key={f.slug} className="rounded-md border bg-muted/50 px-1.5 text-[13px]">{f.etichetta}</span>)}</div>
        : <p className="text-muted-foreground">{m.hostId === null ? "non si sa: manca l'abbinamento con un apparato" : "nessuna funzione riconosciuta"}</p>}

      {m.accesa && (
        <>
          <h3 className={TITOLO}>Se si ferma {m.nodo}</h3>
          <p>
            {ferma.altre === 0 ? "non si fermano altre macchine" : <>{ferma.altre === 1 ? "si ferma con lei" : "si fermano con lei"} <b>{ferma.altre === 1 ? "un'altra macchina accesa" : `altre ${ferma.altre} macchine accese`}</b></>}
            {ferma.servizi.length > 0 && <>{" "}{ferma.altre === 0 ? "ma si ferma" : "e"} {ferma.servizi.length === 1 ? "il servizio" : "i servizi"} <b>{ferma.servizi.map((s) => s.nome).join(", ")}</b> <span className="text-muted-foreground">(catalogo NIS2)</span></>}
            {ferma.altriNodi.length > 0 && <>, salvo che il cluster le riavvii su {ferma.altriNodi.length > 2 ? "un altro nodo" : ferma.altriNodi.join(" o ")}</>}.
          </p>
        </>
      )}

      <h3 className={TITOLO}>Letto</h3>
      <p>da {nodo ? NOME_PIATTAFORMA[nodo.piattaforma] : "—"}{nodo?.lettoIl && `, ${quando(nodo.lettoIl)}`}</p>

      <div className="mt-3 space-y-1.5">
        {m.hostId !== null && <Link href={schedaDi(m.hostId)} className={cn(BOTTONE, "border-[#0D2537] bg-[#0D2537] text-white hover:bg-[#0D2537]/90 dark:border-[#E6EEF4] dark:bg-[#E6EEF4] dark:text-[#0D2537]")}>Apri la scheda</Link>}
        {m.hostId !== null && <Link href={`/topology?host=${m.hostId}`} className={BOTTONE}>Trova nella Mappa</Link>}
        {admin && <button type="button" onClick={() => setAbbina((v) => !v)} aria-expanded={abbina} className={BOTTONE}>{m.hostId === null ? "Abbina" : "Cambia abbinamento"} {abbina ? "▴" : "▸"}</button>}
        {admin && abbina && <Abbina m={m} onFatto={async () => { await onCambiata(); setAbbina(false); }} />}
      </div>
    </aside>
  );
}
