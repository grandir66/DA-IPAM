"use client";

/**
 * La testata della pagina Traffico (01/12/2026): tre riquadri in una riga, scritti a parole.
 * Riccardo, guardando quella di prima («tutti con Zeek», «ultimo contatto … (il più vecchio)», «copertura 99.9%
 * (PX-05-collector)», la riga degli avvisi e la fascia con 17 reti in apprendimento): «queste intestazioni sono un
 * casino, non le capisco io che sto sviluppando il sistema». Tavola: `docs/superpowers/plans/2026-12-01-testata-traffico-tavola.html`.
 *
 * Regola: la testata dice cosa funziona e cosa no; il dettaglio (motore, ultimo contatto, copertura, elenco delle reti)
 * sta nella scheda «Collector e controlli». I riquadri 2 e 3 ci sono solo se hanno qualcosa da dire.
 */
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pannello, TempoRelativo } from "@/components/shared/console";
import { parseDbDate } from "@/lib/db-date";
import type { CollectorQuadro, FonteInApprendimento, QuadroTraffico, ReteInApprendimento } from "@/lib/traffico/quadro";
import { cn } from "@/lib/utils";

const SETTE_GIORNI = 7 * 24 * 3600 * 1000;
const GIORNO = 24 * 3600 * 1000;
const SEGNO = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";
const OK = "border-[#1F7A4D] bg-[#1F7A4D] text-white";
const ATTENZIONE = "border-[#C9A800] bg-[#FFD400] text-[#0D2537]";

const giorno = (s: string): string => parseDbDate(s).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
const quando = (s: string): string => parseDbDate(s).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const conta = (n: number, uno: string, tanti: string): string => `${n.toLocaleString("it-IT")} ${n === 1 ? uno : tanti}`;

/** Perché un collector acceso non sta portando dati, in parole; `null` se risponde. */
export function guastoCollector(c: CollectorQuadro): string | null {
  if (c.freno === 1) return "fermo per il disco pieno";
  if (c.ultimo_errore) return c.ultimo_contatto ? `non risponde dal ${quando(c.ultimo_contatto)}` : "non ha mai risposto";
  return null;
}

/** I collector che hanno perso dati negli ultimi 7 giorni. Fuori dai componenti: legge l'ora. */
function persiDiRecente(collector: CollectorQuadro[]): CollectorQuadro[] {
  const adesso = Date.now();
  return collector.filter((c) => c.ultimo_buco && adesso - parseDbDate(c.ultimo_buco).getTime() < SETTE_GIORNI);
}

/** Quanto manca a una data, a parole. Fuori dai componenti: legge l'ora. */
function mancano(s: string): string {
  const g = Math.max(0, Math.ceil((parseDbDate(s).getTime() - Date.now()) / GIORNO));
  return g <= 1 ? "meno di un giorno" : `${g} giorni`;
}

function Riquadro({ titolo, grande, children }: { titolo: string; grande: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-3.5 py-2.5 shadow-sm">
      <p className="text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{titolo}</p>
      <p className="text-xl leading-tight font-bold">{grande}</p>
      <div className="mt-0.5 text-sm">{children}</div>
    </div>
  );
}

