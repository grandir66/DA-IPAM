/**
 * SIEM (05/12/2026): catalogo delle aree, domande all'indexer e lettura delle risposte, confronto delle versioni degli
 * agenti, filtri delle CVE sul database vero dello schema. Riccardo: «compresi i filtri per evitare l'eccesso di CVE».
 */
import Database from "better-sqlite3";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ALLARMI_DI_ROUTINE, AREE_EVENTI, AREE_SIEM, areaPerId, filtroNotevoli, gruppiDi } from "../aree";
import { FAMIGLIE_STORMSHIELD, filtroFamiglia } from "../stormshield";
import { corpoAreeConDati, corpoEventiArea, corpoPanoramica, eventoDaDocumento, leggiAreeVuote, leggiEventi, leggiPanoramica } from "../indexer";
import { clausoleNostri } from "../nostri";
import { cveFiltrate, riepilogoCve, versioneVecchia } from "../dati";

describe("aree del SIEM", () => {
  it("le aree chieste da Riccardo ci sono, con id unici", () => {
    const ids = AREE_SIEM.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ["agenti", "vulnerabilita", "sicurezza", "ndr", "accessi", "vpn", "file-server", "microsoft365", "posta", "backup", "applicativi", "firewall", "rete"]) assert.ok(ids.includes(id), id);
  });
  it("ogni area di eventi contiene i gruppi di tutte le sue voci", () => {
    for (const a of AREE_EVENTI) {
      assert.ok(a.gruppi.length > 0);
      for (const v of a.voci) for (const g of v.gruppi) assert.ok(a.gruppi.includes(g), `${a.id}/${g}`);
    }
  });
  it("Microsoft 365 tiene sia Exchange sia SharePoint", () => {
    const m = areaPerId("microsoft365")!;
    assert.ok(gruppiDi(m, "exchange").includes("ExchangeItem"));
    assert.ok(gruppiDi(m, "sharepoint").includes("SharePointFileOperation"));
    assert.deepEqual(gruppiDi(m, "inesistente"), m.gruppi);
  });
});

describe("indexer", () => {
  it("la panoramica è un'aggregazione sola, senza documenti, con un filtro per area", () => {
    const c = corpoPanoramica("2026-12-01T00:00:00Z", "day") as { size: number; aggs: Record<string, unknown> };
    assert.equal(c.size, 0);
    for (const a of AREE_EVENTI) assert.ok(c.aggs[a.id]);
  });
  it("legge la risposta della panoramica", () => {
    const r = leggiPanoramica({
      hits: { total: { value: 1234 } },
      aggregations: {
        notevoli: { doc_count: 12 }, agenti: { value: 3 },
        "file-server": { doc_count: 100, notevoli: { doc_count: 2 }, tempo: { buckets: [{ key: 1, key_as_string: "2026-12-04", doc_count: 60 }] }, voci: { buckets: { letture: { doc_count: 70 } } }, regole: { buckets: [{ key: "lettura", doc_count: 70 }] } },
      },
    });
    assert.equal(r.eventi, 1234);
    const fs = r.aree.find((a) => a.id === "file-server")!;
    assert.equal(fs.eventi, 100);
    assert.equal(fs.notevoli, 2);
    assert.equal(fs.voci.find((v) => v.id === "letture")?.n, 70);
    assert.equal(r.aree.find((a) => a.id === "firewall")?.eventi, 0);
  });
  it("la ricerca degli eventi non si rompe sulla sintassi e la pagina ha un tetto", () => {
    const c = corpoEventiArea({ gruppi: ["fileserver"], dalle: "x", cerca: 'a "b', pagina: 999, livelloMin: 10 }) as { from: number; query: { bool: { must: Array<{ simple_query_string: { lenient: boolean } }>; filter: unknown[] } } };
    assert.equal(c.query.bool.must[0]!.simple_query_string.lenient, true);
    assert.equal(c.from, 49 * 100);
    assert.equal(c.query.bool.filter.length, 3);
  });
  it("un evento syslog prende l'IP dalla sorgente, un evento Windows utente e cartella", () => {
    assert.equal(eventoDaDocumento({ location: "172.16.1.222", rule: { level: 3, description: "UniFi" } }).ip, "172.16.1.222");
    // Synology (DTS, 05/12): la sorgente è il manager (127.0.0.1), il dato vero sta in data.synology.
    const syn = eventoDaDocumento({ location: "127.0.0.1", data: { synology: { user: "e.cassano", srcip: "172.16.10.9", path: "/Tecnico/a.dwg" } } });
    assert.equal(syn.ip, "172.16.10.9");
    assert.equal(syn.utente, "e.cassano");
    assert.equal(syn.oggetto, "/Tecnico/a.dwg");
    assert.equal(eventoDaDocumento({ location: "127.0.0.1" }).ip, null);
    const w = eventoDaDocumento({ rule: { level: 5, mitre: { tactic: ["Collection"] } }, data: { win: { eventdata: { targetUserName: "m.rossi", shareName: "\\\\*\\Commerciale", relativeTargetName: "Offerte\\a.pdf", ipAddress: "172.16.10.57" } } } });
    assert.equal(w.utente, "m.rossi");
    assert.equal(w.ip, "172.16.10.57");
    assert.equal(w.oggetto, "\\\\*\\Commerciale\\Offerte\\a.pdf");
    assert.deepEqual(w.tattiche, ["Collection"]);
    assert.equal(leggiEventi({ hits: { total: { value: 1 }, hits: [{ _source: { rule: { level: 12 } } }] } }).eventi[0]!.livello, 12);
  });
});

