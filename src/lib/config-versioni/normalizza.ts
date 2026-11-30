/**
 * Versioni delle configurazioni (30/11/2026): testo normalizzato prima dell'impronta. Modulo puro.
 *
 * Due letture della stessa configurazione devono dare lo stesso testo, altrimenti ogni lettura sembra una versione
 * nuova: si tolgono le righe che cambiano da sole (l'intestazione dell'export MikroTik con data e ora) e si uniformano
 * i fine riga. Poi si mascherano i segreti: al loro posto un'impronta HMAC di 4 cifre esadecimali, così un segreto
 * cambiato si vede come riga cambiata ma non si legge.
 */
import crypto from "crypto";
import { ripulisciExport } from "@/lib/scheda/mikrotik";

export type MarcaConfigurazione = "mikrotik" | "stormshield";

/** Le marche da cui si sa leggere la configurazione. */
export function marcaConfigurazione(vendor: string | null | undefined): MarcaConfigurazione | null {
  return vendor === "mikrotik" || vendor === "stormshield" ? vendor : null;
}

/**
 * Nomi di campo che portano un segreto, in qualunque grafia delle marche (RouterOS `password=`, `secret=`,
 * `wpa2-pre-shared-key=`, `authentication-key=`, `private-key=`; ini Stormshield `Password=`, `PSK=`, `BindPassword=`).
 * Escono i nomi che lo sembrano soltanto (`public-key`, `key-exchange`, `rekey`).
 */
const SEGRETO = /(password|passwd|pwd|secret|psk|pre-?shared|passphrase|community|private-?key|auth(entication)?-?key|token|apikey|api-key|keytab)/i;
// `password-authentication` (RouterOS `/ip ssh`) è un'impostazione sì/no, non un segreto: si deve leggere (visto il 30/11 sul router vero).
// Visto il 30/11 su SNS EVA2: `PwdExpire`, `TokenTimeout`, `MsrpcGetusertoken` (protocollo), `kpasswd_udp` (porta) sono
// impostazioni, non segreti. Idem `UpdPwd` (politica No/Can/Must) e `MinTokenLifeSpan` (durata).
const NON_SEGRETO = /public|exchange|rekey|key-?size|keepalive|lifetime|lifespan|^updpwd$|^key$|-authentication$|timeout|retransmit|expire|counter|^msrpc|^kpasswd/i;
/** Campi «…Key» che sono segreti solo quando il valore è lungo: `ServerKey` di ./ldap (43 caratteri) sì, `MsbkrpBackupKey=Pass` no. */
const CHIAVE_SE_LUNGA = /key$/i;
const LUNGA = 16;

export function eCampoSegreto(nome: string, valore?: string): boolean {
  if (NON_SEGRETO.test(nome)) return false;
  if (SEGRETO.test(nome)) return true;
  const v = (valore ?? "").replace(/^"|"$/g, "");
  return CHIAVE_SE_LUNGA.test(nome) && v.length >= LUNGA && !/\s/.test(v);
}

/** `[mascherato 3fa1]`: 4 cifre di HMAC-SHA256 di campo e valore. */
export function maschera(chiave: Buffer, campo: string, valore: string): string {
  const h = crypto.createHmac("sha256", chiave).update(`${campo.toLowerCase()}\u0000${valore}`).digest("hex");
  return `[mascherato ${h.slice(0, 4)}]`;
}

const CAMPO_VALORE = /(^|[\s;,])([A-Za-z][A-Za-z0-9_.-]*)(\s*=\s*)("(?:[^"\\]|\\.)*"|[^\s;,]*)/g;
const GIA_MASCHERATO = /^"?\[mascherato( [0-9a-f]{4})?\]"?$/;

/**
 * Maschera i segreti di un testo: i valori dei campi segreti (`nome=valore`, valore vuoto lasciato com'è) e i blocchi
 * PEM di chiavi private, sostituiti da una riga sola.
 */
