import { test } from "node:test";
import assert from "node:assert/strict";
import { cveDiFalla, verdettoAgenti } from "../agenti";

test("una CVE aperta in ESET o Wazuh = colpito; solo SOLVED = corretto; niente = null", () => {
  assert.equal(verdettoAgenti([{ fonte: "ESET", cve: "C", oggetto: ".NET 4.8", risolta: false }], "x")?.esito, "colpito");
  assert.equal(verdettoAgenti([{ fonte: "Wazuh", cve: "C", oggetto: null, risolta: true }], "x")?.esito, "corretto");
  assert.equal(verdettoAgenti([], "x"), null);
});

test("CVE doppia della falla", () => {
  assert.deepEqual(cveDiFalla("CVE-2026-109618/109619"), ["CVE-2026-109618", "CVE-2026-109619"]);
});
