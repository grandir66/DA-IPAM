/**
 * Esecuzione comandi SSH tramite paramiko (Python subprocess).
 *
 * Sidecar `ssh-bridge.py`: input JSON da stdin, output JSON da stdout.
 * Auth: password col ponte paramiko; con una chiave privata si passa dal trasporto
 * ssh2 (`ssh-transport.ts`), che legge tutti i formati (Riccardo, 17/12/2026: «ci
 * sono vm linux che accettano l'accesso solo con chiave ssh»; prima la chiave era
 * rifiutata, D6 della tappa 2).
 * Niente known_hosts strict (AutoAddPolicy).
 * Mai loggare la password.
 */

import { execFile } from "child_process";
import { findBridgePython } from "./find-bridge-python";
import { risolvi } from "../percorsi";
import { connectSsh, execConTempo } from "./ssh-transport";

const HARD_TIMEOUT_MS = 120_000;
const BRIDGE_SCRIPT = risolvi(
  process.cwd(),
  "src/lib/devices/ssh-bridge.py"
);

export interface SshRunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface SshRunOptions {
  host: string;
  port: number;
  username: string;
  password: string;
  /** Chiave privata e la sua passphrase: se c'è, si entra con quella. */
  privateKey?: string;
  passphrase?: string;
  command: string;
  timeoutSec?: number;
  /** Tetto del ponte, se i 2 minuti di serie non bastano (un'installazione). */
  limiteMs?: number;
  /** Testo per lo stdin del comando (la password per `sudo -S`): mai nella riga di comando. */
  stdin?: string;
}

/**
 * Esegue un comando shell su un host Linux via SSH (paramiko bridge).
 *
 * Risolve con `{ stdout, stderr, exitCode }`. Rigetta con `Error(message)`
 * in caso di errore di connessione/auth/timeout: il chiamante mappa su
 * `software_scans.status='error'`/`timeout`.
 */
export function runSshCommand(opts: SshRunOptions): Promise<SshRunResult> {
  if (opts.privateKey) return conChiave(opts);
  return new Promise((resolve, reject) => {
    const pythonBin = findBridgePython();
    const timeoutSec =
      opts.timeoutSec && opts.timeoutSec > 0 ? Math.trunc(opts.timeoutSec) : 60;

    const payload = JSON.stringify({
      host: opts.host,
      port: opts.port,
      username: opts.username,
      password: opts.password,
      command: opts.command,
      timeout_sec: timeoutSec,
      ...(opts.stdin !== undefined ? { stdin: opts.stdin } : {}),
    });

    const child = execFile(
      pythonBin,
      [BRIDGE_SCRIPT],
      {
        timeout: Math.min(opts.limiteMs ?? HARD_TIMEOUT_MS, (timeoutSec + 10) * 1000),
        maxBuffer: 10 * 1024 * 1024,
        encoding: "utf-8",
      },
      (error, stdout) => {
        if (error && !stdout) {
          const msg = error.message || "Errore esecuzione SSH bridge";
          if (msg.includes("ENOENT")) {
            reject(
              new Error(
                `Python non trovato: ${pythonBin}. Installa paramiko: python3 -m pip install paramiko`
              )
            );
          } else if (
            msg.includes("ETIMEDOUT") ||
            msg.includes("timeout") ||
            error.killed
          ) {
            reject(new Error("Timeout: il dispositivo non ha risposto."));
          } else {
            reject(new Error(msg));
          }
          return;
        }

        const trimmed = (stdout || "").trim();
        if (!trimmed) {
          reject(new Error("Output vuoto dal bridge SSH"));
          return;
        }

        try {
          const result = JSON.parse(trimmed) as {
            error?: string;
            stdout?: string;
            stderr?: string;
            exit_code?: number;
          };
          if (result.error) {
            reject(new Error(result.error));
            return;
          }
          resolve({
            stdout: result.stdout ?? "",
            stderr: result.stderr ?? "",
            exitCode: typeof result.exit_code === "number" ? result.exit_code : -1,
          });
        } catch {
          reject(
            new Error(
              `Output non valido dal bridge SSH: ${trimmed.substring(0, 200)}`
            )
          );
        }
      }
    );

    // Un bridge già morto chiude il tubo: l'errore (EPIPE) arriva sullo stream e senza ascoltatore abbatte il processo. L'esito lo dà la callback.
    child.stdin?.on?.("error", () => {});
    try {
      child.stdin?.write(payload);
      child.stdin?.end();
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

async function conChiave(o: SshRunOptions): Promise<SshRunResult> {
  const secondi = o.timeoutSec && o.timeoutSec > 0 ? Math.trunc(o.timeoutSec) : 60;
  const tempo = Math.min(o.limiteMs ?? HARD_TIMEOUT_MS, (secondi + 10) * 1000);
  const conn = await connectSsh({ host: o.host, port: o.port, username: o.username, privateKey: o.privateKey, ...(o.passphrase ? { passphrase: o.passphrase } : {}), timeout: Math.min(20_000, tempo) });
  try {
    const r = await execConTempo(conn, o.command, tempo, o.stdin ?? "");
    if (r.code === undefined) throw new Error("La connessione SSH si è chiusa prima della fine del comando");
    return { stdout: r.stdout, stderr: r.stderr, exitCode: r.code };
  } finally {
    try { conn.end(); } catch { /* già chiusa */ }
  }
}
