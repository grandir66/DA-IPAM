/**
 * Regole di correzione delle altre falle seguite (14/12/2026), dalle fonti ufficiali lette quel giorno:
 * - IIS2Bleed CVE-2026-145705: aggiornamenti Windows dell'8/12 (KB per versione); colpisce 2019, 2022, 2025, Win10 1809/21H2/22H2, Win11.
 * - IIS percorso equivalente CVE-2026-105519: aggiornamento fuori ciclo del 10/12, cumulativo (contiene anche l'8/12).
 *   https://www.microsoft.com/en-us/msrc/blog/2026/12/customer-guidance-for-the-out-of-band-iis-security-update-cve-2026-105519
 * - Exchange OWA CVE-2026-145693: nessuna correzione al 14/12, solo la mitigazione di Microsoft.
 * - PHP2Shell CVE-2026-109618/109619: corretti 8.2.35, 8.3.36, 8.4.27, 8.5.12; 7.4-8.1 solo coi pacchetti della distribuzione.
 * - Java4Shell CVE-2026-114938: corretti 17.0.21.1, 21.0.13.1, 25.0.5.1, 27.0.1.1 (Oracle/OpenJDK); 8 e 11 non colpiti.
 * - FortiManager CVE-2026-147577 (FG-IR-26-290): colpiti 8.0.1-8.0.2 e 7.6.8; corretti 8.0.3 e 7.6.9.
 * - MikroTik RouterOS SSH CVE-2026-67279/86060/67276 (avviso di settembre 2026): corretti 7.24.2, 7.23.4 (long-term), 6.49.21.
 *   https://mikrotik.com/supportsec/september-2026-vulnerability/
 * Mai un KB o una versione inventati: fuori da queste tabelle l'esito è «non si sa».
 */
import type { Esito, Verdetto } from "./regola-nemesiis";

export type { Esito, Verdetto };

/** Aggiornamento fuori ciclo del 10/12 per build di Windows (server e client). */
const KB_OOB: Record<string, string[]> = {
  "26100": ["KB5143580", "KB5143588", "KB5143579", "KB5143587"], "26200": ["KB5143579", "KB5143587"], "26300": ["KB5143579", "KB5143587"],
  "28000": ["KB5143578"], "20348": ["KB5143584"], "17763": ["KB5143582"], "14393": ["KB5143581"], "19044": ["KB5143583"], "19045": ["KB5143583"],
};
/** Aggiornamento dell'8/12 che corregge IIS2Bleed. */
const KB_IIS2BLEED: Record<string, string[]> = {
  "26100": ["KB5134635", "KB5134633", "KB5135566", "KB5135659"], "26200": ["KB5135566", "KB5135659"], "26300": ["KB5135566", "KB5135659"],
  "28000": ["KB5135564"], "20348": ["KB5133464"], "17763": ["KB5134640"], "19044": ["KB5134642"], "19045": ["KB5134642"],
};
/** Build minimi noti (UBR) dell'aggiornamento del 10/12: un cumulativo successivo li supera. */
const UBR_OOB: Record<string, number> = { "20348": 6019 };

export interface LetturaKb { build: string | null; ubr: number | null; iis: boolean; kb: string[] }

function haUno(l: LetturaKb, lista: string[] | undefined): boolean {
  const kb = new Set(l.kb.map((k) => k.toUpperCase()));
  return !!lista?.some((k) => kb.has(k));
}

export function verdettoIisPercorso(l: LetturaKb): Verdetto {
  if (!l.iis) return { esito: "non_riguarda", motivo: "IIS non è installato", rimedio: null };
  const kb = l.build ? KB_OOB[l.build] : undefined;
  if (!kb) return { esito: "non_si_sa", motivo: `Nessun aggiornamento noto per il build ${l.build ?? "?"}`, rimedio: null };
  if (haUno(l, kb) || (l.build && UBR_OOB[l.build] && (l.ubr ?? 0) >= UBR_OOB[l.build])) return { esito: "corretto", motivo: `${kb[0]} installato`, rimedio: null };
  return { esito: "colpito", motivo: `Manca ${kb[0]} (aggiornamento IIS del 10/12)`, rimedio: `Installare ${kb[0]} e riavviare: contiene anche l'aggiornamento di Windows dell'8/12` };
}

