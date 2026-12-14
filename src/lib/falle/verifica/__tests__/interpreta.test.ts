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
