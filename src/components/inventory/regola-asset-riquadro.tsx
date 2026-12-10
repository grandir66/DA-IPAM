"use client";

/**
 * Riquadro «Apparati senza asset» della pagina Asset (08/12/2026, tavola «Apparati, asset e NIS2»): la prova a vuoto
 * della regola apparato → asset, con i nomi, e «Crea e collega» per l'amministratore. Sparisce quando non c'è niente.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/shared/load-error";
import { fetchJson } from "@/lib/fetch-json";

interface Misura {
  host: Array<{ hostId: number; nome: string; ip: string; classe: string }>;
  apparati: Array<{ deviceId: number; nome: string; ip: string }>;
  collegamenti: Array<{ assetId: number; nome: string; hostId: number; via: "mac" | "ip" | "seriale" }>;
  acceso: boolean;
  ultimo: { il: string; ok: boolean; testo: string } | null;
}

const VIA: Record<Misura["collegamenti"][number]["via"], string> = { mac: "per MAC", ip: "per IP", seriale: "per seriale" };

export function RegolaAssetRiquadro({ eAdmin, onCreati }: { eAdmin: boolean; onCreati: () => void }) {
  const [m, setM] = useState<Misura | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [aperto, setAperto] = useState(false);
  const [lavoro, setLavoro] = useState(false);

  const carica = useCallback(async () => {
    const r = await fetchJson<Misura>("/api/inventory/regola");
    if (r.ok) {
      setM(r.data);
      setErrore(null);
    } else setErrore(r.message);
  }, []);

  useEffect(() => {
    void carica();
  }, [carica]);

  async function applica() {
    setLavoro(true);
    try {
      const r = await fetchJson<{ creatiHost: number; creatiApparati: number; collegati: number }>("/api/inventory/regola", { method: "POST" });
      if (!r.ok) {
        toast.error(`Errore: ${r.message}`);
        return;
      }
      toast.success(`${r.data.creatiHost + r.data.creatiApparati} asset creati, ${r.data.collegati} collegati`);
      onCreati();
      await carica();
    } finally {
      setLavoro(false);
    }
  }

  if (errore) return <LoadError what="gli apparati senza asset" message={errore} onRetry={() => void carica()} />;
  if (!m) return null;
  const totale = m.host.length + m.apparati.length + m.collegamenti.length;
  if (totale === 0) return null;

  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
        <span className="font-semibold">Apparati senza asset</span>
        <span><b>{m.host.length}</b> apparati hardware</span>
        <span><b>{m.apparati.length}</b> apparati gestiti</span>
        <span><b>{m.collegamenti.length}</b> asset da collegare</span>
        <button type="button" className="text-cian-testo underline" onClick={() => setAperto((v) => !v)}>
          {aperto ? "Nascondi i nomi" : "Vedi i nomi"}
        </button>
        <span className="ml-auto flex items-center gap-3">
          <span className="text-[13px] text-muted-foreground">
            Giro orario {m.acceso ? "acceso" : "spento"} · <Link href="/settings/opzioni" className="text-cian-testo underline">Opzioni ›</Link>
          </span>
          {eAdmin && (
            <Button size="sm" onClick={() => void applica()} disabled={lavoro}>
              {lavoro ? "Creo…" : "Crea e collega"}
            </Button>
          )}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Hardware fisico visto negli ultimi 30 giorni: PC, notebook, server, NAS, apparati di rete, stampanti, telecamere,
        VoIP. VM e telefoni restano fuori. Un asset cancellato a mano non si ricrea.
      </p>
      {aperto && (
        <div className="mt-3 grid gap-4 text-[13px] md:grid-cols-3">
          <Elenco titolo="Apparati hardware" righe={m.host.map((h) => ({ k: `h${h.hostId}`, testo: h.nome, nota: `${h.classe} · ${h.ip}`, href: `/objects/${h.hostId}` }))} />
          <Elenco titolo="Apparati gestiti" righe={m.apparati.map((a) => ({ k: `d${a.deviceId}`, testo: a.nome, nota: a.ip }))} />
          <Elenco titolo="Asset da collegare" righe={m.collegamenti.map((c) => ({ k: `a${c.assetId}`, testo: c.nome, nota: VIA[c.via], href: `/inventory/${c.assetId}` }))} />
        </div>
      )}
    </section>
  );
}

function Elenco({ titolo, righe }: { titolo: string; righe: Array<{ k: string; testo: string; nota: string; href?: string }> }) {
  return (
    <div>
      <p className="mb-1 font-semibold">{titolo} ({righe.length})</p>
      {righe.length === 0 ? (
        <p className="text-muted-foreground">nessuno</p>
      ) : (
        <ul className="max-h-64 space-y-0.5 overflow-y-auto">
          {righe.map((r) => (
            <li key={r.k} className="flex justify-between gap-2">
              {r.href ? <Link href={r.href} className="truncate underline">{r.testo}</Link> : <span className="truncate">{r.testo}</span>}
              <span className="shrink-0 text-muted-foreground">{r.nota}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