export function verdettoIis2Bleed(l: LetturaKb): Verdetto {
  if (!l.iis) return { esito: "non_riguarda", motivo: "IIS non è installato", rimedio: null };
  if (l.build === "14393") return { esito: "non_riguarda", motivo: "Windows 2016 non è fra i sistemi colpiti", rimedio: null };
  const kb = l.build ? KB_IIS2BLEED[l.build] : undefined;
  if (!kb) return { esito: "non_si_sa", motivo: `Nessun aggiornamento noto per il build ${l.build ?? "?"}`, rimedio: null };
  const oob = l.build ? KB_OOB[l.build] : undefined;
  if (haUno(l, kb) || haUno(l, oob) || (l.build && UBR_OOB[l.build] && (l.ubr ?? 0) >= UBR_OOB[l.build])) return { esito: "corretto", motivo: "Aggiornamento di dicembre installato", rimedio: null };
  return { esito: "colpito", motivo: `Manca ${kb[0]} (aggiornamento di Windows dell'8/12)`, rimedio: `Installare ${oob?.[0] ?? kb[0]} e riavviare, poi cambiare le machineKey (web.config può essere stato letto)` };
}

export function verdettoOwa(exchange: boolean): Verdetto {
  if (!exchange) return { esito: "non_riguarda", motivo: "Exchange non è installato", rimedio: null };
  return { esito: "senza_correzione", motivo: "Microsoft non ha ancora pubblicato la correzione", rimedio: "Applicare la mitigazione di Microsoft per CVE-2026-145693 (servizio di mitigazione di Exchange attivo) o togliere OWA da internet" };
}

function num(v: string): number[] | null {
  const m = /(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0)] : null;
}
function minore(a: number[], b: number[]): boolean {
  for (let i = 0; i < 4; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

const PHP_CORRETTI: Record<string, number[]> = { "8.2": [8, 2, 35], "8.3": [8, 3, 36], "8.4": [8, 4, 27], "8.5": [8, 5, 12] };

/** `versione` come la stampa `php -v` («PHP 8.2.20 (cli)…»); null = PHP non trovato. */
export function verdettoPhp(versione: string | null): Verdetto {
  if (!versione) return { esito: "non_riguarda", motivo: "PHP non trovato", rimedio: null };
  const p = num(versione);
  if (!p) return { esito: "non_si_sa", motivo: `Versione di PHP non letta: ${versione.slice(0, 60)}`, rimedio: null };
  const ramo = `${p[0]}.${p[1]}`;
  const min = PHP_CORRETTI[ramo];
  if (min) return minore(p, min) ? { esito: "colpito", motivo: `PHP ${p.slice(0, 3).join(".")}`, rimedio: `Aggiornare PHP a ${min.join(".")} o successivo` } : { esito: "corretto", motivo: `PHP ${p.slice(0, 3).join(".")}`, rimedio: null };
  if (p[0] > 8 || (p[0] === 8 && p[1] > 5)) return { esito: "corretto", motivo: `PHP ${ramo}`, rimedio: null };
  if (p[0] === 7 && p[1] === 4 || p[0] === 8) return { esito: "non_si_sa", motivo: `PHP ${p.slice(0, 3).join(".")} fuori supporto: corretto solo se il pacchetto della distribuzione ha la patch`, rimedio: "Controllare l'avviso della distribuzione o passare a PHP 8.2.35 o successivo" };
  return { esito: "senza_correzione", motivo: `PHP ${p.slice(0, 3).join(".")}: nessuna correzione`, rimedio: "Passare a PHP 8.2.35 o successivo" };
}

const JAVA_CORRETTI: Record<number, number[]> = { 17: [17, 0, 21, 1], 21: [21, 0, 13, 1], 25: [25, 0, 5, 1], 27: [27, 0, 1, 1] };

/** `versione` come la stampa `java -version` («openjdk version "17.0.21.0.3" …»); null = Java non trovato. */
export function verdettoJava(versione: string | null): Verdetto {
  if (!versione) return { esito: "non_riguarda", motivo: "Java non trovato", rimedio: null };
  const m = /version "([^"]+)"/.exec(versione);
  const testo = m?.[1] ?? versione;
  if (/^1\.8|^8\b|^11\b|^11\./.test(testo)) return { esito: "non_riguarda", motivo: `Java ${testo}: linea non colpita`, rimedio: null };
  const p = num(testo);
  if (!p) return { esito: "non_si_sa", motivo: `Versione di Java non letta: ${testo.slice(0, 40)}`, rimedio: null };
  const min = JAVA_CORRETTI[p[0]];
  if (!min) return { esito: "non_si_sa", motivo: `Java ${testo}: linea non nell'avviso`, rimedio: null };
  return minore(p, min)
    ? { esito: "colpito", motivo: `Java ${testo}`, rimedio: `Aggiornare a ${min.join(".")} (build Oracle/OpenJDK del 17/11); in attesa, avviare la JVM con -XX:-UseBASE64Intrinsics` }
    : { esito: "corretto", motivo: `Java ${testo}`, rimedio: null };
}