describe("agenti e CVE", () => {
  it("versione vecchia = minore più bassa della più recente", () => {
    assert.equal(versioneVecchia("Wazuh v4.12.0", "Wazuh v4.14.9"), true);
    assert.equal(versioneVecchia("Wazuh v4.14.5", "Wazuh v4.14.9"), false);
    assert.equal(versioneVecchia(null, "Wazuh v4.14.9"), false);
  });
  it("di serie solo critiche e alte valide; per programma le raggruppa", () => {
    const db = new Database(":memory:");
    db.exec(`CREATE TABLE wazuh_vuln (agent_id TEXT, cve TEXT, severity TEXT, cvss2_score REAL, cvss3_score REAL, package_name TEXT, package_version TEXT, status TEXT, title TEXT, published TEXT)`);
    const ins = db.prepare("INSERT INTO wazuh_vuln VALUES (?,?,?,?,?,?,?,?,?,?)");
    ins.run("001", "CVE-1", "Critical", null, 9.8, "chrome", "1", "VALID", "t", "2026-01-01");
    ins.run("002", "CVE-1", "Critical", null, 9.8, "chrome", "2", "VALID", "t", "2026-01-01");
    ins.run("001", "CVE-2", "High", null, 7.5, "chrome", "1", "VALID", "t", null);
    ins.run("001", "CVE-3", "Medium", null, 5, "zip", "1", "VALID", "t", null);
    ins.run("001", "CVE-4", "Critical", null, 9, "old", "1", "SOLVED", "t", null);
    const p = cveFiltrate(db, { vista: "programmi", gravita: ["Critical", "High"] });
    assert.equal(p.totale, 1);
    assert.deepEqual({ ...p.righe[0], cvssMax: undefined }, { programma: "chrome", cve: 2, critiche: 1, alte: 1, agenti: 2, versioni: 2, cvssMax: undefined });
    const c = cveFiltrate(db, { vista: "cve", gravita: ["Critical", "High", "Medium", "Low"], cvssMin: 7 });
    assert.deepEqual(c.righe.map((r) => (r as { cve: string }).cve), ["CVE-1", "CVE-2"]);
    const rc = riepilogoCve(db);
    assert.equal(rc.cve, 3);
    assert.equal(rc.programmi, 2);
    assert.deepEqual(rc.perGravita, { Critical: 1, High: 1, Medium: 1, Low: 0 });
  });
});

it("Microsoft 365: MailItemsAccessed nascosto di serie in panoramica e pagina", async () => {
  const { areaPerId } = await import("../aree");
  const { clausolaNascosti, corpoEventiArea, corpoPanoramica } = await import("../indexer");
  const m365 = areaPerId("microsoft365")!;
  const via = clausolaNascosti(m365);
  assert.ok(via, "l'area M365 ha una clausola di rumore");
  assert.match(JSON.stringify(via), /MailItemsAccessed/);
  assert.equal(clausolaNascosti(areaPerId("firewall")!), null);
  const pan = corpoPanoramica("now-7d", "day") as { aggs: Record<string, { filter: unknown }> };
  assert.match(JSON.stringify(pan.aggs.microsoft365.filter), /must_not/);
  assert.doesNotMatch(JSON.stringify(pan.aggs.firewall.filter), /must_not/);
  const conRumore = corpoEventiArea({ gruppi: m365.gruppi, dalle: "now-7d", nascondi: null }) as { query: { bool: Record<string, unknown> } };
  assert.deepEqual(conRumore.query.bool.must_not, []);
  const senza = corpoEventiArea({ gruppi: m365.gruppi, dalle: "now-7d", nascondi: via }) as { query: { bool: Record<string, unknown> } };
  assert.deepEqual(senza.query.bool.must_not, [via]);
});

