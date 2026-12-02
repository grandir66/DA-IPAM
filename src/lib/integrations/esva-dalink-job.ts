/**
 * Il timer della lettura dei dati ESVA da DA-Link (02/12/2026), nella forma di quello ESET: un giro ogni ora, il
 * primo quattro minuti dopo l'avvio. DA-Link legge l'ESVA ogni 30 minuti.
 *
 * Senza `/etc/dalink/oggetto.env`, o con l'interruttore `esva.da_dalink` spento per il cliente (di serie lo è), il
 * giro si ferma prima di qualunque rete.
 */
import { leggiConfigDalink } from "../dalink/config";
import { richiestaDalink } from "../dalink/trasporto";
import { getTenantDb } from "../db-tenant";
import { clienteDellIstanza } from "./eset-dalink-job";
import { giroEsva, MAX_RISPOSTA_ESVA, PERCORSO_ESVA, type EsitoGiroEsva } from "./esva-dalink";

export const OGNI_MS = 60 * 60_000;
export const PRIMO_MS = 4 * 60_000;

export async function giroEsvaReale(): Promise<EsitoGiroEsva> {
  const cfg = leggiConfigDalink();
  if (cfg.stato !== "pronta") return { esito: "non_configurato", dettaglio: "nessuna configurazione DA-Link valida su questa istanza" };
  const cliente = clienteDellIstanza(cfg.codcli);
  if (!cliente) return { esito: "non_configurato", dettaglio: "il cliente di DA-Link non è fra quelli di questa istanza" };
  return giroEsva({
    db: getTenantDb(cliente),
    codcli: cfg.codcli,
    chiedi: () =>
      richiestaDalink(new URL(PERCORSO_ESVA, cfg.url), cfg.impronta, "GET", { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" }, undefined, {
        timeoutMs: 60_000,
        maxRisposta: MAX_RISPOSTA_ESVA,
      }),
  });
}

interface StatoTimer { inCorso: Promise<EsitoGiroEsva> | null; stop: (() => void) | null }
const CHIAVE = Symbol.for("da-ipam.esva.dalink-job");
function stato(): StatoTimer {
  const g = globalThis as unknown as Record<symbol, StatoTimer | undefined>;
  let s = g[CHIAVE];
  if (!s) {
    s = { inCorso: null, stop: null };
    g[CHIAVE] = s;
  }
  return s;
}

/** Mai due giri insieme: il timer e «Leggi adesso» passano di qui. */
export function leggiEsvaAdesso(giro: () => Promise<EsitoGiroEsva> = giroEsvaReale): Promise<EsitoGiroEsva> {
  const s = stato();
  if (s.inCorso) return s.inCorso;
  const p = (async () => giro())().finally(() => {
    if (stato().inCorso === p) stato().inCorso = null;
  });
  s.inCorso = p;
  return p;
}

export function avviaLetturaEsva(opz: { primoMs?: number; ogniMs?: number; giro?: () => Promise<EsitoGiroEsva> } = {}): () => void {
  const s = stato();
  if (s.stop) return s.stop;
  const tic = () => {
    leggiEsvaAdesso(opz.giro ?? giroEsvaReale)
      .then((e) => {
        if (e.esito === "ok") console.log(`[esva] da DA-Link: ${e.domini} domini, ${e.fermati} messaggi fermati`);
        else if (e.esito === "errore") console.error(`[esva] da DA-Link: ${e.dettaglio}`);
      })
      .catch((e: unknown) => console.error("[esva] giro fallito:", e instanceof Error ? e.message : "errore imprevisto"));
  };
  const primo = setTimeout(tic, opz.primoMs ?? PRIMO_MS);
  const ogni = setInterval(tic, opz.ogniMs ?? OGNI_MS);
  primo.unref?.();
  ogni.unref?.();
  const stop = () => {
    clearTimeout(primo);
    clearInterval(ogni);
    if (stato().stop === stop) stato().stop = null;
  };
  s.stop = stop;
  return stop;
}
