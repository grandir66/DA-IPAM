/**
 * «Installa Sysmon» da «Agenti» (Riccardo, 17/12/2026): solo Windows con Wazuh acceso e credenziale verificata; verde solo
 * quando arriva un evento; chi non ce l'ha non conta fra le mancanze.
 * Run: node --import tsx --test src/lib/agenti/__tests__/installa-sysmon.test.ts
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
import { computerSysmon, scriviUltimi } from "@/lib/siem/sysmon-visto";
import { leggiCopertura } from "../lettura";
import { accoda, type Lavoro } from "../installa-wazuh-coda";
import { lavoraSysmon, leggiEsitiSysmon, leggiGruppiSysmon, PACCHETTO_SYSMON } from "../installa-sysmon-coda";
import { scriptSysmon } from "../sysmon-script";

const T = "SYSINST";
after(() => {
  try { closeTenantDb(T); deleteTenantDatabase(T); } catch { /* già tolto */ }
  closeHubDb();
});

test("gruppi, coda, esiti e colonna su un database vero", async () => {
  await withTenant(T, async () => {
    const db = getTenantDb(T);
    applyPatchModuleMigrations(db);
    db.prepare("INSERT INTO networks (id, cidr, name) VALUES (1, '10.0.0.0/24', 'lan')").run();
    const h = db.prepare("INSERT INTO hosts (id, network_id, ip, hostname, classification, os_info, status, last_seen) VALUES (?, 1, ?, ?, ?, ?, 'online', datetime('now', '-1 hours'))");
    h.run(1, "10.0.0.1", "pc-uno", "workstation", "Windows 11 Pro");
    h.run(2, "10.0.0.2", "srv-due", "server", "Windows Server 2019");
    h.run(3, "10.0.0.3", "pc-tre", "workstation", "Windows 11 Pro");
    h.run(4, "10.0.0.4", "pc-quattro", "workstation", "Windows 11 Pro");
    h.run(5, "10.0.0.5", "lin-cinque", "server", "Debian 12");
    const w = db.prepare("INSERT INTO wazuh_agent (agent_id, host_id, name, ip, status, last_keep_alive) VALUES (?, ?, ?, ?, 'active', ?)");
    for (const [a, id, n] of [["001", 1, "pc-uno"], ["002", 2, "srv-due"], ["003", 3, "pc-tre"], ["005", 5, "lin-cinque"]] as const) w.run(a, id, n, `10.0.0.${id}`, new Date().toISOString());
    db.prepare("INSERT INTO credentials (id, name, credential_type, encrypted_username, encrypted_password) VALUES (1, 'win', 'windows', ?, ?)").run(encrypt("utente"), encrypt("prova"));
    const hc = db.prepare("INSERT INTO host_credentials (host_id, credential_id, protocol_type, port, validated) VALUES (?, 1, 'winrm', 5985, ?)");
    for (const [id, ok] of [[1, 1], [2, 1], [3, 0], [4, 1]]) hc.run(id, ok);

    const ora = Date.now();
    const c = leggiCopertura(db, ora);
    assert.ok(c.letti.includes("sysmon"), "la colonna c'è anche se non lo manda nessuno");
    const g = leggiGruppiSysmon(db, c, ora);
    assert.deepEqual(g.pronti.map((p) => [p.nome, p.origine, p.server]), [["pc-uno", "funzione", false], ["srv-due", "scaricato", true]]);
    assert.deepEqual(g.comandi, ["pc-tre"]);
    assert.deepEqual(g.senzaWazuh, [{ nome: "pc-quattro", motivo: "senza Wazuh" }]);

    assert.equal(accoda(db, g, [1, 2, 3, 4, 5], 1, PACCHETTO_SYSMON), 2, "solo i pronti");
    const fatti: number[] = [];
    await lavoraSysmon(T, {
      senti: () => {},
      installa: async (_t: string, l: Lavoro) => {
        fatti.push(l.hostId);
        db.prepare("UPDATE patch_operations SET status = ?, started_at = ?, finished_at = ?, error_message = ? WHERE id = ?")
          .run(l.hostId === 1 ? "success" : "failed", new Date().toISOString(), new Date().toISOString(), l.hostId === 1 ? null : "ERROR: Sysmon non scaricato", l.operationId);
      },
    });
    assert.deepEqual(fatti, [1, 2]);
    const esiti = () => { const a = Date.now(); return Object.fromEntries(leggiEsitiSysmon(db, leggiCopertura(db, a), a).map((e) => [e.nome, [e.stato, e.motivo]])); };
    assert.equal(esiti()["pc-uno"][0], "da_sentire");
    assert.deepEqual(esiti()["srv-due"], ["non_riuscito", "Sysmon non scaricato"]);

    const prima = leggiCopertura(db, ora).computer.find((x) => x.nome === "pc-uno")!;
    scriviUltimi(db, [{ agente: "999", ultimo: new Date().toISOString(), in24h: 1 }]); // poi sparisce: non è un agente
    scriviUltimi(db, [{ agente: "001", ultimo: new Date(Date.now() + 5000).toISOString(), in24h: 12 }]);
    assert.equal(esiti()["pc-uno"][0], "attivo", "verde quando arriva un evento");
    const dopo = leggiCopertura(db, Date.now()).computer.find((x) => x.nome === "pc-uno")!;
    assert.equal(dopo.agenti.sysmon?.stato, "attivo");
    assert.equal(dopo.mancanti, prima.mancanti, "non averlo non è una mancanza di base");
    assert.deepEqual(computerSysmon(db), [{ hostId: 1, nome: "pc-uno", agenti: ["001"], in24h: 12 }]);
  });
});

const haPwsh = (() => { try { execFileSync("pwsh", ["-v"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("l'aggancio a Wazuh: una volta sola, e se il servizio non riparte torna com'era", { skip: !haPwsh }, () => {
  const s = scriptSysmon("C:\\ProgramData\\x.log");
  const funzione = s.slice(s.indexOf("function Aggancia-Wazuh"), s.indexOf("function Installa-Sysmon"));
  const ORIGINALE = "<ossec_config>\n</ossec_config>\n<ossec_config>\n  <a/>\n</ossec_config>\n";
  const gira = (stato: string) => {
    const dir = mkdtempSync(join(tmpdir(), "sysmon-"));
    mkdirSync(join(dir, "shared"));
    writeFileSync(join(dir, "ossec.conf"), ORIGINALE);
    const ps = `function Di([string]$t) { Write-Host $t }
function Restart-Service {} ; function Start-Service {} ; function Start-Sleep {} ; function Get-Service { [pscustomobject]@{ Status = '${stato}' } }
${funzione}
"1=$(Aggancia-Wazuh '${dir}')"; "2=$(Aggancia-Wazuh '${dir}')"`;
    writeFileSync(join(dir, "p.ps1"), ps);
    return { out: execFileSync("pwsh", ["-NoProfile", "-File", join(dir, "p.ps1")], { encoding: "utf8" }), conf: readFileSync(join(dir, "ossec.conf"), "utf8") };
  };
  const ok = gira("Running");
  assert.match(ok.out, /WAZUH_AGGANCIATO[\s\S]*1=True[\s\S]*WAZUH_GIA_AGGANCIATO[\s\S]*2=True/);
  assert.equal(ok.conf.split("Microsoft-Windows-Sysmon/Operational").length, 2);
  assert.ok(ok.conf.trimEnd().endsWith("</ossec_config>"));
  const no = gira("Stopped");
  assert.match(no.out, /1=False/);
  assert.equal(no.conf, ORIGINALE);
});
