"use client";

/**
 * La finestra dell'aggiornamento (Riccardo, 02/12/2026: «le info sulla nuova versione devono essere un modale che compare
 * se presente e mostra chiaramente l'avanzamento e non deve richiedere il passaggio dalle impostazioni aggiornamenti»; e
 * prima, lo stesso giorno: «non ho feedback», perché una build fallita lasciava la versione di prima senza dirlo).
 *
 * Prima c'era una fascia in cima a tutte le pagine (copriva la fila delle schede) e «Installa» portava a Impostazioni ›
 * Aggiornamenti. Ora: quando c'è una versione nuova si apre questa finestra; «Aggiorna ora» parte da qui e la finestra
 * segue le fasi una per una, attraverso il riavvio, fino all'esito scritto a parole. Riaprendo la pagina a metà di un
 * aggiornamento (anche partito dal timer o da un'altra scheda) la finestra si riapre sull'avanzamento.
 *
 * Lo stato lo scrive `scripts/stato-aggiornamento.mjs`; le regole (`valutaAvanzamento`, `decidiSeguito`, le fasi) sono
 * quelle di `lib/aggiornamento-stato.ts`, le stesse della scheda in Impostazioni.
 *
 * Aggiornamento fermo (03/12/2026): se l'ultimo giro automatico è stato rifiutato (versione più vecchia sul canale,
 * firma, build fallita più volte) compare il pulsante «Aggiornamenti fermi» anche senza versione nuova: Metalrota e
 * 79993-ipam-2 avevano rifiutato ogni giro per una settimana e nessuna pagina lo diceva.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowUpCircle, CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchJson } from "@/lib/fetch-json";
import {
  bloccoAggiornamento, decidiSeguito, INTERVALLO_SEGUITO_MS, NOMI_FASI, valutaAvanzamento, type Avanzamento, type RispostaStatoAggiornamento,
} from "@/lib/aggiornamento-stato";

interface UpdateInfo {
  currentVersion: string;
  remoteVersion: string | null;
  updateAvailable: boolean;
  lastCheck: string;
  changelog?: string[];
  error?: string;
  /** false sul Mac del tecnico (lib/aggiornamento-modo.ts): niente «Aggiorna ora», c'è l'istruzione. */
  applicabile?: boolean;
  istruzione?: string | null;
}

const URL_STATO = "/api/system/update?action=aggiornamento";
const CHIAVE_RIMANDATO = "update-dismissed";
/** Dopo un aggiornamento riuscito la pagina si ricarica: il codice nuovo è un'altra app. */
const RICARICA_DOPO_MS = 4_000;
const FASI = Object.keys(NOMI_FASI);
const maiuscola = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Perché il seguito si è fermato senza un esito, a parole. */
const AVVISI_FERMATA: Record<string, string> = {
  sessione: "Sessione scaduta: accedi di nuovo per vedere com'è finito l'aggiornamento.",
  irraggiungibile: "Il servizio non risponde da 5 minuti. Ricarica la pagina fra poco: se non torna, va guardato sul server.",
  tempo: "L'aggiornamento dura da più di 30 minuti: ricarica la pagina per vederne lo stato.",
};

