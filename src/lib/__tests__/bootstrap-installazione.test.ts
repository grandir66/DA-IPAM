// La riga d'installazione del README rilanciata su una macchina in uso cancellava database e chiave (26/12/2026).
// Gira lo script vero, da stdin come `curl | bash`, con `id` e `git` finti.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = path.join(process.cwd(), "scripts/bootstrap-linux.sh");

function prova(prepara: (target: string) => void, env: Record<string, string> = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-"));
  const bin = path.join(base, "bin");
  const target = path.join(base, "da-invent");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "id"), "#!/bin/sh\necho 0\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(bin, "git"),
    '#!/bin/sh\nfor d; do :; done\nmkdir -p "$d/scripts"\nprintf "#!/bin/sh\\necho INSTALLATO\\n" > "$d/scripts/install.sh"\n',
    { mode: 0o755 },
  );
  prepara(target);
  const r = spawnSync("bash", [], {
    input: fs.readFileSync(SCRIPT),
    env: { NODE_ENV: "test", PATH: `${bin}:/usr/bin:/bin`, DA_INVENT_BOOTSTRAP_DIR: target, ...env },
    encoding: "utf8",
  });
  return { base, target, codice: r.status, uscita: r.stdout + r.stderr };
}

const conDati = (t: string): void => {
  fs.mkdirSync(path.join(t, "data/tenants"), { recursive: true });
  fs.writeFileSync(path.join(t, "data/tenants/70791.db"), "dati");
  fs.writeFileSync(path.join(t, ".env.local"), "ENCRYPTION_KEY=x");
};

test("installazione in uso: si ferma, non tocca niente e dice come aggiornare", () => {
  const r = prova(conDati);
  assert.notEqual(r.codice, 0);
  assert.equal(fs.readFileSync(path.join(r.target, "data/tenants/70791.db"), "utf8"), "dati");
  assert.ok(fs.existsSync(path.join(r.target, ".env.local")));
  assert.match(r.uscita, /scripts\/update\.sh/);
});

test("reinstallazione chiesta: la cartella di prima si sposta intera", () => {
  const r = prova(conDati, { DA_INVENT_REINSTALLA: "1" });
  assert.equal(r.codice, 0, r.uscita);
  const spostata = fs.readdirSync(r.base).find((n) => n.startsWith("da-invent.prima-"));
  assert.ok(spostata, r.uscita);
  assert.equal(fs.readFileSync(path.join(r.base, spostata, "data/tenants/70791.db"), "utf8"), "dati");
  assert.match(r.uscita, /INSTALLATO/);
});

test("prima installazione, e un clone rimasto a metà senza dati: si installa come sempre", () => {
  assert.match(prova(() => {}).uscita, /INSTALLATO/);
  const r = prova((t) => fs.mkdirSync(path.join(t, "data"), { recursive: true }));
  assert.equal(r.codice, 0, r.uscita);
  assert.match(r.uscita, /INSTALLATO/);
});
