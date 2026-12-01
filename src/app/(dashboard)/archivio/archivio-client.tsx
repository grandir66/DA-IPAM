"use client";

/**
 * «Archivio»: le credenziali degli utenti, in un archivio KDBX che si apre con la password principale personale e
 * il codice a sei cifre (ADR 0043; tavola del 26/11/2026). Ad archivio chiuso la pagina non riceve nemmeno i titoli.
 * Un segreto si chiede uno per volta, torna nascosto dopo 30 secondi, e ogni lettura finisce nel registro.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { BarraStato, Pannello, Vuoto } from "@/components/shared/console";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Segno } from "@/components/protezione/pezzi";
import { TIPI, descrizione, linkDellaVoce, type TipoVoce } from "@/lib/archivio-utenti/tipi";

interface Stato { esiste: boolean; autorizzato: boolean; aperto: boolean; scade: number | null; provvisoria: boolean; sbagliati: number }
interface Voce { percorso: string; cassetta: string; gruppo: string; titolo: string; utente: string; url: string; tipo: TipoVoce; host: string; porta: string; versione: number; segni: string[] }
interface Dettaglio extends Voce { note: string; segreti: string[]; versioniPrima: number; provenienza: string | null; campi: Record<string, string> }
/** Il modulo di una voce: i campi in vista del tipo in `vista`, i segreti del tipo in `sec`. */
type Livello = "lettura" | "scrittura";
interface CassettaV { id: string; nome: string; genere: "comune" | "personale" | "condivisa"; livello: Livello; responsabile: boolean; membri: Array<{ utenteId: number; utente: string; livello: Livello; responsabile: boolean }> }
const NOME_GENERE: Record<CassettaV["genere"], string> = { personale: "solo tua", comune: "di tutti", condivisa: "condivisa" };
interface Modulo { percorso?: string; cassetta?: string; tipo: TipoVoce; gruppo: string; titolo: string; utente: string; url: string; note: string; vista: Record<string, string>; sec: Record<string, string>; campi: Array<{ nome: string; valore: string }>; togli: string[]; versioneAttesa?: number }
interface VersionePrima { indietro: number; titolo: string; utente: string; url: string; note: string; segreti: string[] }
interface RigaRegistro { il: string; azione: string; utente: string; da: string | null; su?: string; dettaglio?: string }
interface UnaVolta { nome: string; valore: string; avviso: string }
const CESTINO = "cestino";
const NOME_SEGNO: Record<string, string> = { debole: "password corta", doppia: "uguale a un'altra" };
const NOME_AZIONE: Record<string, string> = {
  creato: "archivio creato", aperto: "aperto", chiuso: "chiuso", tentativo_fallito: "tentativo fallito", bloccato: "bloccato", accesso_dato: "accesso dato", accesso_tolto: "accesso tolto",
  password_cambiata: "password cambiata", codice_amministratore_rifiutato: "codice dell'amministratore rifiutato", codice_amministratore_sostituito: "codice dell'amministratore sostituito",
  voce_letta: "segreto letto", voce_creata: "voce creata", voce_cambiata: "voce cambiata", voce_cancellata: "voce cancellata per sempre", voce_spostata: "voce spostata", voce_ripristinata: "versione ripristinata",
  voci_importate: "voci importate", copia_fatta: "copia cifrata fatta", copia_scaricata: "copia scaricata", chiave_recupero_sostituita: "chiave di recupero sostituita",
};
/** Una password casuale di 20 caratteri, generata nel browser: non passa dal server finché non si salva. */
function generaPassword(): string {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#%+-=?@";
  const byte = new Uint8Array(20);
  crypto.getRandomValues(byte);
  return Array.from(byte, (b) => alfabeto[b % alfabeto.length]).join("");
}
interface Quadro {
  stato: Stato; secondoFattore: boolean; senzaSecondoFattore?: boolean; secondoFattoreForzato?: boolean; puoCreare: boolean; io: number;
  voci?: Voce[]; cassette?: CassettaV[]; accessi?: Array<{ utenteId: number; utente: string; dal: string; provvisoria: boolean; chiave?: boolean; dueFattori?: boolean }>;
  copie?: { chiave: boolean; quante: number; ultima: string | null };
}
const SECONDI_VISTA = 30;
/**
 * Il browser non deve riempire le caselle dell'archivio. Chrome ignora `autocomplete="off"` sui campi password e ci
 * mette la password salvata per DA-IPAM: il 30/11 Riccardo ha dato a sé l'accesso e poi la password provvisoria
 * «era sbagliata». `new-password` lo ferma; gli attributi `data-*` fermano 1Password, LastPass e Bitwarden.
 */
/**
 * Il link per aprire il servizio di una voce (Riccardo, 30/11: «avere il link per aprire i servizi»): Web e API nel
 * browser, SSH con `ssh://` (sul Mac apre il Terminale). Solo http, https e ssh: un «javascript:» scritto in una voce
 * non diventa mai un link. Scheda nuova, senza dire al servizio da quale pagina si arriva.
 */
