/**
 * Le quattro rotte aperte dal solo codice dell'invito (10/12/2026, ADR 0047): script, pacchetto, avanzamento,
 * registrazione. Sono le uniche rotte del traffico SENZA sessione; `auth.config.ts` apre solo il loro prefisso.
 *
 * Regole da non rompere:
 * - prima il freno (10 richieste al minuto per indirizzo, poi 429), poi il codice;
 * - codice sbagliato, scaduto, usato, annullato: la stessa risposta 404, senza dire quale;
 * - i gettoni della sonda entrano e basta: non tornano in una risposta, non vanno nei log, si salvano cifrati;
 * - la sonda si salva solo se risponde a `/v1/stato` all'indirizzo DELL'INVITO sull'impronta che dichiara;
 * - collector e chiusura dell'invito nella stessa transazione: lo stesso codice non registra due sonde.
 */
import { createHash, X509Certificate } from "node:crypto";
import { execFile } from "node:child_process";
import { z } from "zod";
import { esiste, leggiFile, unisci } from "@/lib/percorsi";
import { attesaRateLimitMs, checkRateLimit } from "@/lib/rate-limit";
import { indirizzoRichiesta } from "@/lib/vetrina/freno";
import { collectorGet, ImprontaCambiata, normalizzaImpronta } from "./collector-client";
import { creaCollector, dbTraffico, type Lettore, type StatoCollector } from "./lettura";
import { chiudiInvito, chiudiPreparazione, passoInvito, PORTA_SONDA, soloIndirizzo, type Invito } from "./inviti";
import { conInvito } from "./invito-tenant";
import { inviaRegole, type RisultatoInvio } from "./regole";

export const RICHIESTE_AL_MINUTO = 10;
const MINUTO_MS = 60_000;
const SEGNO_DATI = "# @DATI_INVITO@";
const INTESTAZIONI = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } as const;

/** La risposta a ogni codice che non vale. Sempre la stessa: chi prova non impara se era scaduto, usato o inventato. */
function nonTrovato(): Response {
  return Response.json({ error: "Non trovato" }, { status: 404, headers: INTESTAZIONI });
}
function errore(stato: number, testo: string): Response {
  return Response.json({ error: testo }, { status: stato, headers: INTESTAZIONI });
}

/** Null se la richiesta passa; altrimenti il 429 da restituire. Conta ogni richiesta, buona o no. */
function freno(req: Request): Response | null {
  const chiave = `invito:${indirizzoRichiesta(req.headers)}`;
  if (checkRateLimit(chiave, RICHIESTE_AL_MINUTO, MINUTO_MS)) return null;
  const secondi = Math.max(1, Math.ceil(attesaRateLimitMs(chiave, RICHIESTE_AL_MINUTO, MINUTO_MS) / 1000));
  return Response.json({ error: "Troppe richieste: riprova fra un minuto" }, { status: 429, headers: { ...INTESTAZIONI, "Retry-After": String(secondi) } });
}

/** Il certificato del proxy che sta davanti a IPAM sulle appliance e sull'hub (`appliance-nginx`, Deploy-Appliance). */
export const CERT_DEL_PROXY = "/opt/appliance-stack/nginx/cert/server.crt";

/**
 * Il certificato che vede chi si collega a IPAM, nell'ordine: `TLS_CERT` (IPAM serve HTTPS da sé), `IPAM_CERT_PUBBLICO`
 * (un proxy fatto a mano), il certificato del proxy delle appliance. Scoperto il 10/12/2026 alla prova vera: né l'hub
 * né l'appliance di laboratorio hanno `TLS_CERT`, davanti c'è nginx col suo certificato, ed è quello che il nodo vede.
 */
function certificatoPubblico(): string | null {
  for (const file of [process.env.TLS_CERT, process.env.IPAM_CERT_PUBBLICO, CERT_DEL_PROXY]) {
    if (file && esiste(file)) return file;
  }
  return null;
}

/**
 * L'impronta della chiave pubblica di IPAM come la vuole `curl --pinnedpubkey` (SHA-256 del DER SPKI, in base64).
 * Si rilegge a ogni richiesta: un certificato rinnovato con una chiave nuova vale dal comando successivo.
 * Null se IPAM non ha un certificato leggibile: senza, il comando non si genera.
 */
