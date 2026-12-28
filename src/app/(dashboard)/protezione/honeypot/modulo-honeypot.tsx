"use client";

/** Il modulo «Aggiungi honeypot» e «Modifica» (tavola del 28/12/2026, oggetto 4). Vale solo se la sonda lo accende davvero. */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fetchJson } from "@/lib/fetch-json";
import { erroriHoneypot, ORDINE_SERVIZI, PROFILI, proponiNome, SERVIZI_FINTI, type HoneypotVisto, type Profilo, type QuadroHoneypot, type ReteVista, type ServizioFinto } from "@/lib/honeypot/forma";

export type Apertura = { tipo: "nuovo"; rete: ReteVista | null } | { tipo: "modifica"; honeypot: HoneypotVisto };
const SCELTA = "h-9 w-full rounded-md border bg-background px-2 text-sm font-normal";
const JSON_TESTA = { "Content-Type": "application/json" };

/** Un indirizzo libero di quella rete, o il perché non c'è. */
async function chiediProposta(rete: number): Promise<{ indirizzo: string | null; perche: string }> {
  const r = await fetchJson<{ indirizzo: string | null }>(`/api/protezione/honeypot/proposta?rete=${rete}`, { cache: "no-store" });
  return r.ok ? { indirizzo: r.data.indirizzo, perche: "In questa rete DA-IPAM non trova un indirizzo libero: scrivilo tu." } : { indirizzo: null, perche: r.message };
}

