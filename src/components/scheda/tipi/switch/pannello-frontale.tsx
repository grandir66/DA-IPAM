"use client";

/**
 * Pannello frontale (artboard Switch ①; col catalogo delle porte dal 30/11/2026).
 * Se il modello è nel catalogo (`modello`): intestazione col nome di catalogo, numero di porte dal catalogo,
 * gabbie ottiche raggruppate per tipo, fascia delle classi PoE sotto il rame, e le porte previste ma non
 * riportate dallo switch tratteggiate col «?». Senza modello: rame su due file, SFP a parte, etichetta
 * «disposizione approssimativa». La disposizione fisica non viene dal catalogo: rame su due file, sopra la
 * prima di ogni coppia.
 * Su = scuro pieno; giù = bianco col bordo grigio; trunk = scuro col bordo spesso ciano; errori = rosso scuro con ✕;
 * PoE = pallino giallo bordato. Si distinguono per luminanza e forma, non per tinta. Clic = porta selezionata.
 */
import { cn } from "@/lib/utils";
import type { SwitchPort } from "@/types";
import { disponiPannello, type CasellaPannello } from "@/lib/catalogo-porte/disponi";
import type { ModelloTrovato } from "@/lib/catalogo-porte/catalogo";

type Casella = CasellaPannello<SwitchPort>;

/** Lato di un tasto e spazio fra i tasti, in px: servono anche alla fascia PoE. */
const LATO = 30;
const SPAZIO = 4;

function classiPorta(p: SwitchPort): string {
  if ((p.status === "up") && (p as { errori?: number | null }).errori) return "bg-[#8E1B20] text-white border-2 border-[#5E1014]";
  if (p.status === "up" && p.is_trunk) return "bg-[#0D2537] text-white border-[3px] border-[#00A7E7] dark:bg-slate-200 dark:text-[#0D2537]";
  if (p.status === "up") return "bg-[#0D2537] text-white border-2 border-[#0D2537] dark:border-slate-200 dark:bg-slate-200 dark:text-[#0D2537]";
  return "bg-white text-[#6B7C88] border-2 border-[#C5CED4] dark:bg-transparent dark:border-slate-600 dark:text-slate-400";
}

const tasto = "relative flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded text-[13px] font-bold";

function Tasto({ c, scelta, onScegli }: { c: Casella; scelta: number | null; onScegli: (id: number) => void }) {
  const p = c.porta;
  if (!p) {
    return (
      <span
        role="img"
        aria-label={`Porta ${c.numero}: nel catalogo, non letta dallo switch`}
        title={`${c.nome}: prevista dal catalogo, non riportata dallo switch`}
        className={cn(tasto, "border-2 border-dashed border-[#6B7C88] font-normal text-[#6B7C88] dark:border-slate-500 dark:text-slate-400")}
      >
        ?
      </span>
    );
  }
  const errori = p.status === "up" && !!(p as { errori?: number | null }).errori;
  return (
    <button
      type="button"
      onClick={() => onScegli(p.id)}
      aria-pressed={scelta === p.id}
      title={p.port_name}
      aria-label={`Porta ${c.numero}${p.status === "up" ? " su" : " giù"}${p.is_trunk ? ", trunk" : ""}${p.poe_status === "delivering" ? ", PoE attivo" : ""}`}
      className={cn(tasto, classiPorta(p), scelta === p.id && "outline outline-[3px] outline-offset-2 outline-[#FFD400]")}
    >
      {errori ? "✕" : c.numero}
      {p.poe_status === "delivering" && <span aria-hidden className="absolute -right-[5px] -top-[5px] h-3 w-3 rounded-full border-2 border-[#0D2537] bg-[#FFD400]" />}
    </button>
  );
}

const etichettaVia: Record<ModelloTrovato["via"], string> = {
  sigla: "letto come",
  part_number: "dal part number",
  modello: "dal modello",
  sysdescr: "dalla descrizione SNMP",
};

