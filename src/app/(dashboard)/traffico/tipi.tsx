import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { formattaByte } from "@/lib/traffico/frasi";
import { tipoTraffico, type QuotaTipo, type TipoTraffico } from "@/lib/traffico/tipi-traffico";

/** Quattro tinte scelte per luminanza (tavolozza per daltonici del design system) per tre trame: il nome sta sempre accanto. */
const TINTA: Record<TipoTraffico["colore"], string> = { navy: "#0D2537", azzurro: "#56B4E9", arancio: "#E69F00", grigio: "#9AA8B2", nessuno: "#FFFFFF" };

export function stileTipo(t: TipoTraffico): CSSProperties {
  if (t.colore === "nessuno") return { backgroundColor: "#FFFFFF", backgroundImage: "repeating-linear-gradient(90deg, transparent 0 3px, #9AA8B2 3px 4px)" };
  const fondo = TINTA[t.colore];
  const segno = t.colore === "navy" ? "#FFFFFF" : "#0D2537";
  if (t.trama === "righe") return { backgroundColor: fondo, backgroundImage: `repeating-linear-gradient(45deg, transparent 0 4px, ${segno} 4px 5.5px)` };
  if (t.trama === "punti") return { backgroundColor: fondo, backgroundImage: `radial-gradient(${segno} 1.3px, transparent 1.5px)`, backgroundSize: "6px 6px" };
  return { backgroundColor: fondo };
}

export function TasselloTipo({ id }: { id: string }) {
  return <span aria-hidden className="inline-block size-4 shrink-0 rounded-[3px] border border-[#0D2537] dark:border-white/70" style={stileTipo(tipoTraffico(id))} />;
}

/** Tassello e nome: il tipo non si riconosce mai dal solo colore. */
export function NomeTipo({ id, className }: { id: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <TasselloTipo id={id} />
      {tipoTraffico(id).nome}
    </span>
  );
}

const quota = (byte: number, totale: number): string => {
  const p = totale > 0 ? (byte / totale) * 100 : 0;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

/** Barra divisa per tipo di traffico. `grande`: con le etichette dentro, per il riquadro in cima. */
export function BarraTipi({ tipi, grande = false, className }: { tipi: QuotaTipo[]; grande?: boolean; className?: string }) {
  const totale = tipi.reduce((s, t) => s + t.byte, 0);
  if (totale <= 0) return <span className="text-muted-foreground">—</span>;
  const descrizione = tipi.map((t) => `${tipoTraffico(t.tipo).nome} ${quota(t.byte, totale)}`).join(", ");
  return (
    <span role="img" aria-label={`Tipi di traffico: ${descrizione}`}
      className={cn("flex overflow-hidden border border-[#0D2537] dark:border-white/70", grande ? "h-9 rounded-md" : "h-4 w-44 rounded-[3px]", className)}>
      {tipi.map((t) => {
        const larghezza = (t.byte / totale) * 100;
        const tipo = tipoTraffico(t.tipo);
        return (
          <span key={t.tipo} className="flex h-full min-w-px items-center overflow-hidden" style={{ ...stileTipo(tipo), width: `${larghezza}%` }}
            title={`${tipo.nome}: ${formattaByte(t.byte)} (${quota(t.byte, totale)})`}>
            {grande && larghezza >= 9 && (
              <span className="ml-2 rounded-[3px] border border-[#0D2537] bg-white px-1.5 text-[13px] font-semibold whitespace-nowrap text-[#0D2537]">{tipo.nome.split(" (")[0]}</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** Chi ha visto la coppia: fondo chiaro per la copia, fondo pieno per i flussi degli apparati (forma e luminosità, non tinta). */
export function VistoDa({ fonti }: { fonti?: string }) {
  const f = (fonti ?? "mirror").split(",");
  return (
    <span className="inline-flex gap-1.5">
      {f.includes("mirror") && <span className="rounded-md border border-foreground/70 bg-card px-1.5 text-[13px] whitespace-nowrap" title="Visto dalla copia del traffico (mirror)">▣ Copia</span>}
      {f.some((x) => x !== "mirror") && (
        <span className="rounded-md border border-[#0D2537] bg-[#0D2537] px-1.5 text-[13px] whitespace-nowrap text-white" title={`Raccontato da un apparato (${f.filter((x) => x !== "mirror").join(", ")})`}>⇄ Flussi</span>
      )}
    </span>
  );
}

/**
 * Chi ha raccolto la coppia, coi nomi (01/12, Riccardo: «si distingua anche chi fa il collect»): fondo chiaro = un
 * collector che ascolta la copia, fondo pieno = un apparato che manda i flussi. `nomi`: chiave del raccoglitore → nome.
 * Senza nomi (collector prima della 0.4.0, o copia di cui non si sa il collector) resta la scritta generica.
 */
export function RaccoltoDa({ fonti, collector, apparati, nomi }: { fonti?: string; collector?: string | null; apparati?: string | null; nomi: Map<string, string> }) {
  const f = (fonti ?? "mirror").split(",");
  const copie = (collector ?? "").split(",").filter(Boolean);
  const mandano = (apparati ?? "").split(",").filter(Boolean);
  const chiaro = "rounded-md border border-foreground/70 bg-card px-1.5 text-[13px] whitespace-nowrap";
  const pieno = "rounded-md border border-[#0D2537] bg-[#0D2537] px-1.5 text-[13px] whitespace-nowrap text-white";
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {copie.map((id) => <span key={`c${id}`} className={chiaro} title="Visto dalla copia del traffico, da questo collector">▣ {nomi.get(`c:${id}`) ?? "Copia"}</span>)}
      {copie.length === 0 && f.includes("mirror") && <span className={chiaro} title="Visto dalla copia del traffico (mirror)">▣ Copia</span>}
      {mandano.map((ip) => <span key={`a${ip}`} className={pieno} title={`Raccontato da questo apparato (${ip})`}>⇄ {nomi.get(`a:${ip}`) ?? ip}</span>)}
      {mandano.length === 0 && f.some((x) => x !== "mirror") && <span className={pieno} title="Raccontato da un apparato: quale, lo dice il collector dalla versione 0.4.0">⇄ Flussi</span>}
    </span>
  );
}

export { quota as quotaTipo };
