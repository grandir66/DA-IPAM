// Versioni delle configurazioni (30/11/2026): normalizzazione, maschera dei segreti, confronto.
// L'export ha la forma vera di RouterOS 7 (intestazione con data, sezioni «/…», continuazioni «\»), con indirizzi di
// documentazione; il blocco Stormshield ha la forma dei file ini di /usr/Firewall/ConfigFiles.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { eCampoSegreto, mascheraSegreti, normalizzaMikrotik, normalizzaStormshield, marcaConfigurazione } from "../normalizza";
import { COMANDO, SCRIPT_STORMSHIELD } from "../comandi";
import { affianca, confronta, riepiloga, MAX_DIFFERENZE } from "../confronto";
import { testoAvviso } from "../avviso";

const CHIAVE = Buffer.alloc(32, 7);

const exportDel = (data: string, extra = "") => `# ${data} by RouterOS 7.24.5\r
# software id = ABCD-1234\r
#\r
# model = CCR2004-1G-12S+2XS\r
/interface bridge\r
add name=bridge vlan-filtering=yes\r
/interface vlan\r
add interface=bridge name=VL_72_IOT vlan-id=72\r
${extra}/interface wireguard peers\r
add interface=wg0 public-key="AbCdEf=" preshared-key="segretissima"\r
/ip firewall nat\r
add action=masquerade chain=srcnat out-interface=ether1\r
add action=dst-nat chain=dstnat dst-port=8443 protocol=tcp \\\r
    to-addresses=192.0.2.10 to-ports=443\r
/ppp secret\r
add name=mario password=Pa55word service=l2tp\r
/system scheduler\r
add name=backup on-event=backup-sftp\r
/system script\r
add name=backup-sftp source="/tool fetch upload=yes user=bk password=xyz"\r
/system identity\r
set name=MK-RTR-CORE\r
`;

describe("normalizzazione", () => {
  it("due letture uguali a ore diverse danno la stessa impronta", () => {
    const a = normalizzaMikrotik(exportDel("2026-11-30 10:00:00"), CHIAVE);
    const b = normalizzaMikrotik(exportDel("2026-11-30 18:15:02"), CHIAVE);
    assert.equal(a.impronta, b.impronta);
    assert.doesNotMatch(a.testo, /by RouterOS/);
    assert.doesNotMatch(a.testo, /\r/);
  });

  it("toglie script e scheduler e maschera i segreti, non le chiavi pubbliche", () => {
    const n = normalizzaMikrotik(exportDel("2026-11-30 10:00:00"), CHIAVE);
    assert.deepEqual(n.tolte, ["/system scheduler", "/system script"]);
    assert.doesNotMatch(n.testo, /Pa55word|segretissima|xyz/);
    assert.match(n.testo, /password=\[mascherato [0-9a-f]{4}\]/);
    assert.match(n.testo, /preshared-key=\[mascherato [0-9a-f]{4}\]/);
    assert.match(n.testo, /public-key="AbCdEf="/);
    assert.equal(n.mascherati, 2);
    // la continuazione «\» è unita in una riga sola
    assert.match(n.testo, /dst-port=8443 protocol=tcp to-addresses=192\.0\.2\.10 to-ports=443/);
  });

  it("un segreto cambiato cambia la maschera, uno uguale no", () => {
    const a = mascheraSegreti("add name=mario password=uno", CHIAVE).testo;
    const b = mascheraSegreti("add name=mario password=due", CHIAVE).testo;
    const c = mascheraSegreti("add name=mario password=uno", CHIAVE).testo;
    assert.notEqual(a, b);
    assert.equal(a, c);
  });

  it("Stormshield: campi ini segreti e chiavi private PEM", () => {
    const grezzo = "### ./VPN/01\n[Peer1]\nPSK=\"abc123\"\nRemote=198.51.100.7\n### ./ldap\nBindPassword=xx\n-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----\n";
    const n = normalizzaStormshield(grezzo, CHIAVE);
    assert.doesNotMatch(n.testo, /abc123|BindPassword=xx|MIIE/);
    assert.match(n.testo, /Remote=198\.51\.100\.7/);
    assert.match(n.testo, /-----CHIAVE PRIVATA \[mascherato [0-9a-f]{4}\]-----/);
    assert.equal(n.mascherati, 3);
  });

  it("nomi di campo", () => {
    for (const s of ["password", "Password", "PSK", "wpa2-pre-shared-key", "authentication-key", "private-key", "BindPassword", "community"]) assert.equal(eCampoSegreto(s), true, s);
    for (const s of ["public-key", "name", "keepalive", "vlan-id", "key-exchange", "password-authentication", "PwdExpire", "TokenTimeout", "MsrpcGetusertoken", "kpasswd_udp", "UpdPwd", "MinTokenLifeSpan"]) assert.equal(eCampoSegreto(s), false, s);
    // «…Key» è segreto solo con un valore lungo (SNS EVA2, 30/11: ServerKey di ./ldap sì, MsbkrpBackupKey=Pass no)
    assert.equal(eCampoSegreto("ServerKey", "s".repeat(43)), true);
    assert.equal(eCampoSegreto("MsbkrpBackupKey", "Pass"), false);
    assert.equal(eCampoSegreto("subjectKeyIdentifier", "hash"), false);
    assert.equal(marcaConfigurazione("stormshield"), "stormshield");
    assert.equal(marcaConfigurazione("ubiquiti"), null);
  });
});

