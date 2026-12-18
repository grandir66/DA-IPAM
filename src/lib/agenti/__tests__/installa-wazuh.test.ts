/**
 * «Installa Wazuh» da «Agenti» (Riccardo, 17/12/2026): solo credenziali già verificate, una macchina alla volta, verde solo
 * quando l'agente si è presentato.
 * Run: node --import tsx --test src/lib/agenti/__tests__/installa-wazuh.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHubDb } from "@/lib/db-hub";
import { closeTenantDb, deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { encrypt } from "@/lib/crypto";
import { applyPatchModuleMigrations } from "@/lib/patch/schema";
import { comeAmministratore } from "@/lib/patch/executor";
import { buildWazuhAgentScript, comandoDaIncollare, registraColNome } from "@/lib/integrations/wazuh-agent-script";
import { leggiCopertura } from "../lettura";
import { accoda, lavora, leggiEsiti, leggiGruppi, type Lavoro } from "../installa-wazuh-coda";
import { esitoDi, motivo, motivoSilenzio } from "../installa-wazuh";

const T = "WZINST";
after(() => {
  try { closeTenantDb(T); deleteTenantDatabase(T); } catch { /* già tolto */ }
  closeHubDb();
});

const SERVER = { nome: "srv-wazuh.esempio.lan", ip: "10.0.0.9" };

test("i gruppi, la coda e gli esiti su un database vero", async () => {
  await withTenant(T, async () => {
    const db = getTenantDb(T);
    applyPatchModuleMigrations(db);
    db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
    const h = db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, classification, os_info, status, last_seen) VALUES (?, 1, ?, ?, ?, ?, 'online', datetime('now', ?))");
    h.run(1, "10.0.0.1", "pc-uno", "workstation", "Windows 11 Pro", "-1 hours");
    h.run(2, "10.0.0.2", "srv-due", "server", "Ubuntu 24.04", "-19 days");
    h.run(3, "10.0.0.3", "pc-tre", "workstation", "Windows 11 Pro", "-1 hours");
    h.run(4, "10.0.0.4", "srv-quattro", "server", "Debian 12", "-1 hours");
    h.run(9, "10.0.0.9", "wz", "server", "Ubuntu 24.04", "-1 hours");
    h.run(10, "10.0.0.10", "srv-ok", "server", "Debian 12", "-1 hours");
    db.prepare("INSERT INTO wazuh_agent (agent_id, host_id, name, ip, status, last_keep_alive) VALUES ('001', 10, 'srv-ok', '10.0.0.10', 'active', ?)").run(new Date().toISOString());
    const cr = db.prepare("INSERT INTO credentials (id, name, credential_type, encrypted_username, encrypted_password) VALUES (?, ?, ?, ?, ?)");
    cr.run(1, "win", "windows", encrypt("utente"), encrypt("prova"));
    cr.run(2, "lin", "ssh", encrypt("utente"), encrypt("prova"));
    const hc = db.prepare("INSERT INTO host_credentials (host_id, credential_id, protocol_type, port, validated) VALUES (?, ?, ?, ?, ?)");
    hc.run(1, 1, "winrm", 5985, 1);
    hc.run(2, 2, "ssh", 22, 1);
    hc.run(3, 1, "winrm", 5985, 0);   // mai verificata: non vale
    hc.run(9, 2, "ssh", 22, 1);       // è il server di Wazuh

    const ora = Date.now();
    const g = leggiGruppi(db, leggiCopertura(db, ora), SERVER, ora);
    assert.deepEqual(g.pronti.map((p) => [p.nome, p.via, p.lontano]), [["pc-uno", "WinRM", false], ["srv-due", "SSH", true]]);
    assert.deepEqual(g.comandi, [{ famiglia: "linux", profilo: { base: "server-linux", ruoli: [] }, nomi: ["srv-quattro"] }, { famiglia: "windows", profilo: { base: "pc-windows", ruoli: [] }, nomi: ["pc-tre"] }]);
    // Gruppo proposto per tipologia (18/12/2026).
    assert.deepEqual(g.pronti.map((p) => p.profilo?.base), ["pc-windows", "server-linux"]);
    assert.deepEqual(g.esclusi.map((e) => e.hostId), [9]);

    assert.equal(accoda(db, g, [1, 2, 2, 3, 9, 999], 1), 2, "solo i pronti, una volta");
    assert.equal(accoda(db, g, [1], 1), 0, "già in coda");
    const visti: Lavoro[] = [];
    let insieme = 0;
    await Promise.all([1, 2].map(() => lavora(T, {
      senti: () => {},
      installa: async (_c, l) => {
        assert.equal(++insieme, 1, "una alla volta");
        await new Promise((r) => setTimeout(r, 5));
        insieme--;
        visti.push(l);
        if (l.hostId === 2) throw new Error("[auth_failed] 10.0.0.2:22 per utente 'x': credenziali rifiutate. Dettaglio: y");
        const adesso = new Date().toISOString();
        db.prepare("UPDATE patch_operations SET status = 'success', exit_code = 0, started_at = ?, finished_at = ? WHERE id = ?").run(adesso, adesso, l.operationId);
      },
    })));
    assert.deepEqual(visti.map((l) => [l.hostId, l.via]), [[1, "WinRM"], [2, "SSH"]]);
    const esiti = () => leggiEsiti(db, leggiCopertura(db, Date.now()), Date.now()).map((e) => [e.nome, e.stato, e.motivo]);
    assert.deepEqual(esiti(), [["pc-uno", "da_sentire", null], ["srv-due", "non_riuscito", "credenziali rifiutate"]]);
    db.prepare("INSERT INTO wazuh_agent (agent_id, host_id, name, ip, status, last_keep_alive) VALUES ('002', 1, 'PC-UNO', '10.0.0.1', 'active', ?)").run(new Date(Date.now() + 1000).toISOString());
    assert.deepEqual(esiti()[0], ["pc-uno", "attivo", null]);
    // Installare Wazuh non dice niente di Chocolatey: stanno nello stesso registro.
    assert.notEqual(leggiCopertura(db, Date.now()).computer.find((x) => x.hostId === 1)?.agenti.choco?.stato, "attivo");
  });
});

