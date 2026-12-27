process.env.ENCRYPTION_KEY ||= "test-encryption-key-sync-elenco-lungo-0123456789";

// Revisione di fine anno 2026, IPAM-40: oltre 100.000 rilievi la sincronia smetteva di leggere, chiudeva i giri come riusciti e
// spostava `last_sync_at`: i rilievi più vecchi non arrivavano più. Qui l'edge salta avanti con `next_offset`, senza mandare
// centomila righe vere.
import "./support/dati-isolati";
import { test, after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { withTenant, getTenantDb, deleteTenantDatabase } from "@/lib/db-tenant";
import { closeHubDb, createTenant } from "@/lib/db-hub";
import { removeTestHubDb } from "@/lib/integrations/__tests__/support/hub-isolato";
import { encrypt } from "@/lib/crypto";
import { runVulnSync } from "@/lib/vuln/sync-job";

const T = "TESTSYNCLUNGO";
const ts = (msFa: number) => new Date(Date.now() - msFa).toISOString().slice(0, 19).replace("T", " ");
const ORA = 3600_000;
const riga = (n: number) => ({
  id: n, scan_id: 1, network_id: null, ip: `192.0.2.${n}`, mac: null, hostname: null, port: "443/tcp", service: null, cve_id: null,
  cvss_score: 7.5, cvss_vector: null, severity: "High", nvt_oid: `o${n}`, nvt_name: `o${n}`, description: null, scanned_at: ts(ORA),
});

let prossimo: (offset: number) => number | null;
let edge: http.Server;
const PRIMA = ts(24 * ORA);

before(async () => {
  createTenant({
    codice_cliente: T, ragione_sociale: "Prova elenco lungo", indirizzo: null, citta: null, provincia: null,
    cap: null, telefono: null, email: null, piva: null, cf: null, referente: null, note: null, active: 1,
  });
  edge = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    const rispondi = (corpo: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(corpo)); };
    if (u.pathname === "/api/v1/scans") {
      return rispondi((u.searchParams.get("stato") ?? "done") !== "done" ? [] : [{
        id: 1, gvm_report_id: "rep-1", network_id: 1, status: "done", started_at: ts(3 * ORA), finished_at: ts(ORA), error_message: null,
        passaggio_id: null, finding_count: 3,
      }]);
    }
    if (u.pathname === "/api/v1/cve") {
      const offset = Number(u.searchParams.get("offset") ?? 0);
      return rispondi({ items: [riga(offset === 0 ? 1 : offset < 150_000 ? 2 : 3)], next_offset: prossimo(offset), limit: 1000 });
    }
    rispondi({ detail: "Not Found" }, 404);
  });
  await new Promise<void>((ok) => edge.listen(0, "127.0.0.1", ok));
});
after(async () => {
  await new Promise((ok) => edge.close(ok));
  deleteTenantDatabase(T);
  closeHubDb();
  removeTestHubDb();
});
beforeEach(() => {
  const d = getTenantDb(T);
  d.exec("DELETE FROM vuln_findings; DELETE FROM vuln_scan_runs; DELETE FROM vuln_scanners; DELETE FROM hosts;");
  d.prepare("INSERT INTO vuln_scanners (name, base_url, token_encrypted, enabled, last_sync_at) VALUES ('E', ?, ?, 1, ?)")
    .run(`http://127.0.0.1:${(edge.address() as AddressInfo).port}`, encrypt("t"), PRIMA);
});
const ultima = () => (getTenantDb(T).prepare("SELECT last_sync_at FROM vuln_scanners").get() as { last_sync_at: string }).last_sync_at;

test("oltre 100.000 rilievi si legge fino in fondo", () => withTenant(T, async () => {
  prossimo = (o) => (o === 0 ? 101_000 : o === 101_000 ? 202_000 : null);
  const e = await runVulnSync();
  assert.equal(e.ok, true, e.error);
  assert.deepEqual(getTenantDb(T).prepare("SELECT ip FROM vuln_findings ORDER BY ip").all().map((r) => (r as { ip: string }).ip),
    ["192.0.2.1", "192.0.2.2", "192.0.2.3"]);
  assert.notEqual(ultima(), PRIMA);
}));

test("una sonda che ripete sempre la stessa pagina è un errore, e il giro dopo rilegge da capo", () => withTenant(T, async () => {
  // sul codice di prima questa prova non finiva: la pagina si richiedeva per sempre
  prossimo = () => 1000;
  const e = await runVulnSync();
  assert.equal(e.ok, false);
  assert.match(e.error ?? "", /senza fine/);
  assert.equal(ultima(), PRIMA, "last_sync_at non si muove");
}));
