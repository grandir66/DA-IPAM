"use client";

/**
 * Il riquadro «Apparati» del Cruscotto (Riccardo, 01/12/2026: «la pagina è troppo lunga e dispersiva; alcune
 * tabelle occupano inutilmente spazio orizzontale quando hanno solo poche colonne»). Prima c'era una tabella per
 * famiglia, tutte in fila e a larghezza piena. Qui ce n'è una sola alla volta: si apre su «Da guardare» (fermi e
 * attenzione di tutte le famiglie), le linguette aprono una famiglia, e un clic sul riquadro di una famiglia
 * (`#famiglia-<codice>`) fa lo stesso. Le famiglie con una o due misure vanno su due colonne, non in una tabella.
 */
import { useEffect, useRef, useState } from "react";
import { Stato } from "@/components/cliente/monitoring/stato";
import { testoMisura, type FamigliaMostrata, type OggettoMostrato, type StatoOggetto } from "@/lib/cliente/monitoring";

type MisuraDelCentro = OggettoMostrato["misure"][number];

const DA_GUARDARE = "da-guardare";
const TUTTI = "tutti";
const ORDINE: Record<StatoOggetto, number> = { fermo: 0, attenzione: 1, non_so: 2, funziona: 3 };

type Riga = OggettoMostrato & { famiglia: string };

function misura(o: OggettoMostrato, m: MisuraDelCentro): string {
  return `${m.vecchio || o.stato === "non_so" ? "era " : ""}${testoMisura(m)}`;
}

/** Una riga stretta: stato, nome (con la famiglia quando le famiglie sono mescolate), motivo, misure a destra. */
function RigaStretta({ o, famiglia, quante }: { o: OggettoMostrato; famiglia?: string; quante: number }) {
  const misure = o.misure.slice(0, quante);
  return (
    <div className="flex items-start gap-2.5 border-b py-1.5 text-sm [break-inside:avoid]">
      <span className="w-[6.75rem] shrink-0"><Stato stato={o.stato} /></span>
      <span className="min-w-[45%] flex-1 [overflow-wrap:anywhere]">
        <span className="font-medium">{o.nome}</span>
        {famiglia && <span className="text-muted-foreground"> · {famiglia}</span>}
        {o.motivo && <span className="block text-[13px] text-muted-foreground">{o.motivo}</span>}
      </span>
      {misure.length > 0 && (
        <span className={`min-w-0 text-right font-mono text-[13px] [overflow-wrap:anywhere] ${o.stato === "non_so" ? "text-muted-foreground" : ""}`}>
          {misure.map((m) => <span key={m.codice} className="block">{m.etichetta.toLowerCase()} {misura(o, m)}</span>)}
        </span>
      )}
    </div>
  );
}

function DueColonne({ righe, conFamiglia, quante }: { righe: Riga[]; conFamiglia: boolean; quante: number }) {
  return (
    <div className="gap-x-8 xl:columns-2">
      {righe.map((o) => <RigaStretta key={`${o.famiglia}|${o.riga}`} o={o} famiglia={conFamiglia ? o.famiglia : undefined} quante={quante} />)}
    </div>
  );
}

/** Le colonne della tabella: le misure che almeno un oggetto della famiglia ha, nell'ordine del centro. */
function colonne(f: FamigliaMostrata): Array<{ codice: string; etichetta: string }> {
  const viste = new Map<string, string>();
  for (const o of f.oggetti) for (const m of o.misure) if (!viste.has(m.codice)) viste.set(m.codice, m.etichetta);
  return [...viste].map(([codice, etichetta]) => ({ codice, etichetta }));
}