export function improntaChiaveIpam(): string | null {
  const file = certificatoPubblico();
  if (!file) return null;
  try {
    const der = new X509Certificate(leggiFile(file)).publicKey.export({ type: "spki", format: "der" });
    return createHash("sha256").update(der).digest("base64");
  } catch {
    return null;
  }
}

/** `host` o `host:porta` scritto in modo innocuo (finisce in un comando e in uno script), o null. */
export function hostValido(testo: string | null): string | null {
  const h = (testo ?? "").trim();
  return /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?(:\d{1,5})?$/.test(h) ? h : null;
}
/** L'host con cui chi chiede ha raggiunto IPAM (dietro nginx: quello che nginx inoltra). */
export function hostRichiesta(h: { get(nome: string): string | null }): string | null {
  return hostValido(h.get("x-forwarded-host")?.split(",")[0] ?? h.get("host"));
}

/** Il codice come si scrive: maiuscolo, a gruppi di quattro. Solo per codici già riconosciuti. */
function codiceScritto(codice: string): string {
  const c = codice.toUpperCase().replace(/-/g, "");
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}

/**
 * Il comando da incollare sul nodo. Null se l'host non è scrivibile in un comando.
 * `-k` insieme a `--pinnedpubkey`: il certificato di IPAM è di solito autofirmato e curl, senza `-k`, lo rifiuterebbe
 * prima ancora di guardare la chiave. Con `-k` la catena non si controlla ma la chiave pubblica sì, ed è lei che
 * dice «questo è quell'IPAM»: a un server con un'altra chiave curl non manda e non scarica niente (provato in
 * `collector-traffico/tests/prova-installa-da-ipam.sh`).
 */
export function comandoInvito(codice: string, host: string, pin: string): string | null {
  const h = hostValido(host);
  if (!h || !/^[A-Za-z0-9+/=]{40,50}$/.test(pin)) return null;
  return `curl -fsSk --pinnedpubkey 'sha256//${pin}' https://${h}/api/traffico/sonde/invito/${codiceScritto(codice)}/script | bash`;
}

/** Fra apici singoli per la shell. I valori sono già validati: questo è il secondo recinto. */
const apici = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;

function cartellaCollector(): string {
  return unisci(process.cwd(), "collector-traffico");
}

/** GET …/script — lo script d'installazione coi dati dell'invito scritti in testa. Segna il passo 1. */
export async function scriptInvito(codice: string, req: Request): Promise<Response> {
  const fermo = freno(req);
  if (fermo) return fermo;
  const pin = improntaChiaveIpam();
  const host = hostRichiesta(req.headers);
  if (!pin || !host) return nonTrovato();
  const testo = conInvito(codice, (invito) => {
    let modello: string;
    // Una sonda nuova, o una che c'è già da preparare a ospitare honeypot (28/12/2026).
    const file = invito.tipo === "esche" ? ["esche", "prepara-da-ipam.sh"] : ["proxmox", "installa-da-ipam.sh"];
    try {
      modello = leggiFile(unisci(cartellaCollector(), ...file)).toString("utf8");
    } catch {
      console.error(`[traffico] invito: manca collector-traffico/${file.join("/")}`);
      return null;
    }
    if (!modello.includes(SEGNO_DATI)) return null;
    const dati = [
      `IPAM_URL=${apici(`https://${host}`)}`,
      `IPAM_PIN=${apici(`sha256//${pin}`)}`,
      `CODICE=${apici(codiceScritto(codice))}`,
      `TIPO=${apici(invito.tipo)}`,
      `NOME=${apici(invito.nome)}`,
      `INDIRIZZO=${apici(invito.indirizzo)}`,
      `GATEWAY=${apici(invito.gateway)}`,
      `VLAN_FUORI=${apici(invito.vlan_fuori.join(" "))}`,
      `ESPORTATORI=${apici(invito.esportatori.join(","))}`,
      `OSPITA_ESCHE=${apici(invito.esche ? "1" : "")}`,
    ].join("\n");
    passoInvito(invito.id, 1);
    return modello.replace(SEGNO_DATI, dati);
  });
  if (!testo) return nonTrovato();
  return new Response(testo, { status: 200, headers: { ...INTESTAZIONI, "Content-Type": "text/x-shellscript; charset=utf-8" } });
}

