"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BASI, RUOLI, conRuoli, famigliaDi, gruppiDi, type Base, type Profilo, type Ruolo } from "@/lib/agenti/gruppo-wazuh";
import type { Famiglia } from "@/lib/agenti/copertura";
import { comandoDaIncollare } from "@/lib/integrations/wazuh-agent-script";

/**
 * Gruppi di Wazuh per tipologia (Riccardo, 18/12/2026): la scelta del gruppo di una macchina, e «Comandi per gruppo» con
 * la riga da copiare per ogni profilo, lo script di avvio per GPO e le righe per Intune. Nessun segreto nei comandi: il
 * server non usa la password di registrazione.
 */

const CASELLA = "size-[18px] accent-[#0D2537] dark:accent-sky-300";
type Forma = "script" | "gpo";
interface Intune { msi: string; installa: string; disinstalla: string; rilevamento: string; fileRilevamento: string; gruppi: string; versioneDelServer: boolean }

async function chiedi(profilo: Profilo, forma: Forma | "intune"): Promise<Response> {
  const r = await fetch("/api/integrations/wazuh/agent-script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: famigliaDi(profilo.base), profilo, forma }) });
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Errore ${r.status}`);
  return r;
}

const errore = (e: unknown) => toast.error(e instanceof Error ? e.message : "Non riuscito");

/** Copia il comando da incollare, o scarica lo script (anche quello di avvio per GPO), coi gruppi dentro. */
export async function comandoPer(profilo: Profilo, scarica: boolean, forma: Forma = "script"): Promise<void> {
  try {
    const testo = await (await chiedi(profilo, forma)).text();
    const famiglia = famigliaDi(profilo.base);
    if (!scarica) {
      await navigator.clipboard.writeText(comandoDaIncollare(famiglia, testo));
      toast.success(famiglia === "windows" ? "Copiato: incollalo in PowerShell aperto come amministratore" : "Copiato: incollalo nel terminale della macchina");
      return;
    }
    const url = URL.createObjectURL(new Blob([testo], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${forma === "gpo" ? "avvio-gpo-wazuh" : "installa-wazuh"}-${profilo.base}.${famiglia === "windows" ? "ps1" : "sh"}`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) { errore(e); }
}

