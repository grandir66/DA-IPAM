// I53 (spec §13.5.1): il tempo massimo di oggi vale solo per aprire la connessione (`readyTimeout`), e `sshExec` aspetta
// che il canale si chiuda: un `monitor` senza `once`, una domanda interattiva o un apparato bloccato fermavano il giro per
// sempre, e con lui gli apparati dopo (si leggono uno alla volta). `execConTempo` chiude il canale allo scadere e dà un
// errore col suo codice, che il resoconto nomina da solo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Server, type Client as SshClient, type Connection } from "ssh2";
import { CODICE_TEMPO_SCADUTO, execConTempo } from "@/lib/devices/ssh-transport";
import { codiceErrore } from "@/lib/devices/mikrotik-porte";

function flusso() {
  const s = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), chiuso: 0, close() { s.chiuso++; } });
  return s;
}
function connFinta(comportamento: (s: ReturnType<typeof flusso>) => void, errore?: Error) {
  const s = flusso();
  const conn = { exec(_cmd: string, cb: (err: Error | undefined, stream: unknown) => void) { setImmediate(() => { if (errore) cb(errore, undefined); else { cb(undefined, s); comportamento(s); } }); } };
  return { conn: conn as unknown as Pick<SshClient, "exec">, s };
}

test("un comando che non chiude il canale: errore TEMPO_SCADUTO allo scadere, e il canale si chiude", async () => {
  const { conn, s } = connFinta(() => { /* non risponde mai */ });
  const t0 = Date.now();
  await assert.rejects(execConTempo(conn, "/interface bridge monitor [find]", 40), (e: unknown) => codiceErrore(e) === CODICE_TEMPO_SCADUTO);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(s.chiuso, 1);
});

test("un comando che risponde: stdout, stderr e codice d'uscita, e il tempo non scade dopo", async () => {
  const { conn } = connFinta((s) => { s.emit("data", Buffer.from("riga\r\n")); s.stderr.emit("data", Buffer.from("")); s.emit("close", 0); });
  assert.deepEqual(await execConTempo(conn, "/interface bridge print terse", 1000), { stdout: "riga\r\n", stderr: "", code: 0 });
});

test("il canale rifiutato è un errore, non un'uscita vuota", async () => {
  const { conn } = connFinta(() => undefined, Object.assign(new Error("Channel open failure"), { code: "CHANNEL_OPEN_FAILURE" }));
  await assert.rejects(execConTempo(conn, "x", 1000), (e: unknown) => codiceErrore(e) === "CHANNEL_OPEN_FAILURE");
});

// 26/12/2026: `sshExec`, che usano la scansione SSH e il giro ARP, non aveva nessun tempo massimo sul comando. Server SSH vero
// (in memoria) che accetta il login e il comando e poi tace.
test("sshExec: un host che accetta il login e non chiude il comando dà un errore, e la connessione si chiude", async () => {
  let chiuse = 0;
  const aperte: Connection[] = [];
  const { ed25519Prova } = await import("./support/server-ssh-chiave");
  const srv = new Server({ hostKeys: [ed25519Prova().private] }, (c) => {
    aperte.push(c);
    c.on("authentication", (ctx) => ctx.accept());
    c.on("ready", () => c.on("session", (ok) => ok().on("exec", (accetta) => { accetta(); /* e non risponde più */ })));
    c.on("close", () => { chiuse++; });
    c.on("error", () => { /* il client taglia la connessione */ });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const porta = (srv.address() as { port: number }).port;
  try {
    const { sshExec, SshError } = await import("@/lib/devices/ssh-transport");
    const troppo = new Promise<never>((_, no) => setTimeout(() => no(new Error("ancora appeso dopo 3 secondi")), 3000).unref());
    await assert.rejects(
      Promise.race([sshExec({ host: "127.0.0.1", port: porta, username: "u", password: "p", tempoComando: 200 }, "hostname"), troppo]),
      (e: unknown) => e instanceof SshError && e.kind === "command_error" && /non è finito/.test(e.message),
    );
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(chiuse, 1, "la connessione non resta aperta");
  } finally {
    for (const c of aperte) c.end();
    srv.close();
  }
});