it("VPN: «Altre VPN» non riconta IPsec (06/12: 58 + 163 su 182 eventi)", () => {
  const vpn = areaPerId("vpn")!;
  const pan = corpoPanoramica("now-24h", "hour") as { aggs: Record<string, { aggs: { voci: { filters: { filters: Record<string, unknown> } } } }> };
  assert.match(JSON.stringify(pan.aggs.vpn.aggs.voci.filters.filters.altre), /must_not.*ipsec/);
  const c = corpoEventiArea({ gruppi: gruppiDi(vpn, "altre"), escludiGruppi: ["ipsec"], dalle: "now-24h" }) as { query: { bool: { must_not: unknown[] } } };
  assert.match(JSON.stringify(c.query.bool.must_not), /ipsec/);
});

it("i notevoli non contano gli allarmi di routine del firewall (06/12)", () => {
  const corpo = JSON.stringify(corpoPanoramica("2026-12-01T00:00:00Z", "day"));
  for (const d of ALLARMI_DI_ROUTINE) assert.ok(corpo.includes(`*${d}*`), d);
  assert.ok(corpo.includes("*Active attack*")); // 07/12: il riassunto 100449 dei blocchi NTP dei citofoni; gli allarmi pri=1 veri restano
  assert.ok(corpo.includes("*User domarc logged in from*") && !corpo.includes("*logged in from*")); // il login di un altro utente resta notevole
  const f = filtroNotevoli(12) as { bool: { filter: Array<{ range: { "rule.level": { gte: number } } }>; must_not: unknown[] } };
  assert.equal(f.bool.filter[0].range["rule.level"].gte, 12);
  assert.equal(f.bool.must_not.length, ALLARMI_DI_ROUTINE.length);
});

it("Stormshield fuori dai notevoli della panoramica, col suo conto (09/12)", () => {
  const c = corpoPanoramica("2026-12-01T00:00:00Z", "day") as { aggs: Record<string, unknown> };
  assert.match(JSON.stringify(c.aggs.notevoli), /must_not.*stormshield/);
  assert.match(JSON.stringify(c.aggs.notevoliStormshield), /firewallstormshield/);
  const r = leggiPanoramica({ hits: { total: { value: 10 } }, aggregations: { notevoli: { doc_count: 3 }, notevoliStormshield: { doc_count: 900 }, agenti: { value: 1 } } });
  assert.equal(r.notevoli, 3);
  assert.equal(r.notevoliStormshield, 900);
});

it("Stormshield per famiglie: dal messaggio, i tipi nuovi in «Da guardare», notevoli a ogni livello (09/12)", () => {
  const fw = AREE_SIEM.find((a) => a.id === "firewall")!;
  assert.deepEqual(FAMIGLIE_STORMSHIELD.map((f) => f.id).every((id) => fw.voci.some((v) => v.id === id && v.tessera)), true);
  const nuovo = JSON.stringify(filtroFamiglia("da-guardare"));
  assert.match(nuovo, /"alarm"/);
  assert.match(nuovo, /must_not.*NTP :.*IP address spoofing|must_not.*IP address spoofing/);
  assert.match(JSON.stringify(filtroFamiglia("rumore")), /NTP :/);
  assert.throws(() => filtroFamiglia("boh"));
  const imp = JSON.stringify(fw.importanti?.filtro);
  assert.ok(!imp.includes("rule.level") && imp.includes("auth"));
  const c = corpoEventiArea({ gruppi: ["stormshield"], dalle: "now-7d", filtroVoce: filtroFamiglia("posta"), importanti: fw.importanti!.filtro, tipiStormshield: true }) as { query: { bool: { filter: unknown[] } }; aggs: Record<string, unknown> };
  assert.match(JSON.stringify(c.query.bool.filter), /SMTP bad line ending/);
  assert.ok("messaggi" in c.aggs);
  const r = leggiEventi({ hits: { total: { value: 1 }, hits: [] }, aggregations: { messaggi: { tipo: { buckets: [{ key: "Land style attack", doc_count: 280, sorgenti: { value: 1 }, esito: { buckets: [{ key: "block", doc_count: 280 }] } }] } } } });
  assert.deepEqual(r.messaggi, [{ tipo: "Land style attack", n: 280, sorgenti: 1, passati: 0, bloccati: 280 }]);
});

