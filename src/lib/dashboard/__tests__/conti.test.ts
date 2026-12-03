/**
 * Dashboard e Findings contano le cose da sistemare allo stesso modo, e i kernel Linux installati ma non avviati
 * non contano (Riccardo, 02/12/2026, decisione 1). Dati finti con la forma vera di `RilievoUnito`.
 *
 * Run: node --import tsx --test src/lib/dashboard/__tests__/conti.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { barrePerRete, contiDaSistemare } from "@/lib/rilievi/gruppi";
import type { OspiteRilievo, RilievoUnito } from "@/lib/rilievi/tipi";

function r(p: Partial<RilievoUnito> & { id: string }): RilievoUnito {
  return {
    fonte: "wazuh", gravita: "Critical", titolo: p.id, prova: "", rimedio: "", ip: null, host_id: null,
    network_id: null, network_name: null, visto: null, cve_key: p.id, host_count: 1, chiaveTriage: p.id, ...p,
  };
}
const h = (id: number): OspiteRilievo => ({ host_id: id, ip: `192.0.2.${id}`, nome: `host-finto-${id}`, network_id: 1, network_name: "rete-finta" });

const RIGHE: RilievoUnito[] = [
  // Chrome critico su due host: due cose da sistemare.
  r({ id: "CVE-A", pacchetto: "Google Chrome 120.0", ospiti: [h(1), h(2)] }),
  // Kernel avviato sull'host 3, fermo sull'host 4: conta solo il 3.
  r({ id: "CVE-K1", pacchetto: "linux-image-6.8.0-147-generic 6.8.0-147.147", ospiti: [h(3), { ...h(4), kernelFermo: true }] }),
  // Solo kernel fermi, su un host che non ha altro: non conta.
  r({ id: "CVE-K2", pacchetto: "linux-image-6.8.0-117-generic 6.8.0-117.117", kernelNonAvviato: true, ospiti: [h(5)] }),
  // Una alta su un host già contato per Chrome.
  r({ id: "CVE-B", gravita: "High", pacchetto: "openssl 3.0.2", ospiti: [h(1)] }),
];

test("dashboard: le tessere sono la somma delle barre di Findings, kernel non avviati fuori", () => {
  const barre = barrePerRete(RIGHE);
  const conti = contiDaSistemare(barre);
  // Chrome su 1 e 2, kernel avviato su 3; la alta openssl su 1. Host 4 e 5 (kernel fermi) fuori.
  assert.deepEqual(conti, { critiche: 3, alte: 1, reti: 1 });
  assert.equal(conti.critiche, barre.reduce((n, b) => n + b.critical, 0));
});

test("dashboard: senza righe niente da sistemare, zero reti", () => {
  assert.deepEqual(contiDaSistemare(barrePerRete([])), { critiche: 0, alte: 0, reti: 0 });
});
