/**
 * Flussi esportati dagli apparati (2026-12-01): una fonte nuova ha il suo apprendimento e non fa avvisi,
 * IPAM legge apparati e interfacce dal collector, un collector vecchio (404) non è un errore.
 *
 * Incidente: il 01/12 i flussi del router di core hanno fatto nascere 10 avvisi in 18 minuti
 * (5 `vlan_chiuse`, 5 `volume`): il router vede traffico che la copia non vede, e le abitudini non lo conoscevano.
 *
 * Run: node --import tsx --test src/lib/traffico/__tests__/flussi-apparati.test.ts
 */
import "@/lib/__tests__/support/data-dir-isolata";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { closeTenantDb, deleteTenantDatabase, withTenant } from "@/lib/db-tenant";
import { closeHubDb } from "@/lib/db-hub";
import { creaCollector, dbTraffico, sincronizzaTraffico, type Lettore, type RigaCollector } from "@/lib/traffico/lettura";
import { calcolaVolumi, fontiInApprendimento, soloAvvisiDiFonteNuova, type AnomaliaNuova } from "@/lib/traffico/anomalie";
import { CollectorErrore } from "@/lib/traffico/collector-client";
import { elencoApparati, porteApparato } from "@/lib/traffico/apparati";

const T = "TRAFF0112";
const adesso = new Date().toISOString().slice(0, 19).replace("T", " ");
const giorno = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const R1 = "198.51.100.1";

function riga(seq: number, fonte: string | undefined, byte = 1000): RigaCollector {
  return { seq, inizio: adesso, durata_s: 300, client: "10.0.0.5", server: "10.0.1.9", proto: 6, porta: 443, byte, pacchetti: 1, flussi: 1, esterni: 0, fonte };
}

function finto(coppie: RigaCollector[], apparati: unknown[] | "404", stato: Record<string, unknown> = {}): Lettore {
  return (async (_c: unknown, percorso: string) => {
    if (percorso === "/v1/stato") return { versione: "0.2.0", nome: "t", avviato: "", ultimo_seq: coppie.length, pacchetti_visti: 1, pacchetti_persi: 0, copertura: 1, ...stato };
    const u = new URL(percorso, "https://x");
    const dopo = Number(u.searchParams.get("dopo"));
    if (u.pathname === "/v1/coppie") {
      const p = coppie.filter((r) => r.seq > dopo);
      return { righe: p, ultimo_seq: p.at(-1)?.seq ?? dopo, altri: false, buco: false };
    }
    if (u.pathname === "/v1/apparati") {
      if (apparati === "404") throw new CollectorErrore("Rotta sconosciuta", 404);
      const p = (apparati as { seq: number }[]).filter((r) => r.seq > dopo);
      return { righe: p, ultimo_seq: p.at(-1)?.seq ?? dopo, altri: false, buco: false };
    }
    return { righe: [], ultimo_seq: dopo, altri: false, buco: false };
  }) as Lettore;
}

after(() => {
  closeTenantDb(T);
  deleteTenantDatabase(T);
  closeHubDb();
});

test("una fonte di flussi appena vista è in apprendimento; la copia (mirror) mai", async () => {
  await withTenant(T, async () => {
    creaCollector({ nome: "c1", sede: "", url: "https://c1.example:8477", gettone: "g", impronta: "AA".repeat(32) });
    const viste: (Set<string> | undefined)[] = [];
    await sincronizzaTraffico(finto([riga(1, "netflow"), riga(2, undefined)], []), (_d, _i, _r, nuove) => { viste.push(nuove); });
    assert.deepEqual([...(viste[0] ?? [])], ["netflow"]);
    const d = dbTraffico();
    assert.deepEqual([...fontiInApprendimento(d, 1, adesso)], ["netflow"]);
    // dopo 14 giorni l'apprendimento è chiuso
    d.prepare("UPDATE traffico_fonti SET prima_vista = datetime('now', '-15 days') WHERE fonte = 'netflow'").run();
    assert.deepEqual([...fontiInApprendimento(d, 1, adesso)], []);
  });
});

test("da una fonte in apprendimento resta solo «host non censito»", () => {
  const a = (tipo: AnomaliaNuova["tipo"]): AnomaliaNuova => ({ tipo, gravita: 2, client: "10.0.0.5", server: "", proto: 0, porta: 0, dettaglio: {} });
  assert.deepEqual(soloAvvisiDiFonteNuova([a("vlan_chiuse"), a("non_censito"), a("coppia_nuova"), a("impianto"), a("molti_contatti")]).map((x) => x.tipo), ["non_censito"]);
});

