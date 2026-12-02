/**
 * Le parole del pannello ESET (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4): da codice ESET a parola
 * italiana. Modulo puro, entra anche nel browser (non tocca il database).
 */

export type Livello = "critica" | "alta" | "media" | "bassa" | "info" | "—";

/** Gravità di vulnerabilità, incidenti e rilevamenti: ESET usa prefissi diversi, la parola finale è la stessa. */
export function livello(g: string | null | undefined): Livello {
  const s = (g ?? "").toUpperCase();
  if (!s) return "—";
  if (s.includes("CRITICAL")) return "critica";
  if (s.includes("HIGH")) return "alta";
  if (s.includes("MEDIUM")) return "media";
  if (s.includes("LOW")) return "bassa";
  if (s.includes("INFO")) return "info";
  return "—";
}

export const ORDINE_LIVELLO: Record<Livello, number> = { critica: 0, alta: 1, media: 2, bassa: 3, info: 4, "—": 5 };

const CATEGORIE: Record<string, string> = {
  DETECTION_CATEGORY_WEB_ACCESS: "Sito bloccato",
  DETECTION_CATEGORY_ANTIVIRUS: "Antivirus",
  DETECTION_CATEGORY_FIREWALL: "Firewall",
  DETECTION_CATEGORY_FIREWALL_RULE: "Firewall",
  DETECTION_CATEGORY_CORRELATION_RULE: "Regola di correlazione",
  DETECTION_CATEGORY_HIPS: "HIPS",
  DETECTION_CATEGORY_DEVICE_CONTROL: "Controllo dispositivi",
  DETECTION_CATEGORY_EMAIL: "Posta",
  DETECTION_CATEGORY_ANTISPAM: "Antispam",
  DETECTION_CATEGORY_BLOCKED_FILE: "File bloccato",
  DETECTION_CATEGORY_RANSOMWARE_SHIELD: "Ransomware",
  DETECTION_CATEGORY_EDR: "EDR",
  DETECTION_CATEGORY_NETWORK_PROTECTION: "Protezione di rete",
};

/** Il tipo di una riga dell'elenco unico «incidenti e rilevamenti». */
export function tipoRilevamento(categoria: string | null | undefined): string {
  if (!categoria) return "Rilevamento";
  return CATEGORIE[categoria] ?? minuscolo(categoria.replace(/^DETECTION_CATEGORY_/, ""));
}

const STATI_INCIDENTE: Record<string, string> = {
  INCIDENT_STATUS_OPEN: "aperto",
  INCIDENT_STATUS_IN_PROGRESS: "in lavorazione",
  INCIDENT_STATUS_WAITING_FOR_INPUT: "in attesa",
  INCIDENT_STATUS_CLOSED: "chiuso",
  INCIDENT_STATUS_RESOLVED: "risolto",
};
export const STATI_INCIDENTE_APERTI = ["INCIDENT_STATUS_OPEN", "INCIDENT_STATUS_IN_PROGRESS", "INCIDENT_STATUS_WAITING_FOR_INPUT"] as const;

export function statoIncidente(s: string | null | undefined): string {
  if (!s) return "—";
  return STATI_INCIDENTE[s] ?? minuscolo(s.replace(/^INCIDENT_STATUS_/, ""));
}

export function categoriaPatch(c: string | null | undefined): string {
  if (!c) return "—";
  if (c === "PATCH_CATEGORY_SECURITY_UPDATE") return "sicurezza";
  if (c === "PATCH_CATEGORY_REGULAR_UPDATE") return "normale";
  return minuscolo(c.replace(/^PATCH_CATEGORY_/, ""));
}

/** Lo stato che ESET dà alla macchina: «ok» o la parola del problema. */
export function statoMacchina(s: string | null | undefined): string {
  if (!s) return "—";
  if (s === "DEVICE_FUNCTIONALITY_STATUS_OK") return "ok";
  if (s === "DEVICE_FUNCTIONALITY_STATUS_ATTENTION_REQUIRED") return "attenzione richiesta";
  if (s === "DEVICE_FUNCTIONALITY_STATUS_ATTENTION_RECOMMENDED") return "attenzione consigliata";
  return minuscolo(s.replace(/^DEVICE_FUNCTIONALITY_STATUS_/, ""));
}

function minuscolo(s: string): string {
  return s.replace(/_/g, " ").toLowerCase();
}