function Tabella({ f }: { f: FamigliaMostrata }) {
  const col = colonne(f);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[13px] text-muted-foreground">
            <th className="w-32 pb-1 pr-3 font-normal">Stato</th>
            <th className="pb-1 pr-3 font-normal">Apparato</th>
            {col.map((c) => <th key={c.codice} className="pb-1 pr-3 font-normal">{c.etichetta}</th>)}
          </tr>
        </thead>
        <tbody>
          {f.oggetti.map((o) => (
            <tr key={o.riga} className="border-t align-top">
              <td className="py-1.5 pr-3"><Stato stato={o.stato} /></td>
              <td className="py-1.5 pr-3">
                <span className="font-medium">{o.nome}</span>
                {o.motivo && <span className="block text-[13px] text-muted-foreground">{o.motivo}</span>}
              </td>
              {col.map((c) => {
                const m = o.misure.find((x) => x.codice === c.codice);
                return (
                  <td key={c.codice} className={`py-1.5 pr-3 font-mono text-[13px] ${!m || m.vecchio || o.stato === "non_so" ? "text-muted-foreground" : ""}`}>
                    {m ? misura(o, m) : "–"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Apparati({ famiglie }: { famiglie: FamigliaMostrata[] }) {
  const [scheda, setScheda] = useState<string>(DA_GUARDARE);
  const radice = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const apri = (ancora: string) => {
      if (!ancora.startsWith("#famiglia-")) return;
      const codice = decodeURIComponent(ancora.slice("#famiglia-".length));
      if (!famiglie.some((f) => f.codice === codice)) return;
      setScheda(codice);
      radice.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const cambio = () => apri(window.location.hash);
    // Un secondo clic sullo stesso riquadro non cambia l'indirizzo: si ascolta anche il clic.
    const clic = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#famiglia-"]');
      if (a) apri(a.getAttribute("href") ?? "");
    };
    const primo = window.setTimeout(cambio, 0);
    window.addEventListener("hashchange", cambio);
    document.addEventListener("click", clic);
    return () => {
      window.clearTimeout(primo);
      window.removeEventListener("hashchange", cambio);
      document.removeEventListener("click", clic);
    };
  }, [famiglie]);

  const tutte: Riga[] = famiglie
    .flatMap((f) => f.oggetti.map((o) => ({ ...o, famiglia: f.etichetta })))
    .sort((a, b) => ORDINE[a.stato] - ORDINE[b.stato]);
  const daGuardare = tutte.filter((o) => o.stato === "fermo" || o.stato === "attenzione");
  const funzionano = tutte.filter((o) => o.stato === "funziona").length;
  const nonSo = tutte.filter((o) => o.stato === "non_so").length;
  const famiglia = famiglie.find((f) => f.codice === scheda);

  const linguetta = (codice: string, testo: string, quanti: number) => (
    <button
      key={codice}
      type="button"
      role="tab"
      aria-selected={scheda === codice}
      onClick={() => setScheda(codice)}
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[13px] ${scheda === codice ? "border-[var(--vc-acceso)] bg-[var(--vc-acceso)] font-semibold text-white dark:text-[#0D2537]" : "bg-card hover:border-[var(--vc-cian)]"}`}
    >
      {testo} · {quanti}
    </button>
  );

  return (
    <div ref={radice} id="apparati" className="flex h-full min-h-0 scroll-mt-4 flex-col gap-2">
      <div role="tablist" aria-label="Quali apparati" className="flex shrink-0 flex-wrap gap-1.5">
        {linguetta(DA_GUARDARE, "Da guardare", daGuardare.length)}
        {famiglie.map((f) => linguetta(f.codice, f.etichetta, f.oggetti.length))}
        {linguetta(TUTTI, "Tutti", tutte.length)}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto border-t">
        {scheda === DA_GUARDARE && (
          <>
            {daGuardare.length === 0
              ? <p className="py-2 text-sm">Nessun apparato fermo o da tenere d&apos;occhio.</p>
              : <DueColonne righe={daGuardare} conFamiglia quante={1} />}
            {funzionano + nonSo > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-[13px]">
                {funzionano > 0 && <Stato stato="funziona" testo={`${funzionano} funzionano`} />}
                {nonSo > 0 && <Stato stato="non_so" testo={`di ${nonSo} non so`} />}
                <span className="text-muted-foreground">non elencati qui</span>
                <button type="button" onClick={() => setScheda(TUTTI)} className="ml-auto font-medium text-cian-testo hover:underline">
                  Mostra tutti i {tutte.length}
                </button>
              </div>
            )}
          </>
        )}
        {scheda === TUTTI && <DueColonne righe={tutte} conFamiglia quante={1} />}
        {famiglia && (colonne(famiglia).length <= 2
          ? <DueColonne righe={famiglia.oggetti.map((o) => ({ ...o, famiglia: famiglia.etichetta }))} conFamiglia={false} quante={2} />
          : <Tabella f={famiglia} />)}
      </div>
    </div>
  );
}