test("il volume non si giudica su una fonte in apprendimento", async () => {
  await withTenant(T, async () => {
    const d = dbTraffico();
    d.exec("DELETE FROM traffico_coppie; DELETE FROM traffico_anomalie; DELETE FROM traffico_fonti");
    const ins = d.prepare("INSERT INTO traffico_coppie (giorno, collector_id, fonte, client, server, proto, porta, byte, pacchetti, flussi, esterni, prima_vista, ultima_vista) VALUES (?, 1, ?, '10.0.0.5', '10.0.1.9', 6, 443, ?, 1, 1, 0, ?, ?)");
    for (let n = 1; n <= 9; n++) ins.run(giorno(n), "mirror", n === 1 ? 110_000_000 : 100_000_000, `${giorno(n)} 10:00:00`, `${giorno(n)} 10:00:00`);
    ins.run(giorno(1), "netflow", 9_000_000_000, `${giorno(1)} 10:00:00`, `${giorno(1)} 10:00:00`);
    d.prepare("INSERT INTO traffico_fonti (collector_id, fonte, prima_vista) VALUES (1, 'netflow', ?)").run(`${giorno(1)} 10:00:00`);
    assert.equal(calcolaVolumi(d, giorno(1)), 0, "la fonte nuova non fa volume");
    d.prepare("UPDATE traffico_fonti SET prima_vista = ? WHERE fonte = 'netflow'").run(`${giorno(30)} 10:00:00`);
    assert.ok(calcolaVolumi(d, giorno(1)) > 0, "chiuso l'apprendimento, il salto si vede");
  });
});

test("IPAM legge apparati e interfacce; chi non è in inventario resta visibile", async () => {
  await withTenant(T, async () => {
    const d = dbTraffico();
    const porte = [
      { seq: 1, inizio: adesso, durata_s: 300, apparato: R1, fonte: "netflow", if_in: 3, if_out: 7, byte: 5000, pacchetti: 50, flussi: 2 },
      { seq: 2, inizio: adesso, durata_s: 300, apparato: R1, fonte: "netflow", if_in: 3, if_out: 7, byte: 1000, pacchetti: 10, flussi: 1 },
      { seq: 3, inizio: adesso, durata_s: 300, apparato: "non un indirizzo", fonte: "netflow", if_in: 1, if_out: 2, byte: 1, pacchetti: 1, flussi: 1 },
    ];
    const stato = { apparati: [{ indirizzo: R1, fonte: "netflow", primo_visto: adesso, ultimo_visto: adesso, versione: 10, campionamento: 0 }], flussi_rifiutati: 4 };
    const esito = await sincronizzaTraffico(finto([], porte, stato), () => {});
    assert.equal(esito.errori, 0);
    const el = elencoApparati();
    assert.equal(el.length, 1);
    assert.deepEqual([el[0].indirizzo, el[0].fonte, el[0].versione, el[0].device_id, el[0].in_inventario], [R1, "netflow", 10, null, false]);
    assert.deepEqual(porteApparato(1, R1, 7).map((p) => [p.if_in, p.if_out, p.byte, p.flussi]), [[3, 7, 6000, 3]]);
    assert.equal((d.prepare("SELECT cursore_apparati AS c, flussi_rifiutati AS r FROM traffico_collector WHERE id = 1").get() as { c: number; r: number }).c, 3);
    // riletto: niente doppi
    await sincronizzaTraffico(finto([], porte, stato), () => {});
    assert.equal(porteApparato(1, R1, 7)[0].byte, 6000);
  });
});

test("un collector vecchio senza /v1/apparati non è un errore", async () => {
  await withTenant(T, async () => {
    const esito = await sincronizzaTraffico(finto([], "404"), () => {});
    assert.equal(esito.errori, 0);
  });
});

