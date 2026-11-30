"use client";

/**
 * Rapporto della voce VA (tavola approvata da Riccardo il 30/11/2026): solo ciò che ha trovato il VA di Edge, con la
 * gravità e gli apparati che dice Edge. Le stesse righe stanno in Findings insieme a quelle degli altri motori: da qui
 * si aprono là già filtrate. Niente dato proprio: legge `/api/vulnerabilities?motore=edge`.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BadgeGravita, BarraStato, Pannello, TesseraNumero, Vuoto } from "@/components/shared/console";
import { LoadError } from "@/components/shared/load-error";
import { Pagination } from "@/components/shared/pagination";
import { fetchJson } from "@/lib/fetch-json";
import { dataOra } from "@/lib/hosts/pulizia-testi";
import { cn } from "@/lib/utils";
import type { AggregatedVuln } from "@/lib/db-tenant";
import type { QuadroScansioni } from "@/lib/vuln/scansioni-va-regole";

type Gravita = "Critical" | "High" | "Medium" | "Low";
const GRAVITA: Array<{ id: Gravita; nome: string }> = [
  { id: "Critical", nome: "Critiche" },
  { id: "High", nome: "Alte" },
  { id: "Medium", nome: "Medie" },
  { id: "Low", nome: "Basse" },
];
const PER_PAGINA = 50;
const NUOVA = "/vulnerabilities/scansioni?tab=device";
const IN_FINDINGS = "/vulnerabilities?motore=edge";

interface Risposta {
  data: AggregatedVuln[];
  total: number;
  totalPages: number;
  severity_rollup: Record<Gravita, number>;
}

export function RapportoVaClient() {
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [edge, setEdge] = useState<QuadroScansioni | null>(null);
  const [gravita, setGravita] = useState<Gravita | null>(null);
  const [cerca, setCerca] = useState("");
  const [pagina, setPagina] = useState(1);

  const leggi = useCallback(async () => {
    setCaricamento(true);
    const sp = new URLSearchParams({ motore: "edge", page: String(pagina), pageSize: String(PER_PAGINA) });
    if (gravita) sp.set("severity", gravita);
    if (cerca.trim()) sp.set("search", cerca.trim());
    const r = await fetchJson<Risposta>(`/api/vulnerabilities?${sp.toString()}`);
    if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
    setCaricamento(false);
  }, [pagina, gravita, cerca]);

  useEffect(() => {
    const t = setTimeout(() => void leggi(), 250);
    return () => clearTimeout(t);
  }, [leggi]);

  // Lo stato di Edge e l'ultima scansione: una lettura sola; se non riesce la riga di stato lo dice, il rapporto resta.
  useEffect(() => {
    void fetchJson<QuadroScansioni>("/api/vulnerabilities/scansioni").then((r) => setEdge(r.ok ? r.data : null));
  }, []);

  const ultima = edge?.reti.map((r) => r.ultimaVa).filter((d): d is string => !!d).sort().at(-1) ?? null;
  const statoEdge = edge?.edge.stato;
  const rollup = dati?.severity_rollup;
  const filtrata = gravita !== null || cerca.trim() !== "";

  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">VA: rapporto delle vulnerabilità</h1>
      <BarraStato
        acceso={statoEdge === "acceso"}
        titolo="Edge"
        stato={statoEdge === "acceso" ? "collegato" : statoEdge === "non_risponde" ? "non risponde" : statoEdge === "spento" ? "spento" : "stato non letto"}
        dettagli={[edge?.edge.nome ?? null, ultima ? `ultima scansione ${dataOra(ultima)}` : edge ? "nessuna scansione fatta" : null].filter((d): d is string => !!d)}
        azioni={
          <>
            <Button size="sm" variant="ghost" disabled={caricamento} onClick={() => void leggi()}>
              {caricamento ? <Loader2 className="size-4 animate-spin" /> : <RotateCw className="size-4" />} Rileggi
            </Button>
            <Button size="sm" nativeButton={false} render={<Link href={NUOVA} />}>Nuova scansione</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {GRAVITA.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={gravita === g.id}
            title={gravita === g.id ? "Togli il filtro" : `Mostra solo le ${g.nome.toLowerCase()}`}
            className={cn("rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", gravita === g.id && "ring-2 ring-foreground")}
            onClick={() => { setGravita(gravita === g.id ? null : g.id); setPagina(1); }}
          >
            <TesseraNumero titolo={g.nome} valore={rollup ? rollup[g.id] : null} icona={<BadgeGravita gravita={g.id} />} />
          </button>
        ))}
      </div>

      <Pannello
        titolo="Vulnerabilità trovate dal VA"
        conteggio={dati?.total}
        sottotitolo="Dell'ultima scansione di ogni rete, con la gravità che dà Edge."
        azioni={
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Cerca una vulnerabilità" placeholder="CVE o nome" className="h-9 w-56 pl-8" value={cerca} onChange={(e) => { setCerca(e.target.value); setPagina(1); }} />
          </div>
        }
        piede={
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-muted-foreground">Queste righe sono anche in Findings, insieme a quelle degli altri motori.</span>
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={IN_FINDINGS} />}>Apri in Findings ›</Button>
          </div>
        }
        corpoClassName="p-0"
      >
        {errore ? (
          <div className="p-3"><LoadError what="il rapporto del VA" message={errore} onRetry={() => void leggi()} /></div>
        ) : !dati ? (
          <p className="p-4 text-[13px] text-muted-foreground">Lettura in corso…</p>
        ) : dati.data.length === 0 ? (
          <div className="p-3">
            <Vuoto
              titolo={filtrata ? "Nessuna vulnerabilità con questo filtro" : "Il VA non ha ancora trovato niente"}
              testo={filtrata ? "Togli il filtro o cambia la ricerca." : "Il rapporto si riempie dopo la prima scansione."}
              azione={filtrata ? undefined : <Link href={NUOVA} className="text-sm font-semibold text-cian-testo hover:underline">Nuova scansione ›</Link>}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Gravità</th>
                  <th className="px-3 py-2 font-medium">CVSS</th>
                  <th className="px-3 py-2 font-medium">Vulnerabilità</th>
                  <th className="px-3 py-2 font-medium">Cosa riguarda</th>
                  <th className="px-3 py-2 text-right font-medium">Apparati</th>
                  <th className="px-3 py-2 font-medium">Exploit noto</th>
                  <th className="px-3 py-2 font-medium">Vista il</th>
                </tr>
              </thead>
              <tbody>
                {dati.data.map((v) => (
                  <tr key={v.key} className="border-b last:border-0">
                    <td className="px-3 py-2"><BadgeGravita gravita={v.severity} /></td>
                    <td className="px-3 py-2 font-mono">{v.cvss_score != null ? v.cvss_score.toFixed(1) : "—"}</td>
                    <td className="px-3 py-2 font-mono">{v.cve_id ?? "senza CVE"}</td>
                    <td className="max-w-[36rem] truncate px-3 py-2" title={v.package_label ?? undefined}>{v.package_label ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-mono">{v.host_count}</td>
                    <td className="px-3 py-2">{v.exploit ? "sì" : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{dataOra(v.latest_scanned_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Pannello>
      {dati && dati.totalPages > 1 && <Pagination page={pagina} totalPages={dati.totalPages} onPageChange={setPagina} />}
    </div>
  );
}
