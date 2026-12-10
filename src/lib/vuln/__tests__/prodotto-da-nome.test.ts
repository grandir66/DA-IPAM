/** Il prodotto dal nome del test di Greenbone (07/12/2026): i nomi veri visti nel rapporto VA di Domarc. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODOTTO_NON_NOTO, pacchettiDaAvviso, prodottoDaNome, prodottoDiRilievo, programmiDeiPacchetti } from "../prodotto-da-nome";

test("dal nome del test resta il prodotto", () => {
  const casi: Array<[string, string]> = [
    ["Oracle Java SE <= 8u461-b50 Security Update (Oct 2025) - Windows", "Oracle Java SE"],
    ["Oracle Java SE Multiple Vulnerabilities (Apr 2025) - Windows", "Oracle Java SE"],
    ["Debian: Security Advisory (DSA-6304-1)", "Debian"],
    ["Ubuntu: Security Advisory (USN-7970-1)", "Ubuntu"],
    ["Microsoft SQL (MSSQL) Server End of Life (EOL) Detection", "Microsoft SQL (MSSQL) Server"],
    ["Check_MK End of Life (EOL) Detection", "Check_MK"],
    [".NET Core Multiple Vulnerabilities (Oct 2025)", ".NET Core"],
    ["jQuery End of Life (EOL) Detection - Windows", "jQuery"],
    ["Microsoft Windows Unquoted Path Vulnerability (WinRM/SMB Login)", "Microsoft Windows"],
    ["OpenSSH 9.6 Remote Code Execution", "OpenSSH"],
  ];
  for (const [nome, atteso] of casi) assert.equal(prodottoDaNome(nome), atteso, nome);
});

test("senza nome lo dice, e un nome che non si riconosce resta intero", () => {
  assert.equal(prodottoDaNome(null), PRODOTTO_NON_NOTO);
  assert.equal(prodottoDaNome("  "), PRODOTTO_NON_NOTO);
  assert.equal(prodottoDaNome("SSL/TLS"), "SSL/TLS");
});

test("dal testo di un avviso escono i pacchetti, una volta ciascuno", () => {
  const testo = "Vulnerable package:   libmagickcore-6.q16-7-extra\nInstalled version:    libmagickcore-6.q16-7-extra-8:6.9\nFixed version:      >=x\n\nVulnerable package:   libmagickwand-6.q16-7t64\nInstalled version: y\n\nVulnerable package:   libmagickwand-6.q16-7t64\n";
  assert.deepEqual(pacchettiDaAvviso(testo), ["libmagickcore-6.q16-7-extra", "libmagickwand-6.q16-7t64"]);
  assert.deepEqual(pacchettiDaAvviso("nessun pacchetto qui"), []);
  assert.equal(prodottoDiRilievo({ package_label: "Ubuntu: Security Advisory (USN-7728-1)", pacchetti: ["openssl"] }), "openssl");
  assert.equal(prodottoDiRilievo({ package_label: "Ubuntu: Security Advisory (USN-7728-1)" }), "Ubuntu");
});

test("avvisi con un pacchetto in comune sono lo stesso programma, col nome più corto che non è una libreria", () => {
  // I tre avvisi veri di ImageMagick su da-observe (hub 533), più uno che non c'entra.
  const m = programmiDeiPacchetti([
    ["imagemagick-6.q16", "libmagickcore-6.q16-7-extra", "libmagickcore-6.q16-7t64"],
    ["imagemagick", "imagemagick-6-common", "imagemagick-6.q16"],
    ["libmagickcore-6.q16-7-extra", "libmagickwand-6.q16-7t64"],
    ["subversion"],
    ["libexpat1", "libexpat1-dev"],
  ]);
  for (const p of ["imagemagick-6.q16", "imagemagick", "libmagickwand-6.q16-7t64", "libmagickcore-6.q16-7t64"]) assert.equal(m.get(p), "imagemagick", p);
  assert.equal(m.get("subversion"), "subversion");
  assert.equal(m.get("libexpat1-dev"), "libexpat1");
});