test("tipi di traffico per interfaccia: dal collector 0.3.0 (protocollo e porta), niente tipi da un collector di prima", async () => {
  await withTenant(T, async () => {
    const R2 = "198.51.100.2";
    const b = { inizio: adesso, durata_s: 300, apparato: R2, fonte: "netflow", pacchetti: 1, flussi: 1 };
    const apparati = [
      { seq: 101, ...b, if_in: 3, if_out: 7, proto: 6, porta: 443, byte: 5000 },
      { seq: 102, ...b, if_in: 3, if_out: 7, proto: 6, porta: 445, byte: 9000 },
      { seq: 103, ...b, if_in: 3, if_out: 7, proto: 6, porta: 8443, byte: 500 },
      { seq: 104, ...b, if_in: 3, if_out: 7, proto: 0, porta: 0, byte: 100 },
      // collector di prima: nessun protocollo, nessuna porta
      { seq: 105, ...b, if_in: 9, if_out: 7, byte: 700 },
    ];
    await sincronizzaTraffico(finto([], apparati), () => {});
    const porte = porteApparato(1, R2, 7);
    assert.deepEqual(porte.map((p) => [p.if_in, p.byte]), [[3, 14600], [9, 700]]);
    assert.deepEqual(porte[0].tipi, [{ tipo: "file", byte: 9000 }, { tipo: "web", byte: 5500 }, { tipo: "altro", byte: 100 }]);
    assert.deepEqual(porte[1].tipi, []);
  });
});

test("un apparato si riconosce anche dall'indirizzo di una sua interfaccia, non solo da quello di registrazione", async () => {
  // Incidente 01/12: il router di core, in inventario con un altro suo indirizzo, risultava «Non in inventario».
  await withTenant(T, async () => {
    const d = dbTraffico();
    const fisico = Number(d.prepare("INSERT INTO physical_devices (vendor, sysname) VALUES ('mikrotik', 'R-PROVA')").run().lastInsertRowid);
    const iface = Number(d.prepare("INSERT INTO device_interfaces (physical_device_id, ifname) VALUES (?, 'ether1')").run(fisico).lastInsertRowid);
    d.prepare("INSERT INTO device_interface_addresses (interface_id, ip) VALUES (?, ?)").run(iface, R1);
    const { apparatiPerIndirizzo } = await import("@/lib/traffico/apparati");
    assert.equal(apparatiPerIndirizzo().get(R1), undefined, "senza un apparato in inventario legato a quell'oggetto fisico non si inventa niente");
    const dev = Number(d.prepare("INSERT INTO network_devices (name, host, device_type, vendor, protocol, physical_device_id) VALUES ('R-PROVA', '203.0.113.9', 'router', 'mikrotik', 'ssh', ?)").run(fisico).lastInsertRowid);
    assert.equal(apparatiPerIndirizzo().get(R1)?.id, dev);
    assert.equal(apparatiPerIndirizzo().get("203.0.113.9")?.id, dev);
    const a = elencoApparati().find((x) => x.indirizzo === R1);
    assert.equal(a?.in_inventario, true);
    assert.equal(a?.device_nome, "R-PROVA");
  });
});

test("chi ha visto la coppia e le traduzioni NAT: letti dal collector 0.4.0, uniti senza doppi", async () => {
  await withTenant(T, async () => {
    const { senzaDoppi } = await import("@/lib/traffico/insieme");
    const { elencoNat } = await import("@/lib/traffico/nat");
    const { apparatiValidi } = await import("@/lib/traffico/lettura");
    assert.equal(apparatiValidi("198.51.100.2, non-un-indirizzo,198.51.100.1,198.51.100.1"), "198.51.100.1,198.51.100.2");
    assert.equal(apparatiValidi(""), null);
    const c = (seq: number, apparati: string | undefined, fonte = "netflow") => ({ ...riga(seq, fonte), client: "10.9.0.5", server: "10.9.1.9", apparati });
    const nat = [
      { seq: 1, inizio: adesso, apparato: R1, fonte: "netflow", verso: "uscita", interno: "10.9.0.5", pubblico: "203.0.113.200", proto: 0, porta: 0, porta_interna: 0, byte: 1000, pacchetti: 3, flussi: 2 },
      { seq: 2, inizio: adesso, apparato: R1, fonte: "netflow", verso: "uscita", interno: "10.9.0.5", pubblico: "203.0.113.200", proto: 0, porta: 0, porta_interna: 0, byte: 500, pacchetti: 1, flussi: 1 },
      { seq: 3, inizio: adesso, apparato: R1, fonte: "netflow", verso: "entrata", interno: "10.9.1.9", pubblico: "203.0.113.200", proto: 6, porta: 8443, porta_interna: 443, byte: 70, pacchetti: 1, flussi: 1 },
      { seq: 4, inizio: adesso, apparato: R1, fonte: "netflow", verso: "di lato", interno: "10.9.1.9", pubblico: "203.0.113.200", proto: 6, porta: 1, porta_interna: 1, byte: 9, pacchetti: 1, flussi: 1 },
    ];
    const base = finto([c(201, R1), c(202, `${R1},198.51.100.7`), c(203, "198.51.100.7"), c(204, undefined, "mirror") as RigaCollector], []);
    const lettore = (async (a: unknown, percorso: string) => {
      const u = new URL(percorso, "https://x");
      if (u.pathname === "/v1/nat") {
        const p = nat.filter((r) => r.seq > Number(u.searchParams.get("dopo")));
        return { righe: p, ultimo_seq: p.at(-1)?.seq ?? 0, altri: false, buco: false };
      }
      return (base as unknown as (a: unknown, p: string) => Promise<unknown>)(a, percorso);
    }) as Lettore;
    await sincronizzaTraffico(lettore, () => {});
    const salvati = dbTraffico().prepare("SELECT fonte, apparati FROM traffico_coppie WHERE client = '10.9.0.5' ORDER BY fonte").all() as { fonte: string; apparati: string | null }[];
    assert.deepEqual(salvati.map((r) => [r.fonte, senzaDoppi(r.apparati)]), [["mirror", null], ["netflow", `${R1},198.51.100.7`]]);
    const ore = dbTraffico().prepare("SELECT apparati FROM traffico_ore WHERE client = '10.9.0.5' AND fonte = 'netflow'").get() as { apparati: string | null };
    assert.equal(senzaDoppi(ore.apparati), `${R1},198.51.100.7`);
    assert.deepEqual(elencoNat(7).map((n) => [n.verso, n.interno, n.pubblico, n.porta, n.porta_interna, n.byte, n.flussi]),
      [["uscita", "10.9.0.5", "203.0.113.200", 0, 0, 1500, 3], ["entrata", "10.9.1.9", "203.0.113.200", 8443, 443, 70, 1]]);
    assert.equal(elencoNat(7, "entrata").length, 1);
  });
});

