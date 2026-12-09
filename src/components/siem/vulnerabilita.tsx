"use client";

/**
 * «SIEM → Vulnerabilità» (05/12/2026). Riccardo: «compresi i filtri per evitare l'eccesso di CVE visualizzate».
 * A Domarc il 05/12: 83.511 righe, 19.943 CVE diverse, 366 programmi. Di serie: per programma (aggiornarne uno chiude
 * tutte le sue CVE), solo critiche e alte; per CVE, gravità più basse, CVSS minimo, un agente solo: si chiedono.
 */
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "@/components/link";
import { BadgeGravita, IntestazionePagina, Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco, colonnaCella, leggiTuttePagine, type CelleElenco } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CVE_PER_PAGINA, type GravitaCve, type RiepilogoCve, type RigaCve, type RigaProgramma } from "@/lib/siem/dati";
import { cn } from "@/lib/utils";
import { Cerca, Pagine, Scelte, StatoLettura, num, quando, useDatiSiem } from "./pezzi";

interface Dati { riepilogo: RiepilogoCve; totale: number; righe: Array<RigaProgramma | RigaCve> }

/** Tetto del report: per CVE a Domarc sono quasi ventimila righe, il PDF ne regge 5.000. */
const MAX_RIGHE_REPORT = 5000;

const GRAVITA: Array<[GravitaCve, string]> = [["Critical", "Critiche"], ["High", "Alte"], ["Medium", "Medie"], ["Low", "Basse"]];