describe("confronto", () => {
  const vecchio = normalizzaMikrotik(exportDel("2026-11-21 16:05:00"), CHIAVE).testo;
  const nuovo = normalizzaMikrotik(
    exportDel("2026-11-28 09:40:00", "add interface=bridge name=VL_80_OSPITI vlan-id=80\r\n").replace("dst-port=8443", "dst-port=9443"),
    CHIAVE,
  ).testo;

  it("righe aggiunte e tolte e sezioni toccate", () => {
    const r = riepiloga(confronta(vecchio, nuovo));
    assert.deepEqual(r, { aggiunte: 2, tolte: 1, sezioni: ["/interface vlan", "/ip firewall nat"] });
  });

  it("versioni uguali: nessuna modifica", () => {
    assert.deepEqual(riepiloga(confronta(vecchio, vecchio)), { aggiunte: 0, tolte: 0, sezioni: [] });
  });

  it("affiancato: tolta e aggiunta sulla stessa riga, uguali lontane compresse", () => {
    const righe = affianca(confronta(vecchio, nuovo), 0);
    const cambio = righe.find((r) => r.tipo === "riga" && r.sinistra?.tolta && r.destra?.aggiunta);
    assert.ok(cambio && cambio.tipo === "riga");
    assert.match(cambio.sinistra!.testo, /8443/);
    assert.match(cambio.destra!.testo, /9443/);
    assert.ok(righe.some((r) => r.tipo === "salto"));
    assert.ok(righe.some((r) => r.tipo === "sezione" && r.testo === "/ip firewall nat"));
    // tutto il testo, senza contesto: nessun salto
    assert.ok(!affianca(confronta(vecchio, nuovo), null).some((r) => r.tipo === "salto"));
  });

  it("numeri di riga coerenti con i due testi", () => {
    const mod = confronta("a\nb\nc\n", "a\nx\nc\nd\n");
    assert.deepEqual(mod.map((m) => [m.tipo, m.a, m.b, m.testo]), [
      ["uguale", 1, 1, "a"], ["tolta", 2, null, "b"], ["aggiunta", null, 2, "x"], ["uguale", 3, 3, "c"], ["aggiunta", null, 4, "d"],
    ]);
  });

  it("oltre il tetto: tutto tolto e tutto aggiunto, senza bloccarsi", () => {
    const n = MAX_DIFFERENZE + 10;
    const a = Array.from({ length: n }, (_, i) => `a${i}`).join("\n") + "\n";
    const b = Array.from({ length: n }, (_, i) => `b${i}`).join("\n") + "\n";
    const r = riepiloga(confronta(a, b));
    assert.equal(r.aggiunte, n);
    assert.equal(r.tolte, n);
  });

  it("file tolti oltre il tetto: si conta solo quel che manca (Stormshield, 30/11)", () => {
    const file = (nome: string, n: number) => [`### ./${nome}`, ...Array.from({ length: n }, (_, i) => `${nome}_${i}=1`)].join("\n");
    const resto = Array.from({ length: 50 }, (_, i) => file(`f${i}`, 20));
    const a = [file("network.orig", MAX_DIFFERENZE + 200), ...resto, file("route.orig", 300)].join("\n") + "\n";
    const b = resto.join("\n").replace("f7_3=1", "f7_3=2") + "\n";
    const r = riepiloga(confronta(a, b));
    assert.equal(r.tolte, MAX_DIFFERENZE + 201 + 301 + 1);
    assert.equal(r.aggiunte, 1);
    assert.deepEqual(r.sezioni, ["./network.orig", "./f7", "./route.orig"]);
  });

  it("sezione ini col nome del file davanti", () => {
    const a = "### ./ldap\n[Config]\nA=1\n### ./dhcp\n[Config]\nB=1\n";
    const r = riepiloga(confronta(a, a.replace("B=1", "B=2")));
    assert.deepEqual(r.sezioni, ["./dhcp [Config]"]);
    assert.ok(!affianca(confronta(a, a.replace("B=1", "B=2")), 0).some((x) => x.tipo === "sezione" && x.testo === "[Config]"));
  });
});

describe("comandi", () => {
  it("Stormshield: lo script gira in /bin/sh e regge la shell csh di admin (niente apici singoli né «!» dentro)", () => {
    assert.equal(COMANDO.stormshield, `/bin/sh -c '${SCRIPT_STORMSHIELD}'`);
    assert.doesNotMatch(SCRIPT_STORMSHIELD, /['!]/);
    assert.match(SCRIPT_STORMSHIELD, /printf "### %s\\n" "\$f"/);
    assert.match(SCRIPT_STORMSHIELD, /-not -name "\*\.orig"/);
  });
});

describe("avviso al cambio", () => {
  const v = { id: 4, letta_il: "2026-11-30 22:49:00", impronta: "x", righe: 10, aggiunte: 2, tolte: 1, sezioni: Array.from({ length: 12 }, (_, i) => `s${i}`), mascherati: 0, origine: "automatica" as const, utente: null };
  it("dice apparato, righe e sezioni, mai i valori", () => {
    const m = testoAvviso({ id: 15, name: "SNS-EVA2", host: "10.0.0.1" }, v, "ipam");
    assert.equal(m.subject, "[ipam] DA-IPAM: configurazione cambiata su SNS-EVA2");
    assert.match(m.text, /SNS-EVA2 \(10\.0\.0\.1\)/);
    assert.match(m.text, /Righe aggiunte: 2 · righe tolte: 1/);
    assert.match(m.text, /s9 e altre 2/);
    assert.doesNotMatch(m.text, /mascherato|=/);
  });
});