function LinkServizio({ voce, testo }: { voce: Pick<Voce, "tipo" | "url" | "host" | "porta" | "utente">; testo?: string }) {
  const href = linkDellaVoce(voce);
  const mostrato = testo ?? (voce.tipo === "ssh" ? voce.host : voce.url);
  if (!href) return <>{mostrato || "—"}</>;
  return <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={(e) => e.stopPropagation()} className="font-semibold text-[#0D2537] underline underline-offset-2 hover:text-[#00A7E7]">{mostrato || href} ↗</a>;
}
/** Legge un codice QR da un'immagine con il lettore del browser (Chrome, Edge); `null` se il browser non lo ha o il QR non c'è. */
async function leggiQr(file: File): Promise<string | null> {
  type Lettore = { detect: (img: ImageBitmap) => Promise<Array<{ rawValue: string }>> };
  const Costruttore = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Lettore }).BarcodeDetector;
  if (!Costruttore) return null;
  const img = await createImageBitmap(file);
  try {
    const trovati = await new Costruttore({ formats: ["qr_code"] }).detect(img);
    return trovati.find((x) => /^otpauth:/i.test(x.rawValue))?.rawValue ?? trovati[0]?.rawValue ?? null;
  } finally {
    img.close();
  }
}
/** Il campo standard di KeePass dietro un campo del tipo: `url` e `username` stanno fuori da `vista`. */
const STANDARD_MODULO: Record<string, "url" | "utente"> = { url: "url", username: "utente" };
const vuotoModulo = (gruppo: string, cassetta?: string): Modulo => ({ cassetta, tipo: "web", gruppo, titolo: "", utente: "", url: "", note: "", vista: {}, sec: {}, campi: [], togli: [] });
const SENZA_RIEMPIMENTO = { autoComplete: "new-password", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", spellCheck: false, autoCapitalize: "off", autoCorrect: "off" } as const;
/**
 * Codici e password dell'archivio come testo mascherato invece di `type="password"`: i gestori di password del browser
 * riconoscono le caselle «password» e ci mettono quella salvata per DA-IPAM anche con `new-password` (01/12/2026,
 * schermata di Riccardo: un pallino già scritto in «Codice dell'amministratore» e «Password di quel file»).
 */
const mascherato = (visibile: boolean) => ({ type: "text" as const, style: { WebkitTextSecurity: visibile ? "none" : "disc" } as CSSProperties });
type Tab = "credenziali" | "cassette" | "accessi" | "copie" | "registro";
const TAB: ReadonlyArray<{ id: Tab; nome: string }> = [
  { id: "credenziali", nome: "Credenziali" },
  { id: "cassette", nome: "Cassette e membri" },
  { id: "accessi", nome: "Accessi e codice" },
  { id: "copie", nome: "Copie e importazione" },
  { id: "registro", nome: "Registro" },
];
/** Il codice dell'amministratore resta nella pagina per 5 minuti dall'ultima volta che lo si scrive, poi si cancella. */
const CODICE_VALE_MS = 5 * 60_000;
const AVVISO = "rounded-lg border-2 border-[#C9A800] bg-[#FFD400] px-3 py-2 font-semibold text-[#0D2537]";

async function chiedi(corpo: object): Promise<{ ok: boolean; stato: number; dati: Record<string, unknown> }> {
  try {
    const r = await fetch("/api/archivio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { ok: r.ok, stato: r.status, dati: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, stato: 0, dati: { error: "L'appliance non risponde da qui." } };
  }
}
const mmss = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export function ArchivioClient({ utenti }: { utenti: Array<{ id: number; nome: string }> }) {
  const [quadro, setQuadro] = useState<Quadro | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [restano, setRestano] = useState<number | null>(null);
  const [unaVolta, setUnaVolta] = useState<UnaVolta[] | null>(null);
  const [storico, setStorico] = useState<VersionePrima[] | null>(null);
  const [registro, setRegistro] = useState<RigaRegistro[] | null>(null);
  const [sposta, setSposta] = useState<string | null>(null);
  const [copia, setCopia] = useState({ frase: "", codice: "", password: "" });
  const fileImporta = useRef<HTMLInputElement | null>(null);
  const [gruppo, setGruppo] = useState<string | null>(null);
  // Cassette (30/11/2026): quella scelta a sinistra; i membri, la cassetta nuova, «Condividi».
  const [cassetta, setCassetta] = useState<string | null>(null);
  const [membro, setMembro] = useState({ a: "", livello: "lettura" as Livello, responsabile: false });
  const [tab, setTab] = useState<Tab>("credenziali");
  const [cassettaGestita, setCassettaGestita] = useState<string | null>(null);
  const [filtroRegistro, setFiltroRegistro] = useState("");
  const [nuovaCassetta, setNuovaCassetta] = useState<string | null>(null);
  const [condividi, setCondividi] = useState<string | null>(null);
  const [cerca, setCerca] = useState("");
  const [dettaglio, setDettaglio] = useState<Dettaglio | null>(null);
  const [vista, setVista] = useState<{ campo: string; valore: string } | null>(null);
  const [modulo, setModulo] = useState<Modulo | null>(null);
  // Il codice 2FA del momento: si mostra finché non scade, con i secondi che restano.
  const [otp, setOtp] = useState<{ percorso: string; codice: string; scade: number } | null>(null);
  const [adesso, setAdesso] = useState(() => Date.now());
  const tickOtp = useRef<ReturnType<typeof setInterval> | null>(null);
  const [f, setF] = useState({ password: "", codice: "", nuova: "", codiceAmm: "", utenteId: "", provvisoria: "" });
  // «Mostra quello che scrivo»: le password dell'archivio si possono vedere mentre si scrivono (30/11, Riccardo non entrava
  // con la password provvisoria appena data, e non c'era modo di vedere cosa stava mandando).
  const [vedi, setVedi] = useState(false);
  const orologio = useRef<ReturnType<typeof setInterval> | null>(null);
  const nascondi = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carica = useCallback(async () => {
    try {
      const r = await fetch("/api/archivio", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Stato non letto");
      setQuadro(d);
      setErrore(null);
      setRestano(d.stato.scade ? Math.max(0, Math.round((d.stato.scade - Date.now()) / 1000)) : null);
      if (!d.stato.aperto) { setDettaglio(null); setVista(null); setModulo(null); setStorico(null); setRegistro(null); setSposta(null); }
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Stato non letto");
    }
  }, []);

  useEffect(() => {
    void carica();
  }, [carica]);

  // Conto alla rovescia della richiusura; a zero si rilegge lo stato (il server ha già chiuso).
  useEffect(() => {
    if (orologio.current) clearInterval(orologio.current);
    if (!quadro?.stato.aperto) return;
    orologio.current = setInterval(() => {
      setRestano((r) => {
        if (r === null) return r;
        if (r <= 1) { void carica(); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => { if (orologio.current) clearInterval(orologio.current); };
  }, [quadro?.stato.aperto, carica]);
  useEffect(() => () => { if (nascondi.current) clearTimeout(nascondi.current); }, []);
  // Il codice dell'amministratore scritto nella pagina si cancella da solo dopo 5 minuti.
  useEffect(() => {
    if (!f.codiceAmm) return;
    const t = setTimeout(() => setF((x) => ({ ...x, codiceAmm: "" })), CODICE_VALE_MS);
    return () => clearTimeout(t);
  }, [f.codiceAmm]);
  useEffect(() => {
    if (!otp) return;
    tickOtp.current = setInterval(() => {
      const t = Date.now();
      setAdesso(t);
      if (t >= otp.scade) setOtp(null);
    }, 1000);
    return () => { if (tickOtp.current) clearInterval(tickOtp.current); tickOtp.current = null; };
  }, [otp]);

  const fai = useCallback(async (corpo: object, riuscito?: string): Promise<Record<string, unknown> | null> => {
    setInCorso(true);
    const r = await chiedi(corpo);
    setInCorso(false);
    if (!r.ok) {
      toast.error(String(r.dati.error ?? "Non riuscito"));
      if (r.stato === 423) await carica();
      return null;
    }
    if (riuscito) toast.success(riuscito);
    return r.dati;
  }, [carica]);

  if (errore && !quadro) return <Vuoto titolo="Stato dell'archivio non letto" testo={errore} />;
  if (!quadro) return <Vuoto titolo="Lettura in corso…" />;
  const { stato } = quadro;
  // Installazione di prova: il secondo fattore è tolto dal file d'ambiente. L'avviso resta fisso finché è così.
  const senza = quadro?.senzaSecondoFattore === true;
  const avvisoSenza = senza ? <p className={AVVISO}>▲ L&apos;archivio si apre senza il codice a 6 cifre: basta la password principale. {quadro?.secondoFattoreForzato ? "È tolto dal file d'ambiente della macchina (riga DA_ARCHIVIO_SENZA_SECONDO_FATTORE)." : "Si rimette dalla scheda «Accessi e codice», col codice dell'amministratore."}</p> : null;
  const mostra = (
    <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
      <input type="checkbox" checked={vedi} onChange={(e) => setVedi(e.target.checked)} /> Mostra quello che scrivo
    </label>
  );
  const campo = (nome: keyof typeof f, etichetta: string, tipo = "password", segnaposto = "") => (
    <label className="grid grid-cols-[13rem_1fr] items-center gap-2 text-sm">
      <span className="text-muted-foreground">{etichetta}</span>
      <Input {...(tipo === "password" ? mascherato(vedi) : { type: tipo })} value={f[nome]} onChange={(e) => setF({ ...f, [nome]: e.target.value })} placeholder={segnaposto} {...SENZA_RIEMPIMENTO} className="max-w-md font-mono" />
    </label>
  );

  // ── Segreti appena nati (codice dell'amministratore, chiave di recupero): si vedono una volta sola ──
  if (unaVolta) {
    return (
      <Pannello titolo="Da scrivere adesso" sottotitolo="Questi valori si vedono solo adesso. Non stanno sul disco e nessuno potrà rileggerli.">
        <div className="space-y-4">
          {unaVolta.map((u) => (
            <div key={u.nome} className="space-y-2">
              <p className="text-sm font-semibold">{u.nome}</p>
              <p className="rounded-lg border-2 border-foreground bg-card px-4 py-3 text-center font-mono text-lg font-bold break-all select-all">{u.valore}</p>
              <p className={AVVISO}>▲ {u.avviso}</p>
            </div>
          ))}
          <Button onClick={() => { setUnaVolta(null); void carica(); }}>Li ho scritti e messi al sicuro</Button>
        </div>
      </Pannello>
    );
  }
  const AVVISO_CODICE = "Con questo codice, e solo con questo, si dà, si ridà e si toglie l'accesso alle persone. Se si perde, nessuno potrà più dare o ridare un accesso: né il superadmin dell'installazione, né Domarc.";
  const AVVISO_RECUPERO = "Questa chiave apre le copie cifrate dell'archivio, e da sola basta a riaprire tutto. Va tenuta FUORI da questa macchina (stampata, in cassaforte). Se si perde, le copie automatiche non si aprono più.";

  // ── Non esiste ancora ──
  if (!stato.esiste) {
    return (
      <Pannello titolo="Archivio delle credenziali" sottotitolo="Un archivio riservato alle persone, separato dalle credenziali che DA-IPAM usa per lavorare.">
        {quadro.puoCreare ? (
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const d = await fai({ azione: "crea", codice: f.codice }); if (d?.codiceAmministratore) { setF({ ...f, codice: "" }); setUnaVolta([{ nome: "Codice dell'amministratore dell'archivio", valore: String(d.codiceAmministratore), avviso: AVVISO_CODICE }, { nome: "Chiave di recupero delle copie", valore: String(d.chiaveRecupero), avviso: AVVISO_RECUPERO }]); } }}>
            <p className="text-sm">Creandolo nascono il <b>codice dell&apos;amministratore dell&apos;archivio</b> e la <b>chiave di recupero delle copie</b>, mostrati una volta sola. Chi ha il codice comanda sull&apos;archivio; chi lo crea non ha nessun accesso alle voci finché non se lo dà con quel codice.</p>
            {avvisoSenza}
            {!senza && !quadro.secondoFattore && <p className={AVVISO}>▲ Per crearlo serve la verifica in due passaggi attiva sul tuo utente (Impostazioni › Utenti).</p>}
            {!senza && campo("codice", "Il tuo codice a 6 cifre", "text", "123456")}
            <Button type="submit" disabled={inCorso || (!senza && (!quadro.secondoFattore || f.codice.trim().length !== 6))}>Crea l&apos;archivio</Button>
          </form>
        ) : (
          <Vuoto titolo="L'archivio non è ancora stato creato" testo="Lo crea un amministratore dell'installazione." />
        )}
      </Pannello>
    );
  }

  const moduloAccessi = (conCodice: boolean) => (
    <Pannello titolo={conCodice ? "Accessi" : "Persone con l'accesso"} sottotitolo="Dare, ridare e togliere l'accesso si fa solo col codice dell'amministratore dell'archivio. Il ruolo in DA-IPAM non conta." conteggio={quadro.accessi?.length}>
      <div className="space-y-3">
        {quadro.accessi && (
          <ul className="space-y-1 text-sm">
            {quadro.accessi.map((a) => (
              <li key={a.utenteId} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{a.utente}</span>
                {a.provvisoria && <Segno tono="avviso" segno="▲">password provvisoria</Segno>}
                {a.dueFattori === false && <Segno tono="avviso" segno="▲">senza verifica in due passaggi</Segno>}
              </li>
            ))}
            {quadro.accessi.length === 0 && <li className="text-muted-foreground">Nessuno ha ancora l&apos;accesso.</li>}
          </ul>
        )}
        {conCodice && campo("codiceAmm", "Codice dell'amministratore", "password", "XXXX-XXXX-…")}
        <label className="grid grid-cols-[13rem_1fr] items-center gap-2 text-sm">
          <span className="text-muted-foreground">Persona</span>
          <select value={f.utenteId} onChange={(e) => setF({ ...f, utenteId: e.target.value })} className="h-9 max-w-md rounded-md border-2 border-border bg-card px-2">
            <option value="">scegli…</option>
            {utenti.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
        {campo("provvisoria", "Password provvisoria (14+)", "text")}
        {mostra}
        <div className="flex flex-wrap gap-2">
          <Button disabled={inCorso || !f.codiceAmm || !f.utenteId || f.provvisoria.length < 14} onClick={async () => { if (await fai({ azione: "dai_accesso", codiceAmministratore: f.codiceAmm, utenteId: Number(f.utenteId), passwordProvvisoria: f.provvisoria }, "Accesso dato: la password provvisoria va cambiata alla prima apertura.")) { setF({ ...f, provvisoria: "", utenteId: "" }); await carica(); } }}>Dai o ridai l&apos;accesso</Button>
          <Button variant="outline" disabled={inCorso || !f.codiceAmm || !f.utenteId} onClick={async () => { if (await fai({ azione: "togli_accesso", codiceAmministratore: f.codiceAmm, utenteId: Number(f.utenteId) }, "Accesso tolto.")) { setF({ ...f, utenteId: "" }); await carica(); } }}>Togli l&apos;accesso</Button>
          <Button variant="outline" disabled={inCorso || !f.codiceAmm} onClick={async () => { const d = await fai({ azione: "sostituisci_codice", codiceAmministratore: f.codiceAmm }); if (d?.codiceAmministratore) { setF({ ...f, codiceAmm: "" }); setUnaVolta([{ nome: "Nuovo codice dell'amministratore dell'archivio", valore: String(d.codiceAmministratore), avviso: AVVISO_CODICE }]); } }}>Sostituisci il codice (il vecchio non varrà più)</Button>
          <Button variant="outline" disabled={inCorso || !f.codiceAmm} onClick={async () => { const d = await fai({ azione: "sostituisci_chiave_recupero", codiceAmministratore: f.codiceAmm }); if (d?.chiaveRecupero) { setF({ ...f, codiceAmm: "" }); setUnaVolta([{ nome: "Nuova chiave di recupero delle copie", valore: String(d.chiaveRecupero), avviso: `${AVVISO_RECUPERO} Le copie fatte finora restano apribili solo con la chiave di prima.` }]); } }}>Sostituisci la chiave di recupero</Button>
        </div>
      </div>
    </Pannello>
  );

  // ── Chiuso (o non autorizzato) ──
  if (!stato.aperto) {
    return (
      <>
        <BarraStato acceso={false} titolo="Archivio delle credenziali" stato="chiuso" dettagli={["si apre con password principale personale e codice a 6 cifre", "si richiude da solo dopo 10 minuti senza gesti"]} />
        <div className="grid gap-3 xl:grid-cols-2">
          <Pannello titolo="Apri l'archivio" sottotitolo="Separato dal login di DA-IPAM. La password non viene salvata: né sul disco, né nel browser.">
            {!stato.autorizzato ? (
              <Vuoto titolo="Non hai l'autorizzazione a usare l'archivio" testo="Te la dà chi possiede il codice dell'amministratore dell'archivio, dal riquadro «Accessi»." />
            ) : (
              <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const d = await fai({ azione: "apri", password: f.password, codice: f.codice, ...(stato.provvisoria ? { nuovaPassword: f.nuova } : {}) }, "Archivio aperto."); setF({ ...f, password: "", codice: "", nuova: "" }); if (d) setGruppo(null); await carica(); }}>
                {avvisoSenza}
                {!senza && !quadro.secondoFattore && <p className={AVVISO}>▲ Per aprire serve la verifica in due passaggi attiva sul tuo utente (Impostazioni › Utenti).</p>}
                {campo("password", stato.provvisoria ? "Password provvisoria" : "Password principale")}
                {stato.provvisoria && campo("nuova", "Nuova password (14+)")}
                {!senza && campo("codice", "Codice a 6 cifre", "text", "123456")}
                {mostra}
                {stato.provvisoria && <p className="text-[13px] text-muted-foreground">La tua password è provvisoria: sceglierne una nuova è obbligatorio per aprire.</p>}
                {stato.sbagliati > 0 && <p className={AVVISO}>▲ {stato.sbagliati} tentativi sbagliati negli ultimi 15 minuti · al quinto si blocca per 15 minuti e parte un avviso</p>}
                <Button type="submit" disabled={inCorso || !f.password || (!senza && f.codice.trim().length !== 6) || (stato.provvisoria && f.nuova.length < 14)}>Apri per 10 minuti</Button>
              </form>
            )}
          </Pannello>
          {moduloAccessi(true)}
        </div>
      </>
    );
  }

  // ── Aperto ──
  const voci = quadro.voci ?? [];
  const cassette = quadro.cassette ?? [];
  const corrente = cassette.find((c) => c.id === cassetta) ?? cassette[0];
  const vociCassetta = voci.filter((v) => v.cassetta === corrente?.id);
  const puoScrivere = corrente?.livello === "scrittura";
  const gruppi = [...new Set(vociCassetta.map((v) => v.gruppo))].sort();
  const q = cerca.trim().toLowerCase();
  const visibili = vociCassetta.filter((v) => (gruppo === null || v.gruppo === gruppo) && (!q || `${v.titolo} ${v.utente} ${v.url} ${v.host}`.toLowerCase().includes(q)));
  const apriVoce = async (percorso: string) => {
    setVista(null);
    setStorico(null);
    setSposta(null);
    const d = await fai({ azione: "dettaglio", percorso });
    if (d?.voce) setDettaglio(d.voce as Dettaglio);
    await carica();
  };
  const segreto = async (c: string, modo: "mostrato" | "copiato") => {
    if (!dettaglio) return;
    const d = await fai({ azione: "campo", percorso: dettaglio.percorso, campo: c, modo });
    if (!d || typeof d.valore !== "string") return;
    if (nascondi.current) clearTimeout(nascondi.current);
    if (modo === "mostrato") {
      setVista({ campo: c, valore: d.valore });
      nascondi.current = setTimeout(() => setVista(null), SECONDI_VISTA * 1000);
    } else {
      try {
        await navigator.clipboard.writeText(d.valore);
        toast.success(`Copiato: fra ${SECONDI_VISTA} secondi lo tolgo dagli appunti.`);
        nascondi.current = setTimeout(() => { void navigator.clipboard.writeText("").catch(() => undefined); }, SECONDI_VISTA * 1000);
      } catch {
        toast.error("Il browser non permette di copiare da qui: usa «Mostra».");
      }
    }
  };
  const salva = async () => {
    if (!modulo) return;
    const segreti: Record<string, string> = {};
    for (const [k, v] of Object.entries(modulo.sec)) if (v) segreti[k] = v;
    for (const c of modulo.campi) { const nome = c.nome.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); if (nome && c.valore) segreti[nome] = c.valore; }
    for (const t of modulo.togli) if (!(t in segreti)) segreti[t] = "";
    const campiTipo = descrizione(modulo.tipo).campi;
    const vista: Record<string, string> = {};
    for (const c of campiTipo) if (!c.segreto && !STANDARD_MODULO[c.nome]) vista[c.nome] = (modulo.vista[c.nome] ?? "").trim();
    const conUrl = campiTipo.some((c) => c.nome === "url");
    const conUtente = campiTipo.some((c) => c.nome === "username");
    const d = await fai({ azione: "scrivi", percorso: modulo.percorso, ...(modulo.percorso ? {} : { cassetta: modulo.cassetta }), tipo: modulo.tipo, campi: vista, gruppo: modulo.gruppo, titolo: modulo.titolo, utente: conUtente ? modulo.utente : "", url: conUrl ? modulo.url : "", note: modulo.note, versioneAttesa: modulo.versioneAttesa, ...(Object.keys(segreti).length ? { segreti } : {}) }, "Salvato.");
    if (!d) return;
    setModulo(null);
    await carica();
    await apriVoce(String(d.percorso));
  };

  const scarica = async () => {
    const d = await fai({ azione: "scarica", frase: copia.frase, codice: copia.codice });
    if (!d || typeof d.file !== "string") return;
    const byte = Uint8Array.from(atob(d.file), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([byte], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = String(d.nome ?? "archivio.kdbx");
    a.click();
    URL.revokeObjectURL(url);
    setCopia({ ...copia, frase: "", codice: "" });
    toast.success("Copia scaricata: si apre con KeePassXC e la frase che hai scelto.");
  };
  const importa = async () => {
    const file = fileImporta.current?.files?.[0];
    if (!file) return void toast.error("Scegli prima il file .kdbx.");
    if (file.size > 5 * 1024 * 1024) return void toast.error("Il file supera i 5 MB.");
    const byte = new Uint8Array(await file.arrayBuffer());
    let testo = "";
    for (let i = 0; i < byte.length; i += 0x8000) testo += String.fromCharCode(...byte.subarray(i, i + 0x8000));
    const d = await fai({ azione: "importa", file: btoa(testo), password: copia.password, cassetta: corrente?.id });
    if (!d) return;
    setCopia({ ...copia, password: "" });
    if (fileImporta.current) fileImporta.current.value = "";
    toast.success(`Importate ${String(d.scritte)} voci nel gruppo «importati» della cassetta «${corrente?.nome ?? ""}»${d.troncato ? " (il file ne aveva di più: importate le prime 2000)" : ""}.`);
    await carica();
  };
  const nelCestino = dettaglio?.gruppo === CESTINO;
  const scriveVoce = dettaglio ? cassette.find((c) => c.id === dettaglio.cassetta)?.livello === "scrittura" : false;
  const scegliCassetta = (id: string) => { setCassetta(id); setGruppo(null); setDettaglio(null); setModulo(null); setCondividi(null); };
  const accessi = quadro.accessi ?? [];
  const pannelloMembri = (c: CassettaV, conCodice: boolean) => {
    const gestisce = c.genere !== "personale" && (conCodice ? Boolean(f.codiceAmm) : c.responsabile);
    const codice = conCodice && f.codiceAmm ? { codiceAmministratore: f.codiceAmm } : {};
    return (
      <Pannello titolo={`Membri di «${c.nome}»`} conteggio={c.membri.length}
        sottotitolo={c.genere === "personale" ? "La cassetta personale non ha membri: per condividere una voce spostala in una cassetta condivisa." : conCodice ? (f.codiceAmm ? "Col codice dell'amministratore decidi chi entra e con quale livello." : "Sblocca col codice qui sopra per cambiare i membri.") : c.genere === "comune" ? "La Comune la gestisce chi ha il codice: tab «Accessi e codice»." : c.responsabile ? "Sei responsabile: decidi chi entra e con quale livello." : "I membri li decide chi è responsabile: qui li vedi soltanto."}>
        {c.genere !== "personale" && (
          <>
            <Table>
              <TableHeader><TableRow><TableHead>Persona</TableHead><TableHead>Livello</TableHead><TableHead>Responsabile</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {c.membri.map((m) => (
                  <TableRow key={m.utenteId}>
                    <TableCell>{m.utente}{m.utenteId === quadro.io ? " (tu)" : ""}</TableCell>
                    <TableCell>{m.livello === "scrittura" ? "lettura e scrittura" : "solo lettura"}</TableCell>
                    <TableCell>{m.responsabile ? "sì" : "—"}</TableCell>
                    <TableCell className="text-right">{gestisce && <Button size="sm" variant="outline" disabled={inCorso} onClick={async () => { if (window.confirm(`Togliere ${m.utente} da «${c.nome}»? La cassetta cambia chiave.`) && (await fai({ azione: "togli_membro", cassetta: c.id, utenteId: m.utenteId, ...codice }, "Membro tolto: la cassetta ha una chiave nuova."))) await carica(); }}>Togli</Button>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-2 text-[13px] text-muted-foreground">Il codice dell&apos;amministratore dell&apos;archivio può sempre aprire questa cassetta, per ridare l&apos;accesso a chi perde la password.</p>
          </>
        )}
        {gestisce && (
          <div className="mt-3 space-y-2 rounded-lg border-2 p-3 text-sm">
            <p className="font-semibold">Aggiungi o cambia un membro</p>
            <div className="flex flex-wrap items-center gap-2">
              <select value={membro.a} onChange={(e) => setMembro({ ...membro, a: e.target.value })} className="h-9 rounded-md border-2 border-border bg-card px-2">
                <option value="">persona…</option>
                {accessi.map((u) => <option key={u.utenteId} value={u.utenteId} disabled={!u.chiave}>{u.utente}{u.chiave ? "" : " (non ha ancora aperto l'archivio)"}</option>)}
              </select>
              <select value={membro.livello} onChange={(e) => setMembro({ ...membro, livello: e.target.value as Livello })} className="h-9 rounded-md border-2 border-border bg-card px-2">
                <option value="lettura">solo lettura</option>
                <option value="scrittura">lettura e scrittura</option>
              </select>
              {c.genere === "condivisa" && <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" checked={membro.responsabile} onChange={(e) => setMembro({ ...membro, responsabile: e.target.checked })} /> responsabile</label>}
              <Button size="sm" disabled={inCorso || !membro.a} onClick={async () => { if (await fai({ azione: "membro", cassetta: c.id, utenteId: Number(membro.a), livello: membro.livello, ...(c.genere === "condivisa" ? { responsabile: membro.responsabile } : {}), ...codice }, "Membro salvato.")) { setMembro({ ...membro, a: "", responsabile: false }); await carica(); } }}>Salva</Button>
            </div>
            <p className="text-[13px] text-muted-foreground">Si aggiunge solo chi ha già l&apos;accesso all&apos;archivio e l&apos;ha aperto almeno una volta. Togliere un membro rifà la chiave della cassetta.</p>
          </div>
        )}
        {!conCodice && c.genere === "condivisa" && c.responsabile && (
          <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
            <Button size="sm" variant="outline" disabled={inCorso} onClick={async () => { const nome = window.prompt("Nuovo nome della cassetta", c.nome); if (nome && (await fai({ azione: "rinomina_cassetta", cassetta: c.id, nome }, "Cassetta rinominata."))) await carica(); }}>Rinomina</Button>
            <Button size="sm" variant="destructive" disabled={inCorso || voci.some((v) => v.cassetta === c.id)} onClick={async () => { if (window.confirm(`Eliminare la cassetta «${c.nome}»?`) && (await fai({ azione: "elimina_cassetta", cassetta: c.id }, "Cassetta eliminata."))) { setCassettaGestita(null); setCassetta(null); await carica(); } }}>Elimina la cassetta</Button>
            {voci.some((v) => v.cassetta === c.id) && <span className="self-center text-[13px] text-muted-foreground">si elimina solo vuota, cestino compreso</span>}
          </div>
        )}
      </Pannello>
    );
  };
  const gestita = cassette.find((c) => c.id === cassettaGestita) ?? cassette.find((c) => c.genere === "condivisa") ?? cassette[0];
  const comune = cassette.find((c) => c.genere === "comune");

  return (
    <>
      <BarraStato
        acceso
        titolo="Archivio delle credenziali"
        stato="aperto"
        dettagli={[restano !== null ? `si richiude fra ${mmss(restano)}` : "aperto", `${voci.length} voci in ${cassette.length} cassette`]}
        azioni={<Button onClick={async () => { await fai({ azione: "chiudi" }, "Archivio chiuso."); await carica(); }} disabled={inCorso}>Chiudi ora</Button>}
      />
      <div role="tablist" aria-label="Parti dell'archivio" className="flex flex-wrap items-end gap-1 border-b-2 border-[#0D2537]">
        {TAB.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={async () => { setTab(t.id); if (t.id === "registro" && !registro) { const d = await fai({ azione: "registro" }); if (d?.righe) setRegistro(d.righe as RigaRegistro[]); } }}
            className={`rounded-t-lg border-2 border-b-0 px-4 py-2 text-sm ${t.id === "registro" ? "ml-auto" : ""} ${tab === t.id ? "border-[#0D2537] bg-[#0D2537] font-semibold text-white" : "border-border bg-card hover:bg-muted"}`}>{t.nome}</button>
        ))}
      </div>

      {tab === "credenziali" && (
      <div className="grid gap-3 xl:grid-cols-[18rem_1fr_34rem]">
        <Pannello numero={1} titolo="Cassette" conteggio={cassette.length} corpoClassName="p-2">
          <ul className="space-y-1">
            {cassette.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => scegliCassetta(c.id)} className={`flex w-full items-center justify-between gap-2 rounded-lg border-2 px-3 py-1.5 text-left text-sm ${corrente?.id === c.id ? "border-foreground bg-primary/10 font-semibold" : "border-transparent hover:bg-muted"}`}>
                  <span className="min-w-0"><span className="block truncate">{c.nome}</span><span className="block text-[13px] font-normal text-muted-foreground">{NOME_GENERE[c.genere]}{c.livello === "lettura" ? " · solo lettura" : ""}{c.genere === "condivisa" ? ` · ${c.membri.length} membri` : ""}</span></span>
                  <span className="font-mono text-[13px]">{voci.filter((v) => v.cassetta === c.id).length}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t px-1 pt-2 text-[13px] font-semibold text-muted-foreground">Gruppi di «{corrente?.nome ?? ""}»</p>
          <ul className="mt-1 space-y-1">
            {[null, ...gruppi].map((g) => (
              <li key={g ?? "*"}>
                <button type="button" onClick={() => setGruppo(g)} className={`flex w-full items-center justify-between rounded-lg border-2 px-3 py-1.5 text-left text-sm ${gruppo === g ? "border-foreground bg-primary/10 font-semibold" : "border-transparent hover:bg-muted"}`}>
                  <span>{g ?? "Tutti"}</span>
                  <span className="font-mono text-[13px]">{g === null ? vociCassetta.length : vociCassetta.filter((v) => v.gruppo === g).length}</span>
                </button>
              </li>
            ))}
          </ul>
        </Pannello>

        <Pannello numero={2} titolo="Voci" conteggio={visibili.length} sottotitolo="I segreti non compaiono mai in elenco." corpoClassName="p-0"
          azioni={<Button size="sm" disabled={inCorso || !puoScrivere} title={puoScrivere ? undefined : "Su questa cassetta hai solo la lettura"} onClick={() => setModulo(vuotoModulo(gruppo && gruppo !== CESTINO ? gruppo : "", corrente?.id))}>+ Aggiungi voce</Button>}>
          <div className="border-b p-2"><Input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca in titolo, utente, indirizzo…" aria-label="Cerca fra le voci" /></div>
          {visibili.length === 0 ? <div className="p-3"><Vuoto titolo={vociCassetta.length === 0 ? "La cassetta è vuota" : "Nessuna voce con questo filtro"} testo={vociCassetta.length === 0 && puoScrivere ? "Premi «+ Aggiungi voce»." : undefined} /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>Titolo</TableHead><TableHead>Tipo</TableHead><TableHead>Utente</TableHead><TableHead>Indirizzo</TableHead><TableHead>Gruppo</TableHead><TableHead>Segni</TableHead></TableRow></TableHeader>
              <TableBody>
                {visibili.slice(0, 300).map((v) => (
                  <TableRow key={v.percorso} onClick={() => void apriVoce(v.percorso)} className={`cursor-pointer ${dettaglio?.percorso === v.percorso ? "bg-primary/10 font-semibold" : ""}`}>
                    <TableCell>{v.titolo}</TableCell>
                    <TableCell className="text-[13px]">{descrizione(v.tipo).nome}</TableCell>
                    <TableCell className="font-mono text-[13px]">{v.utente || "—"}</TableCell>
                    <TableCell className="max-w-64 truncate font-mono text-[13px]"><LinkServizio voce={v} /></TableCell>
                    <TableCell className="text-[13px] text-muted-foreground">{v.gruppo}</TableCell>
                    <TableCell><span className="flex flex-wrap gap-1">{v.segni.map((x) => <Segno key={x} tono="avviso" segno="▲">{NOME_SEGNO[x] ?? x}</Segno>)}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Pannello>

        {modulo ? (
          <Pannello numero={3} titolo={modulo.percorso ? "Modifica la voce" : "Voce nuova"}>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void salva(); }}>
              <label className="grid grid-cols-[9rem_1fr] items-center gap-2 text-sm"><span className="text-muted-foreground">Tipo di accesso</span>
                <select value={modulo.tipo} onChange={(ev) => setModulo({ ...modulo, tipo: ev.target.value as TipoVoce })} className="h-9 max-w-md rounded-md border-2 border-border bg-card px-2">
                  {TIPI.map((t) => <option key={t.tipo} value={t.tipo}>{t.nome}</option>)}
                </select>
              </label>
              {([["titolo", "Titolo"], ["gruppo", "Gruppo"]] as const).map(([k, e]) => (
                <label key={k} className="grid grid-cols-[9rem_1fr] items-center gap-2 text-sm"><span className="text-muted-foreground">{e}</span><Input value={modulo[k]} onChange={(ev) => setModulo({ ...modulo, [k]: ev.target.value })} disabled={k === "gruppo" && Boolean(modulo.percorso)} /></label>
              ))}
              {descrizione(modulo.tipo).campi.map((c) => {
                const std = STANDARD_MODULO[c.nome];
                const valore = std ? modulo[std] : c.segreto ? (modulo.sec[c.nome] ?? "") : (modulo.vista[c.nome] ?? "");
                const cambia = (v: string) => setModulo(std ? { ...modulo, [std]: v } : c.segreto ? { ...modulo, sec: { ...modulo.sec, [c.nome]: v } } : { ...modulo, vista: { ...modulo.vista, [c.nome]: v } });
                const giaSalvato = Boolean(modulo.percorso && c.segreto && dettaglio?.segreti.includes(c.nome));
                const segnaposto = giaSalvato ? "vuoto = resta com'è" : (c.segnaposto ?? "");
                return (
                  <div key={c.nome} className={`grid ${c.righe ? "items-start" : "items-center"} grid-cols-[9rem_1fr_auto] gap-2 text-sm`}>
                    <span className={`text-muted-foreground ${c.righe ? "pt-2" : ""}`}>{c.etichetta}</span>
                    {c.righe ? (
                      <textarea value={valore} onChange={(ev) => cambia(ev.target.value)} rows={4} placeholder={segnaposto} {...SENZA_RIEMPIMENTO} className="rounded-md border-2 border-border bg-card p-2 font-mono text-[13px]" />
                    ) : (
                      <Input type="text" value={valore} onChange={(ev) => cambia(ev.target.value)} placeholder={segnaposto} {...SENZA_RIEMPIMENTO} className={c.segreto ? "font-mono" : ""} />
                    )}
                    <span className="flex gap-1">
                      {c.nome === "password" && <Button type="button" size="sm" variant="outline" onClick={() => cambia(generaPassword())}>Genera</Button>}
                      {(c.nome === "chiave-privata" || c.nome === "chiave-pubblica") && (
                        <label className="inline-flex h-8 cursor-pointer items-center rounded-md border-2 border-border px-2 text-[13px] font-semibold">Da file
                          <input type="file" className="hidden" onChange={async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ""; if (!file) return; if (file.size > 16000) { toast.error("Il file supera i 16 KB: non sembra una chiave."); return; } cambia((await file.text()).trim()); }} />
                        </label>
                      )}
                      {c.nome === "otp" && (
                        <label className="inline-flex h-8 cursor-pointer items-center rounded-md border-2 border-border px-2 text-[13px] font-semibold">Dal QR
                          <input type="file" accept="image/*" className="hidden" onChange={async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ""; if (!file) return; const letto = await leggiQr(file).catch(() => null); if (letto) { cambia(letto); toast.success("Codice QR letto."); } else toast.error("Non riesco a leggere il QR da qui: incolla il link otpauth:// o il segreto che il servizio mostra sotto il QR."); }} />
                        </label>
                      )}
                    </span>
                  </div>
                );
              })}
              {modulo.campi.map((c, i) => (
                <div key={i} className="grid grid-cols-[7rem_10rem_1fr_auto] items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Campo in più</span>
                  <Input value={c.nome} placeholder="nome (es. pin)" onChange={(ev) => setModulo({ ...modulo, campi: modulo.campi.map((x, j) => (j === i ? { ...x, nome: ev.target.value } : x)) })} />
                  <Input value={c.valore} placeholder="valore segreto" className="font-mono" onChange={(ev) => setModulo({ ...modulo, campi: modulo.campi.map((x, j) => (j === i ? { ...x, valore: ev.target.value } : x)) })} />
                  <Button type="button" size="sm" variant="outline" onClick={() => setModulo({ ...modulo, campi: modulo.campi.filter((_, j) => j !== i) })}>Togli</Button>
                </div>
              ))}
              {modulo.percorso && dettaglio && dettaglio.segreti.filter((x) => !descrizione(modulo.tipo).campi.some((c) => c.nome === x)).map((x) => (
                <div key={x} className="grid grid-cols-[7rem_1fr_auto] items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{x}</span>
                  <span className="text-[13px] text-muted-foreground">{modulo.togli.includes(x) ? "verrà tolto al salvataggio" : "resta com'è (per cambiarlo aggiungi un campo con lo stesso nome)"}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setModulo({ ...modulo, togli: modulo.togli.includes(x) ? modulo.togli.filter((y) => y !== x) : [...modulo.togli, x] })}>{modulo.togli.includes(x) ? "Tienilo" : "Togli"}</Button>
                </div>
              ))}
              <div><Button type="button" size="sm" variant="outline" onClick={() => setModulo({ ...modulo, campi: [...modulo.campi, { nome: "", valore: "" }] })}>+ Campo in più</Button></div>
              <label className="grid grid-cols-[9rem_1fr] items-start gap-2 text-sm"><span className="pt-2 text-muted-foreground">Note</span><textarea value={modulo.note} onChange={(ev) => setModulo({ ...modulo, note: ev.target.value })} rows={3} className="rounded-md border-2 border-border bg-card p-2" /></label>
              <div className="flex gap-2 pt-1"><Button type="submit" disabled={inCorso || !modulo.titolo.trim()}>Salva</Button><Button type="button" variant="outline" onClick={() => setModulo(null)}>Annulla</Button></div>
            </form>
          </Pannello>
        ) : dettaglio ? (
          <Pannello numero={3} titolo={dettaglio.titolo} sottotitolo={`cassetta «${cassette.find((c) => c.id === dettaglio.cassetta)?.nome ?? ""}» · gruppo ${dettaglio.gruppo} · versione ${dettaglio.versione} · ${dettaglio.versioniPrima} nello storico${scriveVoce ? "" : " · solo lettura"}`}>
            <dl className="space-y-2 text-sm">
              <div className="grid grid-cols-[9rem_1fr] items-center gap-2"><dt className="text-muted-foreground">Tipo di accesso</dt><dd className="flex flex-wrap items-center gap-2"><span className="font-semibold">{descrizione(dettaglio.tipo).nome}</span>{linkDellaVoce(dettaglio) && <LinkServizio voce={dettaglio} testo={dettaglio.tipo === "ssh" ? "Apri in SSH" : "Apri il servizio"} />}</dd></div>
              {descrizione(dettaglio.tipo).campi.filter((c) => !c.segreto).map((c) => {
                const v = c.nome === "url" ? dettaglio.url : c.nome === "username" ? dettaglio.utente : c.nome === "host" ? dettaglio.host : c.nome === "porta" ? dettaglio.porta : (dettaglio.campi[c.nome] ?? "");
                return <div key={c.nome} className="grid grid-cols-[9rem_1fr] gap-2"><dt className="text-muted-foreground">{c.etichetta}</dt><dd className={`font-mono break-all ${c.righe ? "whitespace-pre-wrap text-[13px]" : ""}`}>{v || "—"}</dd></div>;
              })}
              {dettaglio.segreti.map((c) => {
                const etichetta = descrizione(dettaglio.tipo).campi.find((x) => x.nome === c)?.etichetta ?? TIPI.flatMap((t) => t.campi).find((x) => x.nome === c)?.etichetta ?? c;
                const codice = c === "otp" && otp?.percorso === dettaglio.percorso ? otp : null;
                return (
                  <div key={c} className="grid grid-cols-[9rem_1fr] items-center gap-2">
                    <dt className="text-muted-foreground">{etichetta}</dt>
                    <dd className="flex flex-wrap items-center gap-2">
                      {c === "otp" ? (
                        <>
                          <span className="font-mono text-base font-bold tracking-widest">{codice ? `${codice.codice.slice(0, Math.ceil(codice.codice.length / 2))} ${codice.codice.slice(Math.ceil(codice.codice.length / 2))}` : "••• •••"}</span>
                          {codice && <span className="text-[13px] text-muted-foreground">scade fra {Math.max(0, Math.ceil((codice.scade - adesso) / 1000))} s</span>}
                          <Button size="sm" disabled={inCorso} onClick={async () => { const d = await fai({ azione: "codice_2fa", percorso: dettaglio.percorso }); if (d && typeof d.codice === "string") { const t = Date.now(); setAdesso(t); setOtp({ percorso: dettaglio.percorso, codice: d.codice, scade: t + Number(d.restano) * 1000 }); } }}>Codice 2FA</Button>
                          {codice && <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(codice.codice).then(() => toast.success("Codice copiato."), () => toast.error("Il browser non permette di copiare da qui.")); }}>Copia il codice</Button>}
                          <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void segreto(c, "copiato")}>Copia il segreto</Button>
                        </>
                      ) : (
                        <>
                          <span className="font-mono break-all whitespace-pre-wrap">{vista?.campo === c ? vista.valore : "••••••••••••"}</span>
                          <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void segreto(c, "mostrato")}>Mostra {SECONDI_VISTA} s</Button>
                          <Button size="sm" variant="outline" disabled={inCorso} onClick={() => void segreto(c, "copiato")}>Copia</Button>
                        </>
                      )}
                    </dd>
                  </div>
                );
              })}
              {dettaglio.segreti.length === 0 && <div className="text-muted-foreground">Questa voce non ha segreti.</div>}
              <div className="grid grid-cols-[9rem_1fr] gap-2"><dt className="text-muted-foreground">Note</dt><dd className="whitespace-pre-wrap">{dettaglio.note || "—"}</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
              {nelCestino ? (
                <>
                  <Button size="sm" disabled={inCorso || !scriveVoce} onClick={async () => { const d = await fai({ azione: "sposta", percorso: dettaglio.percorso, gruppo: dettaglio.provenienza ?? "generale", versioneAttesa: dettaglio.versione }, "Voce ripristinata."); if (d) { await carica(); await apriVoce(String(d.percorso)); } }}>Ripristina in «{dettaglio.provenienza ?? "generale"}»</Button>
                  <Button size="sm" variant="destructive" disabled={inCorso || !scriveVoce} onClick={async () => { if (window.confirm(`Cancellare PER SEMPRE «${dettaglio.titolo}»?`) && (await fai({ azione: "cancella", percorso: dettaglio.percorso, versioneAttesa: dettaglio.versione }, "Voce cancellata per sempre."))) { setDettaglio(null); await carica(); } }}>Cancella per sempre</Button>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={inCorso || !scriveVoce} onClick={() => setModulo({ percorso: dettaglio.percorso, tipo: dettaglio.tipo, gruppo: dettaglio.gruppo, titolo: dettaglio.titolo, utente: dettaglio.utente, url: dettaglio.url, note: dettaglio.note, vista: { host: dettaglio.host, porta: dettaglio.porta, ...dettaglio.campi }, sec: {}, campi: [], togli: [], versioneAttesa: dettaglio.versione })}>Modifica</Button>
                  <Button size="sm" variant="outline" disabled={inCorso || !scriveVoce} onClick={() => setSposta(sposta === null ? "" : null)}>Sposta</Button>
                  <Button size="sm" variant="outline" disabled={inCorso || !scriveVoce} onClick={() => setCondividi(condividi === null ? "" : null)}>Condividi</Button>
                  <Button size="sm" variant="outline" disabled={inCorso || dettaglio.versioniPrima === 0} onClick={async () => { if (storico) return setStorico(null); const d = await fai({ azione: "storico", percorso: dettaglio.percorso }); if (d?.versioni) setStorico(d.versioni as VersionePrima[]); }}>Storico ({dettaglio.versioniPrima})</Button>
                  <Button size="sm" variant="outline" disabled={inCorso || !scriveVoce} onClick={async () => { if (await fai({ azione: "cancella", percorso: dettaglio.percorso, versioneAttesa: dettaglio.versione }, "Voce nel cestino: da lì si ripristina o si cancella per sempre.")) { setDettaglio(null); await carica(); } }}>Nel cestino</Button>
                </>
              )}
            </div>
            {condividi !== null && !nelCestino && (
              <div className="mt-2 space-y-2 rounded-lg border-2 p-3 text-sm">
                <p className="font-semibold">Sposta la voce in un&apos;altra cassetta</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={condividi} onChange={(e) => setCondividi(e.target.value)} className="h-9 rounded-md border-2 border-border bg-card px-2">
                    <option value="">cassetta…</option>
                    {cassette.filter((c) => c.id !== dettaglio.cassetta && c.livello === "scrittura").map((c) => <option key={c.id} value={c.id}>{c.nome} ({NOME_GENERE[c.genere]})</option>)}
                  </select>
                  <Button size="sm" disabled={inCorso || !condividi} onClick={async () => { const d = await fai({ azione: "condividi", percorso: dettaglio.percorso, cassetta: condividi, versioneAttesa: dettaglio.versione }, "Voce spostata."); if (d) { setCondividi(null); scegliCassetta(condividi); await carica(); await apriVoce(String(d.percorso)); } }}>Sposta qui</Button>
                </div>
                <p className="text-[13px] text-muted-foreground">La voce resta una sola: la vede chi è membro della cassetta di arrivo. Lo storico delle versioni non la segue. Per condividerla con una o due persone crea una cassetta con loro.</p>
              </div>
            )}
            {sposta !== null && (
              <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); const d = await fai({ azione: "sposta", percorso: dettaglio.percorso, gruppo: sposta, versioneAttesa: dettaglio.versione }, "Voce spostata."); if (d) { setSposta(null); await carica(); await apriVoce(String(d.percorso)); } }}>
                <Input value={sposta} onChange={(e) => setSposta(e.target.value)} placeholder="gruppo di destinazione (es. fornitori/portali)" list="gruppi-archivio" className="max-w-xs" aria-label="Gruppo di destinazione" />
                <datalist id="gruppi-archivio">{gruppi.filter((g) => g !== CESTINO).map((g) => <option key={g} value={g} />)}</datalist>
                <Button type="submit" size="sm" disabled={inCorso || !sposta.trim()}>Sposta qui</Button>
                <span className="text-[13px] text-muted-foreground">Lo storico delle versioni non segue la voce.</span>
              </form>
            )}
            {storico && (
              <div className="mt-3 border-t pt-2">
                <p className="mb-1 text-[13px] font-bold tracking-wider text-cian-testo uppercase">Versioni di prima</p>
                <ul className="space-y-1.5 text-sm">
                  {storico.map((v) => (
                    <li key={v.indietro} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-1.5">
                      <span><b>{v.titolo || "—"}</b> · <span className="font-mono text-[13px]">{v.utente || "—"}</span> · <span className="text-[13px] text-muted-foreground">segreti: {v.segreti.join(", ") || "nessuno"}</span></span>
                      <Button size="sm" variant="outline" disabled={inCorso || !scriveVoce} onClick={async () => { if (await fai({ azione: "ripristina", percorso: dettaglio.percorso, indietro: v.indietro, versioneAttesa: dettaglio.versione }, "Versione ripristinata: quella di adesso è andata nello storico.")) { await carica(); await apriVoce(dettaglio.percorso); } }}>Ripristina</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-2 text-[13px] text-muted-foreground">Ogni «Mostra» e ogni «Copia» finisce nel registro dell&apos;archivio con il tuo nome.</p>
          </Pannello>
        ) : (
          <Pannello numero={3} titolo="Dettaglio"><Vuoto titolo="Scegli una voce" testo="Il dettaglio compare qui; i segreti restano nascosti finché non premi «Mostra»." /></Pannello>
        )}
      </div>
      )}

      {tab === "cassette" && (
        <div className="grid gap-3 xl:grid-cols-[30rem_1fr]">
          <Pannello titolo="Le cassette che vedi" conteggio={cassette.length} corpoClassName="p-0"
            azioni={<Button size="sm" disabled={inCorso} onClick={() => setNuovaCassetta(nuovaCassetta === null ? "" : null)}>+ Nuova cassetta</Button>}>
            {nuovaCassetta !== null && (
              <form className="flex gap-2 border-b p-2" onSubmit={async (e) => { e.preventDefault(); const d = await fai({ azione: "crea_cassetta", nome: nuovaCassetta }, "Cassetta creata: sei responsabile."); if (d?.id) { setNuovaCassetta(null); await carica(); setCassettaGestita(String(d.id)); } }}>
                <Input value={nuovaCassetta} onChange={(e) => setNuovaCassetta(e.target.value)} placeholder="nome (es. Rete)" autoFocus />
                <Button type="submit" size="sm" disabled={inCorso || !nuovaCassetta.trim()}>Crea</Button>
              </form>
            )}
            <Table>
              <TableHeader><TableRow><TableHead>Cassetta</TableHead><TableHead>Tipo</TableHead><TableHead>Tu</TableHead><TableHead>Membri</TableHead></TableRow></TableHeader>
              <TableBody>
                {cassette.map((c) => (
                  <TableRow key={c.id} onClick={() => setCassettaGestita(c.id)} className={`cursor-pointer ${gestita?.id === c.id ? "bg-primary/10 font-semibold" : ""}`}>
                    <TableCell>{c.nome}</TableCell>
                    <TableCell className="text-[13px]">{NOME_GENERE[c.genere]}</TableCell>
                    <TableCell className="text-[13px]">{c.responsabile ? <Segno tono="pieno" segno="●">responsabile</Segno> : c.genere === "personale" ? "—" : c.livello === "scrittura" ? "scrittura" : "lettura"}</TableCell>
                    <TableCell className="font-mono text-[13px]">{c.genere === "personale" ? "—" : c.membri.length}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Pannello>
          {gestita && pannelloMembri(gestita, false)}
        </div>
      )}

      {tab === "accessi" && (
        <div className="space-y-3">
          <Pannello titolo="Codice dell'amministratore dell'archivio" sottotitolo="Si scrive una volta per tutte le azioni di questo tab e si cancella da solo dopo 5 minuti. Senza codice vedi solo chi ha l'accesso.">
            <div className="flex flex-wrap items-center gap-3">
              {campo("codiceAmm", "Codice dell'amministratore", "password", "XXXX-XXXX-…")}
              {f.codiceAmm ? <Segno tono="avviso" segno="▲">codice scritto: vale 5 minuti</Segno> : null}
              {f.codiceAmm && <Button size="sm" variant="outline" onClick={() => setF({ ...f, codiceAmm: "" })}>Cancella il codice</Button>}
            </div>
          </Pannello>
          <Pannello titolo="Secondo fattore per aprire l'archivio" sottotitolo="Con il secondo fattore serve, oltre alla password principale, il codice a 6 cifre della verifica in due passaggi del proprio utente.">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {senza ? <Segno tono="avviso" segno="▲">non richiesto: basta la password principale</Segno> : <Segno tono="pieno" segno="✓">richiesto</Segno>}
              {quadro.secondoFattoreForzato ? (
                <span className="text-muted-foreground">Tolto dal file d&apos;ambiente della macchina: dalla pagina non si rimette finché c&apos;è quella riga.</span>
              ) : senza ? (
                <Button size="sm" disabled={inCorso || !f.codiceAmm} onClick={async () => { if (await fai({ azione: "secondo_fattore", richiesto: true, codiceAmministratore: f.codiceAmm }, "Il codice a 6 cifre serve di nuovo per aprire l'archivio.")) await carica(); }}>Richiedi il codice a 6 cifre</Button>
              ) : (
                <Button size="sm" variant="outline" disabled={inCorso || !f.codiceAmm} onClick={async () => { if (window.confirm("Aprire l'archivio con la sola password principale, senza il codice a 6 cifre? La protezione si abbassa e lo dice lo Stato della protezione.") && (await fai({ azione: "secondo_fattore", richiesto: false, codiceAmministratore: f.codiceAmm }, "Da adesso l'archivio si apre senza il codice a 6 cifre."))) await carica(); }}>Non chiederlo più</Button>
              )}
              {!f.codiceAmm && !quadro.secondoFattoreForzato && <span className="text-[13px] text-muted-foreground">Scrivi prima il codice dell&apos;amministratore qui sopra.</span>}
            </div>
            {!senza && accessi.some((a) => a.dueFattori === false) && <p className={`mt-2 ${AVVISO}`}>▲ Chi non ha la verifica in due passaggi non apre l&apos;archivio finché non la attiva (Impostazioni › Utenti): {accessi.filter((a) => a.dueFattori === false).map((a) => a.utente).join(", ")}.</p>}
            <p className="mt-2 text-[13px] text-muted-foreground">Ogni cambio va nel registro con il nome di chi l&apos;ha fatto.</p>
          </Pannello>
          <div className="grid gap-3 xl:grid-cols-2">
            {moduloAccessi(false)}
            {comune && pannelloMembri(comune, true)}
          </div>
        </div>
      )}

      {tab === "copie" && (
        <div className="grid gap-3 xl:grid-cols-2">
        <Pannello titolo="Copie dell'archivio" sottotitolo="La copia cifrata si fa da sola a ogni salvataggio e a ogni apertura; quella a mano è un file KeePass che apri ovunque.">
          <div className="space-y-3 text-sm">
            <p>
              {quadro.copie?.chiave ? <Segno tono="vuoto" segno="○">copia automatica attiva</Segno> : <Segno tono="avviso" segno="▲">nessuna chiave di recupero: la copia automatica non si fa</Segno>}{" "}
              <span className="text-muted-foreground">{quadro.copie?.ultima ? `ultima: ${new Date(quadro.copie.ultima).toLocaleString("it-IT", { timeZone: "Europe/Rome" })} · ${quadro.copie.quante} tenute (al più 30)` : "nessuna copia ancora"}</span>
            </p>
            <div className="space-y-2 rounded-lg border-2 p-3">
              <p className="font-semibold">Scarica una copia</p>
              <label className="grid grid-cols-[13rem_1fr] items-center gap-2"><span className="text-muted-foreground">Frase per questo file (14+)</span><Input type="text" {...SENZA_RIEMPIMENTO} value={copia.frase} onChange={(e) => setCopia({ ...copia, frase: e.target.value })} className="max-w-md font-mono" /></label>
              {!senza && <label className="grid grid-cols-[13rem_1fr] items-center gap-2"><span className="text-muted-foreground">Il tuo codice a 6 cifre</span><Input type="text" {...SENZA_RIEMPIMENTO} value={copia.codice} onChange={(e) => setCopia({ ...copia, codice: e.target.value })} placeholder="123456" className="max-w-md font-mono" /></label>}
              <Button size="sm" disabled={inCorso || copia.frase.length < 14 || (!senza && copia.codice.trim().length !== 6)} onClick={() => void scarica()}>Scarica il file .kdbx</Button>
              <p className="text-[13px] text-muted-foreground">Il file contiene TUTTO l&apos;archivio e si apre con la sola frase: sceglila lunga, e non lasciare il file in giro. Lo scaricamento va nel registro.</p>
            </div>
            <div className="space-y-2 rounded-lg border-2 p-3">
              <p className="font-semibold">Importa un file KeePass (.kdbx)</p>
              <input ref={fileImporta} type="file" accept=".kdbx" className="block text-sm" aria-label="File .kdbx da importare" />
              <label className="grid grid-cols-[13rem_1fr] items-center gap-2"><span className="text-muted-foreground">Password di quel file</span><Input {...mascherato(false)} {...SENZA_RIEMPIMENTO} value={copia.password} onChange={(e) => setCopia({ ...copia, password: e.target.value })} className="max-w-md font-mono" /></label>
              <Button size="sm" variant="outline" disabled={inCorso || !copia.password} onClick={() => void importa()}>Importa nella cassetta «{corrente?.nome ?? ""}»</Button>
              <p className="text-[13px] text-muted-foreground">La password del file si usa e si dimentica. Solo file senza key file, fino a 5 MB e 2000 voci; il cestino del file non si importa.</p>
            </div>
          </div>
        </Pannello>
        </div>
      )}

      {tab === "registro" && (
        <Pannello titolo="Registro dell'archivio" sottotitolo="Chi ha aperto, letto, cambiato. Non si cancella dalla pagina." conteggio={registro?.length} corpoClassName="p-0"
          azioni={<Button size="sm" variant="outline" disabled={inCorso} onClick={async () => { const d = await fai({ azione: "registro" }); if (d?.righe) setRegistro(d.righe as RigaRegistro[]); }}>{registro ? "Ricarica" : "Mostra il registro"}</Button>}>
          {!registro ? <div className="p-3"><Vuoto titolo="Premi «Mostra il registro»" testo="Le ultime 300 righe degli ultimi 60 giorni." /></div> : (
            <div><div className="border-b p-2"><Input value={filtroRegistro} onChange={(e) => setFiltroRegistro(e.target.value)} placeholder="Filtra per persona, azione, voce o cassetta…" aria-label="Filtra il registro" /></div>
              <Table>
                <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Chi</TableHead><TableHead>Cosa</TableHead><TableHead>Su</TableHead><TableHead>Da</TableHead></TableRow></TableHeader>
                <TableBody>
                  {registro.filter((r) => !filtroRegistro || `${r.utente} ${NOME_AZIONE[r.azione] ?? r.azione} ${r.su ?? ""} ${r.dettaglio ?? ""}`.toLowerCase().includes(filtroRegistro.toLowerCase())).map((r, i) => (
                    <TableRow key={`${r.il}-${i}`}>
                      <TableCell className="font-mono text-[13px]">{new Date(r.il).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</TableCell>
                      <TableCell>{r.utente}</TableCell>
                      <TableCell>{NOME_AZIONE[r.azione] ?? r.azione}{r.dettaglio && r.azione === "voce_letta" ? ` (${r.dettaglio})` : ""}</TableCell>
                      <TableCell className="max-w-56 truncate font-mono text-[13px]" title={r.su}>{r.su ?? "—"}</TableCell>
                      <TableCell className="font-mono text-[13px]">{r.da ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Pannello>
      )}
    </>
  );
}
