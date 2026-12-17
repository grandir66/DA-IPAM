"use client";
/**
 * «Aggiungi hypervisor» in una pagina sola (17/12/2026, tavola approvata da Riccardo): tipo, indirizzo, accesso,
 * «Collegati» (rete → certificato → login, riga per riga) e «Crea e leggi». Nessun'altra finestra.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEAdmin } from "@/hooks/use-e-admin";
import type { EsitoCollegati, Passo, TipoHypervisor } from "@/lib/macchine/aggiungi";
import { cn } from "@/lib/utils";

const TIPI: { id: TipoHypervisor; nome: string; nota: string; porta: number; utente: string }[] = [
  { id: "vcenter", nome: "VMware vCenter", nota: "tutti gli host e le VM del vCenter", porta: 443, utente: "es. lettore@vsphere.local" },
  { id: "esxi", nome: "VMware ESXi", nota: "un host ESXi da solo", porta: 443, utente: "es. root" },
  { id: "proxmox", nome: "Proxmox VE", nota: "un nodo o un cluster Proxmox", porta: 8006, utente: "es. root" },
];

function Riga({ n, titolo, passo }: { n: number; titolo: string; passo: Passo | null | undefined }) {
  const segno = passo == null ? "○" : passo.ok ? "✓" : "✕";
  return (
    <li className={cn("flex gap-3 rounded-md border px-3 py-2", passo && !passo.ok && "border-2 border-foreground")}>
      <span aria-hidden className="w-5 text-center font-bold">{segno}</span>
      <div className="min-w-0">
        <p className="font-semibold">{n}. {titolo}{passo == null ? <span className="font-normal text-muted-foreground"> — non ancora provato</span> : passo.ok ? "" : " — non riuscito"}</p>
        {passo && <p className="text-sm break-words">{passo.testo}</p>}
      </div>
    </li>
  );
}

export function AggiungiHypervisor() {
  const admin = useEAdmin();
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoHypervisor>("vcenter");
  const [nome, setNome] = useState("");
  const [host, setHost] = useState("");
  const [porta, setPorta] = useState(443);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [impronta, setImpronta] = useState<string | null>(null);
  const [esito, setEsito] = useState<EsitoCollegati | null>(null);
  const [occupato, setOccupato] = useState<"collegati" | "crea" | null>(null);

  const scegliTipo = (t: TipoHypervisor) => { setTipo(t); setPorta(TIPI.find((x) => x.id === t)!.porta); setEsito(null); setImpronta(null); };
  const cambia = <T,>(f: (v: T) => void) => (v: T) => { f(v); setEsito(null); };
  const completo = host.trim() !== "" && username.trim() !== "" && password !== "";

  async function invia(azione: "collegati" | "crea", confermata: string | null = impronta) {
    setOccupato(azione);
    try {
      const r = await fetch("/api/macchine/aggiungi", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ azione, tipo, nome, host, porta, username, password, impronta_confermata: confermata }),
      });
      const d = await r.json().catch(() => ({}));
      if (d.esito) setEsito(d.esito);
      if (!r.ok) { toast.error(d.error ?? "Non riuscito"); return; }
      if (azione === "crea" && d.device_id) {
        const q = await fetch(`/api/devices/${d.device_id}/query`, { method: "POST" });
        if (q.ok) toast.success("Hypervisor aggiunto: prima lettura avviata, fra poco compare qui.");
        else toast.warning("Hypervisor aggiunto, ma la prima lettura non è partita: lanciala con «Aggiorna» dalla sua scheda.");
        router.push("/macchine");
      }
    } finally { setOccupato(null); }
  }

  if (!admin) return <p className="p-6">Aggiungere un hypervisor è riservato agli amministratori.</p>;
  const scelto = TIPI.find((t) => t.id === tipo)!;
  const cert = esito?.certificato;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex items-baseline gap-3">
        <Link href="/macchine" className="text-sm underline underline-offset-2">‹ Hypervisor</Link>
        <h1 className="text-xl font-bold">Aggiungi hypervisor</h1>
      </div>

      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">1 · Cosa è</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {TIPI.map((t) => (
            <button key={t.id} type="button" aria-pressed={tipo === t.id} onClick={() => scegliTipo(t.id)}
              className={cn("rounded-md border p-3 text-left", tipo === t.id ? "border-2 border-foreground bg-muted" : "hover:bg-muted/50")}>
              <span className="block font-bold">{tipo === t.id && <span aria-hidden>● </span>}{t.nome}</span>
              <span className="block text-sm text-muted-foreground">{t.nota}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4 grid gap-3 sm:grid-cols-[1fr_8rem_1fr]">
        <h2 className="sm:col-span-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">2 · Dove è</h2>
        <div className="space-y-1"><Label htmlFor="agg-host">Indirizzo (IP o nome)</Label>
          <Input id="agg-host" value={host} onChange={(e) => cambia(setHost)(e.target.value)} placeholder="es. 172.16.1.80" /></div>
        <div className="space-y-1"><Label htmlFor="agg-porta">Porta</Label>
          <Input id="agg-porta" type="number" value={porta} onChange={(e) => cambia(setPorta)(Number(e.target.value) || scelto.porta)} /></div>
        <div className="space-y-1"><Label htmlFor="agg-nome">Nome (facoltativo)</Label>
          <Input id="agg-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="se vuoto, l'indirizzo" /></div>
      </section>

      <section className="rounded-lg border bg-card p-4 grid gap-3 sm:grid-cols-2">
        <h2 className="sm:col-span-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">3 · Accesso</h2>
        <div className="space-y-1"><Label htmlFor="agg-utente">Utente</Label>
          <Input id="agg-utente" autoComplete="off" value={username} onChange={(e) => cambia(setUsername)(e.target.value)} placeholder={scelto.utente} /></div>
        <div className="space-y-1"><Label htmlFor="agg-pw">Password</Label>
          <Input id="agg-pw" type="password" autoComplete="new-password" value={password} onChange={(e) => cambia(setPassword)(e.target.value)} /></div>
        <p className="sm:col-span-2 text-sm text-muted-foreground">Basta un utente di sola lettura. IPAM legge e non cambia niente.</p>
      </section>

      <section className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">4 · Collegamento</h2>
          <span className="flex-1" />
          <Button disabled={!completo || occupato !== null} onClick={() => void invia("collegati")}>{occupato === "collegati" ? "Mi collego…" : "Collegati"}</Button>
        </div>
        <ol className="space-y-2">
          <Riga n={1} titolo="Rete" passo={esito?.rete} />
          <Riga n={2} titolo="Certificato" passo={cert} />
          {cert?.serve_conferma && cert.letta && (
            <li className="rounded-md border-2 border-foreground bg-[#FFF4C2] p-3 text-sm space-y-2 dark:bg-transparent">
              <p>Impronta SHA256 letta adesso{cert.letta.soggetto ? ` (certificato «${cert.letta.soggetto}»)` : ""}:</p>
              <p className="font-mono break-all">{cert.letta.impronta}</p>
              <p>Se coincide con quella del {scelto.nome} (nel browser: lucchetto › certificato › SHA-256), confermala.</p>
              <Button size="sm" disabled={occupato !== null} onClick={() => { setImpronta(cert.letta!.impronta); void invia("collegati", cert.letta!.impronta); }}>È lui, fidati</Button>
            </li>
          )}
          <Riga n={3} titolo="Login" passo={esito?.login} />
        </ol>
      </section>

      <section className="rounded-lg border bg-card p-4 flex items-center gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">5 · Crea e leggi</h2>
        <p className="flex-1 text-sm text-muted-foreground">{esito?.pronto ? "Tutto verde: crea l'apparato con accesso e impronta e avvia la prima lettura." : "Si accende quando i tre passi sono verdi."}</p>
        <Button disabled={!esito?.pronto || occupato !== null} onClick={() => void invia("crea")}>{occupato === "crea" ? "Creo…" : "Crea e leggi"}</Button>
      </section>
    </div>
  );
}
