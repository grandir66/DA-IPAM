/**
 * Tipi di traffico (2026-12-01): ogni coppia ha un tipo, una porta sta in un tipo solo, e la vista d'insieme
 * li somma e li filtra.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/tipi-traffico.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TIPI_TRAFFICO, TIPO_ALTRO, eReteVideo, sommaPerTipo, tipoDi, tipoTraffico } from "@/lib/traffico/tipi-traffico";
import { calcolaInsieme, type RigaCoppia } from "@/lib/traffico/insieme";

test("porta e protocollo danno il tipo; ciò che non si conosce resta «altro»", () => {
  assert.equal(tipoDi(6, 445), "file");
  assert.equal(tipoDi(6, 443), "web");
  assert.equal(tipoDi(17, 443), "web");
  assert.equal(tipoDi(17, 53), "nomi");
  assert.equal(tipoDi(6, 502), "impianti");
  assert.equal(tipoDi(6, 5901), "remoto");
  assert.equal(tipoDi(6, 554), "voce", "RTSP delle telecamere: metà di «Altro» sull'IPAM di Domarc, 03/12");
  assert.equal(tipoDi(50, 0), "vpn");
  assert.equal(tipoDi(1, 0), "nomi");
  assert.equal(tipoDi(6, 0), TIPO_ALTRO, "porte alte");
  assert.equal(tipoDi(6, 31337), TIPO_ALTRO);
  assert.equal(tipoTraffico("inventato").id, TIPO_ALTRO);
});

test("ogni tipo si distingue da tutti gli altri per colore più trama, e l'ultimo è «altro»", () => {
  const segni = TIPI_TRAFFICO.map((t) => `${t.colore}/${t.trama}`);
  assert.equal(new Set(segni).size, TIPI_TRAFFICO.length);
  assert.equal(TIPI_TRAFFICO.at(-1)?.id, TIPO_ALTRO);
  assert.equal(new Set(TIPI_TRAFFICO.map((t) => t.id)).size, TIPI_TRAFFICO.length);
});

test("la somma per tipo va dal più grosso", () => {
  assert.deepEqual(sommaPerTipo([{ proto: 6, porta: 445, byte: 10 }, { proto: 6, porta: 443, byte: 30 }, { proto: 6, porta: 139, byte: 5 }, { proto: 6, porta: 9, byte: 0 }]),
    [{ tipo: "web", byte: 30 }, { tipo: "file", byte: 15 }]);
});

const c = (client: string, server: string, porta: number, byte: number, fonti = "mirror"): RigaCoppia =>
  ({ client, server, proto: 6, porta, byte, pacchetti: 1, flussi: 1, esterni: 0, ultima_vista: "2026-12-01 10:00:00", fonti });
const RIGHE = [c("10.0.1.5", "10.0.2.9", 445, 100), c("10.0.1.5", "10.0.2.9", 443, 40, "mirror,netflow"), c("10.0.1.6", "10.0.3.9", 502, 7, "netflow")];
const reteDi = (ip: string) => ip.split(".")[2];

test("la vista d'insieme dà i tipi del periodo e, fra reti, i tipi di ogni riga", () => {
  const e = calcolaInsieme(RIGHE, reteDi, () => null, { vista: "reti" });
  assert.deepEqual(e.tipi, [{ tipo: "file", byte: 100 }, { tipo: "web", byte: 40 }, { tipo: "impianti", byte: 7 }]);
  assert.deepEqual(e.reti[0].tipi, [{ tipo: "file", byte: 100 }, { tipo: "web", byte: 40 }]);
});

test("il filtro per tipo stringe righe e numeri, ma l'elenco dei tipi resta intero (serve a cambiare scelta)", () => {
  const e = calcolaInsieme(RIGHE, reteDi, () => null, { vista: "coppie", tipo: "web" });
  assert.equal(e.totale, 1);
  assert.equal(e.tessere.byte, 40);
  assert.equal(e.tipi.length, 3);
});

test("il filtro «visto da» separa la copia dai flussi degli apparati", () => {
  assert.equal(calcolaInsieme(RIGHE, reteDi, () => null, { vista: "coppie", fonte: "flussi" }).totale, 2);
  assert.equal(calcolaInsieme(RIGHE, reteDi, () => null, { vista: "coppie", fonte: "copia" }).totale, 2);
});

test("il video delle telecamere su porte casuali si riconosce dalla rete di videosorveglianza (Domarc, 03/12)", () => {
  assert.equal(eReteVideo("VLAN 70 - VIDEOSORVEGLIANZA"), true);
  assert.equal(eReteVideo("TVCC magazzino"), true);
  assert.equal(eReteVideo("VLAN 40 - Management"), false);
  const righe = [
    { client: "192.168.70.180", server: "192.168.40.23", proto: 17, porta: 0, byte: 300, pacchetti: 1, flussi: 1, esterni: 0, ultima_vista: "" },
    { client: "192.168.40.23", server: "192.168.70.180", proto: 6, porta: 443, byte: 10, pacchetti: 1, flussi: 1, esterni: 0, ultima_vista: "" },
    { client: "192.168.5.1", server: "192.168.40.23", proto: 17, porta: 0, byte: 5, pacchetti: 1, flussi: 1, esterni: 0, ultima_vista: "" },
  ];
  const rete = (ip: string) => ip.split(".")[2];
  const e = calcolaInsieme(righe, rete, () => null, { vista: "coppie" }, new Set(["70"]));
  assert.deepEqual(e.coppie.map((c) => c.tipo), ["voce", "web", TIPO_ALTRO], "web resta web; fuori dalla rete video resta «altro»");
  assert.deepEqual(e.tipi.map((t) => t.tipo), ["voce", "web", TIPO_ALTRO]);
  assert.equal(calcolaInsieme(righe, rete, () => null, { vista: "coppie", tipo: "voce" }, new Set(["70"])).totale, 1);
});
