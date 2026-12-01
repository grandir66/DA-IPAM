// «Non so la porta» in parole: ogni forma che la regola scrive in `ramo` finisce in un gruppo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { motivoSenzaPorta } from "../motivo";

test("ogni ramo della regola ha il suo gruppo", () => {
  assert.equal(motivoSenzaPorta("A valle di SW-A · Port 5").gruppo, "dietro_switch");
  assert.equal(motivoSenzaPorta("A valle di SW-A · Port 5").testo, "è oltre SW-A, porta Port 5: da lì in poi nessuno switch lo riporta");
  assert.equal(motivoSenzaPorta("Solo su porte di passaggio (3)").gruppo, "solo_passaggio");
  assert.equal(motivoSenzaPorta("Visto da ROUTER · if21").testo, "lo vede solo ROUTER, nessuno switch");
  assert.equal(motivoSenzaPorta("Solo sul router ROUTER").gruppo, "solo_router");
  assert.equal(motivoSenzaPorta("Lease DHCP di ROUTER").gruppo, "solo_indirizzo");
  assert.equal(motivoSenzaPorta("Solo nello storico MAC-IP").gruppo, "solo_indirizzo");
  assert.equal(motivoSenzaPorta("Sul nodo PX-1").gruppo, "hypervisor");
  assert.equal(motivoSenzaPorta("Nessuna tabella lo vede").gruppo, "nessuno_lo_vede");
  assert.equal(motivoSenzaPorta(null).testo, "nessun apparato lo riporta");
});
