"use client";

/**
 * Aggiornamenti — «Per computer» (Riccardo, 01/12/2026, tavola
 * `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`).
 *
 * Prima qui c'erano tre livelli sopra l'elenco: le schede della sezione, il titolo con la descrizione e altre due
 * schede (Device, Software). Ora le schede sono una fila sola («Per computer», «Per programma», «Per CVE» e, staccata,
 * «Operazioni fatte», in `lib/menu/sezioni.ts`) e in cima c'è la testata a parole: quanti computer sono seguiti e se
 * IPAM ci entra, quanto è vecchio l'elenco dei programmi, quante operazioni sono fallite.
 *
 * L'elenco è `GET /api/patch/device` (ricerca, gravità, ordine e «letti da troppo» li applica il server); le somme
 * della testata `?riepilogo=1`. Un clic sul nome apre `/patch-management/device/[hostId]`.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { Loader2, RefreshCw, Rocket, Search, Sparkles, Wand2, X } from "lucide-react";
import { parseDbDate } from "@/lib/db-date";
import { fetchJson } from "@/lib/fetch-json";
import { EsportaElenco, dataOraReport, leggiAOffset } from "@/components/shared/esporta-elenco";
import { useEAdmin } from "@/hooks/use-e-admin";
import { HostActionModal, type HostActionOperation } from "@/components/patch/host-action-modal";
import { CambioPagina, ModuloNonInstallato, NumeroGravita, RIGHE_PER_PAGINA } from "@/components/patch/parti-elenco";
import { LoadError } from "@/components/shared/load-error";
import { TempoRelativo, Vuoto } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA, RiquadroTestata, SEGNO_ATTENZIONE, SEGNO_OK, conta } from "@/components/shared/riquadro-testata";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface Computer {
  hostId: number;
  ip: string | null;
  hostname: string | null;
  customName: string | null;
  osInfo: string | null;
  softwareCount: number;
  cveCritical: number;
  cveHigh: number;
  cveMedium: number;
  cveLow: number;
  winrmValidated: boolean;
  lastProbeStatus: string | null;
  lastProbeAt: string | null;
  programmiLettiIl: string | null;
}

interface Riepilogo {
  computer: number;
  senzaAccesso: number;
  lettiDaTroppo: number;
  operazioni7g: number;
  fallite7g: number;
}

type Soglia = "all" | "critical" | "high";
type Ordine = "critiche" | "alte" | "medie" | "basse";

/** Oltre quanti giorni l'elenco dei programmi è vecchio (lo stesso numero di `lib/patch/riepilogo.ts`). */
const GIORNI_LETTURA_VECCHIA = 30;
const MASSIMO_SCELTI = 50;

function giorniDa(data: string | null): number | null {
  if (!data) return null;
  const t = parseDbDate(data).getTime();
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 86_400_000);
}

const nomeDi = (c: Computer): string => c.customName || c.hostname || `computer n. ${c.hostId}`;

/** L'ultima verifica di Chocolatey a parole, con un segno: ✓ pronto, ▲ fallita, ● mai fatta. */
function Chocolatey({ c }: { c: Computer }) {
  const s = (c.lastProbeStatus ?? "").toLowerCase();
  if (!s) return <span className="text-muted-foreground">● mai verificato</span>;
  if (s === "success" || s === "ok" || s === "completed") return <span>✓ pronto</span>;
  if (s === "failed" || s === "error") {
    return (
      <span className={SEGNO_ATTENZIONE} title="L'ultima verifica di Chocolatey su questo computer è fallita">
        ▲ fallita <TempoRelativo data={c.lastProbeAt} />
      </span>
    );
  }
  if (s === "running" || s === "queued") return <span className="text-muted-foreground">verifica in corso</span>;
  if (s === "reboot_pending") return <span>▲ serve un riavvio</span>;
  return <span className="text-muted-foreground">verifica annullata</span>;
}