it("menu: le aree senza eventi sono quelle col secchio vuoto (09/12)", () => {
  const c = corpoAreeConDati("2026-11-09T00:00:00Z") as { size: number; aggs: { aree: { filters: { filters: Record<string, unknown> } } } };
  assert.equal(c.size, 0);
  assert.ok("ndr" in c.aggs.aree.filters.filters && !("agenti" in c.aggs.aree.filters.filters));
  const vuote = leggiAreeVuote({ aggregations: { aree: { buckets: { ndr: { doc_count: 5 }, firewall: { doc_count: 9 }, backup: { doc_count: 0 } } } } });
  assert.ok(vuote.includes("backup") && vuote.includes("posta") && !vuote.includes("ndr") && !vuote.includes("firewall"));
});

it("gli eventi dei nostri sistemi non si contano né si mostrano (07/12)", () => {
  const nostri = clausoleNostri({ ips: ["192.168.4.8", "10.0.0.0/30"], accounts: ["svc-ipam"] });
  const testo = JSON.stringify(nostri);
  assert.ok(testo.includes('"data.srcip":["192.168.4.8"') || testo.includes("192.168.4.8"));
  assert.ok(testo.includes("*from 192.168.4.8 *")); // MikroTik: l'IP sta solo nel testo
  assert.ok(!testo.includes("*from 10.0.0.0/30 *")); // una rete non si cerca nel testo
  assert.ok(testo.includes("svc-ipam"));
  const pan = corpoPanoramica("2026-12-01T00:00:00Z", "day", nostri) as { query: { bool: { must_not: unknown[] } } };
  assert.equal(pan.query.bool.must_not.length, nostri.length);
  const area = corpoEventiArea({ gruppi: ["mikrotik"], dalle: "2026-12-01T00:00:00Z", nostri }) as { query: { bool: { must_not: unknown[] } } };
  assert.equal(area.query.bool.must_not.length, nostri.length);
  assert.deepEqual(clausoleNostri({ ips: [], accounts: [] }), []);
});

describe("posta ESVA per dominio", () => {
  it("toglie gli eventi esva che non sono dei domini del cliente, e tutti se non ne ha", async () => {
    const { clausolaPostaAltrui } = await import("../posta");
    const c = clausolaPostaAltrui(["Domarc.it", "datia.it", "non valido!"]) as { bool: { filter: unknown[]; must_not: unknown[] } };
    assert.deepEqual(c.bool.filter, [{ terms: { "rule.groups": ["esva"] } }]);
    assert.deepEqual(c.bool.must_not[0], { terms: { "data.esva.dominio": ["domarc.it", "datia.it"] } });
    assert.deepEqual(c.bool.must_not[1], { match_phrase: { full_log: " to domarc.it is " } });
    assert.equal(c.bool.must_not.length, 3);
    const vuota = clausolaPostaAltrui([]) as { bool: { must_not: unknown[] } };
    assert.deepEqual(vuota.bool.must_not, []);
  });
});

describe("area NDR ed EDR", () => {
  it("prende LECS ed ESET ma non il gruppo «ids» degli allarmi Stormshield", () => {
    const a = areaPerId("ndr")!;
    for (const g of ["lecs", "lecs_rilevamento", "lecs_caso", "lecs_anomalia", "lecs_antlia", "lecs_stato", "eset"]) assert.ok(a.gruppi.includes(g), g);
    assert.ok(!a.gruppi.includes("ids"));
  });
});

type CorpoConRilievi = {
  aggs: {
    importanti: { filter: { range: Record<string, { gte: number }> } };
    tipi: { filters: { filters: Record<string, unknown> } };
  };
};

