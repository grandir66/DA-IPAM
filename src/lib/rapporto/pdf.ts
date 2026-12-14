/**
 * PDF del rapporto settimanale (tecnico e cliente): A4 verticale, testo che scorre, Signika e cornice Domarc.
 * Nessun significato affidato al colore (Riccardo è daltonico): i segni ■ ▲ ● ✓ sono scritti, non dipinti.
 * Signika non ha i segni geometrici: nel PDF diventano parole tra parentesi quadre ([SUBITO], [SETTIMANA], [CON CALMA], [OK]).
 */
import { readFileSync } from "node:fs";
import PDFDocument from "pdfkit";
import { unisci } from "@/lib/percorsi";

const NAVY = "#0D2537";
const CIAN = "#00A7E7";
const GRIGIO = "#4A5A66";
const MARGINE = 48;

export type Blocco =
  | { t: "titolo"; testo: string }
  | { t: "sotto"; testo: string }
  | { t: "par"; testo: string; forte?: boolean; grigio?: boolean }
  | { t: "elenco"; voci: string[]; mono?: boolean }
  | { t: "tabella"; colonne: string[]; righe: string[][]; larghezze: number[] }
  | { t: "spazio" };

/** I segni grafici in parole: Signika non li disegna. */
export function segnoInParole(s: string): string {
  return s.replace(/■/g, "[SUBITO]").replace(/▲/g, "[SETTIMANA]").replace(/●/g, "[CON CALMA]").replace(/✓/g, "[OK]").replace(/→/g, "->");
}

export async function pdfRapporto(o: { titolo: string; cliente: string; data: string; blocchi: Blocco[] }): Promise<Buffer> {
  const dir = unisci(process.cwd(), "src", "lib", "report", "font");
  const doc = new PDFDocument({ size: "A4", margin: MARGINE, bufferPages: true, info: { Title: `${o.titolo} — ${o.cliente}`, Author: "DA-IPAM" } });
  const pezzi: Buffer[] = [];
  doc.on("data", (p: Buffer) => pezzi.push(p));
  const fine = new Promise<void>((ok, ko) => {
    doc.on("end", () => ok());
    doc.on("error", ko);
  });
  doc.registerFont("testo", readFileSync(unisci(dir, "signika-latin-400-normal.woff")));
  doc.registerFont("forte", readFileSync(unisci(dir, "signika-latin-600-normal.woff")));
  const L = doc.page.width - MARGINE * 2;
  const s = segnoInParole;

  doc.font("forte").fontSize(18).fillColor(NAVY).text(s(o.titolo), { width: L });
  doc.font("testo").fontSize(11).fillColor(NAVY).text(`${s(o.cliente)} · ${o.data}`, { width: L });
  doc.moveDown(0.3);
  doc.rect(MARGINE, doc.y, L, 2).fill(CIAN);
  doc.moveDown(0.8);

  for (const b of o.blocchi) {
    if (b.t === "titolo") {
      if (doc.y > doc.page.height - 140) doc.addPage();
      doc.moveDown(0.6).font("forte").fontSize(13).fillColor(NAVY).text(s(b.testo), MARGINE, doc.y, { width: L });
      doc.moveDown(0.2);
    } else if (b.t === "sotto") {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(0.4).font("forte").fontSize(10.5).fillColor(NAVY).text(s(b.testo), MARGINE, doc.y, { width: L });
    } else if (b.t === "par") {
      doc.font(b.forte ? "forte" : "testo").fontSize(9.5).fillColor(b.grigio ? GRIGIO : "#111111").text(s(b.testo), MARGINE, doc.y, { width: L });
      doc.moveDown(0.2);
    } else if (b.t === "elenco") {
      for (const v of b.voci) {
        doc.font(b.mono ? "Courier" : "testo").fontSize(b.mono ? 8.5 : 9.5).fillColor("#111111").text(`– ${s(v)}`, MARGINE + 10, doc.y, { width: L - 10 });
      }
      doc.moveDown(0.3);
    } else if (b.t === "tabella") {
      const x0 = MARGINE;
      const W = b.larghezze.map((p) => (p * L) / b.larghezze.reduce((a, c) => a + c, 0));
      const riga = (celle: string[], testata: boolean) => {
        doc.font(testata ? "forte" : "testo").fontSize(8.5);
        const h = Math.max(...celle.map((c, i) => doc.heightOfString(s(c), { width: W[i] - 6 }))) + 6;
        if (doc.y + h > doc.page.height - MARGINE) doc.addPage();
        const y = doc.y;
        if (testata) doc.rect(x0, y, L, h).fill(NAVY);
        let x = x0;
        celle.forEach((c, i) => {
          doc.fillColor(testata ? "#FFFFFF" : "#111111").text(s(c), x + 3, y + 3, { width: W[i] - 6 });
          x += W[i];
        });
        doc.y = y + h;
        if (!testata) doc.moveTo(x0, doc.y).lineTo(x0 + L, doc.y).lineWidth(0.4).strokeColor("#C9D2D9").stroke();
      };
      riga(b.colonne, true);
      for (const r of b.righe) riga(r, false);
      doc.x = MARGINE;
      doc.moveDown(0.5);
    } else {
      doc.moveDown(0.6);
    }
  }

  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) {
    doc.switchToPage(i);
    doc.font("testo").fontSize(8).fillColor(GRIGIO).text(`DA-IPAM · ${s(o.cliente)} · pagina ${i + 1} di ${n}`, MARGINE, doc.page.height - 30, { width: L, align: "right", lineBreak: false });
  }
  doc.end();
  await fine;
  return Buffer.concat(pezzi);
}