/** `collector-traffico/` in un tar.gz, senza prove né banco. Lo fa `tar`, senza shell. */
function impacchetta(): Promise<Buffer> {
  return new Promise((ok, ko) => {
    execFile(
      "tar",
      ["-czf", "-", "-C", process.cwd(), "--exclude=collector-traffico/tests", "--exclude=collector-traffico/banco", "--exclude=__pycache__", "--exclude=.DS_Store", "collector-traffico"],
      { encoding: "buffer", maxBuffer: 32 * 1024 * 1024, env: { ...process.env, COPYFILE_DISABLE: "1" } },
      (e, uscita) => (e ? ko(e) : ok(uscita)),
    );
  });
}

/** GET …/pacchetto — il collector di questa installazione, da scaricare sul nodo e dentro la sonda. */
export async function pacchettoInvito(codice: string, req: Request): Promise<Response> {
  const fermo = freno(req);
  if (fermo) return fermo;
  if (conInvito(codice, () => true) !== true) return nonTrovato();
  try {
    const pacchetto = await impacchetta();
    return new Response(new Uint8Array(pacchetto), {
      status: 200,
      headers: { ...INTESTAZIONI, "Content-Type": "application/gzip", "Content-Disposition": 'attachment; filename="collector-traffico.tar.gz"' },
    });
  } catch (e) {
    console.error("[traffico] invito: pacchetto non costruito:", e instanceof Error ? e.message : "errore");
    return errore(500, "Pacchetto del collector non disponibile");
  }
}

async function corpo(req: Request): Promise<unknown> {
  try {
    return (await req.json()) as unknown;
  } catch {
    return null;
  }
}

const Passo = z.object({ passo: z.number().int().min(1).max(4), errore: z.string().max(300).optional() });

/** POST …/passo `{ passo: 1..4, errore? }` — il nodo dice dov'è arrivato, o dove si è fermato. */
export async function passoDaNodo(codice: string, req: Request): Promise<Response> {
  const fermo = freno(req);
  if (fermo) return fermo;
  const letto = await corpo(req);
  const esito = conInvito(codice, (invito) => {
    const dati = Passo.safeParse(letto);
    if (!dati.success) return "non_valido" as const;
    passoInvito(invito.id, dati.data.passo, dati.data.errore);
    if (invito.tipo === "esche" && dati.data.passo === 4 && dati.data.errore === undefined) chiudiPreparazione(invito.id);
    return "fatto" as const;
  });
  if (esito === null) return nonTrovato();
  if (esito === "non_valido") return errore(400, "Dati non validi");
  return Response.json({ ok: true }, { headers: INTESTAZIONI });
}

const Registra = z.object({
  impronta: z.string().trim().min(64).max(100),
  gettone: z.string().trim().min(16).max(200),
  gettone_scrittura: z.string().trim().min(16).max(200),
  /** L'indirizzo che la sonda dice di avere: serve solo a dirle che non è quello dell'invito. Non si usa per chiamarla. */
  indirizzo: z.string().trim().max(45).optional(),
});

class InvitoChiuso extends Error {}
class GiaRegistrata extends Error {}

/** Esiti dell'invio delle regole che non sono un guasto: mandate, o niente da mandare. */
const REGOLE_A_POSTO = new Set<RisultatoInvio["esito"]>(["in_applicazione", "senza_scelte", "senza_suricata", "versione_non_maggiore"]);

export interface DipendenzeRegistra {
  leggi?: Lettore;
  invia?: (collectorId: number) => Promise<RisultatoInvio>;
}

/**
 * POST …/registra `{ impronta, gettone, gettone_scrittura }` — la sonda si registra da sola. IPAM la richiama
 * all'indirizzo dell'invito sull'impronta dichiarata; solo se risponde la salva e chiude l'invito, insieme.
 * Poi le manda le regole: l'esito va nel passo 5 e non fa fallire la registrazione.
 */
export async function registraSonda(codice: string, req: Request, d: DipendenzeRegistra = {}): Promise<Response> {
  const fermo = freno(req);
  if (fermo) return fermo;
  const leggi = d.leggi ?? collectorGet;
  const invia = d.invia ?? ((id: number) => inviaRegole(id));
  const letto = await corpo(req);
  const esito = await conInvito(codice, (invito) => registra(invito, letto, leggi, invia));
  return esito ?? nonTrovato();
}