export function VulnerabilitaSiem() {
  const sp = useSearchParams();
  const agente = sp?.get("agente") ?? "";
  const [modo, setModo] = useState<"programmi" | "cve">("programmi");
  const [gravita, setGravita] = useState<GravitaCve[]>(["Critical", "High"]);
  const [cvss, setCvss] = useState<"0" | "7" | "9">("0");
  const [cerca, setCerca] = useState("");
  const [pagina, setPagina] = useState(0);
  const p = new URLSearchParams({ vista: "cve", modo, gravita: gravita.join(","), cvss, pagina: String(pagina) });
  if (cerca) p.set("cerca", cerca);
  if (agente) p.set("agente", agente);
  const { dati, errore, carica } = useDatiSiem<Dati>(p.toString());
  const reimposta = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPagina(0); };
  const cambiaGravita = (g: GravitaCve) => {
    setGravita((x) => (x.includes(g) ? (x.length > 1 ? x.filter((y) => y !== g) : x) : [...x, g]));
    setPagina(0);
  };
  if (!dati) return <div className="space-y-4"><IntestazionePagina titolo="SIEM · Vulnerabilità" /><StatoLettura errore={errore} /></div>;
  const r = dati.riepilogo;
  return (
    <div className="space-y-4">
      <IntestazionePagina
        titolo="SIEM · Vulnerabilità"
        sottotitolo={`Le CVE viste dagli agenti Wazuh: ${num(r.cve)} CVE diverse su ${num(r.programmi)} programmi e ${num(r.agenti)} agenti. Di serie si vedono solo critiche e alte, raggruppate per programma.`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Scelte voci={[["programmi", "Per programma"], ["cve", "Per CVE"]]} valore={modo} onCambia={reimposta(setModo)} />
        <span className="h-6 w-px bg-border" />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Gravità">
          {GRAVITA.map(([g, nome]) => (
            <button key={g} type="button" aria-pressed={gravita.includes(g)} onClick={() => cambiaGravita(g)}
              className={cn("rounded-md border px-2.5 py-1 text-[13px]", gravita.includes(g) ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card hover:bg-muted")}>
              {gravita.includes(g) ? "✓ " : ""}{nome} <span className="font-mono">{num(r.perGravita[g])}</span>
            </button>
          ))}
        </div>
        <span className="h-6 w-px bg-border" />
        <Scelte voci={[["0", "Ogni CVSS"], ["7", "CVSS 7+"], ["9", "CVSS 9+"]]} valore={cvss} onCambia={reimposta(setCvss)} />
        <span className="ml-auto"><Cerca valore={cerca} onCerca={reimposta(setCerca)} segnaposto="CVE, programma, titolo…" /></span>
      </div>
      {agente && (
        <p className="text-[13.5px]">Solo l&apos;agente <span className="font-mono">#{agente}</span> · <Link href="/siem/vulnerabilita" className="text-cian-testo underline">togli il filtro</Link></p>
      )}
      <Pannello
        titolo={modo === "programmi" ? "Programmi da aggiornare" : "CVE"}
        conteggio={num(dati.totale)}
        sottotitolo={carica ? "Lettura in corso…" : modo === "programmi" ? "Clic su un programma per vedere le sue CVE." : "Le più gravi in cima."}
        azioni={
          <div className="flex items-center gap-2">
            <Pagine pagina={pagina} perPagina={CVE_PER_PAGINA} totale={dati.totale} onPagina={setPagina} />
            <EsportaElenco<CelleElenco> compatto
              titolo={modo === "programmi" ? "SIEM: programmi da aggiornare (CVE viste da Wazuh)" : "SIEM: CVE viste da Wazuh"}
              nomeFile={modo === "programmi" ? "siem-programmi-da-aggiornare" : "siem-cve"}
              ordinamento="Le più gravi in cima"
              filtri={[
                `Gravità: ${GRAVITA.filter(([g]) => gravita.includes(g)).map(([, n]) => n.toLowerCase()).join(", ")}`,
                cvss !== "0" && `CVSS ${cvss} e oltre`,
                cerca && `Ricerca: ${cerca}`,
                agente && `Solo l'agente n. ${agente}`,
                dati.totale > MAX_RIGHE_REPORT && `Solo le prime ${MAX_RIGHE_REPORT.toLocaleString("it-IT")} di ${dati.totale.toLocaleString("it-IT")}: restringi i filtri per averle tutte`,
              ]}
              colonne={modo === "programmi"
                ? [colonnaCella("Programma", 0, { mono: true }), colonnaCella("CVE", 1, { dx: true }), colonnaCella("Critiche", 2, { dx: true }), colonnaCella("Alte", 3, { dx: true }), colonnaCella("CVSS massimo", 4, { dx: true }), colonnaCella("Versioni", 5, { dx: true }), colonnaCella("Agenti", 6, { dx: true })]
                : [colonnaCella("CVE", 0, { mono: true }), colonnaCella("Gravità", 1), colonnaCella("CVSS", 2, { dx: true }), colonnaCella("Programmi", 3), colonnaCella("Agenti", 4, { dx: true }), colonnaCella("Pubblicata", 5), colonnaCella("Titolo", 6)]}
              righe={async () => {
                const righe = await leggiTuttePagine<RigaProgramma | RigaCve>(
                  (n) => { const q = new URLSearchParams(p); q.set("pagina", String(n - 1)); return `/api/siem?${q.toString()}`; },
                  (j) => { const d = j as Dati; return { righe: d.righe, totale: d.totale }; },
                  MAX_RIGHE_REPORT / CVE_PER_PAGINA,
                );
                return righe.map((x): CelleElenco => ("programma" in x
                  ? [x.programma, x.cve, x.critiche, x.alte, x.cvssMax !== null ? x.cvssMax.toFixed(1) : null, x.versioni, x.agenti]
                  : [x.cve, x.gravita, x.cvss !== null ? x.cvss.toFixed(1) : null, x.programmi, x.agenti, x.pubblicata ? quando(x.pubblicata, false) : null, x.titolo]));
              }} />
          </div>
        }
        corpoClassName="p-0 max-h-[72vh] overflow-auto"
      >
        {dati.righe.length === 0 ? <div className="p-3"><Vuoto titolo="Nessuna vulnerabilità" testo={r.righe === 0 ? "Wazuh non ha vulnerabilità per questo cliente, o la lettura non è ancora girata." : "Nessuna con questi filtri."} /></div> : modo === "programmi" ? (
          <Table>
            <TableHeader><TableRow><TableHead>Programma</TableHead><TableHead className="text-right">CVE</TableHead><TableHead>Critiche · alte</TableHead><TableHead className="text-right">CVSS massimo</TableHead><TableHead className="text-right">Versioni</TableHead><TableHead className="text-right">Agenti</TableHead></TableRow></TableHeader>
            <TableBody>
              {(dati.righe as RigaProgramma[]).map((x) => (
                <TableRow key={x.programma}>
                  <TableCell><button type="button" className="text-left font-mono text-[13.5px] text-cian-testo underline underline-offset-2" onClick={() => { setModo("cve"); setCerca(x.programma); setPagina(0); }}>{x.programma}</button></TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{num(x.cve)}</TableCell>
                  <TableCell className="space-x-1">{x.critiche > 0 && <BadgeGravita gravita="Critical" conteggio={x.critiche} />}{x.alte > 0 && <BadgeGravita gravita="High" conteggio={x.alte} />}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{x.cvssMax?.toFixed(1) ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{num(x.versioni)}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{num(x.agenti)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>CVE</TableHead><TableHead>Gravità</TableHead><TableHead className="text-right">CVSS</TableHead><TableHead>Programmi</TableHead><TableHead className="text-right">Agenti</TableHead><TableHead>Pubblicata</TableHead><TableHead>Titolo</TableHead></TableRow></TableHeader>
            <TableBody>
              {(dati.righe as RigaCve[]).map((x) => (
                <TableRow key={x.cve}>
                  <TableCell className="whitespace-nowrap font-mono text-[13px]"><a href={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(x.cve)}`} target="_blank" rel="noreferrer" className="text-cian-testo underline underline-offset-2">{x.cve}</a></TableCell>
                  <TableCell><BadgeGravita gravita={x.gravita} /></TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{x.cvss?.toFixed(1) ?? "—"}</TableCell>
                  <TableCell className="max-w-[260px] truncate font-mono text-[13px]" title={x.programmi}>{x.programmi}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{num(x.agenti)}</TableCell>
                  <TableCell className="whitespace-nowrap text-[13px]">{quando(x.pubblicata, false)}</TableCell>
                  <TableCell className="max-w-[420px] truncate text-[13.5px]" title={x.titolo ?? undefined}>{x.titolo ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
