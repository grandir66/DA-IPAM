/**
 * Un kernel Linux installato ma non avviato non è un server esposto (Riccardo, 02/12/2026). Nel dubbio la funzione
 * dice «falso»: una CVE resta fra quelle da sistemare finché non si SA che il kernel non gira.
 * Run: node --import tsx --test src/lib/rilievi/__tests__/kernel.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { kernelNonAvviato } from "../kernel";

test("kernel vecchio rimasto installato: versione del pacchetto diversa da quella avviata", () => {
  assert.equal(kernelNonAvviato("linux-image-6.8.0-117-generic 6.8.0-117.117", "6.8.0-147-generic"), true);
  assert.equal(kernelNonAvviato("linux-modules-extra-6.8.0-117-generic 6.8.0-117.117", "6.8.0-147-generic"), true);
  assert.equal(kernelNonAvviato("linux-headers-6.8.0-117 6.8.0-117.117", "6.8.0-147-generic"), true);
  assert.equal(kernelNonAvviato("linux-image-6.1.0-18-amd64 6.1.76-1", "6.1.0-31-amd64"), true);
  assert.equal(kernelNonAvviato("proxmox-kernel-6.8.12-4-pve-signed 6.8.12-4", "6.8.12-9-pve"), true);
});

test("il kernel che gira resta da sistemare", () => {
  assert.equal(kernelNonAvviato("linux-image-6.8.0-147-generic 6.8.0-147.153", "6.8.0-147-generic"), false);
  assert.equal(kernelNonAvviato("linux-headers-6.8.0-147 6.8.0-147.153", "6.8.0-147-generic"), false);
  assert.equal(kernelNonAvviato("proxmox-kernel-6.8.12-9-pve-signed 6.8.12-9", "6.8.12-9-pve"), false);
});

test("nel dubbio è falso: kernel avviato ignoto, pacchetto senza versione nel nome, altro software", () => {
  assert.equal(kernelNonAvviato("linux-image-6.8.0-117-generic 6.8.0-117.117", null), false);
  assert.equal(kernelNonAvviato("linux-image-6.8.0-117-generic 6.8.0-117.117", ""), false);
  assert.equal(kernelNonAvviato("linux-image-generic 6.8.0.147.150", "6.8.0-147-generic"), false);
  assert.equal(kernelNonAvviato("linux-firmware 20240318", "6.8.0-147-generic"), false);
  assert.equal(kernelNonAvviato("Google Chrome 122.0.6261.95", "6.8.0-147-generic"), false);
  assert.equal(kernelNonAvviato(null, "6.8.0-147-generic"), false);
});
