/**
 * Esposizione verso internet (01/12/2026). Il repo è pubblico: le configurazioni qui sono **inventate**, mai copie vere
 * di apparati, nemmeno anonimizzate.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calcolaEsposizione } from "../index";
import { leggiComando } from "../mikrotik";
import { votoInoltro } from "../voto";

const voce = (e: ReturnType<typeof calcolaEsposizione>, cosa: string) => e.voci.find((v) => v.cosa === cosa);

describe("MikroTik", () => {
  it("legge add/set con virgolette e nome posizionale", () => {
    assert.deepEqual(leggiComando('add action=dst-nat comment="a b" dst-port=3389'), { verbo: "add", nome: null, kv: { action: "dst-nat", comment: "a b", "dst-port": "3389" } });
    assert.equal(leggiComando("set ftp disabled=yes")?.nome, "ftp");
    assert.equal(leggiComando("set [ find default=yes ] advertise-dns=yes")?.nome, null);
  });

  const suInternet = [
    "/interface list", "add name=WAN",
    "/interface list member", "add interface=ether1 list=WAN",
    "/ip address", "add address=203.0.113.10/29 interface=ether1",
    "/ip firewall nat",
    "add action=dst-nat chain=dstnat dst-port=3389 in-interface-list=WAN protocol=tcp to-addresses=10.0.0.5 comment=desktop",
    "add action=dst-nat chain=dstnat dst-port=443 in-interface-list=WAN protocol=tcp to-addresses=10.0.0.6",
    "add action=dst-nat chain=dstnat disabled=yes dst-port=22 protocol=tcp to-addresses=10.0.0.7",
    "add action=masquerade chain=srcnat out-interface-list=WAN",
    "/ip service", "set telnet disabled=yes", "set ftp disabled=yes", "set www disabled=yes", "set api available-from=10.0.0.0/8",
    "/ip dns", "set allow-remote-requests=yes",
    "/ip upnp", "set enabled=yes", "/ip upnp interfaces", "add interface=ether1 type=external",
    "/interface pptp-server server", "set enabled=yes",
    "/interface wireguard", "add listen-port=51820 name=wg1",
  ].join("\n");

  it("router su internet senza filtro: inoltri, servizi, DNS, UPnP e PPTP votati", () => {
    const e = calcolaEsposizione("mikrotik", suInternet);
    assert.equal(e.suInternet, "si");
    assert.equal(e.spente, 1);
    const rdp = e.voci.find((v) => v.porta === "3389/tcp")!;
    assert.equal(rdp.voto, "pericolo");
    assert.equal(rdp.verso, "10.0.0.5");
    assert.equal(rdp.nota, "desktop");
    assert.equal(e.voci.find((v) => v.porta === "443/tcp" && v.tipo === "inoltro")!.voto, "attenzione");
    assert.equal(voce(e, "Winbox")!.voto, "pericolo");
    assert.equal(voce(e, "API")!.voto, "ok");
    assert.equal(voce(e, "Telnet"), undefined);
    assert.equal(voce(e, "DNS per gli altri")!.voto, "pericolo");
    assert.equal(voce(e, "UPnP")!.voto, "pericolo");
    assert.equal(voce(e, "Server PPTP")!.voto, "pericolo");
    assert.equal(voce(e, "WireGuard")!.voto, "ok");
    assert.equal(e.voci[0].voto, "pericolo");
  });

  it("filtro in ingresso dalla WAN: i servizi aperti scendono ad attenzione", () => {
    const e = calcolaEsposizione("mikrotik", `${suInternet}\n/ip firewall filter\nadd action=drop chain=input in-interface-list=WAN`);
    assert.equal(voce(e, "Winbox")!.voto, "attenzione");
    assert.equal(voce(e, "DNS per gli altri")!.voto, "ok");
    assert.ok(e.avvertenze.some((a) => /filtro in ingresso/.test(a)));
  });

  it("router dietro un altro apparato: servizi raggiungibili solo da dentro", () => {
    const e = calcolaEsposizione("mikrotik", "/ip address\nadd address=192.168.1.1/24 interface=bridge\n/ip service\nset www disabled=no");
    assert.equal(e.suInternet, "no");
    assert.equal(voce(e, "SSH")!.voto, "ok");
    assert.equal(voce(e, "Telnet")!.voto, "attenzione");
    assert.match(voce(e, "Telnet")!.motivo, /in chiaro/);
  });
});

describe("Stormshield", () => {
  const sns = [
    "### ./Filter/slotinfo", "[Global]", "Active=3",
    "### ./Filter/03", "[NAT]",
    'nat from internet on out1 to pub_1 port web_https -> from original to SRV-WEB arp port web_https rulename "r1"\t# sito pubblico',
    'nat from internet on out1 to pub_1 port rdp -> from original to PC-1 arp port rdp rulename "r2"',
    'off nat from internet on out1 to pub_1 port ssh -> from original to SRV-2 port ssh rulename "r3"',
    'nat from internet on out1 to pub_1 port vpn_wireguard_x -> from original to RT-VPN port vpn_wireguard_x rulename "r4"',
    'nat from LAN to internet on out1 -> from pub_1 arp to original rulename "r5"',
    "[Filter]",
    'reset log from internet geo as|af to pub_1 rulename "g"',
    'pass from internet to pub_1 port web_https|vpn_wireguard_x|rdp rulename "p"',
    'block from any to any rulename "x"',
    "### ./object", "[Service]", "web_https=443/tcp", "vpn_wireguard_x=40000/udp",
    "### ./webadmin", "[Config]", "State=1", "TcpPort=web_https", "[ACL]", "rete_admin",
    "### ./system", "[SSH]", "State=1", "Password=[mascherato 0000]", "Port=ssh",
    "### ./Openvpn/openvpn", "[Config]", "state=1", "Port=web_https",
    "### ./VPN/slotinfo", "[Global]", "Active=1",
    "### ./VPN/01", "[Policy]", 'state="on" local="a" remote="b"', 'state="off" local="c" remote="d"',
  ].join("\n");

  it("pubblicazioni dello slot attivo, porte risolte, regole spente contate", () => {
    const e = calcolaEsposizione("stormshield", sns);
    const pub = e.voci.filter((v) => v.tipo === "inoltro");
    assert.equal(pub.length, 3);
    assert.equal(e.spente, 1);
    const web = pub.find((v) => v.verso === "SRV-WEB")!;
    assert.equal(web.porta, "443/tcp");
    assert.equal(web.nota, "sito pubblico");
    assert.equal(pub.find((v) => v.verso === "PC-1")!.voto, "pericolo");
    assert.equal(pub.find((v) => v.verso === "RT-VPN")!.voto, "ok");
  });

  it("amministrazione e SSH ristretti; con Any diventano pericolo", () => {
    let e = calcolaEsposizione("stormshield", sns);
    assert.equal(voce(e, "Amministrazione web")!.voto, "ok");
    assert.equal(voce(e, "SSH")!.voto, "attenzione");
    assert.equal(voce(e, "VPN SSL (OpenVPN)")!.porta, "443/tcp");
    assert.match(voce(e, "IPsec")!.motivo, /^1 tunnel/);
    e = calcolaEsposizione("stormshield", sns.replace("rete_admin", "rete_admin\nAny"));
    assert.equal(voce(e, "Amministrazione web")!.voto, "pericolo");
    assert.equal(voce(e, "SSH")!.voto, "pericolo");
  });
});

describe("Stormshield: il filtro decide chi arriva alle pubblicazioni", () => {
  const base = (filtro: string[], extra: string[] = []) => [
    "### ./Filter/slotinfo", "[Global]", "Active=1", "### ./Filter/01", "[NAT]",
    'nat from internet on out1 to pub_1 port rdp -> from original to PC-1 arp port rdp rulename "n1"',
    'nat from internet on out1 to pub_2 port https -> from original to WEB arp port https rulename "n2"',
    'nat from internet on out1 to pub_3 port sftp -> from original to FTP arp port ssh rulename "n3"',
    "[Filter]", ...filtro,
    "### ./object", "[Service]", "sftp=11122/tcp", "[Host]", "SRV-INT=192.168.4.9", "CLIENTI=203.0.113.7",
    "### ./objectgroup", "[GR_PUB]", "pub_1", "pub_2", "pub_3",
    ...extra,
  ].join("\n");
  const pub = (e: ReturnType<typeof calcolaEsposizione>, verso: string) => e.voci.find((v) => v.verso === verso)!;

  it("limite per paese, blocchi prima, sorgenti precise, blocco finale; contano l'ordine e i gruppi", () => {
    const e = calcolaEsposizione("stormshield", base([
      'pass from internet to pub_2 port https rulename "a"\t# messa sopra ai blocchi',
      'reset log from internet geo as|af to GR_PUB rulename "b"',
      'block from any iprep botnet|tor to GR_PUB rulename "c"',
      'pass from SRV-INT to pub_1 port rdp rulename "d"',
      'pass from internet geo eu:it|eu:fr to pub_1 port rdp rulename "e"',
      'pass from CLIENTI to pub_3 port sftp rulename "f"',
      'block from internet to pub_3 rulename "g"',
      'pass from internet geo eu to pub_3 port sftp rulename "h"',
      'block from any to any rulename "z"',
    ]));
    const rdp = pub(e, "PC-1");
    assert.equal(rdp.voto, "attenzione"); // pericolo, ma solo da Italia e Francia
    assert.match(rdp.motivo, /solo da Italia, Francia; prima: rifiuta Asia, Africa; blocca la reputazione cattiva/);
    assert.doesNotMatch(rdp.motivo, /SRV-INT/); // una sorgente interna non apre niente verso internet
    const web = pub(e, "WEB");
    assert.match(web.motivo, /aperta a tutto il mondo$/); // la regola sta sopra ai blocchi: non la filtrano
    const ftp = pub(e, "FTP");
    assert.equal(ftp.voto, "ok"); // solo CLIENTI, poi il blocco: la regola per l'Europa dopo non conta
    assert.match(ftp.motivo, /solo da CLIENTI/);
    assert.doesNotMatch(ftp.motivo, /Europa/);
  });

  it("pubblicata nel NAT ma senza regola che la lasci passare", () => {
    const e = calcolaEsposizione("stormshield", base(['block from any to any rulename "z"']));
    assert.equal(pub(e, "PC-1").voto, "ok");
    assert.match(pub(e, "PC-1").motivo, /non la lascia passare/);
  });

  it("amministrazione: la regola implicita con Any passa prima del limite per paese; spenta, decide il filtro", () => {
    const admin = ["### ./webadmin", "[Config]", "State=1", "TcpPort=https", "[ACL]", "rete_admin", "Any"];
    const filtro = ['pass from internet geo eu:it to Firewall_all port https rulename "a"', 'block from any to any rulename "z"'];
    let e = calcolaEsposizione("stormshield", base(filtro, [...admin, "### ./Filter/filter", "[Config]", "WebAdmin=1"]));
    assert.equal(voce(e, "Amministrazione web")!.voto, "pericolo");
    assert.match(voce(e, "Amministrazione web")!.motivo, /limiterebbe \(ammessa solo da Italia\).*WebAdmin passa prima/);
    e = calcolaEsposizione("stormshield", base(filtro, [...admin, "### ./Filter/filter", "[Config]", "WebAdmin=0"]));
    assert.equal(voce(e, "Amministrazione web")!.voto, "attenzione"); // console aperta a un paese intero
    assert.match(voce(e, "Amministrazione web")!.motivo, /solo da Italia/);
  });
});

describe("voto delle porte", () => {
  it("intervalli larghi, database, VPN", () => {
    assert.equal(votoInoltro(["1000-2000/tcp"]).voto, "pericolo");
    assert.equal(votoInoltro(["3306/tcp"]).voto, "pericolo");
    assert.equal(votoInoltro(["500/udp", "4500/udp"]).voto, "ok");
    assert.equal(votoInoltro(["8080/tcp"]).voto, "attenzione");
  });
});

describe("raccolta di più apparati", () => {
  it("la stessa voce su due apparati è una riga sola, ordinata per voto", async () => {
    const { raccogli } = await import("../raccogli");
    const cfg = "/ip address\nadd address=203.0.113.1/30 interface=ether1\n/ip service\nset telnet disabled=yes\nset ftp disabled=yes\nset www disabled=yes\nset api disabled=yes\nset api-ssl disabled=yes\nset ssh disabled=yes";
    const e1 = calcolaEsposizione("mikrotik", cfg);
    const e2 = calcolaEsposizione("mikrotik", cfg.replace("set ssh disabled=yes", ""));
    const q = raccogli([
      { id: 1, nome: "RT-A", hostId: 10, marca: "mikrotik", copiaDel: "2026-12-01 10:00:00", esposizione: e1 },
      { id: 2, nome: "RT-B", hostId: null, marca: "mikrotik", copiaDel: "2026-12-01 10:00:00", esposizione: e2 },
      { id: 3, nome: "RT-C", hostId: null, marca: "mikrotik", copiaDel: null, esposizione: null },
    ]);
    const winbox = q.righe.find((r) => r.voce.cosa === "Winbox")!;
    assert.deepEqual(winbox.apparati.map((a) => a.nome), ["RT-A", "RT-B"]);
    assert.equal(q.righe.find((r) => r.voce.cosa === "SSH")!.apparati.length, 1);
    assert.equal(q.righe.length, 2);
    assert.equal(q.totali.pericolo, 2);
    assert.equal(q.apparati[2].conteggi, null);
  });

  it("lo stesso apparato su due linee compare una volta, con le due linee", async () => {
    const { raccogli } = await import("../raccogli");
    const e = calcolaEsposizione("stormshield", [
      "### ./Filter/slotinfo", "[Global]", "Active=1", "### ./Filter/01", "[NAT]",
      'nat from internet on out1 to p1 port https -> from original to WEB arp port https rulename "a"',
      'nat from internet on out2 to p2 port https -> from original to WEB arp port https rulename "b"',
    ].join("\n"));
    const q = raccogli([{ id: 1, nome: "FW", hostId: null, marca: "stormshield", copiaDel: "2026-12-01 10:00:00", esposizione: e }]);
    assert.equal(q.righe.length, 1);
    assert.deepEqual(q.righe[0].apparati.map((a) => [a.nome, a.ingressi]), [["FW", ["out1", "out2"]]]);
  });
});