test("quadro del NAT: uscite raggruppate per indirizzo pubblico, pubblicazioni incrociate con Esposizione", async () => {
  const { porteDichiarate, eDichiarata, quadroNat } = await import("@/lib/traffico/nat");
  const porte = porteDichiarate([
    { tipo: "inoltro", porta: "443/tcp, 8443/tcp" }, { tipo: "inoltro", porta: "29810-29816/udp" }, { tipo: "inoltro", porta: "25" },
    { tipo: "gestione", porta: "22/tcp" }, { tipo: "inoltro", porta: null },
  ]);
  assert.equal(eDichiarata(porte, 6, 8443), true);
  assert.equal(eDichiarata(porte, 17, 29812), true);
  assert.equal(eDichiarata(porte, 6, 29812), false, "stessa porta, altro protocollo");
  assert.equal(eDichiarata(porte, 6, 25), true, "senza protocollo dichiarato vale la sola porta");
  assert.equal(eDichiarata(porte, 6, 22), false, "la gestione dell'apparato non è una pubblicazione");
  await withTenant(T, async () => {
    const ins = dbTraffico().prepare(`INSERT INTO traffico_nat (giorno, collector_id, apparato, verso, interno, pubblico, proto, porta, porta_interna, byte, pacchetti, flussi, prima_vista, ultima_vista)
      VALUES (date('now'), 1, '198.51.100.9', ?, ?, ?, ?, ?, ?, ?, 1, ?, datetime('now'), datetime('now'))`);
    ins.run("uscita", "10.8.0.5", "203.0.113.77", 0, 0, 0, 900, 4);
    ins.run("uscita", "10.8.0.6", "203.0.113.77", 0, 0, 0, 100, 1);
    ins.run("uscita", "10.8.0.7", "203.0.113.78", 0, 0, 0, 50, 1);
    ins.run("entrata", "10.8.1.9", "203.0.113.77", 6, 11122, 22, 70, 3);
    const q = quadroNat(7);
    const mie = q.uscite.filter((u) => u.pubblico.startsWith("203.0.113.7"));
    assert.deepEqual(mie.map((u) => [u.pubblico, u.macchine, u.byte, u.interne.map((i) => i.ip)]),
      [["203.0.113.77", 2, 1000, ["10.8.0.5", "10.8.0.6"]], ["203.0.113.78", 1, 50, ["10.8.0.7"]]]);
    const p = q.pubblicazioni.find((x) => x.porta === 11122);
    assert.deepEqual([p?.pubblico, p?.interno, p?.porta_interna, p?.flussi, p?.dichiarata], ["203.0.113.77", "10.8.1.9", 22, 3, null]);
  });
});
