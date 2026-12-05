"use client";

/** Pezzi comuni delle pagine «SIEM» (05/12/2026): lettura dei dati, stato a segno + fondo, andamento piccolo. */
import { useEffect, useState } from "react";
import { Vuoto } from "@/components/shared/console";
import { STILE_STATO, type ToniStato } from "@/components/shared/stile-stato-modulo";
import { cn } from "@/lib/utils";

export { Scelte, quando, daQuanto } from "@/components/eset/pezzi";

export const num = (x: number) => x.toLocaleString("it-IT");

export function useDatiSiem<T>(parametri: string): { dati: T | null; errore: string | null; carica: boolean } {
  const [dati, setDati] = useState<T | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [carica, setCarica] = useState(true);
  useEffect(() => {
    let vivo = true;
    setCarica(true);
    fetch(`/api/siem?${parametri}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) throw new Error(String(d.error ?? `risposta ${r.status}`));
        setDati(d as T);
        setErrore(null);
      })
      .catch((e: unknown) => vivo && setErrore(e instanceof Error ? e.message : "dati non letti"))
      .finally(() => vivo && setCarica(false));
    return () => {
      vivo = false;
    };
  }, [parametri]);
  return { dati, errore, carica };
}

export function StatoLettura({ errore }: { errore: string | null }) {
  return errore ? <Vuoto titolo="Dati di Wazuh non letti" testo={errore} /> : <Vuoto titolo="Lettura in corso…" />;
}

/** Badge di stato: segno + parola su fondo pieno (Riccardo è daltonico: mai il solo colore). */
export function Stato({ tono, testo, className }: { tono: ToniStato; testo: string; className?: string }) {
  const s = STILE_STATO[tono];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[13px] font-semibold leading-none", s.classi, className)}>
      <span aria-hidden>{s.segno}</span>
      {testo}
    </span>
  );
}

/** Livello della regola Wazuh: ✕ 12 e oltre, ▲ 10-11, ● sotto (stessa scala della pagina Allarmi). */
export function Livello({ livello }: { livello: number }) {
  const tono: ToniStato = livello >= 12 ? "guasto" : livello >= 10 ? "attenzione" : "da_verificare";
  return <Stato tono={tono} testo={String(livello)} />;
}

/** Andamento piccolo: una linea, nessun asse. I numeri veri stanno nella tessera accanto. */
export function Andamento({ punti, className }: { punti: number[]; className?: string }) {
  if (punti.length < 2) return null;
  const max = Math.max(...punti, 1);
  const p = punti.map((n, i) => `${((i / (punti.length - 1)) * 118 + 1).toFixed(1)},${(25 - (n / max) * 22).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 120 27" width={120} height={27} aria-hidden className={cn("shrink-0 text-[#0072B2] dark:text-[#56B4E9]", className)}>
      <polyline points={p} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
    </svg>
  );
}

export function Cerca({ valore, onCerca, segnaposto }: { valore: string; onCerca: (v: string) => void; segnaposto: string }) {
  const [testo, setTesto] = useState(valore);
  useEffect(() => setTesto(valore), [valore]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onCerca(testo.trim());
      }}
      className="flex items-center gap-1"
    >
      <input
        type="search"
        value={testo}
        onChange={(e) => setTesto(e.target.value)}
        placeholder={segnaposto}
        className="h-8 w-64 rounded-md border bg-card px-2.5 text-[13px]"
      />
      <button type="submit" className="h-8 rounded-md border bg-card px-2.5 text-[13px] hover:bg-muted">Cerca</button>
    </form>
  );
}

export function Pagine({ pagina, perPagina, totale, onPagina }: { pagina: number; perPagina: number; totale: number; onPagina: (p: number) => void }) {
  const ultime = Math.max(0, Math.ceil(totale / perPagina) - 1);
  if (ultime === 0) return null;
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <button type="button" disabled={pagina === 0} onClick={() => onPagina(pagina - 1)} className="rounded-md border bg-card px-2.5 py-1 disabled:opacity-40">‹ Precedenti</button>
      <span className="font-mono text-muted-foreground">{num(pagina * perPagina + 1)}–{num(Math.min(totale, (pagina + 1) * perPagina))} di {num(totale)}</span>
      <button type="button" disabled={pagina >= ultime} onClick={() => onPagina(pagina + 1)} className="rounded-md border bg-card px-2.5 py-1 disabled:opacity-40">Successivi ›</button>
    </div>
  );
}

export const PERIODI: Array<["24h" | "7g" | "30g", string]> = [["24h", "24 ore"], ["7g", "7 giorni"], ["30g", "30 giorni"]];
