/**
 * «Aggiungi hypervisor» (17/12/2026): i tre passi in fila, e l'autofirmato VMware solo con l'impronta confermata.
 * Run: DA_INVENT_DATA_DIR=$(mktemp -d) node --import tsx --test src/lib/macchine/__tests__/aggiungi.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { collegati, corpoApparato, type DipendenzeCollegati } from "@/lib/macchine/aggiungi";

const IMP = Array.from({ length: 32 }, () => "AB").join(":");
const base = { tipo: "vcenter" as const, host: "https://192.0.2.80/", porta: 443, username: "u", password: "p" };
function finto(over: Partial<DipendenzeCollegati> = {}, chiamate: string[] = []): DipendenzeCollegati {
  return {
    impronta: async () => ({ impronta: IMP, soggetto: "vc", scade: null, autofirmato: true }),
    vsphere: async (p) => { chiamate.push(`vsphere:${p.host}:${p.tls_sha256}:${p.vcenter}`); return { ok: true, messaggio: "Login riuscito: vCenter" }; },
    proxmox: async () => { chiamate.push("proxmox"); },
    ...over,
  };
}

test("rete chiusa: si ferma al primo passo e dice dove aprire", async () => {
  const e = await collegati(base, finto({ impronta: async () => { throw new Error("TLS_TIMEOUT"); } }));
  assert.equal(e.rete.ok, false); assert.equal(e.certificato, null); assert.equal(e.pronto, false);
  assert.match(e.rete.testo, /192\.0\.2\.80, porta 443/);
});

test("autofirmato senza conferma: niente login, chiede la conferma", async () => {
  const c: string[] = [];
  const e = await collegati(base, finto({}, c));
  assert.equal(e.certificato?.serve_conferma, true); assert.equal(e.login, null); assert.deepEqual(c, []);
});

test("autofirmato confermato: login con l'impronta, pronto", async () => {
  const c: string[] = [];
  const e = await collegati({ ...base, impronta_confermata: IMP.toLowerCase() }, finto({}, c));
  assert.equal(e.pronto, true); assert.deepEqual(c, [`vsphere:192.0.2.80:${IMP}:true`]);
});

test("impronta confermata diversa da quella letta: non si fida", async () => {
  const e = await collegati({ ...base, impronta_confermata: IMP.replace("AB", "CD") }, finto());
  assert.equal(e.pronto, false); assert.equal(e.certificato?.serve_conferma, true);
});

test("login rifiutato: non pronto, col motivo", async () => {
  const e = await collegati({ ...base, impronta_confermata: IMP }, finto({ vsphere: async () => ({ ok: false, messaggio: "login rifiutato" }) }));
  assert.equal(e.pronto, false); assert.equal(e.login?.testo, "login rifiutato");
});

test("il corpo dell'apparato lo decide il tipo", () => {
  const v = corpoApparato("vcenter", "", "https://192.0.2.80:443/", 443, "u", "p");
  assert.equal(v.product_profile, "vmware_vcenter"); assert.equal(v.port, 443); assert.equal(v.host, "192.0.2.80"); assert.equal(v.name, "192.0.2.80");
  assert.equal(corpoApparato("proxmox", "px", "10.0.0.1", 8006, "root", "p").username, "root@pam");
});
