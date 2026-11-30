/**
 * Versioni delle configurazioni (30/11/2026): lettura dall'apparato e salvataggio. Solo server.
 *
 * La lettura non passa dal motore di acquisizione, che per scelta non manda mai comandi di export della configurazione
 * (`assertCommands`, prova in `inventory-collector.test.ts`): usa la stessa connessione SSH dello scarico .rsc che
 * l'amministratore ha già, con le credenziali dell'apparato.
 *
 * - MikroTik: `/export` (RouterOS 7 non mette i segreti nell'export senza `show-sensitive`; la maschera è una rete in più).
 * - Stormshield SNS: i file di testo di `/usr/Firewall/ConfigFiles`, ognuno sotto «### ./percorso»; esclusi certificati,
 *   chiavi e file oltre 1 MB. Scritto dalla struttura documentata di NS-BSD, non ancora provato su un SNS vero.
 */
import crypto from "crypto";
import type { NetworkDevice } from "@/types";
import { chiaveInstallazione } from "@/lib/crypto";
import { opzioniSshDiApparato } from "@/lib/devices/router-client";
import { sshExec } from "@/lib/devices/ssh-transport";
import { marcaConfigurazione, normalizza, type MarcaConfigurazione } from "./normalizza";
import { salvaLettura, segnaErrore, type VersioneConfig } from "./db";

/** Oltre questa misura la lettura si rifiuta: un export così grande è un errore o un file sbagliato. */
const MAX_BYTE = 8 * 1024 * 1024;

const COMANDO: Record<MarcaConfigurazione, string> = {
  mikrotik: "/export",
  stormshield: [
    "cd /usr/Firewall/ConfigFiles 2>/dev/null || { echo 'DA-IPAM: ConfigFiles non trovata' >&2; exit 3; }",
    "find . -type f -size -1024k ! -name '*.pem' ! -name '*.key' ! -name '*.p12' ! -name '*.pfx' ! -name '*.der' ! -name '*.crt' ! -name '*.cer' 2>/dev/null",
    "| LC_ALL=C sort | while IFS= read -r f; do if grep -Iq . \"$f\" 2>/dev/null; then printf '### %s\\n' \"$f\"; cat \"$f\"; printf '\\n'; fi; done",
  ].join(" "),
};

let chiaveMaschera: Buffer | null = null;
/** Chiave della maschera: ricavata (HMAC) dalla chiave d'installazione, che non si cambia né si espone. */
function chiave(): Buffer {
  chiaveMaschera ??= crypto.createHmac("sha256", chiaveInstallazione()).update("da-ipam:config-versioni:maschera").digest();
  return chiaveMaschera;
}

export type EsitoCopia =
  | { ok: true; esito: "nuova" | "uguale"; versione: VersioneConfig }
  | { ok: false; errore: string };

/** Legge la configurazione dell'apparato e la salva se è cambiata. Non lancia: un guasto diventa `{ ok: false }` e resta scritto. */
export async function copiaConfigurazione(device: NetworkDevice, origine: VersioneConfig["origine"], utente: string | null): Promise<EsitoCopia> {
  const marca = marcaConfigurazione(device.vendor);
  const fallisce = (errore: string): EsitoCopia => {
    segnaErrore(device.id, errore);
    return { ok: false, errore };
  };
  if (!marca) return { ok: false, errore: "Marca non supportata per le copie della configurazione" };
  if (device.protocol !== "ssh") return fallisce("Serve l'accesso SSH all'apparato");
  const opts = opzioniSshDiApparato(device);
  if (!opts) return fallisce("Credenziali SSH mancanti");
  try {
    const r = await sshExec({ ...opts, timeout: 90_000 }, COMANDO[marca]);
    if (r.code !== 0 && r.code !== undefined) return fallisce(`Comando uscito con codice ${r.code}${r.stderr ? `: ${r.stderr.trim().slice(0, 200)}` : ""}`);
    if (r.code === undefined) return fallisce("Connessione chiusa prima della fine: lettura forse tagliata, non salvata");
    if (Buffer.byteLength(r.stdout) > MAX_BYTE) return fallisce("Configurazione oltre 8 MB: non salvata");
    if (r.stdout.trim() === "") return fallisce("L'apparato ha risposto con un testo vuoto: non salvato");
    const n = normalizza(marca, r.stdout, chiave());
    return { ok: true, ...salvaLettura(device.id, n, origine, utente) };
  } catch (e) {
    return fallisce(e instanceof Error ? e.message.slice(0, 300) : "Lettura non riuscita");
  }
}