export function PannelloFrontale({ porte, scelta, onScegli, modello = null }: {
  porte: SwitchPort[];
  scelta: number | null;
  onScegli: (id: number) => void;
  /** Modello trovato nel catalogo delle porte; null = non riconosciuto (o non ancora caricato). */
  modello?: ModelloTrovato | null;
}) {
  const pannello = disponiPannello(porte, modello?.modello ?? null);
  const conCatalogo = !pannello.approssimativa && !!modello;
  if (pannello.gruppi.length === 0) return null;

  const riga = (l: Casella[]) => (
    <div className="flex gap-1">{l.map((c) => <Tasto key={`${c.numero}-${c.nome}`} c={c} scelta={scelta} onScegli={onScegli} />)}</div>
  );
  const rame = pannello.gruppi.find((g) => g.famiglia === "rame")?.caselle ?? [];
  // Col catalogo l'ordine è quello del catalogo e si va a coppie; senza, dispari sopra e pari sotto come sui pannelli veri.
  const ordinato = conCatalogo ? rame : [...rame].sort((a, b) => a.numero - b.numero);
  const sopra = conCatalogo ? ordinato.filter((_, i) => i % 2 === 0) : ordinato.filter((c) => c.numero % 2 === 1);
  const sotto = conCatalogo ? ordinato.filter((_, i) => i % 2 === 1) : ordinato.filter((c) => c.numero % 2 === 0);
  const colonne = (n: number) => n * LATO + Math.max(0, n - 1) * SPAZIO;

  return (
    <div>
      {conCatalogo && modello && (
        <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <b className="text-sm">{modello.modello.partNumber ?? modello.modello.modello}</b>
          <span className="text-muted-foreground">
            {modello.modello.produttore}{modello.modello.u ? ` · ${modello.modello.u}U` : ""} · {pannello.riepilogo}
          </span>
          <span className="rounded border border-[#0D2537] px-1.5 py-px font-semibold dark:border-slate-300">✓ modello da catalogo</span>
          <span className="text-muted-foreground">{etichettaVia[modello.via]} <span className="font-mono">{modello.chiave}</span></span>
        </p>
      )}
      {!conCatalogo && (
        <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <span className="rounded border border-dashed border-[#6B7C88] px-1.5 py-px font-semibold">▲ disposizione approssimativa</span>
          <span className="text-muted-foreground">modello non nel catalogo delle porte · {pannello.riepilogo}</span>
        </p>
      )}
      <div className="overflow-x-auto pb-1 pt-2">
        <div className="flex items-start gap-5">
          {rame.length > 0 && (
            <div className="flex flex-col gap-2">
              {riga(sopra)}
              {sotto.length > 0 && riga(sotto)}
              {pannello.fascePoe.length > 0 && (
                <div className="flex text-[13px] text-muted-foreground" style={{ gap: SPAZIO }}>
                  {pannello.fascePoe.map((f, i) => {
                    const prima = Math.floor(f.da / 2);
                    const ultima = Math.floor(f.a / 2);
                    const precedente = i === 0 ? 0 : Math.floor(pannello.fascePoe[i - 1].a / 2) + 1;
                    return (
                      <span key={f.da} className="contents">
                        {prima > precedente && <span aria-hidden style={{ width: colonne(prima - precedente) }} />}
                        <span
                          className="flex flex-col overflow-hidden whitespace-nowrap"
                          style={{ width: colonne(ultima - prima + 1) }}
                          title={`${f.nome}${f.watt ? `, fino a ${f.watt} W per porta` : ""}: porte ${rame[f.da].numero}–${rame[f.a].numero}`}
                        >
                          {/* La riga è più spessa per le classi più potenti; l'altezza del suo spazio è fissa, così le scritte stanno allineate. */}
                          <span aria-hidden className="flex h-1 items-start">
                            <span className="w-full bg-[#0D2537] dark:bg-slate-300" style={{ height: (f.watt ?? 0) >= 60 ? 4 : (f.watt ?? 0) >= 30 ? 2 : 1 }} />
                          </span>
                          <span className="pt-0.5">{f.nome}{f.watt ? ` ${f.watt} W` : ""}</span>
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {pannello.gruppi.filter((g) => g.famiglia !== "rame").map((g) => (
            <div key={`${g.famiglia}-${g.etichetta}`} className={cn("flex flex-col gap-2", rame.length > 0 && "border-l-2 pl-4")}>
              {g.caselle.length > 8
                ? <>{riga(g.caselle.filter((_, i) => i % 2 === 0))}{riga(g.caselle.filter((_, i) => i % 2 === 1))}</>
                : riga(g.caselle)}
              <span className="text-[13px] text-muted-foreground">{g.etichetta}</span>
            </div>
          ))}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-4 w-5 rounded-sm border-2 border-[#0D2537] bg-[#0D2537] dark:border-slate-200 dark:bg-slate-200" />su</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-4 w-5 rounded-sm border-2 border-[#C5CED4] bg-white dark:bg-transparent" />giù</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-4 w-5 rounded-sm border-[3px] border-[#00A7E7] bg-[#0D2537] dark:bg-slate-200" />trunk / uplink (bordo spesso)</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-flex h-4 w-5 items-center justify-center rounded-sm border-2 border-[#5E1014] bg-[#8E1B20] text-[13px] text-white">✕</span>errori</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-3 w-3 rounded-full border-2 border-[#0D2537] bg-[#FFD400]" />PoE attivo</li>
        {pannello.nonLette > 0 && (
          <li className="flex items-center gap-1.5"><span aria-hidden className="inline-flex h-4 w-5 items-center justify-center rounded-sm border-2 border-dashed border-[#6B7C88] text-[13px]">?</span>nel catalogo, non letta dallo switch ({pannello.nonLette})</li>
        )}
        {pannello.fuoriPannello > 0 && (
          <li>{pannello.fuoriPannello} interfacce logiche (aggregati, VLAN) non sono sul pannello</li>
        )}
      </ul>
    </div>
  );
}
