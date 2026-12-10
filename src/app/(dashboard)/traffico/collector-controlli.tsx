"use client";

/**
 * Scheda «Collector e controlli» della pagina Traffico (solo amministratori): le macchine che ascoltano
 * (aggiungere, spegnere, togliere) e i controlli sul contenuto, accesi o spenti rete per rete.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/shared/load-error";
import { Pannello, TempoRelativo, Vuoto } from "@/components/shared/console";
import { fetchJson } from "@/lib/fetch-json";
import type { TipoControllo } from "@/lib/traffico/anomalie";
import { fraseAnomalia, NOME_TIPO } from "@/lib/traffico/frasi";
import type { CollectorTraffico } from "@/lib/traffico/lettura";
import { InterruttoreAccessi } from "./accessi";
import { AggiungiSonda, RigheInInstallazione, useInviti } from "./aggiungi-sonda";
import type { ApparatoFlussi } from "@/lib/traffico/apparati";
import { ApparatiFlussi, protocollo, type MikrotikInventario } from "./apparati-flussi";
import { ElencoApprendimento } from "./testata";
import type { FonteInApprendimento, ReteInApprendimento } from "@/lib/traffico/quadro";

interface Controlli {
  tipi: TipoControllo[];
  spenti: { network_id: number; tipo: TipoControllo }[];
  reti: { id: number; nome: string; cidr: string }[];
}
const VUOTO = { nome: "", sede: "", url: "", gettone: "", gettone_scrittura: "", impronta: "" };
const JSON_TESTA = { "Content-Type": "application/json" };

/** Colonna «Flussi dagli apparati» di un collector: accesi (con chi manda), spenti, o righe arrivate da chi non è dichiarato. */
function FlussiDelCollector({ collector, apparati }: { collector: CollectorTraffico; apparati: ApparatoFlussi[] }) {
  const suoi = apparati.filter((a) => a.collector_id === collector.id);
  const scartate = collector.flussi_rifiutati ?? 0;
  const segno = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {suoi.length > 0
        ? <><span className={`${segno} border-[#1F7A4D] bg-[#1F7A4D] text-white`}>✓ Accesi</span>
          <span className="text-[13px] text-muted-foreground">{[...new Set(suoi.map(protocollo))].join(", ")} · {suoi.length === 1 ? "1 apparato" : `${suoi.length} apparati`}</span></>
        : <span className={`${segno} border-dashed bg-card font-normal`}>● Spenti</span>}
      {scartate > 0 && (
        <span className={`${segno} border-[#C9A800] bg-[#FFD400] text-[#0D2537]`} title="Righe di flussi arrivate al collector da un apparato che non è nel suo elenco ESPORTATORI: scartate.">▲ {scartate.toLocaleString("it-IT")} righe da chi non è dichiarato</span>
      )}
    </span>
  );
}

