/**
 * Redirect al login senza `callbackUrl` (29/10/2026): quello di NextAuth portava
 * l'indirizzo interno del server (https://0.0.0.0:3001/) nella barra del browser.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { authConfig } from "@/lib/auth.config";

type Autorizza = (p: { auth: { user?: unknown } | null; request: { nextUrl: URL } }) => unknown;
const autorizza = authConfig.callbacks?.authorized as unknown as Autorizza;

test("senza sessione si va a /login senza indirizzo interno", async () => {
  const r = await autorizza({ auth: null, request: { nextUrl: new URL("https://0.0.0.0:3001/hosts?x=1") } });
  assert.ok(r instanceof Response);
  const dove = new URL((r as Response).headers.get("location") ?? "");
  assert.equal(dove.pathname, "/login");
  assert.equal(dove.search, "");
});

test("con sessione si passa", async () => {
  const r = await autorizza({ auth: { user: { id: "1" } }, request: { nextUrl: new URL("https://0.0.0.0:3001/hosts") } });
  assert.equal(r, true);
});

test("le rotte libere restano libere", async () => {
  const r = await autorizza({ auth: null, request: { nextUrl: new URL("https://0.0.0.0:3001/api/health") } });
  assert.equal(r, true);
});

// Sonda installata da IPAM (10/12/2026, ADR 0047): senza sessione passano SOLO le rotte sotto
// /api/traffico/sonde/invito/<codice>/ (le apre il codice dell'invito, controllato dalla rotta).
test("le rotte dell'invito sono aperte, quelle accanto restano chiuse", async () => {
  const senza = (percorso: string) => autorizza({ auth: null, request: { nextUrl: new URL(`https://0.0.0.0:3001${percorso}`) } });
  for (const p of ["script", "pacchetto", "passo", "registra"]) {
    assert.equal(await senza(`/api/traffico/sonde/invito/ABCD-EFGH-JKLM/${p}`), true, p);
  }
  for (const chiusa of [
    "/api/traffico/sonde/inviti", "/api/traffico/sonde/inviti/3", "/api/traffico/sonde/invito", "/api/traffico/sonde",
    "/api/traffico/collector", "/api/traffico/collector/1", "/api/traffico/regole/invia", "/traffico",
    "/api/traffico/sonde/invitox/ABCD/script",
  ]) {
    const r = await senza(chiusa);
    assert.ok(r instanceof Response, chiusa);
    assert.equal(new URL((r as Response).headers.get("location") ?? "").pathname, "/login", chiusa);
  }
});
