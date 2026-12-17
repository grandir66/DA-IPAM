/**
 * Prova di una credenziale vSphere (17/12/2026): login e logout, nient'altro. Prima la «Prova» di un apparato VMware
 * finiva nel ramo degli switch (SSH) e scadeva dopo 15 s senza dire niente della credenziale.
 */
import { acquisitionInputSchema } from "./schema";
import { withVsphereSession } from "./vsphere-transport";

export interface ProvaVsphere { host: string; porta: number; username: string; password: string; tls_sha256?: string | null; vcenter: boolean }

const MOTIVI: Record<string, string> = {
  API_TARGET_NOT_VCENTER: "l'indirizzo risponde, ma non è un vCenter: controlla la tipologia prodotto",
  API_TARGET_NOT_ESXI: "l'indirizzo è un vCenter: scegli la tipologia «vCenter Server»",
  API_CONNECTION_FAILED: "collegamento non riuscito: certificato autofirmato senza impronta confermata, porta chiusa o apparato irraggiungibile",
  API_TLS_FINGERPRINT_MISMATCH: "l'impronta del certificato non è quella confermata",
  API_TIMEOUT: "l'apparato non risponde sulla porta dell'API",
  API_TOTAL_TIMEOUT: "l'apparato non risponde sulla porta dell'API",
  API_SOAP_FAULT: "login rifiutato: utente o password sbagliati, o utente senza permessi",
};

export async function provaVsphere(p: ProvaVsphere): Promise<{ ok: boolean; messaggio: string }> {
  const input = acquisitionInputSchema.parse({
    collector: p.vcenter ? "vmware-vcenter" : "vmware-esxi", host: p.host,
    api: { username: p.username, password: p.password, port: p.porta, ...(p.tls_sha256 ? { tls_sha256: p.tls_sha256 } : {}) },
    limits: { timeout_ms: 10000, total_timeout_ms: 12000 },
  });
  try {
    const versione = await withVsphereSession(input, { apiType: p.vcenter ? "VirtualCenter" : "HostAgent", methods: [] }, async (s) => {
      const t = (s.about as Record<string, unknown>).fullName;
      return typeof t === "string" ? t : "vSphere";
    });
    return { ok: true, messaggio: `Login riuscito: ${versione}` };
  } catch (e) {
    const codice = e instanceof Error ? e.message : String(e);
    return { ok: false, messaggio: MOTIVI[codice] ?? `Login non riuscito (${codice})` };
  }
}