async function registra(invito: Invito, letto: unknown, leggi: Lettore, invia: (id: number) => Promise<RisultatoInvio>): Promise<Response> {
  if (invito.tipo === "esche") return nonTrovato(); // prepara una sonda che c'è già: con quel codice non se ne registra un'altra
  const dati = Registra.safeParse(letto);
  if (!dati.success) return errore(400, "Dati non validi");
  const impronta = normalizzaImpronta(dati.data.impronta);
  if (impronta.length !== 64) return errore(400, "L'impronta SHA-256 del certificato ha 64 cifre esadecimali");
  const ip = soloIndirizzo(invito.indirizzo);
  if (dati.data.indirizzo !== undefined && dati.data.indirizzo !== ip) {
    passoInvito(invito.id, 4, "La sonda ha un indirizzo diverso da quello scritto nel codice");
    return errore(400, "L'indirizzo della sonda non è quello dell'invito");
  }
  const url = `https://${ip}:${PORTA_SONDA}`;
  const { gettone, gettone_scrittura } = dati.data;
  let stato: StatoCollector;
  try {
    stato = await leggi<StatoCollector>({ url, gettone, impronta }, "/v1/stato");
  } catch (e) {
    if (e instanceof ImprontaCambiata) {
      passoInvito(invito.id, 4, "Il certificato della sonda non corrisponde all'impronta che ha dichiarato");
      return errore(409, "Il certificato della sonda non corrisponde all'impronta dichiarata");
    }
    const testo = (e instanceof Error ? e.message : "La sonda non risponde").split(gettone).join("…").split(gettone_scrittura).join("…");
    passoInvito(invito.id, 4, `IPAM non raggiunge la sonda su ${ip}:${PORTA_SONDA}: ${testo}`);
    return errore(502, "IPAM non raggiunge la sonda al suo indirizzo");
  }
  const db = dbTraffico();
  let id: number;
  try {
    id = db.transaction(() => {
      // Prima l'invito: chi arriva secondo con lo stesso codice deve vedere il 404 di tutti, non «già registrata».
      if (!db.prepare("SELECT 1 FROM traffico_inviti WHERE id = ? AND stato = 'aperto'").get(invito.id)) throw new InvitoChiuso();
      if (db.prepare("SELECT 1 FROM traffico_collector WHERE url = ?").get(url)) throw new GiaRegistrata();
      const nuovo = creaCollector({ nome: invito.nome, sede: "", url, gettone, gettone_scrittura, impronta });
      if (!chiudiInvito(db, invito.id, nuovo)) throw new InvitoChiuso();
      // Lo stato di Suricata appena letto: senza, l'invio delle regole qui sotto la crederebbe una sonda senza Suricata.
      const suricata = typeof stato?.suricata === "string" && /^[a-z]{1,16}$/.test(stato.suricata) ? stato.suricata : null;
      db.prepare("UPDATE traffico_collector SET suricata = ? WHERE id = ?").run(suricata, nuovo);
      return nuovo;
    })();
  } catch (e) {
    if (e instanceof InvitoChiuso) return nonTrovato();
    if (e instanceof GiaRegistrata) {
      passoInvito(invito.id, 4, "A questo indirizzo c'è già una sonda registrata");
      return errore(409, "A questo indirizzo c'è già una sonda registrata");
    }
    console.error("[traffico] invito: registrazione non salvata:", e instanceof Error ? e.name : "errore");
    return errore(500, "Registrazione non salvata");
  }
  try {
    const r = await invia(id);
    if (REGOLE_A_POSTO.has(r.esito)) passoInvito(invito.id, 5);
    else passoInvito(invito.id, 5, `Regole non mandate: ${(r.errore ?? r.esito).split(gettone_scrittura).join("…")}`);
  } catch (e) {
    passoInvito(invito.id, 5, "Regole non mandate: errore di invio");
    console.error("[traffico] invito: regole non mandate:", e instanceof Error ? e.name : "errore");
  }
  return Response.json({ registrata: true }, { status: 201, headers: INTESTAZIONI });
}
