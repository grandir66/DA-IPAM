"use client";

/**
 * «Aggiungi una sonda» (Riccardo, 10/12/2026, tavola approvata lo stesso giorno): IPAM genera un comando solo, da
 * incollare sul nodo Proxmox o su una Debian pronta; la sonda si installa e si registra da sola. Qui: il modulo, il
 * comando (si vede solo quando si genera), l'avanzamento a cinque passi e le righe «in installazione» dell'elenco.
 * Lo stato è sempre scritto a parole e con un segno, mai col solo colore (Riccardo è daltonico).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { STILE_STATO, type ToniStato } from "@/components/shared/stile-stato-modulo";
import { fetchJson } from "@/lib/fetch-json";
import type { Invito, SituazioneInvito } from "@/lib/traffico/inviti";

type InvitoVisto = Invito & { situazione: SituazioneInvito };
interface Risposta { inviti: InvitoVisto[]; passi: string[]; minuti: number; tls: boolean }
const JSON_TESTA = { "Content-Type": "application/json" };
const VUOTO = { tipo: "proxmox" as "proxmox" | "debian", nome: "", indirizzo: "", gateway: "", vlan_fuori: "", esportatori: "", esche: false };
const SEGNO = "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] font-semibold whitespace-nowrap";

/** La situazione di un invito, in parole. */
const SITUAZIONE: Record<SituazioneInvito, { testo: string; tono: ToniStato }> = {
  in_attesa: { testo: "in attesa del comando", tono: "da_verificare" },
  in_corso: { testo: "in installazione", tono: "attenzione" },
  ferma: { testo: "ferma su un errore", tono: "guasto" },
  finita: { testo: "finita", tono: "ok" },
  non_finita: { testo: "non finita", tono: "guasto" },
  scaduta: { testo: "codice scaduto", tono: "grigio" },
  annullata: { testo: "annullata", tono: "grigio" },
};
/** Un invito di cui la pagina deve ancora dire qualcosa: aperto, o finito male da meno di un giorno. */
const daMostrare = (i: InvitoVisto) =>
  i.situazione === "in_attesa" || i.situazione === "in_corso" || i.situazione === "ferma"
  || (i.situazione === "non_finita" && Date.now() - new Date(i.scade).getTime() < 86_400_000);
const aperto = (i: InvitoVisto) => i.stato === "aperto";
const ora = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

function Stato({ tono, children }: { tono: ToniStato; children: React.ReactNode }) {
  return <span className={`${SEGNO} ${STILE_STATO[tono].classi}`}>{STILE_STATO[tono].segno} {children}</span>;
}

export interface StatoInviti {
  inviti: InvitoVisto[];
  passi: string[];
  tls: boolean;
  /** Il comando dell'invito appena creato: esiste solo finché la pagina resta aperta. */
  comando: { id: number; testo: string } | null;
  crea: (dati: typeof VUOTO) => Promise<boolean>;
  annulla: (i: InvitoVisto) => Promise<void>;
}

/** Gli inviti e le loro azioni. Finché un invito è aperto si rilegge ogni 5 secondi; a sonda registrata chiama `onRegistrata`. */
export function useInviti(onRegistrata: () => void): StatoInviti {
  const [dati, setDati] = useState<Risposta>({ inviti: [], passi: [], minuti: 60, tls: true });
  const [comando, setComando] = useState<{ id: number; testo: string } | null>(null);
  const giaUsati = useRef<Set<number> | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const dopoRegistrata = useRef(onRegistrata);
  useEffect(() => { dopoRegistrata.current = onRegistrata; }, [onRegistrata]);

  const carica = useCallback(async () => {
    const r = await fetchJson<Risposta>("/api/traffico/sonde/inviti", { cache: "no-store" });
    if (!r.ok) return;
    const usati = new Set(r.data.inviti.filter((i) => i.stato === "usato").map((i) => i.id));
    const nuove = giaUsati.current === null ? [] : [...usati].filter((id) => !giaUsati.current!.has(id));
    giaUsati.current = usati;
    setDati(r.data);
    if (nuove.length > 0) {
      const nome = r.data.inviti.find((i) => i.id === nuove[0])?.nome ?? "";
      toast.success(`La sonda «${nome}» si è registrata: la prima lettura parte entro 5 minuti`);
      dopoRegistrata.current();
    }
  }, []);

  useEffect(() => { void carica(); }, [carica]);
  const daSeguire = dati.inviti.some((i) => aperto(i) || (i.stato === "usato" && i.situazione === "in_corso"));
  useEffect(() => {
    if (!daSeguire) return;
    timer.current = setInterval(() => void carica(), 5000);
    return () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  }, [daSeguire, carica]);

  const crea = async (d: typeof VUOTO) => {
    const numeri = d.vlan_fuori.split(/[\s,]+/).filter(Boolean).map(Number);
    const r = await fetchJson<{ invito: InvitoVisto; comando: string }>("/api/traffico/sonde/inviti", {
      method: "POST", headers: JSON_TESTA,
      body: JSON.stringify({
        tipo: d.tipo, nome: d.nome.trim(), indirizzo: d.indirizzo.trim(), gateway: d.gateway.trim(),
        vlan_fuori: d.tipo === "proxmox" ? numeri : [], esportatori: d.esportatori.split(/[\s,]+/).filter(Boolean), esche: d.esche,
      }),
    });
    if (!r.ok) { toast.error(r.message); return false; }
    setComando({ id: r.data.invito.id, testo: r.data.comando });
    await carica();
    return true;
  };
  const annulla = async (i: InvitoVisto) => {
    const r = await fetchJson<{ ok: boolean }>(`/api/traffico/sonde/inviti/${i.id}`, { method: "DELETE" });
    if (!r.ok) { toast.error(r.message); return; }
    toast.success("Codice annullato: non vale più");
    setComando((c) => (c?.id === i.id ? null : c));
    await carica();
  };
  return { inviti: dati.inviti, passi: dati.passi, tls: dati.tls, comando, crea, annulla };
}

