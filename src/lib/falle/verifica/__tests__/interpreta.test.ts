import { test } from "node:test";
import assert from "node:assert/strict";
import { interpreta } from "../verifica";
import { gravitaTracce } from "../tracce";

// Forma vera di ConvertTo-Json: un elenco di un elemento esce come oggetto, non come array.
const JSON_UN_ELEMENTO = `#< CLIXML
{"build":"17763","sistema":"Microsoft Windows Server 2019 Standard","iis":true,"riavvio":false,
"systemWeb":{"p":"C:\\\\Windows\\\\Microsoft.NET\\\\Framework64\\\\v4.0.30319","v":"4.8.4797.0"},
"fileNuovi":{"p":"C:\\\\inetpub\\\\wwwroot\\\\x.aspx","q":"2026-12-11 03:12"},"figli":"cmd.exe","defender":[],"richieste":3}`;

test("ConvertTo-Json con un elemento solo: letto come elenco", () => {
  const { lettura, tracce } = interpreta(JSON_UN_ELEMENTO);
  assert.equal(lettura.systemWeb.length, 1);
  assert.equal(lettura.systemWeb[0].versione, "4.8.4797.0");
  assert.equal(tracce.fileNuovi[0].percorso, "C:\\inetpub\\wwwroot\\x.aspx");
  assert.deepEqual(tracce.processiDaW3wp, ["cmd.exe"]);
  assert.equal(gravitaTracce(tracce), "grave");
});

test("figli normali di w3wp (conhost) non sono tracce", () => {
  const { tracce } = interpreta(`{"build":"20348","iis":true,"figli":["conhost.exe"],"richieste":0}`);
  assert.equal(gravitaTracce(tracce), "nessuna");
});

test("rilevamenti di Defender dentro una nostra scansione VA: contati a parte, non gravi (SRV-PDM, 14/12/2026)", async () => {
  const { separaRilevamenti } = await import("../tracce");
  const r = [
    { nome: "VirTool:Win32/Impacket.D", quando: "2026-12-11 08:11:14" },
    { nome: "Trojan:Win32/Altro", quando: "2026-12-12 03:00:00" },
  ];
  const s = separaRilevamenti(r, [{ da: "2026-12-11 08:06:13", a: "2026-12-11 11:42:24" }]);
  assert.deepEqual(s, { altri: ["Trojan:Win32/Altro"], nostri: 1 });
  const { tracce } = interpreta(`{"build":"26100","iis":true,"defender":{"n":"VirTool:Win32/Impacket.D","q":"2026-12-11 08:11:14"},"richieste":0}`);
  assert.equal(tracce.rilevamenti[0], "VirTool:Win32/Impacket.D");
});
