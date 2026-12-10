import { randomBytes } from "node:crypto";
import { request as richiestaHttp } from "node:http";
import { request as richiestaHttps } from "node:https";

/**
 * Lato `server.ts` del preriscaldamento della Dashboard (05/12/2026; la parte che conta i dati è in
 * `src/lib/dashboard/precarica.ts`, dentro Next). Genera la chiave del processo e chiama la rotta interna
 * sulla stessa macchina: 2 secondi dopo l'avvio (erano 20 fino all'08/12/2026: dopo ogni riavvio le prime pagine
 * aperte pagavano loro i conti) e poi ogni 3 minuti. Un giro fallito si scrive e si
 * riprova al giro dopo; due giri non si sovrappongono.
 */
const OGNI_MS = 3 * 60_000;

export function preparaChiavePrecarica(): void {
  if (!process.env.DA_PRECARICA_CHIAVE) process.env.DA_PRECARICA_CHIAVE = randomBytes(32).toString("hex");
}

export function avviaPrecarica(opz: { tls: boolean; hostname: string; port: number }): void {
  const host = !opz.hostname || opz.hostname === "0.0.0.0" || opz.hostname === "::" ? "127.0.0.1" : opz.hostname;
  let inCorso = false;
  const giro = () => {
    if (inCorso) return;
    inCorso = true;
    const fai = opz.tls ? richiestaHttps : richiestaHttp;
    const req = fai(
      {
        host,
        port: opz.port,
        path: "/api/interno/precarica",
        method: "POST",
        headers: { "x-da-precarica": process.env.DA_PRECARICA_CHIAVE ?? "" },
        // Il certificato è quello dell'appliance per il suo nome, non per 127.0.0.1: la chiamata resta sulla macchina.
        rejectUnauthorized: false,
        timeout: 120_000,
      },
      (res) => {
        let corpo = "";
        res.on("data", (d) => (corpo += d));
        res.on("end", () => {
          inCorso = false;
          if (res.statusCode !== 200) console.error(`[precarica] risposta ${res.statusCode}`);
          else if (corpo.includes('"errori":[]') === false) console.error(`[precarica] ${corpo.slice(0, 300)}`);
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("nessuna risposta in 120 s")));
    req.on("error", (e) => {
      inCorso = false;
      console.error("[precarica] giro fallito:", e.message);
    });
    req.end();
  };
  setTimeout(giro, 2_000).unref();
  setInterval(giro, OGNI_MS).unref();
}
