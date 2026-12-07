/** Il prodotto dal nome del test di Greenbone (07/12/2026): i nomi veri visti nel rapporto VA di Domarc. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODOTTO_NON_NOTO, prodottoDaNome } from "../prodotto-da-nome";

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
