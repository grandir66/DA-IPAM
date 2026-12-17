"use client";

/**
 * «SIEM → Panoramica» (05/12/2026, tavola `docs/proposte/2026-12-05-tavola-siem-wazuh.html`, oggetti 2-5): cinque
 * numeri e una tessera per area, tutte della stessa forma. Un'area senza eventi resta, grigia e tratteggiata, con
 * «nessun dato» (come i moduli da attivare): non sparisce.
 */
import { useState } from "react";
import Link from "@/components/link";
import { IntestazionePagina, TesseraNumero, Vuoto } from "@/components/shared/console";
import type { ToniStato } from "@/components/shared/stile-stato-modulo";
import type { RiepilogoAgenti, RiepilogoCve } from "@/lib/siem/dati";
import type { RisultatoAnomalie } from "@/lib/siem/anomalie";
import type { RisultatoPanoramica, RiepilogoArea } from "@/lib/siem/indexer";
import { AnomalieSiem } from "./anomalie";
import { cn } from "@/lib/utils";
import { Andamento, PERIODI, Scelte, Stato, StatoLettura, num, useDatiSiem } from "./pezzi";

interface AreaDescritta { id: string; nome: string; descrizione: string; fonte: "eventi" | "agenti" | "cve" | "sysmon"; voci: Array<{ id: string; nome: string }> }
interface Dati {
  periodo: string;
  aree: AreaDescritta[];
  agenti: RiepilogoAgenti;
  cve: RiepilogoCve;
  allarmiAperti: number;
  eventi: RisultatoPanoramica | null;
  erroreEventi?: string;
  anomalie?: RisultatoAnomalie | null;
  erroreAnomalie?: string;
}

function Tessera({ href, nome, stato, grande, sotto, righe, punti, vuota, descrizione }: {
  href: string; nome: string; stato: { tono: ToniStato; testo: string }; grande: string; sotto?: string;
  righe: Array<[string, string]>; punti?: number[]; vuota?: boolean; descrizione: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col rounded-xl border bg-card p-3.5 transition-colors hover:border-primary",
        vuota && "border-dashed border-slate-400 bg-muted/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-bold">{nome}</span>
        <Stato tono={stato.tono} testo={stato.testo} />
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <span className={cn("font-mono text-2xl font-bold tabular-nums", vuota && "text-muted-foreground")}>
          {grande}
          {sotto && <span className="ml-1.5 font-sans text-[13px] font-normal text-muted-foreground">{sotto}</span>}
        </span>
        {punti && <Andamento punti={punti} />}
      </div>
      {vuota ? (
        <p className="mt-1.5 text-[13px] text-muted-foreground">{descrizione} Nessun evento arriva a Wazuh per quest&apos;area.</p>
      ) : (
        <ul className="mt-1.5 space-y-0.5 text-[13.5px]">
          {righe.map(([a, b]) => (
            <li key={a} className="flex justify-between gap-3">
              <span className="truncate">{a}</span>
              <span className="shrink-0 font-mono text-[13px] tabular-nums">{b}</span>
            </li>
          ))}
        </ul>
      )}
      <span className="mt-auto pt-2 text-[13px] text-cian-testo">{vuota ? "Cosa serve per collegarla →" : "Apri l'area →"}</span>
    </Link>
  );
}

function tesseraEventi(a: AreaDescritta, r: RiepilogoArea | undefined) {
  if (!r || r.eventi === 0) {
    return <Tessera key={a.id} href={`/siem/${a.id}`} nome={a.nome} stato={{ tono: "grigio", testo: "nessun dato" }} grande="—" righe={[]} vuota descrizione={a.descrizione} />;
  }
  const righe = r.voci
    .filter((v) => v.n > 0)
    .sort((x, y) => y.n - x.n)
    .slice(0, 3)
    .map((v): [string, string] => [a.voci.find((d) => d.id === v.id)?.nome ?? v.id, num(v.n)]);
  if (righe.length < 3) for (const g of r.regole) if (righe.length < 3) righe.push([g.nome, num(g.n)]);
  const stato = r.notevoli > 0 ? { tono: "attenzione" as const, testo: `${num(r.notevoli)} notevoli` } : { tono: "ok" as const, testo: "arriva" };
  return <Tessera key={a.id} href={`/siem/${a.id}`} nome={a.nome} stato={stato} grande={num(r.eventi)} sotto="eventi" righe={righe} punti={r.andamento.map((p) => p.n)} descrizione={a.descrizione} />;
}

