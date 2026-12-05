"use client";

/**
 * I pezzi che le quattro pagine di «Aggiornamenti» hanno in comune (Per computer, Per programma, Per CVE, Operazioni
 * fatte): l'avviso del modulo non installato, i due pulsanti per cambiare pagina, le parole delle gravità.
 */
import Link from "@/components/link";
import { Button } from "@/components/ui/button";
import { Vuoto } from "@/components/shared/console";
import { cn } from "@/lib/utils";

export const RIGHE_PER_PAGINA = 50;

export function ModuloNonInstallato() {
  return (
    <Vuoto
      titolo="Il modulo degli aggiornamenti non è installato"
      testo="Si installa da Impostazioni, scheda Moduli."
      azione={<Link href="/settings?tab=moduli" className="font-semibold underline underline-offset-2">Apri i moduli</Link>}
    />
  );
}

export function CambioPagina({ inizio, righe, occupato, vai }: { inizio: number; righe: number; occupato: boolean; vai: (inizio: number) => void }) {
  if (inizio === 0 && righe < RIGHE_PER_PAGINA) return null;
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="mr-1 text-sm text-muted-foreground">pagina {Math.floor(inizio / RIGHE_PER_PAGINA) + 1}</span>
      <Button variant="outline" size="sm" onClick={() => vai(Math.max(0, inizio - RIGHE_PER_PAGINA))} disabled={inizio === 0 || occupato}>
        Precedente
      </Button>
      <Button variant="outline" size="sm" onClick={() => vai(inizio + RIGHE_PER_PAGINA)} disabled={righe < RIGHE_PER_PAGINA || occupato}>
        Successiva
      </Button>
    </div>
  );
}

/** Le gravità a parole, come le scrive il resto del programma. */
export function gravitaInItaliano(g: string | null): string {
  switch ((g ?? "").toLowerCase()) {
    case "critical": return "Critica";
    case "high": return "Alta";
    case "medium": return "Media";
    case "low": return "Bassa";
    default: return "—";
  }
}

/**
 * Il numero di una colonna di gravità. Critiche su fondo scuro, alte su giallo, medie e basse senza fondo: si
 * distinguono per luminanza, non per tinta (Riccardo è daltonico). Zero è un trattino.
 */
export function NumeroGravita({ n, gravita }: { n: number; gravita: "critical" | "high" | "medium" | "low" }) {
  if (n === 0) return <span className="text-muted-foreground">—</span>;
  const fondo = gravita === "critical" ? "bg-[#0D2537] text-white font-bold" : gravita === "high" ? "bg-[#FFD400] text-[#0D2537] font-bold" : "";
  return <span className={cn("inline-block min-w-12 rounded-md px-1.5 py-0.5 text-right tabular-nums", fondo)}>{n.toLocaleString("it-IT")}</span>;
}