export function ModuloHoneypot({ apertura, quadro, onChiudi, onFatto }: { apertura: Apertura; quadro: QuadroHoneypot; onChiudi: () => void; onFatto: () => Promise<void> }) {
  const prima = apertura.tipo === "modifica" ? apertura.honeypot : null;
  const pronte = quadro.sonde.filter((s) => s.stato === "pronta");
  const sondaPer = (r: ReteVista | null) => r?.sonde.find((id) => pronte.some((s) => s.id === id)) ?? pronte[0]?.id ?? 0;
  const iniziale = apertura.tipo === "nuovo" ? apertura.rete : null;
  const presi = quadro.honeypot.map((h) => h.nome);

  const [rete, setRete] = useState<ReteVista | null>(iniziale);
  const [sonda, setSonda] = useState(prima?.collector_id ?? sondaPer(iniziale));
  const [vlan, setVlan] = useState(String(prima?.vlan ?? iniziale?.vlan ?? ""));
  const [indirizzo, setIndirizzo] = useState(prima?.indirizzo ?? "");
  const [profilo, setProfilo] = useState<Profilo>(prima?.profilo ?? "server_windows");
  const [nome, setNome] = useState(prima?.nome ?? proponiNome("server_windows", presi));
  const [servizi, setServizi] = useState<ServizioFinto[]>(prima?.servizi ?? [...PROFILI.server_windows.servizi]);
  const [errori, setErrori] = useState<string[]>([]);
  const [inCorso, setInCorso] = useState(false);
  const [daTogliere, setDaTogliere] = useState(false);
  /** La rete per cui si aspetta la proposta: una risposta arrivata dopo aver cambiato rete si butta. */
  const attesa = useRef<number | null>(null);

  const daProporre = iniziale?.id ?? null;
  useEffect(() => {
    if (daProporre === null) return;
    attesa.current = daProporre;
    void chiediProposta(daProporre).then((p) => {
      if (attesa.current !== daProporre) return;
      if (p.indirizzo) setIndirizzo(p.indirizzo); else toast.error(p.perche);
    });
    return () => { attesa.current = null; };
  }, [daProporre]);

  const scegliRete = async (id: number) => {
    const r = quadro.reti.find((x) => x.id === id) ?? null;
    setRete(r);
    setVlan(String(r?.vlan ?? ""));
    setSonda(sondaPer(r));
    setIndirizzo("");
    attesa.current = id;
    const p = await chiediProposta(id);
    if (attesa.current !== id) return;
    if (p.indirizzo) setIndirizzo(p.indirizzo); else toast.error(p.perche);
  };
  const scegliProfilo = (p: Profilo) => {
    // Un nome scritto a mano resta: cambia solo quello che avevamo proposto noi.
    if (nome === "" || nome === proponiNome(profilo, presi)) setNome(proponiNome(p, presi));
    setProfilo(p);
    if (p !== "su_misura") setServizi([...PROFILI[p].servizi]);
  };
  const portaVlan = (id: number) => {
    const v = Number(vlan);
    if (!v) return "";
    return quadro.honeypot.some((h) => h.collector_id === id && h.vlan === v) || rete?.sonde.includes(id) ? ` (porta già la VLAN ${v})` : "";
  };

  const manda = async () => {
    const dati = { nome: nome.trim(), profilo, servizi, vlan: vlan.trim() === "" ? null : Number(vlan), indirizzo: indirizzo.trim() };
    const e = erroriHoneypot(dati);
    if (!prima && !sonda) e.push("Scegli una sonda.");
    setErrori(e);
    if (e.length) return;
    setInCorso(true);
    const r = await fetchJson<{ applicato: boolean }>(prima ? `/api/protezione/honeypot/${prima.id}` : "/api/protezione/honeypot", {
      method: prima ? "PUT" : "POST", headers: JSON_TESTA, body: JSON.stringify(prima ? dati : { ...dati, sonda }),
    });
    setInCorso(false);
    if (!r.ok) { setErrori([r.message]); return; }
    toast.success(!r.data.applicato ? "Mandato alla sonda: lo sta applicando" : prima ? `${dati.nome}: modificato` : `${dati.nome} è acceso`);
    await onFatto();
    onChiudi();
  };
  const togli = async () => {
    if (!prima) return;
    setInCorso(true);
    const r = await fetchJson<{ ok: boolean }>(`/api/protezione/honeypot/${prima.id}`, { method: "DELETE" });
    setInCorso(false);
    if (!r.ok) { setErrori([r.message]); return; }
    toast.success(`${prima.nome} tolto`);
    await onFatto();
    onChiudi();
  };

  const etichetta = "grid gap-1 text-[13px] font-semibold";
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !inCorso) onChiudi(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{prima ? `Modifica ${prima.nome}` : "Aggiungi honeypot"}</DialogTitle>
          <DialogDescription>Senza gateway: risponde solo nella sua rete. L&apos;indirizzo resta segnato come honeypot nell&apos;elenco degli IP.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {!prima && (
            <label className={etichetta}>Rete
              <select className={SCELTA} value={rete?.id ?? ""} onChange={(e) => void scegliRete(Number(e.target.value))}>
                <option value="" disabled>Scegli la rete</option>
                {quadro.reti.map((r) => <option key={r.id} value={r.id}>{r.nome} · {r.cidr}{r.vlan ? ` · VLAN ${r.vlan}` : ""}</option>)}
              </select>
            </label>
          )}
          <label className={etichetta}>Sonda
            {prima ? <Input value={prima.sonda} disabled className="font-normal" /> : (
              <select className={SCELTA} value={sonda} onChange={(e) => setSonda(Number(e.target.value))}>
                {pronte.map((s) => <option key={s.id} value={s.id}>{s.nome}{portaVlan(s.id)}</option>)}
              </select>
            )}
          </label>
          <label className={etichetta}>Indirizzo, con maschera
            <Input className="font-mono font-normal" autoComplete="off" placeholder="192.0.2.50/24" value={indirizzo} onChange={(e) => setIndirizzo(e.target.value)} />
          </label>
          <label className={etichetta}>VLAN (vuota se la rete arriva senza)
            <Input className="font-mono font-normal" inputMode="numeric" autoComplete="off" placeholder="40" value={vlan} onChange={(e) => setVlan(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className={etichetta}>Sembra
            <select className={SCELTA} value={profilo} onChange={(e) => scegliProfilo(e.target.value as Profilo)}>
              {(Object.keys(PROFILI) as Profilo[]).map((p) => <option key={p} value={p}>{PROFILI[p].nome}</option>)}
            </select>
          </label>
          <label className={etichetta}>Nome
            <Input className="font-normal" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold">Finti servizi</legend>
          <div className="flex flex-wrap gap-2">
            {ORDINE_SERVIZI.map((s) => {
              const si = servizi.includes(s);
              return (
                <Button key={s} type="button" size="sm" variant="outline" aria-pressed={si} className={si ? "border-primary bg-selezione font-bold" : ""}
                  onClick={() => setServizi(si ? servizi.filter((x) => x !== s) : ORDINE_SERVIZI.filter((x) => x === s || servizi.includes(x)))}>
                  {si ? "● " : "○ "}{SERVIZI_FINTI[s].nome} <span className="font-mono text-[13px] font-normal text-muted-foreground">{SERVIZI_FINTI[s].porta}</span>
                </Button>
              );
            })}
          </div>
        </fieldset>
        {errori.length > 0 && <ul role="alert" className="space-y-1 text-sm font-semibold">{errori.map((e) => <li key={e}>▲ {e}</li>)}</ul>}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={inCorso} onClick={() => void manda()}>{inCorso ? "Aspetto la sonda…" : prima ? "Salva" : "Accendi"}</Button>
          <Button variant="outline" disabled={inCorso} onClick={onChiudi}>Annulla</Button>
          {inCorso && <span className="text-[13px] text-muted-foreground" role="status">La sonda controlla che l&apos;indirizzo sia libero, poi accende: può volerci mezzo minuto.</span>}
          {prima && !inCorso && (
            <span className="ml-auto flex items-center gap-2">
              {daTogliere && <span className="text-[13px]">I contatti già ricevuti restano nel registro.</span>}
              <Button variant="outline" onClick={() => (daTogliere ? void togli() : setDaTogliere(true))}>{daTogliere ? "Sì, togli" : "Togli l'honeypot"}</Button>
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