export function mascheraSegreti(testo: string, chiave: Buffer): { testo: string; mascherati: number } {
  let mascherati = 0;
  const righe = testo.split("\n");
  const out: string[] = [];
  let inChiave: string[] | null = null;
  for (const riga of righe) {
    if (inChiave) {
      inChiave.push(riga);
      if (/-----END [A-Z ]*PRIVATE KEY-----/.test(riga)) {
        out.push(`-----CHIAVE PRIVATA ${maschera(chiave, "pem", inChiave.join("\n"))}-----`);
        mascherati++;
        inChiave = null;
      }
      continue;
    }
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(riga)) {
      inChiave = [riga];
      continue;
    }
    out.push(riga.replace(CAMPO_VALORE, (tutto, prima: string, nome: string, uguale: string, valore: string) => {
      if (!eCampoSegreto(nome, valore) || valore === "" || valore === '""' || GIA_MASCHERATO.test(valore)) return tutto;
      mascherati++;
      return `${prima}${nome}${uguale}${maschera(chiave, nome, valore)}`;
    }));
  }
  // Un blocco PEM non chiuso (testo troncato) non si mostra.
  if (inChiave) {
    out.push(`-----CHIAVE PRIVATA ${maschera(chiave, "pem", inChiave.join("\n"))} (troncata)-----`);
    mascherati++;
  }
  return { testo: out.join("\n"), mascherati };
}

/** Fine riga uniformi, niente spazi in coda, una sola riga vuota finale. */
function uniforma(testo: string): string {
  return testo.replace(/\r\n?/g, "\n").split("\n").map((r) => r.replace(/[ \t]+$/, "")).join("\n").replace(/\n+$/, "") + "\n";
}

export interface ConfigurazioneNormalizzata {
  testo: string;
  /** SHA-256 esadecimale del testo normalizzato e mascherato: l'identità della versione. */
  impronta: string;
  righe: number;
  mascherati: number;
  /** Sezioni tolte perché portano accessi (MikroTik: script e scheduler del backup). */
  tolte: string[];
}

/**
 * Export MikroTik (`/export`): via la riga «# 2026-11-30 17:00:00 by RouterOS 7.24.5» (cambia a ogni lettura),
 * via `/system script` e `/system scheduler` come nello scarico di oggi (`ripulisciExport`), segreti mascherati.
 */
export function normalizzaMikrotik(exportGrezzo: string, chiave: Buffer): ConfigurazioneNormalizzata {
  const senzaData = uniforma(exportGrezzo).split("\n").filter((r) => !/^#\s.*\bby RouterOS\b/i.test(r)).join("\n");
  const pulito = ripulisciExport(senzaData);
  return chiudi(pulito.testo, chiave, pulito.tolte);
}

/** Stormshield: i file di `/usr/Firewall/ConfigFiles` concatenati, ognuno sotto «### ./percorso». */
export function normalizzaStormshield(grezzo: string, chiave: Buffer): ConfigurazioneNormalizzata {
  return chiudi(uniforma(grezzo), chiave, []);
}

function chiudi(testo: string, chiave: Buffer, tolte: string[]): ConfigurazioneNormalizzata {
  const m = mascheraSegreti(uniforma(testo), chiave);
  const finale = m.testo;
  return {
    testo: finale,
    impronta: crypto.createHash("sha256").update(finale).digest("hex"),
    righe: finale === "\n" ? 0 : finale.replace(/\n$/, "").split("\n").length,
    mascherati: m.mascherati,
    tolte,
  };
}

export function normalizza(marca: MarcaConfigurazione, grezzo: string, chiave: Buffer): ConfigurazioneNormalizzata {
  return marca === "mikrotik" ? normalizzaMikrotik(grezzo, chiave) : normalizzaStormshield(grezzo, chiave);
}

export { intestazione } from "./sezioni";
