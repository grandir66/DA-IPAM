/**
 * L'impronta SHA256 del certificato di un apparato, letta senza inviare niente (17/12/2026). Serve a confermarla a mano
 * prima che un collector API (ESXi, vCenter) mandi le credenziali: è fiducia al primo contatto, non una CA (ADR 0025).
 */
import tls from "node:tls";

export interface ImprontaLetta { impronta: string; soggetto: string | null; scade: string | null; autofirmato: boolean }

export function leggiImpronta(host: string, porta = 443, timeoutMs = 8000, connetti: typeof tls.connect = tls.connect): Promise<ImprontaLetta> {
  return new Promise((resolve, reject) => {
    let fatto = false;
    const fine = (e: Error | null, v?: ImprontaLetta) => { if (fatto) return; fatto = true; clearTimeout(t); s.destroy(); if (e) reject(e); else resolve(v!); };
    // Nessun dato applicativo: solo la stretta di mano TLS, poi si chiude.
    const s = connetti({ host, port: porta, servername: /^[\d.]+$|:/.test(host) ? undefined : host, rejectUnauthorized: false }, () => {
      const c = s.getPeerCertificate();
      if (!c?.fingerprint256) return fine(new Error("TLS_NO_CERTIFICATE"));
      const cn = (o: unknown) => (o && typeof o === "object" && "CN" in o ? String((o as { CN: unknown }).CN) : null);
      fine(null, { impronta: c.fingerprint256.toUpperCase(), soggetto: cn(c.subject), scade: c.valid_to ? new Date(c.valid_to).toISOString() : null, autofirmato: !s.authorized });
    });
    const t = setTimeout(() => fine(new Error("TLS_TIMEOUT")), timeoutMs);
    s.on("error", () => fine(new Error("TLS_CONNECTION_FAILED")));
  });
}