export function TestataTraffico({ quadro, onElenco }: { quadro: QuadroTraffico; onElenco?: () => void }) {
  const accesi = quadro.collector.filter((c) => c.attivo);
  const spenti = quadro.collector.length - accesi.length;
  const guasti = accesi.map((c) => ({ c, perche: guastoCollector(c) })).filter((x): x is { c: CollectorQuadro; perche: string } => x.perche !== null);
  const rispondono = accesi.length - guasti.length;
  const contatti = accesi.filter((c) => guastoCollector(c) === null).map((c) => c.ultimo_contatto).filter((x): x is string => !!x).sort();
  const persi = persiDiRecente(quadro.collector);
  const reti = quadro.apprendimento;
  const fonti = quadro.fonti_in_apprendimento;
  const scadenze = [...reti.map((r) => r.fino_al), ...fonti.map((f) => f.fino_al)].sort();
  const prime = scadenze.filter((s) => giorno(s) === giorno(scadenze[0] ?? "")).length;

  return (
    <div className="grid gap-3 xl:grid-cols-3">
      <Riquadro titolo="Da dove arrivano i dati"
        grande={guasti.length > 0 ? `${rispondono} di ${conta(accesi.length, "sonda risponde", "sonde rispondono")}`
          : [conta(accesi.length, "sonda", "sonde"), quadro.apparati > 0 ? conta(quadro.apparati, "apparato", "apparati") : null].filter(Boolean).join(", ")}>
        {guasti.length === 0 ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn(SEGNO, OK)}>✓ Tutto letto {contatti[0] ? <TempoRelativo data={contatti[0]} /> : "da poco"}</span>
            {onElenco && <Button size="sm" variant="link" className="h-auto p-0 text-cian-testo underline" onClick={onElenco}>{"Vedi le fonti ▸"}</Button>}
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {guasti.slice(0, 2).map((g) => (
              <span key={g.c.id} className="flex items-center gap-1.5" title={g.c.ultimo_errore ?? undefined}>
                <span className={cn(SEGNO, ATTENZIONE)}>▲ {g.c.nome}</span>
                <span className="text-muted-foreground">{g.perche}</span>
              </span>
            ))}
            {guasti.length > 2 && <span className="text-muted-foreground">e altri {guasti.length - 2}</span>}
          </span>
        )}
        {spenti > 0 && <span className="ml-2 text-muted-foreground">{conta(spenti, "spento", "spenti")} a mano</span>}
      </Riquadro>

      {persi.length > 0 && (
        <Riquadro titolo="Dati persi negli ultimi 7 giorni" grande={conta(persi.length, "collector", "collector")}>
          <span className="text-muted-foreground" title="IPAM è rimasto senza leggere il collector più a lungo di quanto lui conserva (7 giorni), oppure il collector ha tolto del dettaglio perché le righe erano troppe.">
            {persi.map((c) => `${c.nome} il ${giorno(c.ultimo_buco!)}`).join(" · ")}
          </span>
        </Riquadro>
      )}

      {scadenze.length > 0 && (
        <Riquadro
          titolo="Avvisi sospesi: IPAM sta ancora imparando"
          grande={[reti.length > 0 ? conta(reti.length, "rete", "reti") : null, fonti.length > 0 ? conta(fonti.length, "fonte di flussi", "fonti di flussi") : null].filter(Boolean).join(" e ")}
        >
          <span className="text-muted-foreground">
            Coppie e porte nuove non danno avvisi.{" "}
            {scadenze.length === 1 || prime === scadenze.length
              ? `Finisce il ${giorno(scadenze[0])}.`
              : `Le prime ${prime} finiscono il ${giorno(scadenze[0])}, l'ultima il ${giorno(scadenze[scadenze.length - 1])}.`}
          </span>
          {onElenco && <Button size="sm" variant="link" className="ml-1 h-auto p-0 text-cian-testo underline" onClick={onElenco}>{"Vedi l'elenco ▸"}</Button>}
        </Riquadro>
      )}
    </div>
  );
}

/** L'elenco di chi è in apprendimento, nella scheda «Collector e controlli»: prima stava in testa alla pagina, un'etichetta per rete. */
export function ElencoApprendimento({ reti, fonti }: { reti: ReteInApprendimento[]; fonti: FonteInApprendimento[] }) {
  const righe = [
    ...reti.map((r) => ({ chiave: `r${r.network_id}`, cosa: "Rete", nome: r.nome, indirizzi: r.cidr, fino_al: r.fino_al })),
    ...fonti.map((f) => ({ chiave: `f${f.collector}|${f.fonte}`, cosa: "Flussi da un apparato", nome: f.collector, indirizzi: "", fino_al: f.fino_al })),
  ].sort((a, b) => a.fino_al.localeCompare(b.fino_al) || a.nome.localeCompare(b.nome, "it"));
  if (righe.length === 0) return null;
  return (
    <Pannello numero={3} titolo="In apprendimento" conteggio={righe.length} corpoClassName="p-0"
      sottotitolo="Nei primi 14 giorni IPAM impara chi parla con chi: collegamenti e porte nuove non vengono segnalati. Il resto sì.">
      <Table>
        <TableHeader>
          <TableRow><TableHead>Cosa</TableHead><TableHead>Rete o collector</TableHead><TableHead>Indirizzi</TableHead><TableHead>Avvisi dal</TableHead><TableHead>Mancano</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {righe.map((r) => (
            <TableRow key={r.chiave}>
              <TableCell>{r.cosa}</TableCell>
              <TableCell className="font-semibold">{r.nome}</TableCell>
              <TableCell className="font-mono">{r.indirizzi || "—"}</TableCell>
              <TableCell className="font-mono">{giorno(r.fino_al)}</TableCell>
              <TableCell>{mancano(r.fino_al)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Pannello>
  );
}
