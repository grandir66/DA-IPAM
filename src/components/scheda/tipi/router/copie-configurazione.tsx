"use client";

/**
 * Copie della configurazione (30/11/2026, mockup approvato da Riccardo): in testa alla tab «Configurazione» di router e
 * firewall (MikroTik e Stormshield in SSH), solo per l'amministratore. Testata con l'ultima lettura, «Leggi adesso» e
 * l'interruttore delle copie automatiche; a sinistra le versioni (una per ogni cambiamento), a destra il confronto
 * affiancato fra la versione mostrata (bordo pieno) e quella con cui si confronta (bordo tratteggiato).
 * Righe tolte barrate su fondo grigio, aggiunte in grassetto con la barra scura a sinistra: si distinguono per forma.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/shared/load-error";
import { cn } from "@/lib/utils";
import { fetchJson } from "@/lib/fetch-json";
import { parseDbDate } from "@/lib/db-date";
import { affianca, confronta, riepiloga, type RigaAffiancata } from "@/lib/config-versioni/confronto";
import type { VersioneConfig } from "@/lib/config-versioni/db";
import type { RispostaVersioniConfig } from "@/app/api/devices/[id]/config-versioni/route";
import { Riquadro } from "../../riquadro";

const quando = (s: string, conAnno = false): string =>
  parseDbDate(s).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", ...(conAnno ? { year: "numeric" } : {}), hour: "2-digit", minute: "2-digit" });

function oggiOIeri(s: string): string {
  const d = parseDbDate(s);
  const giorno = (x: Date) => x.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
  const ora = d.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
  if (giorno(d) === giorno(new Date())) return `oggi ${ora}`;
  if (giorno(d) === giorno(new Date(Date.now() - 86_400_000))) return `ieri ${ora}`;
  return quando(s);
}

function sezioniBrevi(v: VersioneConfig): string {
  if (v.aggiunte === null) return "prima copia salvata";
  if (v.sezioni.length === 0) return "nessuna sezione";
  return v.sezioni.length <= 2 ? v.sezioni.join(" · ") : `${v.sezioni[0]} e altre ${v.sezioni.length - 1}`;
}

function nomeFile(nome: string, v: VersioneConfig, marca: string | null): string {
  const base = nome.trim().replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "apparato";
  const d = parseDbDate(v.letta_il).toLocaleString("sv-SE", { timeZone: "Europe/Rome" }).slice(0, 16).replace(" ", "_").replace(":", "");
  return `${base}_${d}_mascherata.${marca === "mikrotik" ? "rsc" : "txt"}`;
}

function Confronto({ righe }: { righe: RigaAffiancata[] }) {
  return (
    <div className="max-h-[560px] overflow-auto rounded-md border font-mono text-[13px] leading-relaxed">
      <table className="w-full table-fixed border-collapse">
        <colgroup><col className="w-12" /><col /><col className="w-12" /><col /></colgroup>
        <tbody>
          {righe.map((r, i) => {
            if (r.tipo === "salto") {
              return <tr key={i}><td colSpan={4} className="border-y border-dashed bg-muted/30 px-3 py-1 font-sans text-[13px] text-muted-foreground">··· {r.righe} righe uguali ···</td></tr>;
            }
            if (r.tipo === "sezione") {
              return <tr key={i}><td colSpan={4} className="px-3 pt-2 font-sans text-[13px] font-semibold">{r.testo}</td></tr>;
            }
            const s = r.sinistra, d = r.destra;
            return (
              <tr key={i} className="align-top">
                <td className="select-none px-2 text-right text-muted-foreground">{s?.n ?? ""}</td>
                <td className={cn("whitespace-pre-wrap break-all px-2", s?.tolta && "bg-muted line-through decoration-1")}>{s?.testo ?? ""}</td>
                <td className="select-none border-l px-2 text-right text-muted-foreground">{d?.n ?? ""}</td>
                <td className={cn("whitespace-pre-wrap break-all px-2", d?.aggiunta && "border-l-[3px] border-[#0D2537] bg-muted font-semibold dark:border-slate-200")}>{d?.testo ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CopieConfigurazione({ deviceId, nome }: { deviceId: number; nome: string }) {
  const [dati, setDati] = useState<RispostaVersioniConfig | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [testi, setTesti] = useState<Record<number, string>>({});
  const [mostrata, setMostrata] = useState<number | null>(null);
  const [confrontoCon, setConfrontoCon] = useState<number | null>(null);
  const [soloCambi, setSoloCambi] = useState(true);
  const [leggo, setLeggo] = useState(false);

  const carica = useCallback(async () => {
    const r = await fetchJson<RispostaVersioniConfig>(`/api/devices/${deviceId}/config-versioni`);
    if (!r.ok) { setErrore(r.message); return; }
    setErrore(null);
    setDati(r.data);
    setMostrata((m) => (m !== null && r.data.versioni.some((v) => v.id === m) ? m : r.data.versioni[0]?.id ?? null));
  }, [deviceId]);

  useEffect(() => { void carica(); }, [carica]);

  const versioni = useMemo(() => dati?.versioni ?? [], [dati]);
  // Il confronto, se non scelto, è la versione subito precedente a quella mostrata.
  const indice = versioni.findIndex((v) => v.id === mostrata);
  const altra = confrontoCon !== null && confrontoCon !== mostrata && versioni.some((v) => v.id === confrontoCon)
    ? confrontoCon
    : versioni[indice + 1]?.id ?? null;

  useEffect(() => {
    for (const id of [mostrata, altra]) {
      if (id === null || testi[id] !== undefined) continue;
      void fetchJson<{ testo: string }>(`/api/devices/${deviceId}/config-versioni?versione=${id}`).then((r) => {
        if (r.ok) setTesti((t) => ({ ...t, [id]: r.data.testo }));
        else setErrore(r.message);
      });
    }
  }, [mostrata, altra, deviceId, testi]);

  const vMostrata = versioni.find((v) => v.id === mostrata) ?? null;
  const vAltra = versioni.find((v) => v.id === altra) ?? null;
  // Il confronto va dalla più vecchia alla più nuova, qualunque sia la mostrata.
  const [vecchia, nuova] = vMostrata && vAltra && vAltra.id > vMostrata.id ? [vMostrata, vAltra] : [vAltra, vMostrata];
  const modifiche = useMemo(() => {
    if (!nuova || testi[nuova.id] === undefined) return null;
    if (!vecchia) return confronta("", testi[nuova.id]);
    if (testi[vecchia.id] === undefined) return null;
    return confronta(testi[vecchia.id], testi[nuova.id]);
  }, [vecchia, nuova, testi]);
  const righe = useMemo(() => (modifiche ? affianca(modifiche, vecchia && soloCambi ? 3 : null) : null), [modifiche, vecchia, soloCambi]);
  const riep = modifiche && vecchia ? riepiloga(modifiche) : null;

  async function leggiAdesso() {
    setLeggo(true);
    const r = await fetchJson<{ esito: "nuova" | "uguale" }>(`/api/devices/${deviceId}/config-versioni`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: "leggi" }),
    });
    setLeggo(false);
    if (r.ok) {
      toast.success(r.data.esito === "nuova" ? "Configurazione cambiata: salvata una versione nuova" : "Configurazione uguale all'ultima versione");
      setMostrata(null);
      setConfrontoCon(null);
    } else toast.error(r.message);
    await carica();
  }

  async function cambiaAutomatiche(accese: boolean) {
    const r = await fetchJson<{ automatiche: boolean }>(`/api/devices/${deviceId}/config-versioni`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: "automatiche", accese }),
    });
    if (r.ok) {
      toast.success(accese ? "Copie automatiche accese per questa istanza" : "Copie automatiche spente");
      await carica();
    } else toast.error(r.message);
  }

  async function cambiaAvviso(accese: boolean) {
    const r = await fetchJson<{ avviso: boolean }>(`/api/devices/${deviceId}/config-versioni`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: "avviso", accese }),
    });
    if (r.ok) {
      toast.success(accese ? "Avviso al cambio acceso: arriva sui canali delle notifiche" : "Avviso al cambio spento");
      await carica();
    } else toast.error(r.message);
  }

  function scarica() {
    if (!vMostrata || testi[vMostrata.id] === undefined) return;
    const url = URL.createObjectURL(new Blob([testi[vMostrata.id]], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeFile(nome, vMostrata, dati?.marca ?? null);
    a.click();
    URL.revokeObjectURL(url);
  }

  if (errore && !dati) return <LoadError what="le copie della configurazione" message={errore} onRetry={carica} />;
  if (!dati) return <Riquadro titolo="Copie della configurazione"><p className="text-sm text-muted-foreground">Caricamento…</p></Riquadro>;
  if (!dati.marca) return null;

  const u = dati.ultima;
  const statoUltima = !u
    ? "mai letta"
    : u.esito === "errore"
      ? `ultima lettura ${oggiOIeri(u.letta_il)} non riuscita: ${u.errore ?? "errore"}`
      : u.esito === "uguale" && versioni[0]
        ? `ultima lettura ${oggiOIeri(u.letta_il)} · uguale alla versione del ${quando(versioni[0].letta_il)}`
        : `ultima lettura ${oggiOIeri(u.letta_il)} · salvata come versione nuova`;

  return (
    <Riquadro
      titolo="Copie della configurazione"
      azione={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={leggiAdesso} disabled={leggo}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", leggo && "animate-spin")} />{leggo ? "Lettura…" : "Leggi adesso"}
          </Button>
          {vMostrata && testi[vMostrata.id] !== undefined && (
            <Button variant="outline" size="sm" onClick={scarica}><Download className="mr-1.5 h-4 w-4" />Scarica questa versione</Button>
          )}
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        <span className={cn(u?.esito === "errore" ? "font-semibold" : "text-muted-foreground")}>{u?.esito === "errore" ? "▲ " : ""}{statoUltima}</span>
        <span className="text-muted-foreground">· {versioni.length} {versioni.length === 1 ? "versione" : "versioni"}</span>
        <span className="rounded border px-1.5 py-px font-semibold">segreti mascherati</span>
        <label className="ml-auto flex items-center gap-2">
          <input type="checkbox" checked={dati.automatiche} onChange={(e) => void cambiaAutomatiche(e.target.checked)} />
          copia automatica con la scansione automatica (tutti gli apparati dell&apos;istanza)
        </label>
        <label className={cn("flex items-center gap-2", !dati.automatiche && "text-muted-foreground")} title="Email e webhook configurati in Impostazioni › Notifiche. Solo per le copie automatiche; il messaggio non contiene valori.">
          <input type="checkbox" checked={dati.avviso} disabled={!dati.automatiche} onChange={(e) => void cambiaAvviso(e.target.checked)} />
          avvisami quando cambia
        </label>
      </div>

      {versioni.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nessuna copia salvata. «Leggi adesso» legge la configurazione dall&apos;apparato in SSH e la salva; da lì in poi si salva una versione nuova solo quando qualcosa cambia.
          {dati.marca === "stormshield" && " Per gli Stormshield la lettura dei file di configurazione non è ancora stata provata su un apparato vero."}
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
          <div className="min-w-0">
            <ol className="max-h-[560px] space-y-1 overflow-auto">
              {versioni.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => { setMostrata(v.id); if (v.id === confrontoCon) setConfrontoCon(null); }}
                    aria-pressed={v.id === mostrata}
                    className={cn(
                      "grid w-full grid-cols-[1fr_auto] gap-x-2 rounded-md border-2 border-transparent px-2 py-1.5 text-left text-[13px] hover:bg-muted",
                      v.id === mostrata && "border-[#0D2537] dark:border-slate-200",
                      v.id === altra && "border-dashed border-[#6B7C88]",
                    )}
                  >
                    <span className="font-medium">{quando(v.letta_il)}</span>
                    <span className="font-mono">{v.aggiunte === null ? "prima" : `+${v.aggiunte} −${v.tolte}`}</span>
                    <span className="col-span-2 truncate text-muted-foreground">{sezioniBrevi(v)}{v.origine === "manuale" && v.utente ? ` · letta da ${v.utente}` : ""}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[13px] text-muted-foreground">Bordo pieno = mostrata, tratteggiato = confronto. Si tengono le ultime 100.</p>
          </div>

          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              {vecchia && nuova ? (
                <>
                  <b>{quando(vecchia.letta_il)} → {quando(nuova.letta_il)}</b>
                  {riep && <span className="text-muted-foreground">· {riep.aggiunte} {riep.aggiunte === 1 ? "riga aggiunta" : "righe aggiunte"}, {riep.tolte} {riep.tolte === 1 ? "tolta" : "tolte"}{riep.sezioni.length > 0 ? `, in ${riep.sezioni.length} ${riep.sezioni.length === 1 ? "sezione" : "sezioni"}` : ""}</span>}
                </>
              ) : (
                <b>{nuova ? `${quando(nuova.letta_il, true)} · testo intero (prima copia)` : ""}</b>
              )}
              {versioni.length > 1 && (
                <label className="flex items-center gap-1.5">
                  confronta con
                  <select className="rounded border bg-background px-1.5 py-0.5" value={altra ?? ""} onChange={(e) => setConfrontoCon(e.target.value ? Number(e.target.value) : null)}>
                    {versioni.filter((v) => v.id !== mostrata).map((v) => <option key={v.id} value={v.id}>{quando(v.letta_il)}</option>)}
                  </select>
                </label>
              )}
              {vecchia && (
                <label className="ml-auto flex items-center gap-1.5">
                  <input type="checkbox" checked={soloCambi} onChange={(e) => setSoloCambi(e.target.checked)} /> solo le parti cambiate
                </label>
              )}
            </div>
            {!righe ? (
              <p className="text-sm text-muted-foreground">Caricamento del testo…</p>
            ) : vecchia ? (
              <Confronto righe={righe} />
            ) : (
              // Prima copia: niente da confrontare, il testo intero su una colonna.
              <div className="max-h-[560px] overflow-auto rounded-md border font-mono text-[13px] leading-relaxed">
                <table className="w-full table-fixed border-collapse">
                  <colgroup><col className="w-12" /><col /></colgroup>
                  <tbody>
                    {righe.map((r, i) => r.tipo === "riga" && r.destra ? (
                      <tr key={i} className="align-top">
                        <td className="select-none px-2 text-right text-muted-foreground">{r.destra.n}</td>
                        <td className="whitespace-pre-wrap break-all px-2">{r.destra.testo}</td>
                      </tr>
                    ) : null)}
                  </tbody>
                </table>
              </div>
            )}
            {vecchia && <ul className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
              <li><span className="bg-muted px-1 font-mono line-through">barrata</span> tolta</li>
              <li><span className="border-l-[3px] border-[#0D2537] bg-muted px-1 font-mono font-semibold dark:border-slate-200">marcata</span> aggiunta</li>
              <li><span className="font-mono">[mascherato 3fa1]</span>: un segreto cambiato cambia le 4 cifre, non si legge</li>
            </ul>}
          </div>
        </div>
      )}
    </Riquadro>
  );
}