/** Versione di FortiManager come la riporta l'apparato («v7.6.8», «8.0.2»). */
export function verdettoFortiManager(versione: string | null): Verdetto {
  const p = versione ? num(versione) : null;
  if (!p) return { esito: "non_si_sa", motivo: "Versione di FortiManager non nota", rimedio: null };
  const v = p.slice(0, 3).join(".");
  if ((p[0] === 8 && p[1] === 0 && (p[2] === 1 || p[2] === 2)) || (p[0] === 7 && p[1] === 6 && p[2] === 8)) {
    return { esito: "colpito", motivo: `FortiManager ${v}`, rimedio: `Aggiornare a ${p[0] === 8 ? "8.0.3" : "7.6.9"} o successivo (FG-IR-26-290); non tornare indietro` };
  }
  return { esito: "non_riguarda", motivo: `FortiManager ${v}: non fra le versioni colpite`, rimedio: null };
}

const PESO: Record<Esito, number> = { colpito: 5, senza_correzione: 4, da_riavviare: 3, non_si_sa: 2, corretto: 1, non_riguarda: 0 };

/** L'esito peggiore fra più falle: è quello che si mostra in riga. */
export function peggiore(verdetti: Verdetto[]): Verdetto {
  return verdetti.reduce((a, b) => (PESO[b.esito] > PESO[a.esito] ? b : a), { esito: "non_riguarda", motivo: "Nessuna delle falle seguite lo riguarda", rimedio: null } as Verdetto);
}

/** RouterOS come lo scrive l'IPAM in `firmware` («7.24.8 (long-term)», «7.25.3»). */
export function verdettoRouterOsSsh(versione: string | null): Verdetto {
  const p = versione ? num(versione) : null;
  if (!p) return { esito: "non_si_sa", motivo: "Versione di RouterOS non letta: serve un accesso all'apparato", rimedio: null };
  const v = p.slice(0, 3).join(".");
  const colpito = p[0] === 7
    ? (p[1] < 23 || (p[1] === 23 && p[2] < 4) || (p[1] === 24 && p[2] < 2))
    : p[0] === 6 ? (p[1] < 49 || (p[1] === 49 && p[2] < 21)) : p[0] < 6;
  return colpito
    ? { esito: "colpito", motivo: `RouterOS ${v}`, rimedio: "Aggiornare RouterOS a 7.24.2 o successivo (o 7.23.4 long-term, 6.49.21 per la 6) e limitare SSH agli indirizzi di gestione" }
    : { esito: "corretto", motivo: `RouterOS ${v}`, rimedio: null };
}