describe("rilievi importanti e andamento per tipo", () => {
  it("la query chiede la soglia dell'area e un andamento per voce", () => {
    const a = areaPerId("ndr")!;
    const c = corpoEventiArea({ gruppi: a.gruppi, dalle: "2026-12-01T00:00:00Z", voci: a.voci, passo: "day", soglia: a.soglia }) as unknown as CorpoConRilievi;
    assert.equal(c.aggs.importanti.filter.range["rule.level"].gte, 7);
    assert.deepEqual(Object.keys(c.aggs.tipi.filters.filters), a.voci.map((v) => v.id));
    assert.equal((corpoEventiArea({ gruppi: ["x"], dalle: "now-1d" }) as unknown as CorpoConRilievi).aggs.importanti.filter.range["rule.level"].gte, 10);
  });
  it("legge rilievi e andamenti", () => {
    const r = leggiEventi({ hits: { total: { value: 0 }, hits: [] }, aggregations: {
      importanti: { doc_count: 2, ultimi: { hits: { hits: [{ _source: { rule: { level: 10, description: "LECS: caso alto" }, data: { lecs: { sonda: "P1-0005", host: "192.168.4.6" } }, agent: { id: "000" } } }] } } },
      tipi: { buckets: { casi: { doc_count: 3, tempo: { buckets: [{ doc_count: 1 }, { doc_count: 2 }] } } } },
    } });
    assert.equal(r.importanti.n, 2);
    assert.equal(r.importanti.eventi[0].ip, "192.168.4.6");
    assert.deepEqual(r.tipi, [{ id: "casi", n: 3, andamento: [1, 2] }]);
  });
});

describe("apparati via syslog", () => {
  it("un syslog del manager mostra il nome dell'apparato, non da-wazuh", async () => {
    const { eventoDaDocumento } = await import("../indexer");
    const e = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, predecoder: { hostname: "esva.domarc.it" }, rule: { id: "3332", level: 5 } });
    assert.equal(e.agente, "esva.domarc.it");
    assert.equal(e.agenteId, null);
    const a = eventoDaDocumento({ agent: { id: "012", name: "pc-01" }, predecoder: { hostname: "pc-01" } });
    assert.equal(a.agente, "pc-01");
    assert.equal(a.agenteId, "012");
  });
  it("LECS ed ESET: la sonda o ESET come host, IP e destinazione dai loro campi", () => {
    const l = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, location: "127.0.0.1", data: { lecs: { sonda: "P1-0005", src_ip: "192.168.30.10", dest_ip: "192.168.4.2", dest_port: "3389", dest_hostname: "DA-DC02.domarc.it" } } });
    assert.equal(l.agente, "LECS P1-0005");
    assert.equal(l.ip, "192.168.30.10");
    assert.equal(l.oggetto, "DA-DC02.domarc.it:3389");
    const c = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, data: { lecs: { sonda: "P1-0005", host: "192.168.4.6" } } });
    assert.equal(c.ip, "192.168.4.6");
    const e = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, data: { eset: { deviceDisplayName: null, objectName: "192.168.4.8->192.168.4.1:5985", networkCommunication: { remoteIpAddress: "192.168.4.8" } } } });
    assert.equal(e.agente, "ESET");
    assert.equal(e.ip, "192.168.4.8");
    assert.equal(e.oggetto, "192.168.4.8->192.168.4.1:5985");
    const an = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, data: { lecs: { sonda: "P1-0005", entity: { id: "192.168.40.3", type: "src_ip" }, entity_hostname: "DA-PX-03.domarc.it" } } });
    assert.equal(an.ip, "192.168.40.3");
    assert.equal(an.oggetto, "DA-PX-03.domarc.it");
    const mac = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, data: { lecs: { sonda: "P1-0005", entity: { id: "aa:bb:cc:dd:ee:ff", type: "src_mac" } } } });
    assert.equal(mac.ip, null);
    assert.equal(mac.oggetto, "aa:bb:cc:dd:ee:ff");
    const nul = eventoDaDocumento({ agent: { id: "000", name: "da-wazuh" }, data: { eset: { deviceDisplayName: "null", objectName: "https://esempio.test" } } });
    assert.equal(nul.agente, "ESET");
  });
  it("il riquadro agenti conta il manager per apparato", () => {
    const r = leggiEventi({ hits: { total: { value: 3000 }, hits: [] }, aggregations: {
      agenti: { buckets: [{ key: "da-wazuh", doc_count: 2993, id: { buckets: [{ key: "000", doc_count: 2993 }] } }, { key: "pc-01", doc_count: 7, id: { buckets: [{ key: "012", doc_count: 7 }] } }] },
      apparati: { nomi: { buckets: [{ key: "esva.domarc.it", doc_count: 2700 }, { key: "da-wazuh", doc_count: 93 }] }, sonde: { buckets: [{ key: "P1-0005", doc_count: 150 }] }, eset: { doc_count: 50 } },
    } });
    assert.deepEqual(r.agenti, [{ nome: "esva.domarc.it", n: 2700 }, { nome: "LECS P1-0005", n: 150 }, { nome: "da-wazuh", n: 93 }, { nome: "ESET", n: 50 }, { nome: "pc-01", n: 7 }]);
  });
});
