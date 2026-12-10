/**
 * 09/12/2026: le voci con riferimento a DA-Link hanno le colonne cifrate vuote (la copia di prima si è tolta, fonte
 * unica `domarc.kdbx`). Chi le legge deve passare dal kdbx, anche la pagina:
 * - cambiare la sola password dalla pagina toglie il riferimento: l'utente, che stava solo nel kdbx, va nella colonna
 *   (senza, la voce resterebbe con la password e senza utente);
 * - cambiare solo il nome non tocca riferimento né colonne;
 * - DA-Link che non dà la voce: modifica rifiutata, mai una voce mezza vuota;
 * - la vista mascherata dice «ha utente / ha password» dal kdbx;
 * - l'utente del controller (script di misura) viene dal kdbx.
 *
 * Run: node --import tsx --test src/lib/vault/__tests__/colonne-vuote.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { safeDecrypt } from "@/lib/crypto";
import { closeTenantDb, deleteTenantDatabase, getTenantDb, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { creaCredenzialeDb, modificaVoceDb } from "@/lib/credentials/archivio";
import { presenzaCampiDb } from "@/lib/credentials/segreti";
import { utenteVoceControllerDb } from "@/lib/controllers/credenziale";
import { statoVaultProcesso } from "../stato";
import { VaultRemotoFinto } from "./support/vault-remoto-finto";

const T = "VAULTCOLVUOTE";
const t = T.toLowerCase();
const id: Record<string, number> = {};
const percorso = (nome: string) => `clienti/${t}/da-ipam/${nome}-${id[nome]}`;
const db = () => getTenantDb(T);

before(() => {
  withTenant(T, () => {
    const d = getTenantDb(T);
    for (const [nome, tipo] of [["fwl", "ssh"], ["nome", "ssh"], ["assente", "ssh"], ["udm", "unifi"]] as const) {
      id[nome] = creaCredenzialeDb(d, { name: nome, credential_type: tipo }).id;
      d.prepare("UPDATE credentials SET credential_ref = ? WHERE id = ?").run(percorso(nome), id[nome]);
    }
  });
});

beforeEach(() => {
  statoVaultProcesso().remoto = new VaultRemotoFinto({
    [percorso("fwl")]: { username: "dl-admin", password: "pw-vecchia" },
    [percorso("nome")]: { username: "dl-nome", password: "pw-nome" },
    [percorso("udm")]: { username: "dl-unifi", password: "pw-unifi" },
  });
  statoVaultProcesso().remotoNonAvviato = null;
  statoVaultProcesso().doppiaLetturaSegnalata.clear();
  process.env.DA_VAULT_DALINK = "1";
});

after(() => {
  delete process.env.DA_VAULT_DALINK;
  statoVaultProcesso().remoto = null;
  try { closeTenantDb(T); deleteTenantDatabase(T); } catch { /* già tolto */ }
  closeHubDb();
});

const riga = (k: string) =>
  db().prepare("SELECT credential_ref, encrypted_username, encrypted_password FROM credentials WHERE id = ?").get(id[k]) as
    { credential_ref: string | null; encrypted_username: string | null; encrypted_password: string | null };

describe("voci con riferimento e colonne vuote", () => {
  it("la sola password cambiata dalla pagina porta l'utente del kdbx nella colonna", () => {
    withTenant(T, () => {
      const e = modificaVoceDb(db(), id.fwl, { password: "pw-nuova" }, { password: "pw-nuova" });
      assert.equal(e.ok, true, JSON.stringify(e));
      const r = riga("fwl");
      assert.equal(r.credential_ref, null);
      assert.equal(safeDecrypt(r.encrypted_username!), "dl-admin");
      assert.equal(safeDecrypt(r.encrypted_password!), "pw-nuova");
    });
  });

  it("cambiare solo il nome non tocca riferimento né colonne", () => {
    withTenant(T, () => {
      const e = modificaVoceDb(db(), id.nome, { name: "nome nuovo" }, { name: "nome nuovo" });
      assert.equal(e.ok, true, JSON.stringify(e));
      const r = riga("nome");
      assert.equal(r.credential_ref, percorso("nome"));
      assert.equal(r.encrypted_username, null);
      assert.equal(r.encrypted_password, null);
    });
  });

  it("DA-Link senza la voce: modifica rifiutata, niente scritto", () => {
    withTenant(T, () => {
      const e = modificaVoceDb(db(), id.assente, { password: "x" }, { password: "x" });
      assert.equal(e.ok, false);
      assert.equal(riga("assente").credential_ref, percorso("assente"));
      assert.equal(riga("assente").encrypted_password, null);
    });
  });

  it("la vista mascherata e l'utente del controller vengono dal kdbx", () => {
    withTenant(T, () => {
      const p = presenzaCampiDb(db(), { id: id.udm, credential_ref: percorso("udm") });
      assert.deepEqual(p, { username: true, password: true });
      assert.deepEqual(utenteVoceControllerDb(db(), id.udm), { ok: true, username: "dl-unifi" });
    });
  });
});
