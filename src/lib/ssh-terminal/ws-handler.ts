/**
 * WebSocket handler per il terminale SSH interattivo. Agganciato all'HTTP(S)
 * server in server.ts. Flusso:
 *   1. upgrade su /ws/ssh?token=... → verifica il token firmato (HMAC).
 *   2. carica le credenziali SSH dell'host (dal tenant del token, decifrate).
 *   3. apre una shell PTY via ssh2 e fa da ponte WS ↔ canale SSH.
 *
 * Protocollo client→server (JSON): {type:'data',data} | {type:'resize',cols,rows}.
 * Server→client: dati raw del terminale (stringhe). Nessuna credenziale lascia
 * mai il server.
 */
import type { Server as HttpServer } from "http";
import { WebSocketServer, type WebSocket } from "ws";
import { Client as SshClient, type ClientChannel } from "ssh2";
import { consumaSshToken, terminaleAncoraAmmesso, type SshTokenPayload } from "./token";
import { leggiChiavePrivata } from "@/lib/devices/chiave-ssh";
import { statoSessione } from "@/lib/accesso/sessione";
import { getTenantDb } from "@/lib/db-tenant";
import { caricaSshPerHost, type EsitoSshHost } from "@/lib/patch/credentials";

const WS_PATH = "/ws/ssh";
const RICONTROLLO_MS = 60_000;

export function attachSshTerminalWs(server: HttpServer): void {
  // perMessageDeflate disabilitato: la compressione non serve per un terminale e
  // con noServer + proxy davanti genera "RSV1 must be clear" sui frame.
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  // prependListener: il nostro handler deve intercettare /ws/ssh PRIMA di
  // eventuali handler upgrade di Next (che altrimenti proxa/redirige la socket).
  server.prependListener("upgrade", (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url ?? "", "http://localhost");
    } catch {
      return;
    }
    if (url.pathname !== WS_PATH) return; // non è il nostro path: lascia stare
    const payload = consumaSshToken(url.searchParams.get("token") ?? "");
    if (!payload) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    // Consumiamo la socket noi: rimuoviamo eventuali altri listener 'upgrade'
    // per questa richiesta così Next non ci scrive sopra (frame corrotto/RSV1).
    socket.on("error", () => { /* noop: gestito in handleSession */ });
    wss.handleUpgrade(req, socket, head, (ws) => handleSession(ws, payload));
  });
}

function handleSession(ws: WebSocket, payload: SshTokenPayload): void {
  const esito = ((): EsitoSshHost => {
    try {
      return caricaSshPerHost(getTenantDb(payload.tenantCode), payload.hostId);
    } catch {
      return { ok: false, motivo: "credenziali SSH non disponibili per questo host" };
    }
  })();

  if (!esito.ok) {
    ws.send(`\r\n[${esito.motivo}]\r\n`);
    ws.close();
    return;
  }
  const creds = esito.creds;

  const conn = new SshClient();
  let channel: ClientChannel | null = null;

  // Ricontrollo ogni minuto: utente cancellato, declassato, uscito o con la password cambiata → la shell si chiude.
  const apertoAlle = Date.now();
  const ricontrollo = setInterval(() => {
    if (terminaleAncoraAmmesso(payload.userId, () => statoSessione(payload.userId, apertoAlle, payload.tenantCode))) return;
    if (ws.readyState === ws.OPEN) ws.send("\r\n[terminale chiuso: l'utente non è più autorizzato]\r\n");
    closeAll();
  }, RICONTROLLO_MS);

  const closeAll = () => {
    clearInterval(ricontrollo);
    try {
      channel?.end();
    } catch {
      /* noop */
    }
    try {
      conn.end();
    } catch {
      /* noop */
    }
    if (ws.readyState === ws.OPEN) ws.close();
  };

  conn.on("ready", () => {
    conn.shell({ term: "xterm-256color", cols: 80, rows: 24 }, (err, ch) => {
      if (err) {
        ws.send(`\r\n[errore apertura shell: ${err.message}]\r\n`);
        closeAll();
        return;
      }
      channel = ch;
      ch.on("data", (d: Buffer) => {
        if (ws.readyState === ws.OPEN) ws.send(d.toString("utf8"));
      });
      ch.stderr.on("data", (d: Buffer) => {
        if (ws.readyState === ws.OPEN) ws.send(d.toString("utf8"));
      });
      ch.on("close", closeAll);
    });
  });

  // keyboard-interactive: molti appliance/gateway (UniFi, ecc.) non accettano
  // 'password' pura ma keyboard-interactive. Rispondiamo con la password salvata.
  conn.on(
    "keyboard-interactive",
    (_name, _instr, _lang, prompts: unknown[], finish: (responses: string[]) => void) => {
      finish(prompts.map(() => creds.password));
    },
  );

  conn.on("error", (e: Error) => {
    if (ws.readyState === ws.OPEN) ws.send(`\r\n[SSH error: ${e.message}]\r\n`);
    closeAll();
  });
  conn.on("close", () => {
    if (ws.readyState === ws.OPEN) ws.close();
  });

  ws.on("message", (raw) => {
    let msg: { type?: string; data?: unknown; cols?: unknown; rows?: unknown };
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!channel) return;
    if (msg.type === "data" && typeof msg.data === "string") {
      channel.write(msg.data);
    } else if (
      msg.type === "resize" &&
      typeof msg.cols === "number" &&
      typeof msg.rows === "number"
    ) {
      channel.setWindow(msg.rows, msg.cols, 0, 0);
    }
  });
  ws.on("close", closeAll);
  ws.on("error", closeAll);

  // ssh2 salta in silenzio una chiave che non legge: la si apre prima, e si dice perché non va. La accetta già aperta.
  const chiave = creds.privateKey ? leggiChiavePrivata(creds.privateKey, creds.passphrase) : null;
  if (chiave && !chiave.ok) {
    ws.send(`\r\n[Chiave SSH della credenziale non leggibile: ${chiave.motivo}]\r\n`);
    closeAll();
    return;
  }

  ws.send("\r\nConnessione SSH in corso...\r\n");
  conn.connect({
    host: creds.host,
    port: creds.port,
    username: creds.username,
    ...(chiave ? { privateKey: chiave.chiave as unknown as Buffer } : { password: creds.password, tryKeyboard: true }),
    readyTimeout: 15000,
    keepaliveInterval: 15000,
  });
}