/** Gruppo di base (solo quelli del sistema della macchina) e, per i server Windows, le caselle dei ruoli. */
export function SceltaGruppo({ famiglia, profilo, cambia, etichetta }: { famiglia: Famiglia | null; profilo: Profilo | null; cambia: (p: Profilo | null) => void; etichetta: string }) {
  const basi = BASI.filter((b) => famiglia === null || b.famiglia === famiglia);
  const ruolo = (r: Ruolo, si: boolean) => profilo && cambia({ ...profilo, ruoli: RUOLI.map((x) => x.id).filter((x) => (x === r ? si : profilo.ruoli.includes(x))) });
  return (
    <div className="flex flex-col gap-1">
      <select aria-label={`Gruppo di Wazuh di ${etichetta}`} value={profilo?.base ?? ""} className="rounded-md border bg-card px-2 py-1 text-[14px]"
        onChange={(ev) => { const b = ev.target.value as Base | ""; cambia(b ? { base: b, ruoli: conRuoli(b) ? (profilo?.ruoli ?? []) : [] } : null); }}>
        {!profilo && <option value="">▲ scegli il gruppo</option>}
        {basi.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
      </select>
      {profilo && conRuoli(profilo.base) && (
        <span className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
          {RUOLI.map((r) => (
            <label key={r.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <input type="checkbox" className={CASELLA} checked={profilo.ruoli.includes(r.id)} onChange={(ev) => ruolo(r.id, ev.target.checked)} />{r.nome}
            </label>
          ))}
        </span>
      )}
    </div>
  );
}

function Riga({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <div className="grid grid-cols-[150px_1fr_auto] items-start gap-3 py-1.5 text-[14px]">
      <b>{titolo}</b>
      <code className="rounded-md border bg-muted px-2 py-1 font-mono text-[13px] break-all">{testo}</code>
      <Button variant="outline" onClick={() => void navigator.clipboard.writeText(testo).then(() => toast.success("Copiato"))}>Copia</Button>
    </div>
  );
}

/** «Comandi per gruppo»: una riga per profilo, coi gruppi già dentro. */
export function ComandiWazuh() {
  const [aperta, setAperta] = useState(false);
  const [ruoli, setRuoli] = useState<Ruolo[]>([]);
  const [intune, setIntune] = useState<Intune | null>(null);
  const profiloDi = (b: Base): Profilo => ({ base: b, ruoli: conRuoli(b) ? ruoli : [] });

  async function apriIntune(b: Base) {
    try { setIntune((await (await chiedi(profiloDi(b), "intune")).json()) as Intune); } catch (e) { errore(e); }
  }

  return (
    <>
      <Button variant="outline" onClick={() => { setIntune(null); setAperta(true); }}>Comandi per gruppo…</Button>
      <Dialog open={aperta} onOpenChange={setAperta}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-[920px]">
          <div className="flex items-baseline gap-3 border-b px-4 py-3 pr-12">
            <DialogTitle className="text-[17px] font-bold">Comandi per gruppo</DialogTitle>
            <DialogDescription className="text-[14px]">l&apos;agente nasce già nel gruppo giusto di Wazuh</DialogDescription>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {intune ? (
              <div>
                <p className="mb-2 text-[14px]">App Win32 di Intune col file <b className="font-mono">{intune.msi}</b> nel pacchetto <span className="font-mono">.intunewin</span>, gruppi <b className="font-mono">{intune.gruppi}</b>.
                  {!intune.versioneDelServer && " La versione del server non è stata letta: è quella fissa di IPAM, deve essere uguale o più vecchia del server."}</p>
                <Riga titolo="Installa" testo={intune.installa} />
                <Riga titolo="Disinstalla" testo={intune.disinstalla} />
                <Riga titolo="Rilevamento: file esiste" testo={intune.fileRilevamento} />
                <Riga titolo="Rilevamento: script" testo={intune.rilevamento} />
                <p className="mt-2 text-[13px] text-muted-foreground">Regola di rilevamento: «Il file o la cartella esiste» sul file qui sopra, oppure lo script PowerShell, che controlla il servizio WazuhSvc. Installazione nel contesto «Sistema».</p>
              </div>
            ) : (
              <>
                <p className="text-[14px] text-muted-foreground">Ogni riga installa l&apos;agente e lo mette nel suo gruppo. I gruppi devono esserci sul server di Wazuh: li crea DA-Wazuh, pagina «Gruppi».</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
                  <b>Ruoli dei server Windows</b>
                  {RUOLI.map((r) => (
                    <label key={r.id} className="inline-flex items-center gap-1.5">
                      <input type="checkbox" className={CASELLA} checked={ruoli.includes(r.id)} onChange={(ev) => setRuoli((v) => RUOLI.map((x) => x.id).filter((x) => (x === r.id ? ev.target.checked : v.includes(x))))} />{r.nome}
                    </label>
                  ))}
                </div>
                {BASI.map((b) => (
                  <div key={b.id} className="grid grid-cols-[180px_1fr_auto] items-center gap-3 border-t py-2 text-[14px]">
                    <b>{b.nome}</b>
                    <span className="font-mono text-[13px] text-muted-foreground">{gruppiDi(profiloDi(b.id))}</span>
                    <span className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" onClick={() => void comandoPer(profiloDi(b.id), false)}>Copia comando</Button>
                      <Button variant="outline" onClick={() => void comandoPer(profiloDi(b.id), true)}>Scarica</Button>
                      {b.famiglia === "windows" && <>
                        <Button variant="outline" onClick={() => void comandoPer(profiloDi(b.id), true, "gpo")}>Script GPO</Button>
                        <Button variant="outline" onClick={() => void apriIntune(b.id)}>Intune</Button>
                      </>}
                    </span>
                  </div>
                ))}
                <p className="border-t pt-2 text-[13px] text-muted-foreground">Script GPO: Configurazione computer › Criteri › Impostazioni di Windows › Script › Avvio, scheda «Script di PowerShell». Gira a ogni avvio ed esce subito se Wazuh c&apos;è già.</p>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 border-t px-4 py-3">
            {intune && <Button variant="outline" onClick={() => setIntune(null)}>Torna ai gruppi</Button>}
            <Button variant="outline" className="ml-auto" onClick={() => setAperta(false)}>Chiudi</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
