import { test } from "node:test";
import assert from "node:assert/strict";
import { estraiSrcip, aggiornaIpFidati } from "../ip-fidati";

test("gli indirizzi si leggono dalle righe <srcip> del modulo ip-fidati", () => {
  const xml = `<group name="local,">
  <rule id="119661" level="0">
    <if_sid>5710</if_sid>
    <srcip>192.0.2.5</srcip>
    <srcip>198.51.100.9</srcip>
    <srcip>192.0.2.5</srcip>
  </rule>
  <rule id="119660" level="0">
    <field name="win.eventdata.ipAddress" type="pcre2">^192\\.0\\.2\\.5$</field>
  </rule>
</group>`;
  assert.deepEqual(estraiSrcip(xml), ["192.0.2.5", "198.51.100.9"]);
});

test("un errore dell'API si dice e non cancella la lista", async () => {
  const errore = await aggiornaIpFidati(async () => {
    throw new Error("HTTP 403");
  });
  assert.match(errore ?? "", /tengo l'ultima lista.*403/);
});
