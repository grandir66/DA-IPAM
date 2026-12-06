"use client";

/**
 * Pezzi comuni delle pagine «ESET» (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4): la lettura della rotta,
 * la testata (tavola, oggetto 2), il segno della gravità e le date in ora italiana.
 */
import { useEffect, useState, type ReactNode } from "react";
import Link from "@/components/link";
import { BarraStato, Vuoto } from "@/components/shared/console";
import { FUSO_UTENTI } from "@/lib/db-date";
import { cn } from "@/lib/utils";
import { livello, type Livello } from "@/lib/integrations/eset-parole";
import type { TestataEset as DatiTestata } from "@/lib/integrations/eset-pannello";

/** Legge una vista di `/api/eset/pannello`. `errore` porta il motivo a parole (modulo spento compreso). */
export function useDatiEset<T>(parametri: string): { dati: T | null; errore: string | null } {
  const [dati, setDati] = useState<T | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/eset/pannello?${parametri}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) throw new Error(String(d.error ?? `risposta ${r.status}`));
        setDati(d as T);
        setErrore(null);
      })
      .catch((e: unknown) => vivo && setErrore(e instanceof Error ? e.message : "dati non letti"));
    return () => {
      vivo = false;
    };
  }, [parametri]);
  return { dati, errore };
}

/** Attesa o errore di una pagina: mai una pagina vuota senza motivo. */
export function StatoLettura({ errore }: { errore: string | null }) {
  return errore ? <Vuoto titolo="Dati ESET non letti" testo={errore} /> : <Vuoto titolo="Lettura in corso…" />;
}

export function quando(iso: string | null | undefined, conOra = true): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", year: "numeric", ...(conOra ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export function daQuanto(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).getTime();
  if (!Number.isFinite(ms)) return "—";
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${Math.max(min, 0)} minuti fa`;
  const ore = Math.round(min / 60);
  if (ore < 48) return `${ore} ore fa`;
  return `${Math.round(ore / 24)} giorni fa`;
}

export function giorniDa(giorno: string | null | undefined): number | null {
  if (!giorno) return null;
  const ms = Date.now() - new Date(`${giorno}T00:00:00Z`).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
}

// Gravità: luminanza e forma, non solo colore (Riccardo è daltonico). Alta e critica piene scure col triangolo,
// media gialla, bassa e informativa col solo bordo.
const STILE_LIVELLO: Record<Livello, string> = {
  critica: "bg-[#0D2537] text-white border-[#0D2537]",
  alta: "bg-[#0D2537] text-white border-[#0D2537]",
  media: "bg-[#FFD400] text-[#0D2537] border-[#C9A800]",
  bassa: "bg-card text-foreground border-foreground/40",
  info: "bg-card text-muted-foreground border-border",
  "—": "bg-card text-muted-foreground border-border",
};

export function Gravita({ g }: { g: string | null | undefined }) {
  const l = livello(g);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[12.5px] font-semibold leading-none whitespace-nowrap", STILE_LIVELLO[l])}>
      {(l === "critica" || l === "alta") && <span aria-hidden>▲</span>}
      {l}
    </span>
  );
}

/** Il nome di una macchina: porta alla scheda dell'host se è agganciata. */
export function NomeMacchina({ nome, hostId }: { nome: string | null; hostId: number | null }) {
  if (!nome) return <span className="text-muted-foreground">—</span>;
  return hostId ? <Link href={`/hosts/${hostId}`} className="text-cian-testo underline-offset-2 hover:underline">{nome}</Link> : <span>{nome}</span>;
}

/** Testata (oggetto 2): da quando sono i dati, da quale console, quante macchine. Caso 12: dati vecchi detti in chiaro. */
export function TestataEset({ t, titolo, azioni }: { t: DatiTestata; titolo: string; azioni?: ReactNode }) {
  const vecchi = t.oreDaUltimoOk != null && t.oreDaUltimoOk >= 24;
  const stato = !t.ultimoOk
    ? "nessuna lettura riuscita da DA-Link"
    : vecchi
      ? `▲ dati di ${daQuanto(t.ultimoOk)}: DA-Link non risponde`
      : `dati letti da DA-Link ${daQuanto(t.ultimoOk)}`;
  const dettagli = [
    t.console.length ? `console ${t.console.map((c) => c.toUpperCase()).join(" + ")}` : "console —",
    t.ferme > 0
      ? `${t.macchine.toLocaleString("it-IT")} macchine, ${t.ferme.toLocaleString("it-IT")} ferme da oltre 30 giorni`
      : `${t.macchine.toLocaleString("it-IT")} macchine`,
    t.vpm === false ? "patch management di ESET non attivo" : t.vpm ? "patch management attivo" : "",
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <BarraStato acceso={!!t.ultimoOk && !vecchi} titolo={titolo} stato={stato} dettagli={dettagli} azioni={azioni} />
      {t.ultimoErrore && (
        <p className="rounded-lg border border-[#C9A800] bg-[#FFD400]/25 px-3 py-1.5 text-[13px]">
          ▲ L&apos;ultima lettura non è riuscita: {t.ultimoErrore}. I numeri sono quelli della lettura precedente.
        </p>
      )}
    </div>
  );
}

/** Campo di ricerca e scelte delle pagine-elenco. */
export function Filtro({ valore, onCambia, segnaposto }: { valore: string; onCambia: (v: string) => void; segnaposto: string }) {
  return (
    <input
      value={valore}
      onChange={(e) => onCambia(e.target.value)}
      placeholder={segnaposto}
      className="h-8 w-64 rounded-md border bg-background px-2.5 text-sm outline-none focus:border-primary"
    />
  );
}

export function Scelte<T extends string>({ voci, valore, onCambia }: { voci: Array<[T, string]>; valore: T; onCambia: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {voci.map(([k, testo]) => (
        <button
          key={k}
          type="button"
          onClick={() => onCambia(k)}
          className={cn("rounded-md border px-2.5 py-1 text-[13px]", valore === k ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-muted")}
        >
          {testo}
        </button>
      ))}
    </div>
  );
}
