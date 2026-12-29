"use client";

import { useState, useEffect, useCallback } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { accessoDomarcPossibileDa, urlAccessoDomarc } from "@/lib/daauth";
import { Campo, ConMicrosoft, PaginaAccesso } from "@/components/accesso/accesso";

/**
 * Pagina d'accesso (ADR 0023), dal 29/12/2026 con la grafica unica di tutte le applicazioni, uguale a quella di Entra
 * (tavola approvata da Riccardo). Sulle appliance dei clienti il pulsante Microsoft non compare. Tre momenti nella stessa scheda: nome e password; poi, solo per chi
 * l'admin ha chiesto la verifica in due passaggi, il codice a 6 cifre oppure (la prima volta) il QR
 * da inquadrare. Chi entra con l'account Domarc (entra.domarc.it) non vede né codice né QR.
 */
type Fase =
  | { tipo: "credenziali" }
  | { tipo: "codice" }
  | { tipo: "attivazione"; segreto: string; qr: string };

export default function LoginPage() {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>({ tipo: "credenziali" });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [codice, setCodice] = useState("");
  // Telefono perso: al posto del codice dell'app si scrive un codice di recupero (P0-2, 14/11; tavola, oggetto 4).
  const [conRecupero, setConRecupero] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  // Secondi residui del backoff di login (0 = non bloccato). Mostrato come countdown
  // così l'utente sa di dover aspettare, non di aver perso la password.
  const [lockSec, setLockSec] = useState(0);
  // Ora di sblocco in ora italiana, fissata quando scatta il blocco (non a ogni disegno).
  const [sbloccoAlle, setSbloccoAlle] = useState("");
  const blocca = useCallback((sec: number) => {
    setLockSec(sec);
    setSbloccoAlle(new Date(Date.now() + sec * 1000).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }));
  }, []);
  // Sta provando a entrare con l'account Domarc (o è appena tornato da
  // entra.domarc.it): la pagina lo dice, invece di restare ferma un secondo.
  const [domarcInCorso, setDomarcInCorso] = useState(false);
  const [domarcErrore, setDomarcErrore] = useState("");
  // Indirizzo del servizio di autenticazione Domarc, letto da /api/setup.
  // Vuoto = questa installazione non lo usa: è il caso delle appliance dei
  // clienti, dove il bottone non deve nemmeno comparire.
  const [daauthDichiarato, setDaauthUrl] = useState("");
  // Dall'indirizzo IP (o da un altro dominio) il cookie di DA-Auth non arriva: lì il
  // pulsante non può funzionare e non si mostra (incidente del 10/11/2026). Da qui in
  // giù `daauthUrl` è l'indirizzo solo se l'accesso Domarc è davvero possibile.
  const daauthUrl =
    daauthDichiarato && typeof window !== "undefined" && accessoDomarcPossibileDa(window.location.hostname, daauthDichiarato)
      ? daauthDichiarato
      : "";

  /**
   * Accesso con l'account Domarc.
   *
   * Due tempi, e sono l'uno la conseguenza dell'altro: prima si prova con il
   * cookie che il browser ha già (chi è entrato in un'altra applicazione
   * Domarc non deve rifare niente); se non c'è, si va su entra.domarc.it e si
   * torna qui con `?domarc=1`, che fa ripartire il primo tempo.
   */
  const entraConDomarc = useCallback(async (mandaAllAccesso: boolean, base: string) => {
    if (!base) return;
    setDomarcErrore("");
    setDomarcInCorso(true);
    try {
      const esito = await signIn("domarc", { redirect: false });
      if (esito?.ok && !esito?.error) {
        window.location.assign("/");
        return;
      }
      if (mandaAllAccesso) {
        window.location.assign(
          urlAccessoDomarc(base, `${window.location.origin}/login?domarc=1`),
        );
        return;
      }
      // Tornati dall'accesso e ancora non riconosciuti: l'utenza Domarc esiste
      // ma qui no. Dirlo, invece di rimandare in un giro che rifarebbe lo
      // stesso percorso all'infinito.
      setDomarcErrore(
        "Il tuo account Domarc è valido, ma non risulta un'utenza DA-IPAM. Chiedi a un amministratore.",
      );
    } catch {
      setDomarcErrore("Servizio di autenticazione non raggiungibile. Usa username e password.");
    } finally {
      setDomarcInCorso(false);
    }
  }, []);

  // Ritorno da entra.domarc.it: si riprova una volta sola, senza rimbalzare.
  // Parte solo quando si sa che l'opzione è accesa, cioè dopo /api/setup.
  useEffect(() => {
    if (!daauthUrl || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("domarc") !== "1") return;
    // Differito, non chiamato qui dentro: `entraConDomarc` imposta stato
    // appena parte, e farlo in modo sincrono in un effetto innesca un giro di
    // render in più (il lint di DA-Vul-can lo segnala; qui la regola non c'è,
    // ma il codice è lo stesso e non deve divergere).
    const id = setTimeout(() => void entraConDomarc(false, daauthUrl), 0);
    return () => clearTimeout(id);
  }, [entraConDomarc, daauthUrl]);

  useEffect(() => {
    if (lockSec <= 0) return;
    const id = setTimeout(() => setLockSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [lockSec]);

  useEffect(() => {
    // Non lasciare mai “Caricamento…” all’infinito (DB bloccato, /api/setup lento, rete locale).
    const giveUp = setTimeout(() => setChecking(false), 12_000);
    const ac = new AbortController();
    const abortSlow = setTimeout(() => ac.abort(), 10_000);
    fetch("/api/setup", { signal: ac.signal, credentials: "same-origin" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data: { needsSetup?: boolean; daauthUrl?: string }) => {
        setDaauthUrl((data.daauthUrl || "").trim());
        if (data.needsSetup) {
          router.replace("/setup");
        } else {
          setChecking(false);
        }
      })
      .catch(() => setChecking(false))
      .finally(() => {
        clearTimeout(abortSlow);
        clearTimeout(giveUp);
      });
    return () => {
      clearTimeout(giveUp);
      clearTimeout(abortSlow);
      ac.abort();
    };
  }, [router]);

  /** Il blocco dei tentativi si legge e si mostra col conto alla rovescia (incidenti 99.50 e cliente A). */
  async function leggiBlocco(u: string): Promise<boolean> {
    try {
      const r = await fetch(`/api/auth/lock-state?u=${encodeURIComponent(u)}`, { credentials: "same-origin" });
      const data = (await r.json().catch(() => null)) as { locked?: boolean; retryAfterSec?: number } | null;
      if (data?.locked && (data.retryAfterSec ?? 0) > 0) {
        blocca(data.retryAfterSec as number);
        setError("");
        return true;
      }
    } catch {
      /* non raggiungibile → messaggio generico */
    }
    return false;
  }

  /** Accesso vero (NextAuth). «ok» = si va alla dashboard; altrimenti il motivo, già mostrato. */
  async function entra(conCodice?: string): Promise<"ok" | "bloccato" | "rifiuta"> {
    const result = await signIn("credentials", {
      username,
      password,
      ...(conCodice ? { codice: conCodice } : {}),
      redirect: false,
    });
    if (result?.error || result?.ok === false) {
      if (await leggiBlocco(username)) return "bloccato";
      setError(
        !conCodice ? "Nome o password non validi."
          : conRecupero ? "Codice di recupero non valido o già usato: prova il successivo del foglio."
            : "Codice non valido o già usato: scrivi quello nuovo che mostra l'app.",
      );
      return "rifiuta";
    }
    // Navigazione completa: i cookie di sessione arrivano al middleware (evita il giro sul login).
    window.location.assign("/");
    return "ok";
  }

  /** Passo 1 sul server: password giusta → serve il codice, il QR, o si entra. */
  async function chiediPassoUno() {
    const r = await fetch("/api/auth/passo-uno", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username, password }),
    });
    return (await r.json().catch(() => null)) as
      | { esito: "entra" | "serve_codice" | "rifiuta" }
      | { esito: "serve_attivazione"; segreto: string; qr: string }
      | { esito: "bloccato"; secondi: number }
      | null;
  }

  async function passoUno(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const d = await chiediPassoUno();
      if (!d) {
        setError("Accesso non riuscito: il server non ha risposto come doveva.");
      } else if (d.esito === "entra") {
        await entra();
      } else if (d.esito === "serve_codice") {
        setCodice("");
        setFase({ tipo: "codice" });
      } else if (d.esito === "serve_attivazione") {
        setCodice("");
        setFase({ tipo: "attivazione", segreto: d.segreto, qr: d.qr });
      } else if (d.esito === "bloccato") {
        blocca(d.secondi);
      } else if (!(await leggiBlocco(username))) {
        // Il blocco si dice subito, col conto alla rovescia (incidenti 99.50 e cliente A).
        setError("Nome o password non validi.");
      }
    } catch {
      setError("Errore di connessione durante l'accesso.");
    } finally {
      setLoading(false);
    }
  }

  async function passoCodice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const esito = await entra(codice);
      if (esito === "ok") return;
      setCodice("");
      // In attivazione il QR scade dopo 10 minuti (il tempo di scaricare l'app): se il codice
      // non va, si richiede il passo 1 e, se il QR è cambiato, si mostra quello nuovo invece di
      // far sbagliare fino al blocco (seconda revisione del 20/10).
      if (esito === "rifiuta" && fase.tipo === "attivazione") {
        const d = await chiediPassoUno();
        if (d?.esito === "serve_attivazione" && d.segreto !== fase.segreto) {
          setFase({ tipo: "attivazione", segreto: d.segreto, qr: d.qr });
          setError("Il QR era scaduto: inquadra questo nuovo QR (quello di prima nell'app non vale più) e scrivi il codice.");
        }
      }
    } catch {
      setError("Errore di connessione durante l'accesso.");
    } finally {
      setLoading(false);
    }
  }

  function indietro() {
    setFase({ tipo: "credenziali" });
    setCodice("");
    setConRecupero(false);
    setError("");
  }

  const bloccato = lockSec > 0;
  const messaggi = bloccato ? (
    <div className="errore" role="alert">
      Troppi tentativi falliti. Riprova tra {Math.floor(lockSec / 60)}:{String(lockSec % 60).padStart(2, "0")} (alle {sbloccoAlle}).
    </div>
  ) : error ? <div className="errore" role="alert">{error}</div> : null;

  return (
    <PaginaAccesso nome="DA-IPAM" nota="inventario, rete e sicurezza dei sistemi" logo="/logo-white.png">
      {checking ? <p className="spiega" role="status">Caricamento…</p> : (
        <>
          {fase.tipo === "credenziali" && (
            <>
              {messaggi}
              {daauthDichiarato && !daauthUrl && (
                <div className="avviso" role="status">
                  Con Microsoft si entra solo aprendo DA-IPAM col suo nome (per esempio da-ipam.domarc.it), non dall&apos;indirizzo IP.
                </div>
              )}
              {domarcErrore && <div className="errore" role="alert">{domarcErrore}</div>}
              {daauthUrl && (
                <ConMicrosoft inCorso={domarcInCorso} onClick={() => void entraConDomarc(true, daauthUrl)} />
              )}
              <form onSubmit={passoUno}>
                <Campo etichetta="Nome utente" id="username" name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} />
                <Campo etichetta="Password" id="password" name="password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="submit" className={daauthUrl ? "bottone-riserva" : "bottone-primario"} disabled={loading || bloccato}>
                  {loading ? "Verifica in corso…" : "Entra"}
                </button>
              </form>
            </>
          )}

          {fase.tipo === "codice" && (
            <form onSubmit={passoCodice}>
              <h2 className="titolo">Verifica in due passaggi</h2>
              {messaggi}
              {conRecupero ? (
                <>
                  <p className="spiega">Scrivi uno dei codici di recupero stampati per <b>{username}</b>. Ognuno vale una volta.</p>
                  <Campo
                    etichetta="Codice di recupero"
                    id="codice-recupero"
                    name="codice"
                    autoFocus
                    required
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={24}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    value={codice}
                    onChange={(e) => setCodice(e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ""))}
                  />
                </>
              ) : (
                <>
                  <p className="spiega">Scrivi il codice a 6 cifre che mostra l&apos;app di autenticazione per <b>{username}</b>.</p>
                  <CampoCodice valore={codice} onCambia={setCodice} />
                </>
              )}
              <button
                type="submit"
                className="bottone-primario"
                disabled={loading || bloccato || codice.replace(/[\s-]/g, "").length !== (conRecupero ? 16 : 6)}
              >
                {loading ? "Verifica in corso…" : "Entra"}
              </button>
              <button type="button" className="bottone-testo" onClick={() => { setConRecupero((v) => !v); setCodice(""); setError(""); }}>
                {conRecupero ? "Usa il codice dell'app" : "Non hai il telefono? Usa un codice di recupero"}
              </button>
              <button type="button" className="bottone-testo" onClick={indietro}>← Indietro</button>
            </form>
          )}

          {fase.tipo === "attivazione" && (
            <form onSubmit={passoCodice}>
              <h2 className="titolo">Attiva la verifica in due passaggi</h2>
              {messaggi}
              <p className="spiega">L&apos;amministratore l&apos;ha richiesta per <b>{username}</b>. Serve una volta sola.</p>
              <ol className="passi">
                <li>Apri l&apos;app di autenticazione sul telefono (Microsoft Authenticator, Google Authenticator…).</li>
                <li>Inquadra il QR, oppure inserisci a mano il codice qui sotto.</li>
                <li>Scrivi il codice a 6 cifre che compare nell&apos;app.</li>
              </ol>
              <div className="qr">
                <img src={fase.qr} alt="QR da inquadrare con l'app di autenticazione" width={200} height={200} />
                <code title="Codice da inserire a mano nell'app">{fase.segreto.replace(/(.{4})/g, "$1 ").trim()}</code>
              </div>
              <p className="spiega">Il QR vale 10 minuti: se scade, torna indietro e rientra.</p>
              <CampoCodice valore={codice} onCambia={setCodice} />
              <button type="submit" className="bottone-primario" disabled={loading || bloccato || codice.replace(/\s/g, "").length !== 6}>
                {loading ? "Verifica in corso…" : "Attiva ed entra"}
              </button>
              <button type="button" className="bottone-testo" onClick={indietro}>← Indietro</button>
            </form>
          )}
        </>
      )}
    </PaginaAccesso>
  );
}

/** Campo del codice: 6 cifre, tastiera numerica sul telefono, compilabile dall'app (one-time-code). */
function CampoCodice({ valore, onCambia }: { valore: string; onCambia: (v: string) => void }) {
  return (
    <Campo
      etichetta="Codice a 6 cifre"
      className="codice"
      id="codice"
      name="codice"
      autoFocus
      required
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={7}
      placeholder="123 456"
      value={valore}
      onChange={(e) => onCambia(e.target.value.replace(/[^\d ]/g, ""))}
    />
  );
}
