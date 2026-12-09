"use client";

/**
 * Aggiornamenti — «Per programma» (Riccardo, 01/12/2026, tavola
 * `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`). Prima era la scheda «Software» dentro la pagina
 * `/patch-management`: un secondo livello di schede sotto il titolo. Ora è una pagina sua, nella stessa fila di «Per
 * computer» e «Per CVE»: sono tre modi di guardare lo stesso dato.
 *
 * `GET /api/patch/software` (ricerca e i due filtri li applica il server). Un clic sul nome apre
 * `/patch-management/software/[softwareKey]`.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { fetchJson } from "@/lib/fetch-json";
import { CambioPagina, ModuloNonInstallato, RIGHE_PER_PAGINA } from "@/components/patch/parti-elenco";
import { LoadError } from "@/components/shared/load-error";
import { EsportaElenco, leggiAOffset } from "@/components/shared/esporta-elenco";
import { Vuoto } from "@/components/shared/console";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface Programma {
  name: string;
  version: string | null;
  publisher: string | null;
  hostCount: number;
  cveCount: number;
  chocoId: string | null;
  patchable: boolean;
}

const SENZA_VERSIONE = "__NULL__";
const chiave = (nome: string, versione: string | null): string => `${encodeURIComponent(nome)}|${encodeURIComponent(versione ?? SENZA_VERSIONE)}`;

export default function AggiornamentiPerProgrammaPage() {
  const [righe, setRighe] = useState<Programma[]>([]);
  const [carica, setCarica] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [senzaModulo, setSenzaModulo] = useState(false);

  const [scritto, setScritto] = useState("");
  const [cerca, setCerca] = useState("");
  const [soloConCve, setSoloConCve] = useState(false);
  const [soloAggiornabili, setSoloAggiornabili] = useState(false);
  const [inizio, setInizio] = useState(0);

  // La ricerca parte 350 ms dopo l'ultimo tasto e riporta alla prima pagina nello stesso passo.
  useEffect(() => {
    const id = setTimeout(() => {
      if (scritto !== cerca) { setCerca(scritto); setInizio(0); }
    }, 350);
    return () => clearTimeout(id);
  }, [scritto, cerca]);

  const leggi = useCallback(async () => {
    setCarica(true);
    const p = new URLSearchParams({ limit: String(RIGHE_PER_PAGINA), offset: String(inizio) });
    if (cerca.trim()) p.set("search", cerca.trim());
    if (soloConCve) p.set("onlyWithCve", "true");
    if (soloAggiornabili) p.set("onlyPatchable", "true");
    const r = await fetchJson<{ items: Programma[] }>(`/api/patch/software?${p.toString()}`, { cache: "no-store" });
    setCarica(false);
    if (r.ok) { setRighe(r.data.items ?? []); setErrore(null); setSenzaModulo(false); return; }
    setRighe([]);
    if (r.status === 404) { setSenzaModulo(true); setErrore(null); } else setErrore(r.message);
  }, [inizio, cerca, soloConCve, soloAggiornabili]);

  useEffect(() => { void leggi(); }, [leggi]);

  const filtri = cerca.trim() !== "" || soloConCve || soloAggiornabili;

  return (
    <div className="space-y-3 p-6">
      {!senzaModulo && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">{righe.length} in questa pagina</span>
          <div className="relative w-72">
            <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Cerca il nome del programma…" value={scritto} onChange={(e) => setScritto(e.target.value)} className="pl-8" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={soloConCve} onCheckedChange={(v) => { setSoloConCve(v === true); setInizio(0); }} />
            Solo con CVE
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm" title="Solo i programmi che hanno un pacchetto Chocolatey: si aggiornano da qui">
            <Checkbox checked={soloAggiornabili} onCheckedChange={(v) => { setSoloAggiornabili(v === true); setInizio(0); }} />
            Solo quelli che si aggiornano da qui
          </label>
          <EsportaElenco<Programma> className="ml-auto" titolo="Aggiornamenti: programmi installati" nomeFile="aggiornamenti-programmi"
            filtri={[cerca.trim() && `Ricerca: ${cerca.trim()}`, soloConCve && "Solo con CVE", soloAggiornabili && "Solo quelli che si aggiornano da qui"]}
            righe={() => leggiAOffset<Programma>((offset, limite) => {
              const p = new URLSearchParams({ limit: String(limite), offset: String(offset) });
              if (cerca.trim()) p.set("search", cerca.trim());
              if (soloConCve) p.set("onlyWithCve", "true");
              if (soloAggiornabili) p.set("onlyPatchable", "true");
              return `/api/patch/software?${p.toString()}`;
            }, (j) => (j as { items?: Programma[] }).items ?? [])}
            colonne={[
              { titolo: "Programma", valore: (s) => s.name },
              { titolo: "Versione", valore: (s) => s.version, mono: true },
              { titolo: "Produttore", valore: (s) => s.publisher },
              { titolo: "Computer", valore: (s) => s.hostCount, allinea: "dx" },
              { titolo: "CVE", valore: (s) => s.cveCount, allinea: "dx" },
              { titolo: "Pacchetto Chocolatey", valore: (s) => s.chocoId, mono: true },
              { titolo: "Si aggiorna da qui", valore: (s) => (s.patchable ? "Sì" : "No") },
            ]} />
          <Button variant="outline" size="sm" onClick={() => void leggi()} disabled={carica}>
            {carica ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Aggiorna
          </Button>
        </div>
      )}

      {senzaModulo && <ModuloNonInstallato />}
      {errore && <LoadError what="i programmi" message={errore} onRetry={() => void leggi()} />}

      {!senzaModulo && !errore && !carica && righe.length === 0 && (
        <Vuoto
          titolo={filtri ? "Nessun programma con questi filtri" : "Nessun programma in elenco"}
          testo={filtri
            ? "Togli la ricerca o le spunte per rivederli tutti."
            : "I programmi arrivano dai computer Windows di cui IPAM ha letto l'elenco dei programmi, con la scansione dalla scheda del computer o con l'agente Wazuh."}
        />
      )}

      {!senzaModulo && !errore && righe.length > 0 && (
        <Card>
          <Table fissa>
            <TableHeader>
              <TableRow>
                <TableHead>Programma</TableHead>
                <TableHead className="w-40">Versione</TableHead>
                <TableHead className="w-64">Produttore</TableHead>
                <TableHead className="w-24 text-right">Computer</TableHead>
                <TableHead className="w-24 text-right">CVE</TableHead>
                <TableHead className="w-56">Pacchetto Chocolatey</TableHead>
                <TableHead className="w-44">Si aggiorna da qui</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((s) => (
                <TableRow key={`${s.name}|${s.version ?? "_"}`} className="hover:bg-muted/50">
                  <TableCell>
                    <Link href={`/patch-management/software/${chiave(s.name, s.version)}`} className="font-medium hover:underline" title={s.name}>{s.name}</Link>
                  </TableCell>
                  <TableCell className="font-mono text-[13px]">{s.version ?? "—"}</TableCell>
                  <TableCell className="truncate text-[13px]" title={s.publisher ?? undefined}>{s.publisher ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.hostCount.toLocaleString("it-IT")}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.cveCount > 0 ? <span className="font-bold">{s.cveCount.toLocaleString("it-IT")}</span> : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="truncate font-mono text-[13px]" title={s.chocoId ?? undefined}>
                    {s.chocoId ?? <span className="font-sans text-muted-foreground">— non trovato</span>}
                  </TableCell>
                  <TableCell className="text-[13px]">{s.patchable ? <span>✓ sì</span> : <span className="text-muted-foreground">— no</span>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {!senzaModulo && !errore && <CambioPagina inizio={inizio} righe={righe.length} occupato={carica} vai={setInizio} />}
    </div>
  );
}
