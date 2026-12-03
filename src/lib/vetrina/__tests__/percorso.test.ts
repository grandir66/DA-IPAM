/**
 * 3.3 Senza accesso si apre SOLO la pagina `/vetrina/<chiave>`: nessuna API nuova pubblica. Con la chiave giusta
 * ogni `/api/*` continua a chiedere l'accesso (senza sessione il controllo d'ingresso non lascia passare).
 *
 * Run: node --import tsx --test src/lib/vetrina/__tests__/percorso.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { percorsoVetrina } from "../percorso";
import { authConfig } from "@/lib/auth.config";

const CHIAVE = "k7QmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAx2Rf9a";

test("3.3 il solo percorso aperto è /vetrina/<chiave>", () => {
  assert.equal(percorsoVetrina(`/vetrina/${CHIAVE}`), true);
  for (const no of ["/vetrina", "/vetrina/", `/vetrina/${CHIAVE}/altro`, `/vetrinax/${CHIAVE}`, `/api/vetrina/${CHIAVE}`, "/api/hosts", "/", "/cliente", `/x/vetrina/${CHIAVE}`]) {
    assert.equal(percorsoVetrina(no), false, no);
  }
});

type Autorizza = (p: { auth: null; request: { nextUrl: URL; method: string; headers: Headers } }) => unknown;

test("3.3 senza sessione: la pagina passa, ogni /api resta chiusa anche con la chiave", async () => {
  const autorizza = authConfig.callbacks?.authorized as unknown as Autorizza;
  const prova = (percorso: string) => autorizza({ auth: null, request: { nextUrl: new URL(`https://ipam.example.test${percorso}`), method: "GET", headers: new Headers() } });
  assert.equal(await prova(`/vetrina/${CHIAVE}`), true);
  for (const p of ["/api/hosts", "/api/vista-cliente/casa", "/api/vista-cliente/vetrina", `/api/hosts?chiave=${CHIAVE}`, `/api/vetrina/${CHIAVE}`, "/api/status/changes", "/"]) {
    assert.notEqual(await prova(p), true, p);
  }
});