export function UpdateChecker() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [aperta, setAperta] = useState(false);
  /** Ora del server da cui si segue un aggiornamento: quello chiesto qui, o uno trovato già in corso. */
  const [seguitoDa, setSeguitoDa] = useState<string | null>(null);
  const [avanzamento, setAvanzamento] = useState<Avanzamento | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [avvio, setAvvio] = useState<"fermo" | "in_corso">("fermo");
  const [erroreAvvio, setErroreAvvio] = useState<string | null>(null);
  const [blocco, setBlocco] = useState<ReturnType<typeof bloccoAggiornamento>>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const controlla = useCallback(async () => {
    const r = await fetchJson<UpdateInfo>("/api/system/update");
    if (!r.ok) return;
    setInfo(r.data);
    const st = await fetchJson<RispostaStatoAggiornamento>(URL_STATO, { cache: "no-store" });
    if (st.ok) setBlocco(bloccoAggiornamento(st.data.stato));
    // Si apre da sola una volta per sessione del browser: «Più tardi» la tiene chiusa finché non si riapre il browser.
    if (r.data.updateAvailable && !sessionStorage.getItem(CHIAVE_RIMANDATO)) setAperta(true);
  }, []);

  useEffect(() => {
    // Un aggiornamento già in corso (dal timer, da un'altra scheda, o la pagina ricaricata a metà) si segue subito.
    void fetchJson<RispostaStatoAggiornamento>(URL_STATO, { cache: "no-store" }).then((r) => {
      if (!r.ok) return;
      setBlocco(bloccoAggiornamento(r.data.stato));
      const t = r.data.stato.ultimoTentativo;
      const da = r.data.richiestaInAttesa ?? (t?.esito === "in_corso" ? t.iniziatoIl : null);
      if (da) { setSeguitoDa(da); setAperta(true); }
    });
    const primo = setTimeout(() => void controlla(), 5_000);
    const ogniOra = setInterval(() => void controlla(), 3_600_000);
    return () => { clearTimeout(primo); clearInterval(ogniOra); };
  }, [controlla]);

  // Segue l'aggiornamento: rilegge lo stato finché non c'è un esito, anche mentre il servizio si riavvia.
  useEffect(() => {
    if (!seguitoDa) return;
    let attivo = true;
    let erroriDiFila = 0;
    const inizio = Date.now();
    setAvanzamento({ tipo: "in_attesa" });
    setAvviso(null);
    const giro = async () => {
      const r = await fetchJson<RispostaStatoAggiornamento>(URL_STATO, { cache: "no-store" });
      if (!attivo) return;
      const a = r.ok ? valutaAvanzamento(r.data.stato, seguitoDa) : null;
      if (a) setAvanzamento(a);
      const d = decidiSeguito({ status: r.ok ? 200 : r.status, avanzamento: a, erroriDiFila, trascorsiMs: Date.now() - inizio });
      if (d.azione === "continua") {
        erroriDiFila = d.erroriDiFila;
        setAvviso(erroriDiFila > 0 ? "Il servizio non risponde: è normale mentre si riavvia. Aspetta, la finestra continua da sola." : null);
        timerRef.current = setTimeout(() => void giro(), INTERVALLO_SEGUITO_MS);
        return;
      }
      if (d.motivo === "riuscito") {
        timerRef.current = setTimeout(() => window.location.reload(), RICARICA_DOPO_MS);
        return;
      }
      setAvviso(AVVISI_FERMATA[d.motivo] ?? null);
    };
    timerRef.current = setTimeout(() => void giro(), INTERVALLO_SEGUITO_MS);
    return () => {
      attivo = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [seguitoDa]);

  async function aggiornaOra() {
    setAvvio("in_corso");
    setErroreAvvio(null);
    try {
      const res = await fetch("/api/system/update?action=apply", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string; detail?: string; richiestoIl?: string };
      if (!res.ok || data.status !== "started" || !data.richiestoIl) {
        setErroreAvvio([data.error ?? "L'aggiornamento non è partito.", data.detail].filter(Boolean).join(" "));
        return;
      }
      setSeguitoDa(data.richiestoIl);
    } catch {
      setErroreAvvio("Il server non ha risposto: l'aggiornamento non è partito.");
    } finally {
      setAvvio("fermo");
    }
  }

  function piuTardi() {
    sessionStorage.setItem(CHIAVE_RIMANDATO, "true");
    setAperta(false);
  }

  const inCorso = seguitoDa !== null && (avanzamento === null || avanzamento.tipo === "in_attesa" || avanzamento.tipo === "in_corso");
  const disponibile = !!info?.updateAvailable;
  if (!disponibile && !seguitoDa && !blocco) return null;

  const faseAdesso = avanzamento?.tipo === "in_corso" ? FASI.indexOf(avanzamento.fase ?? "") : -1;
  const riuscito = avanzamento?.tipo === "riuscito";
  const fallito = avanzamento?.tipo === "fallito" ? avanzamento : null;
  const nessunaNovita = avanzamento?.tipo === "nessuna_novita";

  return (
    <>
      {!aperta && (
        <Button
          type="button"
          size="sm"
          className={`fixed right-4 bottom-4 z-50 gap-2 shadow-lg ${!disponibile && !seguitoDa ? "border-2 border-[#8A6D00] bg-[#FFD400] text-[#0D2537] hover:bg-[#F0C800]" : ""}`}
          onClick={() => setAperta(true)}
        >
          {inCorso ? <Loader2 className="h-4 w-4 animate-spin" /> : !disponibile && !seguitoDa ? <AlertTriangle className="h-4 w-4" /> : <ArrowUpCircle className="h-4 w-4" />}
          {inCorso ? "Aggiornamento in corso" : fallito ? "Aggiornamento non riuscito" : disponibile ? "Versione nuova disponibile" : "Aggiornamenti fermi"}
        </Button>
      )}

      <Dialog open={aperta} onOpenChange={(a) => { if (!a && !seguitoDa) piuTardi(); else setAperta(a); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowUpCircle className="h-5 w-5" />
              {riuscito ? "Aggiornamento riuscito" : fallito ? "Aggiornamento non riuscito" : inCorso ? "Aggiornamento in corso" : disponibile ? "È disponibile una versione nuova" : "L'aggiornamento automatico è fermo"}
            </DialogTitle>
            <DialogDescription>
              {!disponibile && !seguitoDa ? <>Gira la versione <b>{info?.currentVersion ?? "attuale"}</b> e non si aggiorna da sola.</> : info?.remoteVersion ? <>Versione nuova <b>{info.remoteVersion}</b>, ora gira la <b>{info.currentVersion}</b>.</> : "DA-IPAM si sta aggiornando."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-sm">
            {/* Il giro automatico rifiuta: si dice perché e da quando, anche se c'è una versione nuova. */}
            {blocco && !seguitoDa && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-[#8A6D00] bg-[#FFD400]/30 p-3 font-medium">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  {blocco.messaggio}
                  <span className="block text-[13px] font-normal text-muted-foreground">
                    Ultimo giro rifiutato: {new Date(blocco.il).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}.
                  </span>
                </span>
              </p>
            )}
            {blocco && !seguitoDa && !disponibile && (
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setAperta(false)}>Chiudi</Button>
              </div>
            )}

            {/* Prima di partire: cosa cambia, e i due pulsanti. */}
            {!seguitoDa && disponibile && (
              <>
                {info?.changelog && info.changelog.length > 0 && (
                  <div>
                    <p className="mb-1 font-semibold">Cosa cambia</p>
                    <ul className="max-h-40 space-y-1 overflow-y-auto text-muted-foreground">
                      {info.changelog.map((riga, i) => <li key={i} className="flex gap-2"><span aria-hidden>›</span><span>{riga}</span></li>)}
                    </ul>
                  </div>
                )}
                {info?.applicabile === false ? (
                  info.istruzione && <p className="rounded-lg border p-3">{info.istruzione}</p>
                ) : (
                  <p className="text-muted-foreground">
                    L&apos;aggiornamento dura qualche minuto. Il programma si riavvia una volta, per meno di un minuto; se la versione nuova non parte, torna da solo a quella di prima.
                  </p>
                )}
                {erroreAvvio && (
                  <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 font-medium text-destructive">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" />{erroreAvvio}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={piuTardi}>Più tardi</Button>
                  {info?.applicabile !== false && (
                    <Button onClick={() => void aggiornaOra()} disabled={avvio === "in_corso"}>
                      {avvio === "in_corso" && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                      Aggiorna ora
                    </Button>
                  )}
                </div>
              </>
            )}

            {/* Durante: le fasi una sotto l'altra, col segno di dove si è. */}
            {seguitoDa && !riuscito && !fallito && !nessunaNovita && (
              <>
                <ol className="space-y-1.5" aria-label="Fasi dell'aggiornamento">
                  {FASI.map((f, i) => {
                    const fatta = faseAdesso > i;
                    const adesso = faseAdesso === i;
                    return (
                      <li key={f} className={`flex items-center gap-2 ${adesso ? "font-semibold" : fatta ? "" : "text-muted-foreground"}`} aria-current={adesso ? "step" : undefined}>
                        {fatta ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1F7A4D]" /> : adesso ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Circle className="h-4 w-4 shrink-0" />}
                        <span>{i + 1}. {maiuscola(NOMI_FASI[f])}</span>
                        {adesso && <span className="font-normal text-muted-foreground">in corso…</span>}
                      </li>
                    );
                  })}
                </ol>
                {faseAdesso < 0 && <p className="text-muted-foreground">In attesa che il servizio d&apos;aggiornamento parta…</p>}
                {avviso && <p role="status" className="rounded-lg border border-[#C9A800] bg-[#FFD400]/25 p-3 font-medium">▲ {avviso}</p>}
                <p className="text-[13px] text-muted-foreground">Puoi chiudere la finestra e continuare a lavorare: l&apos;aggiornamento va avanti, e il pulsante in basso a destra la riapre.</p>
              </>
            )}

            {riuscito && (
              <p role="status" className="flex items-start gap-2 rounded-lg border border-[#1F7A4D] bg-[#1F7A4D]/10 p-3 font-medium">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1F7A4D]" />
                <span>La versione nuova è partita{avanzamento.nota ? ` (${avanzamento.nota})` : ""}. La pagina si ricarica da sola fra qualche secondo.</span>
              </p>
            )}

            {nessunaNovita && (
              <>
                <p role="status" className="rounded-lg border p-3">Nessuna novità da installare: il programma è già aggiornato.</p>
                <div className="flex justify-end"><Button variant="outline" onClick={() => { setSeguitoDa(null); setAvanzamento(null); setAperta(false); }}>Chiudi</Button></div>
              </>
            )}

            {fallito && (
              <>
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 font-medium text-destructive">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>
                    {fallito.nonAvviata ? `L'aggiornamento non è partito: ${fallito.messaggio}.` : `${maiuscola(fallito.messaggio)}.`}
                    {!fallito.nonAvviata && <> <b>Sta ancora girando la versione di prima{info?.currentVersion ? `, la ${info.currentVersion}` : ""}.</b></>}
                  </span>
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => { setSeguitoDa(null); setAvanzamento(null); piuTardi(); }}>Chiudi</Button>
                  <Button onClick={() => { setSeguitoDa(null); setAvanzamento(null); void aggiornaOra(); }}>Riprova</Button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