export default function AggiornamentiPerComputerPage() {
  // Sola lettura (26/11/2026): ricalcolo e azioni su più computer solo all'amministratore; il server le rifiuta già.
  const admin = useEAdmin();
  const [righe, setRighe] = useState<Computer[]>([]);
  const [carica, setCarica] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [senzaModulo, setSenzaModulo] = useState(false);
  const [riepilogo, setRiepilogo] = useState<Riepilogo | null>(null);

  const [scritto, setScritto] = useState("");
  const [cerca, setCerca] = useState("");
  const [soglia, setSoglia] = useState<Soglia>("all");
  const [soloVecchi, setSoloVecchi] = useState(false);
  const [ordine, setOrdine] = useState<Ordine>("critiche");
  const [inizio, setInizio] = useState(0);

  const [scelti, setScelti] = useState<Set<number>>(new Set());
  const [finestra, setFinestra] = useState<{ titolo: string; operazioni: HostActionOperation[] } | null>(null);
  const [lancio, setLancio] = useState(false);
  const [ricalcolo, setRicalcolo] = useState(false);
  const [wazuh, setWazuh] = useState<{ pronto: boolean; manager: string | null }>({ pronto: false, manager: null });

  // La ricerca parte 350 ms dopo l'ultimo tasto e riporta alla prima pagina nello stesso passo.
  useEffect(() => {
    const id = setTimeout(() => {
      if (scritto !== cerca) { setCerca(scritto); setInizio(0); }
    }, 350);
    return () => clearTimeout(id);
  }, [scritto, cerca]);

  const leggiRiepilogo = useCallback(() => {
    void fetchJson<Riepilogo>("/api/patch/device?riepilogo=1", { cache: "no-store" }).then((r) => { if (r.ok) setRiepilogo(r.data); });
  }, []);

  const leggi = useCallback(async () => {
    setCarica(true);
    const p = new URLSearchParams({ limit: String(RIGHE_PER_PAGINA), offset: String(inizio), ordina: ordine });
    if (cerca.trim()) p.set("search", cerca.trim());
    if (soglia !== "all") p.set("severity", soglia);
    if (soloVecchi) p.set("lettura", "vecchia");
    const r = await fetchJson<{ items: Computer[] }>(`/api/patch/device?${p.toString()}`, { cache: "no-store" });
    setCarica(false);
    if (r.ok) { setRighe(r.data.items ?? []); setErrore(null); setSenzaModulo(false); return; }
    setRighe([]);
    if (r.status === 404) { setSenzaModulo(true); setErrore(null); } else setErrore(r.message);
  }, [inizio, ordine, cerca, soglia, soloVecchi]);

  useEffect(() => { void leggi(); }, [leggi]);
  useEffect(() => { leggiRiepilogo(); }, [leggiRiepilogo]);

  useEffect(() => {
    let via = false;
    void fetchJson<{ configured?: boolean; managerHost?: string | null }>("/api/patch/install-wazuh", { cache: "no-store" }).then((r) => {
      if (!via && r.ok) setWazuh({ pronto: !!r.data.configured, manager: r.data.managerHost ?? null });
    });
    return () => { via = true; };
  }, []);

  // Cambiata la pagina, restano scelti solo i computer ancora in elenco.
  useEffect(() => {
    setScelti((prima) => new Set([...prima].filter((id) => righe.some((c) => c.hostId === id))));
  }, [righe]);

  const scegliSoglia = (s: Soglia) => { setSoglia(s); setInizio(0); };
  const scegliOrdine = (o: Ordine) => { setOrdine(o); setInizio(0); };
  const mostraVecchi = (si: boolean) => { setSoloVecchi(si); setInizio(0); };

  const sceglibili = righe.filter((c) => c.winrmValidated);
  const tuttiScelti = sceglibili.length > 0 && sceglibili.every((c) => scelti.has(c.hostId));

  const scegli = (c: Computer, si: boolean) => {
    if (!c.winrmValidated) return;
    setScelti((prima) => {
      const poi = new Set(prima);
      if (!si) { poi.delete(c.hostId); return poi; }
      if (poi.size >= MASSIMO_SCELTI) { toast.warning(`Al massimo ${MASSIMO_SCELTI} computer per volta`); return prima; }
      poi.add(c.hostId);
      return poi;
    });
  };

  const ricalcola = async () => {
    setRicalcolo(true);
    const r = await fetchJson<{ softwareWithChoco: number; cveTargetsWritten: number; durationMs: number }>("/api/patch/matcher/run", { method: "POST" });
    setRicalcolo(false);
    if (!r.ok) { toast.error(`Ricalcolo fallito: ${r.message}`); return; }
    toast.success(
      `Ricalcolo fatto in ${(r.data.durationMs / 1000).toFixed(1)} s: ${r.data.softwareWithChoco} programmi con il loro pacchetto, ${r.data.cveTargetsWritten} CVE con un aggiornamento`,
    );
    void leggi();
    leggiRiepilogo();
  };

  // Una richiesta per computer, in fila, con 200 ms fra l'una e l'altra per non aprire troppe sessioni Windows insieme.
  const lancia = async (indirizzo: string, titolo: string) => {
    const bersagli = righe.filter((c) => scelti.has(c.hostId));
    if (bersagli.length === 0) return;
    setLancio(true);
    const operazioni: HostActionOperation[] = [];
    for (const c of bersagli) {
      const r = await fetchJson<{ operationId?: number }>(indirizzo, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hostId: c.hostId }),
      });
      if (!r.ok) {
        toast.error(`${nomeDi(c)}: ${r.message}`);
        if (r.status === 404) break;
      } else if (typeof r.data.operationId === "number") {
        operazioni.push({ operationId: r.data.operationId, hostId: c.hostId, hostLabel: nomeDi(c) });
      }
      await new Promise((fatto) => setTimeout(fatto, 200));
    }
    setLancio(false);
    if (operazioni.length > 0) setFinestra({ titolo: `${titolo} (${conta(operazioni.length, "computer", "computer")})`, operazioni });
  };

  const intestazione = (o: Ordine, nome: string) => (
    <TableHead className="w-24 text-right">
      <button type="button" onClick={() => scegliOrdine(o)} className={cn("font-medium hover:underline", ordine === o && "font-bold")} title="Ordina per questa colonna">
        {nome}{ordine === o ? " ▼" : ""}
      </button>
    </TableHead>
  );

  const filtri = cerca.trim() !== "" || soglia !== "all" || soloVecchi;

  return (
    <div className="space-y-3 p-6">
      {/* Testata a parole: cosa funziona e cosa no */}
      {!senzaModulo && (
        <div className="grid gap-3 lg:grid-cols-3">
          <RiquadroTestata titolo="Computer Windows seguiti" grande={riepilogo ? conta(riepilogo.computer, "computer", "computer") : "—"}>
            {riepilogo && riepilogo.computer > 0 && (riepilogo.senzaAccesso === 0
              ? <span className={SEGNO_OK}>✓ IPAM entra in tutti con l&apos;accesso Windows (WinRM)</span>
              : <span className={SEGNO_ATTENZIONE}>▲ in {riepilogo.senzaAccesso} IPAM non entra: manca un accesso Windows verificato</span>)}
            {riepilogo && riepilogo.computer === 0 && <span className="text-muted-foreground">Nessun computer Windows ha ancora un elenco dei programmi.</span>}
          </RiquadroTestata>
          <RiquadroTestata
            titolo="Elenco dei programmi vecchio"
            grande={riepilogo ? `${riepilogo.lettiDaTroppo.toLocaleString("it-IT")} ${riepilogo.lettiDaTroppo === 1 ? "letto" : "letti"} da più di ${GIORNI_LETTURA_VECCHIA} giorni` : "—"}
          >
            {riepilogo && (riepilogo.lettiDaTroppo === 0
              ? <span className={SEGNO_OK}>✓ programmi e CVE sono di questo mese</span>
              : (
                <span>
                  <span className={SEGNO_ATTENZIONE}>▲ le CVE valgono per la data della lettura</span>{" "}
                  <button type="button" className={COLLEGAMENTO_TESTATA} onClick={() => mostraVecchi(true)}>Quali ▸</button>
                </span>
              ))}
          </RiquadroTestata>
          <RiquadroTestata
            titolo="Operazioni degli ultimi 7 giorni"
            grande={riepilogo ? (riepilogo.operazioni7g === 0 ? "nessuna" : `${riepilogo.fallite7g.toLocaleString("it-IT")} fallite su ${riepilogo.operazioni7g.toLocaleString("it-IT")}`) : "—"}
          >
            {riepilogo && riepilogo.operazioni7g > 0 && (
              <span>
                {riepilogo.fallite7g === 0
                  ? <span className={SEGNO_OK}>✓ tutte riuscite</span>
                  : <span className={SEGNO_ATTENZIONE}>▲ da guardare</span>}{" "}
                <Link href={`/patch-management/history${riepilogo.fallite7g > 0 ? "?esito=fallite" : ""}`} className={COLLEGAMENTO_TESTATA}>Guarda ▸</Link>
              </span>
            )}
          </RiquadroTestata>
        </div>
      )}

      {/* Una riga di comandi */}
      {!senzaModulo && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{riepilogo && !filtri ? conta(riepilogo.computer, "computer", "computer") : `${righe.length} in questa pagina`}</span>
          <div className="relative w-72">
            <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Cerca nome, IP, sistema…" value={scritto} onChange={(e) => setScritto(e.target.value)} className="pl-8" />
          </div>
          <div className="flex items-center gap-1">
            <Button variant={soglia === "all" ? "default" : "outline"} size="sm" onClick={() => scegliSoglia("all")}>Tutti</Button>
            <Button variant={soglia === "critical" ? "default" : "outline"} size="sm" onClick={() => scegliSoglia("critical")}>Con critiche</Button>
            <Button variant={soglia === "high" ? "default" : "outline"} size="sm" onClick={() => scegliSoglia("high")}>Con critiche o alte</Button>
          </div>
          {soloVecchi && (
            <Button variant="default" size="sm" onClick={() => mostraVecchi(false)} title="Torna a tutti i computer">
              Letti da più di {GIORNI_LETTURA_VECCHIA} giorni <X className="ml-1 h-3.5 w-3.5" />
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {admin && (
              <Button size="sm" onClick={() => void ricalcola()} disabled={ricalcolo} title="Incrocia di nuovo le CVE con i programmi installati e cerca per ognuno il pacchetto che lo aggiorna">
                {ricalcolo ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                Ricalcola le CVE
              </Button>
            )}
            <EsportaElenco<Computer> titolo="Aggiornamenti: computer Windows" nomeFile="aggiornamenti-computer"
              ordinamento={`Per CVE ${ordine}, dal più esposto`}
              filtri={[
                cerca.trim() && `Ricerca: ${cerca.trim()}`,
                soglia !== "all" && (soglia === "critical" ? "Con CVE critiche" : "Con CVE critiche o alte"),
                soloVecchi && `Programmi letti da più di ${GIORNI_LETTURA_VECCHIA} giorni`,
              ]}
              righe={() => leggiAOffset<Computer>((offset, limite) => {
                const p = new URLSearchParams({ limit: String(limite), offset: String(offset), ordina: ordine });
                if (cerca.trim()) p.set("search", cerca.trim());
                if (soglia !== "all") p.set("severity", soglia);
                if (soloVecchi) p.set("lettura", "vecchia");
                return `/api/patch/device?${p.toString()}`;
              }, (j) => (j as { items?: Computer[] }).items ?? [])}
              colonne={[
                { titolo: "Computer", valore: (c) => nomeDi(c) },
                { titolo: "IP", valore: (c) => c.ip, mono: true },
                { titolo: "Sistema", valore: (c) => c.osInfo },
                { titolo: "Programmi", valore: (c) => c.softwareCount, allinea: "dx" },
                { titolo: "CVE critiche", valore: (c) => c.cveCritical, allinea: "dx" },
                { titolo: "Alte", valore: (c) => c.cveHigh, allinea: "dx" },
                { titolo: "Medie", valore: (c) => c.cveMedium, allinea: "dx" },
                { titolo: "Basse", valore: (c) => c.cveLow, allinea: "dx" },
                { titolo: "Accesso Windows", valore: (c) => (c.winrmValidated ? "entra" : "non entra") },
                { titolo: "Programmi letti il", valore: (c) => dataOraReport(c.programmiLettiIl) },
              ]} />
            <Button variant="outline" size="sm" onClick={() => { void leggi(); leggiRiepilogo(); }} disabled={carica}>
              {carica ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Aggiorna
            </Button>
          </div>
        </div>
      )}

      {senzaModulo && <ModuloNonInstallato />}
      {errore && <LoadError what="i computer" message={errore} onRetry={() => void leggi()} />}

      {!senzaModulo && !errore && !carica && righe.length === 0 && (
        <Vuoto
          titolo={filtri ? "Nessun computer con questi filtri" : "Nessun computer Windows da seguire"}
          testo={filtri
            ? "Togli la ricerca o il filtro per rivederli tutti."
            : "Qui compaiono i computer Windows di cui IPAM ha l'elenco dei programmi: lo legge la scansione dei programmi dalla scheda del computer, oppure l'agente Wazuh."}
        />
      )}

      {!senzaModulo && !errore && righe.length > 0 && (
        <Card>
          <Table fissa>
            <TableHeader>
              <TableRow>
                {admin && (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={tuttiScelti}
                      onCheckedChange={(v) => setScelti(v === true ? new Set(sceglibili.slice(0, MASSIMO_SCELTI).map((c) => c.hostId)) : new Set())}
                      aria-label="Scegli tutti i computer in cui IPAM entra"
                      disabled={sceglibili.length === 0}
                    />
                  </TableHead>
                )}
                <TableHead>Computer</TableHead>
                <TableHead className="w-36">IP</TableHead>
                <TableHead className="w-60">Sistema</TableHead>
                <TableHead className="w-24 text-right">Programmi</TableHead>
                {intestazione("critiche", "Critiche")}
                {intestazione("alte", "Alte")}
                {intestazione("medie", "Medie")}
                {intestazione("basse", "Basse")}
                <TableHead className="w-28">Accesso</TableHead>
                <TableHead className="w-44">Programmi letti</TableHead>
                <TableHead className="w-48">Chocolatey</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((c) => {
                const giorni = giorniDa(c.programmiLettiIl);
                return (
                  <TableRow key={c.hostId} className="hover:bg-muted/50">
                    {admin && (
                      <TableCell>
                        <Checkbox
                          checked={scelti.has(c.hostId)}
                          onCheckedChange={(v) => scegli(c, v === true)}
                          disabled={!c.winrmValidated}
                          aria-label={`Scegli ${nomeDi(c)}`}
                          title={c.winrmValidated ? undefined : "IPAM non entra in questo computer: non si può scegliere"}
                        />
                      </TableCell>
                    )}
                    <TableCell>
                      <Link href={`/patch-management/device/${c.hostId}`} className="font-medium hover:underline" title={nomeDi(c)}>{nomeDi(c)}</Link>
                      {c.customName && c.hostname && <div className="text-[13px] text-muted-foreground">{c.hostname}</div>}
                    </TableCell>
                    <TableCell className="font-mono text-[13px]">{c.ip ?? "—"}</TableCell>
                    <TableCell className="max-w-[15rem] truncate text-[13px]" title={c.osInfo ?? undefined}>{c.osInfo ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.softwareCount.toLocaleString("it-IT")}</TableCell>
                    <TableCell className="text-right"><NumeroGravita n={c.cveCritical} gravita="critical" /></TableCell>
                    <TableCell className="text-right"><NumeroGravita n={c.cveHigh} gravita="high" /></TableCell>
                    <TableCell className="text-right"><NumeroGravita n={c.cveMedium} gravita="medium" /></TableCell>
                    <TableCell className="text-right"><NumeroGravita n={c.cveLow} gravita="low" /></TableCell>
                    <TableCell className="text-[13px]">
                      {c.winrmValidated ? <span>✓ entra</span> : <span className={SEGNO_ATTENZIONE} title="Nessuna credenziale Windows verificata su questo computer">▲ non entra</span>}
                    </TableCell>
                    <TableCell className="text-[13px]">
                      {giorni === null
                        ? <span className="text-muted-foreground">● non si sa</span>
                        : giorni > GIORNI_LETTURA_VECCHIA
                          ? <span className={SEGNO_ATTENZIONE} title="Programmi e CVE di questa riga sono quelli letti allora">▲ {giorni} giorni fa</span>
                          : <TempoRelativo data={c.programmiLettiIl} />}
                    </TableCell>
                    <TableCell className="text-[13px]"><Chocolatey c={c} /></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {!senzaModulo && !errore && <CambioPagina inizio={inizio} righe={righe.length} occupato={carica} vai={setInizio} />}

      {/* Azioni su più computer: restano in fondo, sempre a vista */}
      {admin && !senzaModulo && !errore && righe.length > 0 && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background/80 py-3 backdrop-blur">
          <div className="mr-auto text-sm text-muted-foreground">
            {scelti.size > 0 ? `${conta(scelti.size, "computer scelto", "computer scelti")}` : "Scegli i computer in cui IPAM entra per prepararli agli aggiornamenti o installare l'agente Wazuh"}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void lancia("/api/patch/bootstrap", "Preparazione del computer")}
            disabled={scelti.size === 0 || lancio}
            title="Installa Chocolatey sui computer scelti: serve prima di ogni aggiornamento"
          >
            {lancio ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Rocket className="mr-2 h-4 w-4" />}
            Prepara agli aggiornamenti ({scelti.size})
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void lancia("/api/patch/install-wazuh", "Installazione dell'agente Wazuh")}
            disabled={scelti.size === 0 || lancio || !wazuh.pronto}
            title={wazuh.pronto ? `Installa l'agente Wazuh (manager: ${wazuh.manager ?? "—"})` : "Il manager Wazuh non è configurato: Impostazioni, scheda Moduli, Wazuh"}
          >
            {lancio ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wand2 className="mr-2 h-4 w-4" />}
            Installa l&apos;agente Wazuh ({scelti.size})
          </Button>
        </div>
      )}

      <HostActionModal
        open={finestra !== null}
        onClose={() => { setFinestra(null); void leggi(); leggiRiepilogo(); }}
        title={finestra?.titolo ?? ""}
        operations={finestra?.operazioni ?? []}
      />
    </div>
  );
}