export function CollectorEControlli({ onCambio, reti, fonti }: { onCambio: () => void; reti: ReteInApprendimento[]; fonti: FonteInApprendimento[] }) {
  const [collector, setCollector] = useState<CollectorTraffico[] | null>(null);
  const [controlli, setControlli] = useState<Controlli | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [nuovo, setNuovo] = useState(VUOTO);
  const [aperto, setAperto] = useState(false);
  const [aggiungi, setAggiungi] = useState(false);
  const [inInvio, setInInvio] = useState(false);
  // Il gettone di scrittura di un collector già registrato: quale riga è aperta e cosa si sta scrivendo.
  const [regoleDi, setRegoleDi] = useState<number | null>(null);
  const [gettoneRegole, setGettoneRegole] = useState("");
  const [rete, setRete] = useState<string>("");
  const [flussi, setFlussi] = useState<{ apparati: ApparatoFlussi[]; mikrotik: MikrotikInventario[] }>({ apparati: [], mikrotik: [] });

  const carica = useCallback(async () => {
    const [c, k] = await Promise.all([
      fetchJson<{ collector: CollectorTraffico[] }>("/api/traffico/collector", { cache: "no-store" }),
      fetchJson<Controlli>("/api/traffico/controlli", { cache: "no-store" }),
    ]);
    if (!c.ok) { setErrore(c.message); return; }
    if (!k.ok) { setErrore(k.message); return; }
    setCollector(c.data.collector);
    setControlli(k.data);
    setErrore(null);
    // Gli apparati che mandano flussi: se la lettura fallisce la scheda resta in piedi, coi collector e i controlli.
    const f = await fetchJson<{ apparati: ApparatoFlussi[]; mikrotik: MikrotikInventario[] }>("/api/traffico/apparati", { cache: "no-store" });
    if (f.ok) setFlussi(f.data);
    setRete((r) => r || (k.data.reti[0] ? String(k.data.reti[0].id) : ""));
  }, []);

  useEffect(() => { void carica(); }, [carica]);

  const dopo = useCallback(async () => { await carica(); onCambio(); }, [carica, onCambio]);
  // Sonde installate dal comando di IPAM: quando una si registra da sola, l'elenco si rilegge.
  const inviti = useInviti(dopo);

  const registra = async () => {
    setInInvio(true);
    const r = await fetchJson<{ id: number }>("/api/traffico/collector", { method: "POST", headers: JSON_TESTA, body: JSON.stringify({ ...nuovo, gettone_scrittura: nuovo.gettone_scrittura.trim() || undefined }) });
    setInInvio(false);
    if (!r.ok) { toast.error(r.message); return; }
    toast.success("Collector registrato: la prima lettura parte entro 5 minuti");
    setNuovo(VUOTO);
    setAperto(false);
    await dopo();
  };

  const accendi = async (c: CollectorTraffico, attivo: boolean) => {
    const r = await fetchJson<{ ok: boolean }>(`/api/traffico/collector/${c.id}`, { method: "PATCH", headers: JSON_TESTA, body: JSON.stringify({ attivo }) });
    if (!r.ok) { toast.error(r.message); return; }
    await dopo();
  };

  const salvaGettoneRegole = async (c: CollectorTraffico) => {
    const r = await fetchJson<{ ok: boolean }>(`/api/traffico/collector/${c.id}`, { method: "PATCH", headers: JSON_TESTA, body: JSON.stringify({ gettone_scrittura: gettoneRegole.trim() }) });
    if (!r.ok) { toast.error(r.message); return; }
    toast.success(`Gettone delle regole salvato per «${c.nome}»: ora le regole si inviano dalla pagina Regole`);
    setRegoleDi(null);
    setGettoneRegole("");
    await dopo();
  };

  const togli = async (c: CollectorTraffico) => {
    if (!window.confirm(`Togliere il collector «${c.nome}»? Si cancellano anche le coppie di traffico che ha portato. Le anomalie restano.`)) return;
    const r = await fetchJson<{ ok: boolean }>(`/api/traffico/collector/${c.id}`, { method: "DELETE" });
    if (!r.ok) { toast.error(r.message); return; }
    toast.success("Collector tolto");
    await dopo();
  };

  const cambiaControllo = async (tipo: TipoControllo, acceso: boolean) => {
    const r = await fetchJson<{ ok: boolean }>("/api/traffico/controlli", {
      method: "PUT", headers: JSON_TESTA, body: JSON.stringify({ network_id: Number(rete), tipo, acceso }),
    });
    if (!r.ok) { toast.error(r.message); return; }
    await carica();
  };

  if (errore !== null) return <LoadError what="i collector e i controlli" message={errore} onRetry={() => void carica()} />;
  if (collector === null || controlli === null) return <p className="text-sm text-muted-foreground">Caricamento…</p>;

  const spenti = new Set(controlli.spenti.map((s) => `${s.network_id}|${s.tipo}`));
  const campo = (k: keyof typeof VUOTO, segnaposto: string, tipo = "text", classe = "") => (
    <Input
      type={tipo}
      aria-label={segnaposto}
      placeholder={segnaposto}
      autoComplete="off"
      className={classe}
      value={nuovo[k]}
      onChange={(e) => setNuovo((n) => ({ ...n, [k]: e.target.value }))}
    />
  );

  return (
    <div className="space-y-4">
      <Pannello
        numero={1}
        titolo="Sonde"
        conteggio={collector.length}
        sottotitolo="IPAM le legge ogni 5 minuti. Una sonda nuova si aggiunge con un comando solo, da incollare sul nodo: si installa e si registra da sé."
        corpoClassName="p-0"
        azioni={<Button size="sm" variant={aggiungi || inviti.comando ? "outline" : "default"} onClick={() => setAggiungi((a) => !a)}>{aggiungi ? "Chiudi" : "Aggiungi una sonda"}</Button>}
      >
        <AggiungiSonda stato={inviti} mostraModulo={aggiungi} onChiudi={() => setAggiungi(false)} />
        {collector.length === 0 && !inviti.inviti.some((i) => i.stato === "aperto") ? (
          <div className="p-3"><Vuoto titolo="Nessuna sonda" testo="«Aggiungi una sonda» dà il comando da incollare su un nodo Proxmox o su una Debian con una scheda in copia dallo switch." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead><TableHead>Sede</TableHead><TableHead>Indirizzo</TableHead>
                <TableHead>Ultimo contatto</TableHead><TableHead>Copertura</TableHead><TableHead>Motore</TableHead><TableHead>Flussi dagli apparati</TableHead><TableHead>Regole da IPAM</TableHead><TableHead>Ultimo errore</TableHead>
                <TableHead>Acceso</TableHead><TableHead className="text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <RigheInInstallazione stato={inviti} colonne={11} />
              {collector.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-semibold">{c.nome}</TableCell>
                  <TableCell>{c.sede || "—"}</TableCell>
                  <TableCell className="font-mono">{c.url.replace(/^https:\/\//, "")}</TableCell>
                  <TableCell><TempoRelativo data={c.ultimo_contatto} /></TableCell>
                  <TableCell className="font-mono">{c.copertura === null ? "—" : `${(c.copertura * 100).toFixed(c.copertura >= 0.9995 ? 0 : 1)}%`}</TableCell>
                  <TableCell className="whitespace-normal">
                    {c.motore ? `${c.motore === "zeek" ? "Zeek" : "pmacct"}${c.versione_motore ? ` ${c.versione_motore}` : ""}` : "—"}
                    {c.freno === 1 && <span className="block text-[13px]">▲ fermo per il disco pieno</span>}
                  </TableCell>
                  <TableCell className="whitespace-normal"><FlussiDelCollector collector={c} apparati={flussi.apparati} /></TableCell>
                  <TableCell className="whitespace-normal">
                    {regoleDi === c.id ? (
                      <span className="flex items-center gap-1.5">
                        <Input type="password" autoComplete="off" autoFocus aria-label={`Gettone delle regole di ${c.nome}`} placeholder="Gettone delle regole" className="h-7 w-56 font-mono" value={gettoneRegole} onChange={(e) => setGettoneRegole(e.target.value)} />
                        <Button size="sm" disabled={gettoneRegole.trim().length < 16} onClick={() => void salvaGettoneRegole(c)}>Salva</Button>
                        <Button size="sm" variant="outline" onClick={() => { setRegoleDi(null); setGettoneRegole(""); }}>Annulla</Button>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <span className="text-[13px]">{c.ha_scrittura ? "✓ gettone presente" : "● manca il gettone"}</span>
                        <Button size="sm" variant="outline" onClick={() => { setRegoleDi(c.id); setGettoneRegole(""); }}>{c.ha_scrittura ? "Cambia" : "Metti il gettone"}</Button>
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-sm whitespace-normal">{c.ultimo_errore ?? "—"}</TableCell>
                  <TableCell><Switch checked={c.attivo} aria-label={`Collector ${c.nome} acceso`} onCheckedChange={(v) => void accendi(c, v)} /></TableCell>
                  <TableCell className="text-right"><Button size="sm" variant="destructive" onClick={() => void togli(c)}>Togli</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="border-t p-3">
          <Button size="sm" variant="outline" aria-expanded={aperto} onClick={() => setAperto((a) => !a)}>{aperto ? "▾ Registra a mano" : "▸ Registra a mano"}</Button>
          <span className="ml-2 text-[13px] text-muted-foreground">Per una sonda già installata: indirizzo, gettoni e impronta li stampa la sua installazione.</span>
          {aperto && (
            <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-7">
              {campo("nome", "Nome (es. sonda-sede)")}
              {campo("sede", "Sede")}
              {campo("url", "https://indirizzo:8477", "text", "font-mono")}
              {campo("gettone", "Gettone", "password", "font-mono")}
              {campo("gettone_scrittura", "Gettone delle regole (facoltativo)", "password", "font-mono")}
              {campo("impronta", "Impronta SHA-256 del certificato", "text", "font-mono")}
              <Button variant="outline" disabled={inInvio || !nuovo.nome || !nuovo.url || !nuovo.gettone || !nuovo.impronta} onClick={() => void registra()}>
                {inInvio ? "Provo il collegamento…" : "Prova e registra"}
              </Button>
            </div>
          )}
        </div>
      </Pannello>

      <ApparatiFlussi apparati={flussi.apparati} mikrotik={flussi.mikrotik} collector={collector} />

      <ElencoApprendimento reti={reti} fonti={fonti} />

      <Pannello
        numero={4}
        titolo="Controlli sul contenuto"
        conteggio={controlli.tipi.length}
        sottotitolo="Accesi di serie. Si spengono per una rete dove quel traffico è voluto. Del contenuto si salva il fatto, mai il valore."
        azioni={
          <Select value={rete} onValueChange={(v) => setRete(v ?? "")}>
            <SelectTrigger className="h-7 w-72"><SelectValue /></SelectTrigger>
            <SelectContent>
              {controlli.reti.map((r) => <SelectItem key={r.id} value={String(r.id)}>{r.cidr ? `${r.nome} · ${r.cidr}` : r.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        }
      >
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {controlli.tipi.map((t) => {
            const acceso = !spenti.has(`${rete}|${t}`);
            return (
              <label key={t} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <span className="min-w-0">
                  <span className="block font-semibold">{NOME_TIPO[t] ?? t}</span>
                  <span className="text-[13px] text-muted-foreground">{fraseAnomalia({ tipo: t, client: "", server: "", dettaglio: {} })}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-[13px]">
                  {acceso ? "acceso" : "spento"}
                  <Switch checked={acceso} disabled={rete === ""} onCheckedChange={(v) => void cambiaControllo(t, v)} />
                </span>
              </label>
            );
          })}
        </div>
      </Pannello>
      <InterruttoreAccessi onCambio={onCambio} />
    </div>
  );
}
