"use client";

/**
 * Le soglie di «Chi ha provato a entrare», regolabili dalla pagina (Riccardo, 09/12/2026; tavola
 * `docs/proposte/2026-12-09-tavola-honeypot-soglie-blocco.html`, oggetto 2): avviso e blocco automatico per strada,
 * la finestra, l'accensione degli avvisi e del blocco. Niente cambia finché non si preme «Salva».
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "@/components/link";
import { Pannello } from "@/components/shared/console";
import { COLLEGAMENTO_TESTATA } from "@/components/shared/riquadro-testata";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { COSA_SI_CONTA, DURATE_BLOCCO_AUTO, STRADE_SOGLIA, type Soglie, type StradaSoglia } from "@/lib/protezione/soglie";

const CAMPO = "h-8 w-20 text-right font-mono";

export function SogliePannello({ iniziali, canali, bloccoDisponibile }: { iniziali: Soglie; canali: string; bloccoDisponibile: boolean }) {
  const router = useRouter();
  const [s, setS] = useState<Soglie>(iniziali);
  const [inCorso, setInCorso] = useState(false);
  const cambiata = JSON.stringify(s) !== JSON.stringify(iniziali);
  const numero = (v: string): number => Math.max(1, Math.min(100000, Math.floor(Number(v) || 1)));
  const strada = (tabella: "avviso" | "blocco", k: StradaSoglia, v: string) => setS({ ...s, [tabella]: { ...s[tabella], [k]: numero(v) } });

  const salva = async () => {
    setInCorso(true);
    try {
      const r = await fetch("/api/protezione/soglie", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) toast.success(String(d.messaggio ?? "Soglie salvate"));
      else toast.error(String(d.error ?? "Non salvate"));
      router.refresh();
    } catch {
      toast.error("L'appliance non risponde da qui.");
    } finally {
      setInCorso(false);
    }
  };

  return (
    <Pannello
      titolo="Soglie, avvisi e blocco automatico"
      sottotitolo={`Quanti tentativi dallo stesso indirizzo, sulla stessa strada, in ${s.finestraMin} minuti. Valgono dal giro dopo (2 minuti).`}
      azioni={<>{cambiata && <span className="text-[13px] font-semibold">▲ da salvare</span>}<Button size="sm" disabled={inCorso || !cambiata} onClick={() => void salva()}>Salva</Button></>}
      corpoClassName="p-0"
      piede={<>Il blocco chiude a quell&apos;indirizzo <strong>tutta questa macchina</strong> (pagina, SSH, esche), non solo le esche. Non si bloccano mai da soli: questa macchina e i suoi container, NetBird/DA-Link, il gateway, i «sempre ammessi» del filtro, i fidati e gli indirizzi da cui qualcuno è entrato in DA-IPAM negli ultimi 30 giorni.</>}
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Strada</TableHead>
            <TableHead>Si conta</TableHead>
            <TableHead>Avviso da</TableHead>
            <TableHead>Blocco automatico da</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {STRADE_SOGLIA.map((k) => (
            <TableRow key={k}>
              <TableCell className="font-semibold">{COSA_SI_CONTA[k].nome}</TableCell>
              <TableCell className="text-[13px] text-muted-foreground">{COSA_SI_CONTA[k].conta}</TableCell>
              <TableCell><Input aria-label={`Avviso da, ${COSA_SI_CONTA[k].nome}`} type="number" min={1} className={CAMPO} value={s.avviso[k]} onChange={(e) => strada("avviso", k, e.target.value)} /></TableCell>
              <TableCell><Input aria-label={`Blocco automatico da, ${COSA_SI_CONTA[k].nome}`} type="number" min={1} className={CAMPO} disabled={!s.bloccoAuto} value={s.blocco[k]} onChange={(e) => strada("blocco", k, e.target.value)} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-3.5 py-2.5 text-sm">
        <label className="flex items-center gap-2">Finestra <Input aria-label="Finestra in minuti" type="number" min={1} max={1440} className={CAMPO} value={s.finestraMin} onChange={(e) => setS({ ...s, finestraMin: Math.min(1440, numero(e.target.value)) })} /> minuti</label>
        <label className="flex items-center gap-2 font-semibold"><Switch checked={s.avvisi} onCheckedChange={(v) => setS({ ...s, avvisi: v })} /> Avvisi: {s.avvisi ? "accesi" : "spenti"}</label>
        <span className="text-[13px] text-muted-foreground">
          {canali ? `via ${canali}` : "▲ nessun canale acceso: non partono"} · <Link href="/settings?tab=notifiche" className={COLLEGAMENTO_TESTATA}>canali in Impostazioni › Notifiche</Link>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-3.5 py-2.5 text-sm">
        <label className="flex items-center gap-2 font-semibold"><Switch checked={s.bloccoAuto} disabled={!bloccoDisponibile} onCheckedChange={(v) => setS({ ...s, bloccoAuto: v })} /> Blocco automatico: {s.bloccoAuto ? "acceso" : "spento"}</label>
        <label className="flex items-center gap-2">dura
          <select aria-label="Durata del blocco automatico" className="h-8 rounded-md border bg-background px-2 text-sm" disabled={!s.bloccoAuto} value={s.bloccoDurata} onChange={(e) => setS({ ...s, bloccoDurata: Number(e.target.value) })}>
            {Object.entries(DURATE_BLOCCO_AUTO).map(([nome, secondi]) => <option key={nome} value={secondi}>{nome}</option>)}
          </select>
        </label>
        {!bloccoDisponibile && <span className="text-[13px] text-muted-foreground">Su questa macchina il blocco non si può applicare.</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-3.5 py-2.5 text-sm">
        <label className="flex items-center gap-2 font-semibold"><Switch checked={s.password} onCheckedChange={(v) => setS({ ...s, password: v })} /> Conserva le password provate sulle esche: {s.password ? "acceso" : "spento"}</label>
        <label className="flex items-center gap-2">per <Input aria-label="Giorni di conservazione delle password" type="number" min={1} max={365} className={CAMPO} disabled={!s.password} value={s.passwordGiorni} onChange={(e) => setS({ ...s, passwordGiorni: Math.min(365, numero(e.target.value)) })} /> giorni</label>
        <span className="text-[13px] text-muted-foreground">Cifrate, solo amministratori. Dalle esche di OpenCanary e dagli honeypot distribuiti.</span>
      </div>
    </Pannello>
  );
}
