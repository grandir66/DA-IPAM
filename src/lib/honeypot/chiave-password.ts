/**
 * Le password provate sugli honeypot distribuiti (Riccardo, 28/12/2026: «sì a tutto»; regole dell'ADR 0046). La sonda le cifra
 * appena le vede con la chiave PUBBLICA di questa installazione e non le può rileggere; la privata sta solo qui, cifrata con la
 * chiave dell'installazione (`crypto.ts`). Arrivate in IPAM si ricifrano nel registro delle credenziali e seguono le sue regole:
 * solo amministratori, «Mostra» lascia traccia, si cancellano dopo i giorni scelti. Spenta la conservazione, la sonda perde la chiave.
 */
import crypto from "node:crypto";
import { encrypt, safeDecrypt } from "@/lib/crypto";
import { getTenantSetting, setTenantSetting } from "@/lib/db-tenant";

const CHIAVE = "honeypot_chiave_enc";

function privata(): string | null {
  const c = getTenantSetting(CHIAVE);
  return c ? safeDecrypt(c) : null;
}

/** La pubblica da mandare alle sonde (PEM). La coppia nasce alla prima richiesta, o se la privata non si legge più. */
export function chiavePubblica(): string {
  let p = privata();
  if (!p) {
    p = crypto.generateKeyPairSync("rsa", {
      modulusLength: 3072, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" },
    }).privateKey;
    setTenantSetting(CHIAVE, encrypt(p));
  }
  return crypto.createPublicKey(crypto.createPrivateKey(p)).export({ type: "spki", format: "pem" }) as string;
}

/** La stessa impronta che la sonda dichiara in `/v1/esche/stato`. */
export function improntaChiave(pem: string): string {
  return crypto.createHash("sha256").update(pem.trim()).digest("hex");
}

/** La password cifrata dalla sonda, in chiaro; `null` se non c'è o è stata cifrata con un'altra chiave. Mai nei log. */
export function apriSegreto(segreto: unknown): string | null {
  if (typeof segreto !== "string" || !/^[A-Za-z0-9+/]{342,1024}={0,2}$/.test(segreto)) return null;
  const p = privata();
  if (!p) return null;
  try {
    return crypto.privateDecrypt({ key: p, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(segreto, "base64")).toString("utf8");
  } catch {
    return null;
  }
}