test("installato e non sentito: dieci minuti di attesa, poi lo si dice; un contatto di prima non vale", () => {
  const o = { id: 1, hostId: 1, stato: "success", inizio: "2026-12-17T10:00:00Z", fine: "2026-12-17T10:02:00Z", errore: null };
  const alle = (x: string) => Date.parse(`2026-12-17T${x}:00Z`);
  assert.equal(esitoDi(o, "2026-12-17T09:00:00Z", alle("10:05")).stato, "da_sentire");
  assert.equal(esitoDi(o, null, alle("10:13")).stato, "non_arriva");
  assert.equal(esitoDi(o, "2026-12-17T10:20:00Z", alle("10:21")).stato, "attivo");
  assert.equal(esitoDi({ ...o, stato: "running" }, null, alle("10:16")).stato, "non_riuscito");
});

test("il motivo: le frasi conosciute, altrimenti l'ultima riga", () => {
  assert.equal(motivo("DOWNLOADING_MSI from packages.wazuh.com\nERROR: msiexec exit 1603\n"), "ERROR: msiexec exit 1603");
  assert.equal(motivo("sudo: 1 incorrect password attempt"), "l'utente della credenziale non è amministratore");
});

test("gli script sono sh valido, e quello mandato via SSH non vede la password", () => {
  for (const p of ["linux", "macos"] as const) {
    const s = buildWazuhAgentScript(p, "srv-wazuh.esempio.lan", "10.0.0.9") + registraColNome(p, "srv-due");
    for (const t of [s, comandoDaIncollare(p, s), comeAmministratore(s)]) execFileSync("sh", ["-n"], { input: t });
  }
  // Finto sudo: mangia la password come il vero, e lo script non la deve trovare sullo stdin.
  const finto = `id() { echo 1000; }; sudo() { shift 3; read -r _; "$@"; }; ${comeAmministratore('echo "letto:[$(cat)]"')}`;
  assert.equal(execFileSync("sh", ["-c", finto], { input: "segreta\nresto\n", encoding: "utf8" }).trim(), "letto:[]");
});

// 17/12/2026: due macchine con hostname «pbs», la seconda rifiutata dal server ogni minuto.
test("l'agente non ancora registrato prende il nome di IPAM; quello registrato non si tocca", () => {
  const d = mkdtempSync(join(tmpdir(), "ossec-"));
  for (const x of ["etc", "logs", "bin"]) mkdirSync(join(d, x));
  const conf = join(d, "etc/ossec.conf");
  const giro = (xml: string, chiavi = "") => {
    writeFileSync(conf, xml);
    writeFileSync(join(d, "etc/client.keys"), chiavi);
    const s = registraColNome("linux", "srv-due").replace("/var/ossec", d).replace("sleep 15", "");
    const detto = execFileSync("sh", ["-ec", s], { encoding: "utf8" });
    return { detto, xml: readFileSync(conf, "utf8") };
  };
  const base = "<ossec_config>\n  <client>\n    <server>\n      <address>wz.esempio.lan</address>\n    </server>\n  </client>\n</ossec_config>\n";
  const a = giro(base);
  assert.match(a.xml, /<enrollment>\s*<enabled>yes<\/enabled>\s*<agent_name>srv-due<\/agent_name>\s*<\/enrollment>\s*<\/client>/);
  assert.match(a.detto, /MANAGER_ATTUALE=wz\.esempio\.lan/);
  assert.equal(giro(a.xml).xml, a.xml, "una volta sola");
  assert.match(giro(base.replace("</server>", "</server>\n    <enrollment>\n    </enrollment>")).xml, /<enrollment>\s*<agent_name>srv-due/);
  assert.equal(giro(base, "001 srv any chiave").xml, base);
  assert.doesNotMatch(registraColNome("linux", "10.0.0.4"), /agent_name/);
  assert.doesNotMatch(registraColNome("linux", "a'; rm -rf /"), /rm -rf/);
});

test("perché un agente installato tace", () => {
  const s = { nome: "wz.esempio.lan", ip: "10.0.0.9" };
  assert.match(motivoSilenzio("WAZUH_ALREADY_INSTALLED_AND_RUNNING\nMANAGER_ATTUALE='10.0.0.9'", s)!, /apici/);
  assert.equal(motivoSilenzio("MANAGER_ATTUALE=10.0.0.9", s), null, "per indirizzo è lo stesso server");
  assert.match(motivoSilenzio("WAZUH_ALREADY_INSTALLED_AND_RUNNING\nMANAGER_ATTUALE=altro.lan", s)!, /c'era già.*altro server: altro\.lan/);
  assert.match(motivoSilenzio("MANAGER_ATTUALE=wz.esempio.lan\nERROR: Duplicate agent name: pbs", s)!, /stesso nome/);
  assert.match(motivoSilenzio("MANAGER_ATTUALE=wz.esempio.lan\nERROR: Invalid group name: Empty Group.", s)!, /rifiuta il gruppo/);
  assert.equal(motivoSilenzio("MANAGER_ATTUALE=wz.esempio.lan", s), null);
});
