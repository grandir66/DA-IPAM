import { test } from "node:test";
import assert from "node:assert/strict";
import { csvReport } from "../csv";
import { larghezzeColonne, pdfReport, testoPerPdf } from "../pdf";
import { RichiestaReportSchema, dataOraItaliana, giornoPerFile } from "../tipi";

const colonne = [{ titolo: "Nome" }, { titolo: "IP", mono: true }, { titolo: "Porte", allinea: "dx" as const }];

test("csv: BOM, punto e virgola, CRLF, formule disinnescate, celle mancanti vuote", () => {
  const csv = csvReport(colonne, [["sw;core", "10.0.0.1", 48], ["=CMD()", null]]);
  assert.ok(csv.startsWith("﻿Nome;IP;Porte\r\n"));
  assert.ok(csv.includes('"sw;core";10.0.0.1;48\r\n'));
  assert.ok(csv.includes("'=CMD();;\r\n"));
});

test("pdf: frecce e spunte diventano parole, i caratteri fuori dal font un punto di domanda", () => {
  assert.equal(testoPerPdf("a → b ✓ 日"), "a -> b sì ?");
  assert.equal(testoPerPdf("perché\nsì"), "perché sì");
  assert.equal(testoPerPdf(null), "");
});

test("pdf: le colonne riempiono la pagina senza sforare", () => {
  const righe = Array.from({ length: 50 }, (_, i) => [`apparato-${i}`, "192.168.100.200", "24"]);
  const w = larghezzeColonne(colonne, righe, 786);
  assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 786) < 1);
  const tante = Array.from({ length: 30 }, (_, i) => ({ titolo: `Colonna ${i}` }));
  const w2 = larghezzeColonne(tante, [], 786);
  assert.ok(w2.reduce((a, b) => a + b, 0) <= 30 * 34 + 1);
});

test("pdf: esce un PDF vero, anche senza righe", async () => {
  const base = { cliente: "Cliente di prova S.r.l.", titolo: "Apparati", filtri: ["Stato: in linea"], utente: "prova", generatoIl: new Date("2026-12-08T13:35:00Z"), colonne };
  const pieno = await pdfReport({ ...base, righe: Array.from({ length: 450 }, (_, i) => [`apparato-${i}`, `10.0.${i % 255}.1`, i]) });
  assert.equal(pieno.subarray(0, 5).toString(), "%PDF-");
  const vuoto = await pdfReport({ ...base, righe: [] });
  assert.equal(vuoto.subarray(0, 5).toString(), "%PDF-");
});

test("richiesta: nome del file senza percorsi, date in ora italiana", () => {
  const ok = { formato: "pdf", titolo: "Apparati", nomeFile: "apparati", colonne, righe: [] };
  assert.equal(RichiestaReportSchema.safeParse(ok).success, true);
  assert.equal(RichiestaReportSchema.safeParse({ ...ok, nomeFile: "../etc/passwd" }).success, false);
  assert.equal(dataOraItaliana(new Date("2026-12-08T13:35:00Z")), "08/12/2026 14:35");
  assert.equal(giornoPerFile(new Date("2026-12-08T23:30:00Z")), "2026-12-09");
});
