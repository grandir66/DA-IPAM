/**
 * Gruppo Wazuh per tipologia (Riccardo, 18/12/2026): ogni agente nasce nel gruppo giusto, non in `default`.
 * Run: node --import tsx --test src/lib/agenti/__tests__/gruppo-wazuh.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { gruppiDi, gruppoWazuhPer, profiloDa, profiloPerMacchina, soloPresenti, type Profilo, type Segnali } from "../gruppo-wazuh";
import { buildWazuhAgentScript, buildWazuhGpoScript, righeIntune } from "@/lib/integrations/wazuh-agent-script";
import { buildWazuhInstallScript } from "@/lib/patch/ps-scripts";

const win = (x: Partial<Segnali>): Segnali => ({ famiglia: "windows", sistema: "Microsoft Windows 11 Pro", tipo: "client", classe: null, funzioni: [], ...x });

test("client Windows: PC, o notebook se la classe lo dice", () => {
  assert.deepEqual(gruppoWazuhPer(win({})), { base: "pc-windows", ruoli: [] });
  assert.deepEqual(gruppoWazuhPer(win({ classe: "notebook" })), { base: "notebook-windows", ruoli: [] });
  // Un ruolo su un client non conta: IIS di prova su un PC non lo fa un server.
  assert.deepEqual(gruppoWazuhPer(win({ funzioni: ["web"] })), { base: "pc-windows", ruoli: [] });
});

test("server Windows coi ruoli, controller di dominio", () => {
  const s = win({ sistema: "Microsoft Windows Server 2022 Standard", tipo: "server" });
  assert.deepEqual(gruppoWazuhPer(s), { base: "server-windows", ruoli: [] });
  assert.deepEqual(gruppoWazuhPer({ ...s, funzioni: ["db_server", "web", "file_server", "hypervisor", "dns"] }), { base: "server-windows", ruoli: ["ruolo-sql", "ruolo-iis", "ruolo-fileserver", "ruolo-hyperv"] });
  assert.deepEqual(gruppoWazuhPer({ ...s, funzioni: ["ad_ldap", "dns"] }), { base: "dc-windows", ruoli: [] });
  assert.deepEqual(gruppoWazuhPer({ ...s, controllerDominio: true, funzioni: ["file_server"] }), { base: "dc-windows", ruoli: ["ruolo-fileserver"] });
  assert.deepEqual(gruppoWazuhPer({ ...s, classe: "hypervisor" }), { base: "server-windows", ruoli: ["ruolo-hyperv"] });
});

test("Linux e macOS; se non si capisce, null", () => {
  assert.deepEqual(gruppoWazuhPer({ famiglia: "linux", sistema: "Ubuntu 24.04", tipo: "server", classe: null, funzioni: ["db_server"] }), { base: "server-linux", ruoli: [] });
  assert.deepEqual(gruppoWazuhPer({ famiglia: "macos", sistema: "macOS 15", tipo: "client", classe: null, funzioni: [] }), { base: "macos", ruoli: [] });
  assert.equal(gruppoWazuhPer({ famiglia: null, sistema: null, tipo: "client", classe: null, funzioni: [] }), null);
  assert.equal(gruppoWazuhPer(win({ sistema: "Windows", tipo: "vm" })), null);
});

test("gruppi in una riga, scelta letta dalla pagina, gruppi che il server non ha", () => {
  assert.equal(gruppiDi({ base: "server-windows", ruoli: ["ruolo-sql", "ruolo-iis"] }), "server-windows,ruolo-sql,ruolo-iis");
  assert.deepEqual(profiloDa({ base: "dc-windows", ruoli: ["ruolo-sql", "x"] }), { base: "dc-windows", ruoli: ["ruolo-sql"] });
  assert.equal(profiloDa({ base: "default; rm -rf /" }), null);
  // Ruoli su un client o su Linux: non passano.
  assert.deepEqual(profiloDa({ base: "server-linux", ruoli: ["ruolo-sql"] }), { base: "server-linux", ruoli: [] });
  const p: Profilo = { base: "server-windows", ruoli: ["ruolo-sql"] };
  assert.deepEqual(soloPresenti(p, null), { gruppi: "server-windows,ruolo-sql", mancanti: [] });
  assert.deepEqual(soloPresenti(p, new Set(["default", "server-windows"])), { gruppi: "server-windows", mancanti: ["ruolo-sql"] });
  assert.deepEqual(soloPresenti(p, new Set(["default"])), { gruppi: "default", mancanti: ["server-windows", "ruolo-sql"] });
});

test("gli script portano i gruppi; niente segreti; gruppi strani rifiutati", () => {
  const g = "server-windows,ruolo-sql";
  assert.match(buildWazuhAgentScript("windows", "srv-wazuh.esempio.lan", undefined, { gruppi: g }), /'WAZUH_AGENT_GROUP=server-windows,ruolo-sql'/);
  assert.match(buildWazuhAgentScript("linux", "srv-wazuh.esempio.lan", undefined, { gruppi: "server-linux" }), /WAZUH_AGENT_GROUP='server-linux' apt-get install/);
  assert.match(buildWazuhAgentScript("macos", "srv-wazuh.esempio.lan", undefined, { gruppi: "macos" }), /WAZUH_AGENT_GROUP='macos'/);
  assert.match(buildWazuhAgentScript("linux", "srv-wazuh.esempio.lan"), /WAZUH_AGENT_GROUP='default'/);
  assert.throws(() => buildWazuhAgentScript("linux", "srv-wazuh.esempio.lan", undefined, { gruppi: "a';rm -rf /" }));
  assert.match(buildWazuhAgentScript("windows", "srv-wazuh.esempio.lan", undefined, { gruppi: g, versione: "4.14.2-1" }), /wazuh-agent-4\.14\.2-1\.msi/);
  assert.throws(() => buildWazuhAgentScript("windows", "srv-wazuh.esempio.lan", undefined, { versione: "4.14'; x" }));
  assert.match(buildWazuhInstallScript(7, "srv-wazuh.esempio.lan", undefined, g), /'WAZUH_AGENT_GROUP=server-windows,ruolo-sql'/);
  assert.match(buildWazuhInstallScript(7, "srv-wazuh.esempio.lan"), /'WAZUH_AGENT_GROUP=default'/);
  const gpo = buildWazuhGpoScript("srv-wazuh.esempio.lan", undefined, g, "4.14.2-1");
  assert.match(gpo.split("\n").find((r) => r.startsWith("if "))!, /^if \(Get-Service WazuhSvc .*exit 0 }$/);
  assert.match(gpo, /WAZUH_AGENT_GROUP=server-windows,ruolo-sql/);
  const i = righeIntune("srv-wazuh.esempio.lan", g, "4.14.2-1");
  assert.equal(i.installa, 'msiexec /i "wazuh-agent-4.14.2-1.msi" /qn WAZUH_MANAGER="srv-wazuh.esempio.lan" WAZUH_AGENT_GROUP="server-windows,ruolo-sql"');
  assert.match(i.disinstalla, /msiexec \/x "wazuh-agent-4\.14\.2-1\.msi" \/qn/);
  assert.match(i.rilevamento, /WazuhSvc/);
  for (const t of [gpo, i.installa]) assert.doesNotMatch(t, /PASSWORD|authd\.pass/);
});

test("revisione: profilo di un altro sistema rifiutato; Intune col file di rilevamento", () => {
  assert.equal(profiloPerMacchina({ base: "server-linux" }, "windows", { base: "pc-windows", ruoli: [] }), "altro_sistema");
  assert.deepEqual(profiloPerMacchina({ base: "notebook-windows" }, "windows", null), { base: "notebook-windows", ruoli: [] });
  assert.deepEqual(profiloPerMacchina(undefined, "linux", { base: "server-linux", ruoli: [] }), { base: "server-linux", ruoli: [] });
  assert.equal(profiloPerMacchina(undefined, "windows", null), null);
  assert.equal(righeIntune("srv-wazuh.esempio.lan", "pc-windows").fileRilevamento, "C:\\Program Files (x86)\\ossec-agent\\wazuh-agent.exe");
});