/** I cinque passi di un invito: fatto, in corso, fermo (con l'errore), da fare. */
function Avanzamento({ invito, passi }: { invito: InvitoVisto; passi: string[] }) {
  return (
    <ol className="space-y-1.5">
      {passi.map((nome, k) => {
        const n = k + 1;
        const fermo = invito.errore_passo === n;
        const fatto = n <= invito.passo;
        const inCorso = !fatto && !fermo && invito.errore === null && n === invito.passo + 1 && invito.situazione !== "non_finita" && (invito.passo > 0 || aperto(invito));
        const testo = n === 2 && invito.tipo === "debian" ? "Scheda in copia scelta" : nome;
        return (
          <li key={nome} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-5 text-right font-mono text-[13px] text-muted-foreground">{n}.</span>
            {fatto ? <Stato tono="ok">fatto</Stato>
              : fermo ? <Stato tono="guasto">fermo qui</Stato>
              : inCorso ? <Stato tono="attenzione">{invito.passo === 0 ? "aspetta il comando" : "in corso"}</Stato>
              : <Stato tono="grigio">da fare</Stato>}
            <span className={fatto || fermo || inCorso ? "font-semibold" : "text-muted-foreground"}>{testo}</span>
            {fermo && <span className="basis-full pl-7 text-[13px]">Errore: {invito.errore}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Modulo, comando e avanzamento: sta in cima al pannello «Sonde», sopra l'elenco. */
export function AggiungiSonda({ stato, mostraModulo, onChiudi }: { stato: StatoInviti; mostraModulo: boolean; onChiudi: () => void }) {
  const [nuovo, setNuovo] = useState(VUOTO);
  const [inInvio, setInInvio] = useState(false);
  const seguiti = stato.inviti.filter(daMostrare);

  const campo = (k: keyof Omit<typeof VUOTO, "tipo" | "esche">, etichetta: string, segnaposto: string, mono = true) => (
    <label className="grid gap-1 text-[13px] font-semibold">
      {etichetta}
      <Input autoComplete="off" placeholder={segnaposto} className={mono ? "font-mono font-normal" : "font-normal"}
        value={nuovo[k]} onChange={(e) => setNuovo((v) => ({ ...v, [k]: e.target.value }))} />
    </label>
  );
  const genera = async () => {
    setInInvio(true);
    const fatto = await stato.crea(nuovo);
    setInInvio(false);
    if (fatto) { setNuovo(VUOTO); onChiudi(); }
  };
  const copia = async (testo: string) => {
    try {
      await navigator.clipboard.writeText(testo);
      toast.success("Comando copiato");
    } catch {
      toast.error("Copia non riuscita: seleziona il comando e copialo a mano");
    }
  };

  if (!mostraModulo && seguiti.length === 0) return null;
  return (
    <div className="space-y-3 border-b p-3">
      {mostraModulo && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold">Dove si installa</span>
            {(["proxmox", "debian"] as const).map((t) => (
              <Button key={t} size="sm" variant="outline" aria-pressed={nuovo.tipo === t}
                className={nuovo.tipo === t ? "border-primary bg-selezione font-bold" : ""}
                onClick={() => setNuovo((v) => ({ ...v, tipo: t }))}>
                {nuovo.tipo === t ? "● " : "○ "}{t === "proxmox" ? "Nodo Proxmox (crea la VM)" : "Debian già pronta"}
              </Button>
            ))}
            <span className="text-[13px] text-muted-foreground">
              {nuovo.tipo === "proxmox" ? "Il comando si incolla sul nodo, da root: crea la VM e mette la copia del traffico." : "Il comando si incolla sulla Debian, da root: chiede solo la scheda in copia."}
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {campo("nome", "Nome della sonda", "sonda-sede", false)}
            {campo("indirizzo", nuovo.tipo === "proxmox" ? "Indirizzo da darle, con maschera" : "Il suo indirizzo, con maschera", "192.0.2.10/24")}
            {campo("gateway", "Gateway", "192.0.2.1")}
            {nuovo.tipo === "proxmox" && campo("vlan_fuori", "VLAN da non copiare (facoltativo)", "16 20")}
            {campo("esportatori", "Apparati che mandano flussi (facoltativo)", "192.0.2.1, 192.0.2.2")}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="size-4" checked={nuovo.esche} onChange={(e) => setNuovo((v) => ({ ...v, esche: e.target.checked }))} />
            Ospita anche honeypot
            <span className="text-[13px] font-normal text-muted-foreground">
              {nuovo.tipo === "proxmox" ? "La VM ha una scheda di rete in più; gli honeypot si mettono poi da Sicurezza › Honeypot distribuiti." : "Serve una seconda scheda senza indirizzo, attaccata alle reti; gli honeypot si mettono poi da Sicurezza › Honeypot distribuiti."}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={inInvio || !stato.tls || !nuovo.nome.trim() || !nuovo.indirizzo.trim() || !nuovo.gateway.trim()}
              title={stato.tls ? undefined : "IPAM non trova il suo certificato HTTPS: il comando non si può generare"} onClick={() => void genera()}>
              {inInvio ? "Genero…" : "Genera il comando"}
            </Button>
            <Button variant="outline" onClick={onChiudi}>Annulla</Button>
            {!stato.tls && <Stato tono="attenzione">IPAM non trova il suo certificato HTTPS: la sonda si registra a mano, in fondo</Stato>}
          </div>
        </div>
      )}

      {seguiti.map((i) => {
        const s = SITUAZIONE[i.situazione];
        const comando = stato.comando?.id === i.id ? stato.comando.testo : null;
        return (
          <div key={i.id} className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{i.nome}</span>
              <span className="font-mono text-[13px]">{i.indirizzo}</span>
              <span className="text-[13px] text-muted-foreground">{i.tipo === "proxmox" ? "su un nodo Proxmox" : "su una Debian pronta"}</span>
              <Stato tono={s.tono}>{s.testo}</Stato>
              {aperto(i) && <span className="text-[13px] text-muted-foreground">Il codice vale fino alle <span className="font-mono">{ora(i.scade)}</span> e si usa una volta.</span>}
              {i.situazione === "non_finita" && <span className="text-[13px] text-muted-foreground">Il codice è scaduto alle <span className="font-mono">{ora(i.scade)}</span>: per riprovare se ne genera uno nuovo.</span>}
            </div>
            {aperto(i) && (comando ? (
              <div className="flex flex-wrap items-start gap-2">
                <pre className="min-w-0 flex-1 overflow-x-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[13px] whitespace-pre-wrap break-all">{comando}</pre>
                <Button size="sm" onClick={() => void copia(comando)}>Copia il comando</Button>
                <Button size="sm" variant="outline" onClick={() => void stato.annulla(i)}>Annulla il codice</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span>Il comando si vede solo quando si genera, e questa pagina è stata ricaricata. Se non l&apos;hai copiato: annulla il codice e generane uno nuovo.</span>
                <Button size="sm" variant="outline" onClick={() => void stato.annulla(i)}>Annulla il codice</Button>
              </div>
            ))}
            <Avanzamento invito={i} passi={stato.passi} />
          </div>
        );
      })}
    </div>
  );
}

/** Le righe «in installazione» in cima all'elenco delle sonde: quelle che non sono ancora registrate. */
export function RigheInInstallazione({ stato, colonne }: { stato: StatoInviti; colonne: number }) {
  return (
    <>
      {stato.inviti.filter((i) => aperto(i) && daMostrare(i)).map((i) => (
        <TableRow key={`invito-${i.id}`}>
          <TableCell className="font-semibold">{i.nome}</TableCell>
          <TableCell>—</TableCell>
          <TableCell className="font-mono">{i.indirizzo.split("/")[0]}:8477</TableCell>
          <TableCell colSpan={colonne - 3} className="whitespace-normal">
            <span className="flex flex-wrap items-center gap-2">
              <Stato tono={SITUAZIONE[i.situazione].tono}>{SITUAZIONE[i.situazione].testo}</Stato>
              <span className="text-[13px] text-muted-foreground">
                {i.passo === 0 ? "nessun passo fatto" : `passo ${i.passo} di ${stato.passi.length}: ${stato.passi[i.passo - 1] ?? ""}`}
                {i.errore ? ` · errore: ${i.errore}` : ""}
              </span>
            </span>
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}