export function PanoramicaSiem() {
  const [periodo, setPeriodo] = useState<"24h" | "7g" | "30g">("7g");
  const { dati, errore } = useDatiSiem<Dati>(`vista=panoramica&periodo=${periodo}`);
  const azioni = (
    <>
      <Scelte voci={PERIODI} valore={periodo} onCambia={setPeriodo} />
      <Link href="/security-alerts" className="rounded-md border bg-card px-2.5 py-1 text-[13px] hover:bg-muted">Allarmi ›</Link>
    </>
  );
  if (!dati) return <div className="space-y-4"><IntestazionePagina titolo="SIEM" azioni={azioni} /><StatoLettura errore={errore} /></div>;
  const { agenti: ag, cve, eventi: ev } = dati;
  const perId = new Map((ev?.aree ?? []).map((r) => [r.id, r]));
  const areeEventi = dati.aree.filter((a) => a.fonte === "eventi");
  const conDati = ev ? areeEventi.filter((a) => (perId.get(a.id)?.eventi ?? 0) > 0).length : null;
  const nomePeriodo = PERIODI.find(([k]) => k === periodo)?.[1] ?? "";
  return (
    <div className="space-y-4">
      <IntestazionePagina titolo="SIEM" sottotitolo="Gli eventi di Wazuh per area, legati agli host di IPAM. Non ci sono quelli che partono da IPAM e dall'Edge." azioni={azioni} />
      {dati.erroreEventi && <Vuoto titolo="Eventi non letti" testo={dati.erroreEventi} />}
      <AnomalieSiem anomalie={dati.anomalie} errore={dati.erroreAnomalie} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link href="/security-alerts"><TesseraNumero titolo="Allarmi da guardare" valore={dati.allarmiAperti} nota="aperti di sempre, senza salute degli agent e nostre sonde" /></Link>
        <TesseraNumero titolo={`Eventi notevoli · ${nomePeriodo}`} valore={ev ? ev.notevoli : null} nota={ev ? `livello 10 o più senza la routine e senza Stormshield (+ ${num(ev.notevoliStormshield ?? 0)} del firewall), su ${num(ev.eventi)}` : "indexer non letto"} />
        <Link href="/siem/agenti"><TesseraNumero titolo="Agenti attivi" valore={ag.attivi} qualifica={`su ${num(ag.totale)}`} nota={ag.scollegati > 0 ? `✕ ${num(ag.scollegati)} scollegati` : "nessuno scollegato"} /></Link>
        <Link href="/siem/vulnerabilita"><TesseraNumero titolo="CVE critiche" valore={cve.perGravita.Critical} nota={`su ${num(cve.agenti)} agenti · ${num(cve.cve)} CVE in tutto`} /></Link>
        <TesseraNumero titolo="Aree con dati" valore={conDati} qualifica={`su ${areeEventi.length}`} nota="si accendono da sole quando arrivano eventi" />
      </div>

      <h2 className="pt-1 text-[16px] font-bold">Per area <span className="text-[13.5px] font-normal text-muted-foreground">· {nomePeriodo}</span></h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Tessera
          href="/siem/agenti" nome="Agenti" descrizione=""
          stato={ag.totale === 0 ? { tono: "grigio", testo: "nessun agente" } : ag.scollegati > 0 ? { tono: "guasto", testo: `${num(ag.scollegati)} scollegati` } : ag.vecchi > 0 ? { tono: "attenzione", testo: `${num(ag.vecchi)} da aggiornare` } : { tono: "ok", testo: "tutti collegati" }}
          grande={num(ag.attivi)} sotto={`attivi su ${num(ag.totale)}`}
          righe={[[`▲ versione vecchia (la più recente è ${ag.recente?.replace(/^Wazuh /, "") ?? "—"})`, num(ag.vecchi)], ["senza un host di IPAM", num(ag.senzaHost)], ["mai collegati", num(ag.maiCollegati)]]}
          vuota={ag.totale === 0}
        />
        <Tessera
          href="/siem/vulnerabilita" nome="Vulnerabilità" descrizione="Le CVE viste dagli agenti."
          stato={cve.righe === 0 ? { tono: "grigio", testo: "nessun dato" } : cve.perGravita.Critical > 0 ? { tono: "attenzione", testo: `${num(cve.perGravita.Critical)} critiche` } : { tono: "ok", testo: "nessuna critica" }}
          grande={num(cve.cve)} sotto={`CVE su ${num(cve.agenti)} agenti`}
          righe={[["alte", num(cve.perGravita.High)], ["medie", num(cve.perGravita.Medium)], ["programmi da aggiornare", num(cve.programmi)]]}
          vuota={cve.righe === 0}
        />
        {areeEventi.map((a) => (ev ? tesseraEventi(a, perId.get(a.id)) : (
          <Tessera key={a.id} href={`/siem/${a.id}`} nome={a.nome} stato={{ tono: "da_verificare", testo: "non letto" }} grande="—" righe={[]} vuota descrizione={a.descrizione} />
        )))}
      </div>
    </div>
  );
}
