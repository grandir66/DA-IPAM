/**
 * La 2FA dei servizi salvata nell'archivio (Riccardo, 30/11/2026: «c'è una possibilità di memorizzare anche le 2fa di
 * un servizio?»). Si conserva come link `otpauth://totp/…` nel campo `otp`, il formato di KeePassXC, KeeWeb e
 * Keepass2Android (KeeWeb #1863: il link intero è quello che tutti leggono). Il codice del momento lo calcola il server:
 * il segreto non arriva mai al browser.
 *
 * Solo TOTP (a tempo): gli HOTP a contatore cambierebbero il file a ogni lettura. SHA1, SHA256, SHA512; 6-8 cifre;
 * periodo 15-120 s.
 */
import { createHmac } from "node:crypto";
import { base32Codifica, base32Decodifica } from "../accesso/totp";

export interface ParametriOtp {
  segreto: string;
  cifre: number;
  periodo: number;
  algoritmo: "SHA1" | "SHA256" | "SHA512";
  emittente: string;
  nome: string;
}

const ALGORITMI = new Set(["SHA1", "SHA256", "SHA512"]);

/** Un segreto base32 come lo scrive una persona: maiuscole, senza spazi né «=». `null` se non è base32 o è troppo corto. */
function segretoPulito(testo: string): string | null {
  const s = testo.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  if (!/^[A-Z2-7]{16,256}$/.test(s)) return null;
  try {
    return base32Decodifica(s).length >= 10 ? s : null;
  } catch {
    return null;
  }
}

/** Legge un link `otpauth://totp/…` oppure un segreto base32 nudo. `null` se non è una 2FA a tempo leggibile. */
export function leggiOtp(valore: string): ParametriOtp | null {
  const t = valore.trim();
  if (!/^otpauth:/i.test(t)) {
    const s = segretoPulito(t);
    return s ? { segreto: s, cifre: 6, periodo: 30, algoritmo: "SHA1", emittente: "", nome: "" } : null;
  }
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (u.host.toLowerCase() !== "totp") return null;
  const s = segretoPulito(u.searchParams.get("secret") ?? "");
  if (!s) return null;
  const cifre = Number(u.searchParams.get("digits") ?? "6");
  const periodo = Number(u.searchParams.get("period") ?? "30");
  const algoritmo = (u.searchParams.get("algorithm") ?? "SHA1").toUpperCase();
  if (!Number.isInteger(cifre) || cifre < 6 || cifre > 8) return null;
  if (!Number.isInteger(periodo) || periodo < 15 || periodo > 120) return null;
  if (!ALGORITMI.has(algoritmo)) return null;
  let etichetta = "";
  try {
    etichetta = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
  } catch {
    etichetta = "";
  }
  const [prima, dopo] = etichetta.includes(":") ? [etichetta.slice(0, etichetta.indexOf(":")), etichetta.slice(etichetta.indexOf(":") + 1)] : ["", etichetta];
  return { segreto: s, cifre, periodo, algoritmo: algoritmo as ParametriOtp["algoritmo"], emittente: (u.searchParams.get("issuer") ?? prima).slice(0, 80), nome: dopo.trim().slice(0, 120) };
}

/** Il link `otpauth://` da salvare: sempre completo, anche se la persona ha incollato il solo segreto. */
export function linkOtp(p: ParametriOtp, titolo: string): string {
  const nome = (p.nome || titolo || "voce").slice(0, 120);
  const etichetta = encodeURIComponent(p.emittente ? `${p.emittente}:${nome}` : nome);
  const q = new URLSearchParams({ secret: p.segreto, period: String(p.periodo), digits: String(p.cifre), algorithm: p.algoritmo });
  if (p.emittente) q.set("issuer", p.emittente);
  return `otpauth://totp/${etichetta}?${q.toString()}`;
}

/** Il codice del momento e quanti secondi gli restano. */
export function codiceOtp(p: ParametriOtp, oraMs: number): { codice: string; restano: number } {
  const passo = Math.floor(oraMs / 1000 / p.periodo);
  const contatore = Buffer.alloc(8);
  contatore.writeBigUInt64BE(BigInt(passo));
  const h = createHmac(p.algoritmo.toLowerCase(), base32Decodifica(p.segreto)).update(contatore).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return { codice: String(n % 10 ** p.cifre).padStart(p.cifre, "0"), restano: p.periodo - (Math.floor(oraMs / 1000) % p.periodo) };
}

/** Dai campi di KeePass 2.47+ (`TimeOtp-Secret-Base32`, `TimeOtp-Length`…) al link `otpauth://`; `null` se non ci sono. */
export function otpDaKeePass(campi: Record<string, string>, titolo: string): string | null {
  const grezzo = campi["TimeOtp-Secret-Base32"] ?? campi["TimeOtp-Secret"] ?? "";
  if (!grezzo) return null;
  const s = campi["TimeOtp-Secret-Base32"] ? segretoPulito(grezzo) : segretoPulito(base32Codifica(Buffer.from(grezzo, "utf8")));
  if (!s) return null;
  const cifre = Number(campi["TimeOtp-Length"] ?? "6");
  const periodo = Number(campi["TimeOtp-Period"] ?? "30");
  const alg = (campi["TimeOtp-Algorithm"] ?? "HMAC-SHA-1").toUpperCase().replace(/^HMAC-/, "").replace(/-/g, "");
  const p: ParametriOtp = { segreto: s, cifre: cifre >= 6 && cifre <= 8 ? cifre : 6, periodo: periodo >= 15 && periodo <= 120 ? periodo : 30, algoritmo: ALGORITMI.has(alg) ? (alg as ParametriOtp["algoritmo"]) : "SHA1", emittente: "", nome: "" };
  return linkOtp(p, titolo);
}
