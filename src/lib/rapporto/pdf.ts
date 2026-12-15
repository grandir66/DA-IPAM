/**
 * PDF del rapporto settimanale (tecnico e cliente): A4 verticale, testo che scorre, Signika e cornice Domarc.
 * Nessun significato affidato al colore (Riccardo è daltonico): i segni ■ ▲ ● ✓ sono scritti, non dipinti.
 * Signika non ha i segni geometrici: nel PDF diventano parole tra parentesi quadre ([SUBITO], [SETTIMANA], [CON CALMA], [OK]).
 */
import { readFileSync } from "node:fs";
import PDFDocument from "pdfkit";
import { unisci } from "@/lib/percorsi";

/** Il segno disegnato (forma, non colore: Riccardo è daltonico): ■ quadrato pieno, ▲ triangolo, ● cerchio, ? vuoto. */
function forma(doc: PDFKit.PDFDocument, segno: string, x: number, y: number, s = 8): void {
  doc.save().fillColor("#0D2537").strokeColor("#0D2537").lineWidth(1);
  if (segno === "■") doc.rect(x, y, s, s).fill();
  else if (segno === "▲") doc.polygon([x + s / 2, y], [x + s, y + s], [x, y + s]).fill();
  else if (segno === "●") doc.circle(x + s / 2, y + s / 2, s / 2).stroke();
  else doc.rect(x, y, s, s).dash(1.5, { space: 1.5 }).stroke().undash();
  doc.restore();
}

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
  | { t: "spazio" }
  | { t: "pagina"; testo: string }
  | { t: "giudizio"; testo: string }
  | { t: "kpi"; voci: { nome: string; valore: string; confronto: string }[] }
  | { t: "stato"; aree: { nome: string; rischio: number; segno: string; giudizio: string; storia: number[]; andamento: string }[] }
  | { t: "colonne"; titolo: string; giorni: { etichetta: string; valore: number; forte: boolean }[] }
  | { t: "area"; testo: string; alto: number }
  | { t: "barre"; titolo: string; unita: string; barre: { etichetta: string; valore: number; nota: string }[] };

/** I segni grafici in parole: Signika non li disegna. */
export function segnoInParole(s: string): string {
  return s.replace(/[▲▼] (?=[+−])/g, "").replace(/■/g, "[SUBITO]").replace(/▲/g, "[SETTIMANA]").replace(/●/g, "[CON CALMA]").replace(/✓/g, "[OK]").replace(/→/g, "->");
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
      doc.moveDown(0.25);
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
        if (doc.y + h + (testata ? 28 : 0) > doc.page.height - MARGINE) {
          doc.addPage();
          if (!testata) { riga(b.colonne, true); doc.font("testo").fontSize(8.5); }
        }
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
    } else if (b.t === "pagina") {
      doc.addPage();
      doc.font("forte").fontSize(15).fillColor(NAVY).text(s(b.testo), MARGINE, MARGINE, { width: L });
      doc.moveDown(0.2);
      doc.rect(MARGINE, doc.y, L, 1.5).fill(CIAN);
      doc.moveDown(0.6);
    } else if (b.t === "area") {
      // Un'area comincia sulla stessa pagina se ci sta, così non restano pagine mezze vuote.
      if (doc.y + b.alto > doc.page.height - MARGINE) doc.addPage();
      else doc.moveDown(1);
      doc.font("forte").fontSize(14).fillColor(NAVY).text(s(b.testo), MARGINE, doc.y, { width: L });
      doc.rect(MARGINE, doc.y + 1, L, 1.5).fill(CIAN);
      doc.y += 9;
    } else if (b.t === "colonne") {
      const alto = 70;
      doc.font("forte").fontSize(10).fillColor(NAVY).text(s(b.titolo), MARGINE, doc.y, { width: L });
      const y0 = doc.y + 14;
      const max = Math.max(...b.giorni.map((g) => g.valore), 1);
      const w = L / b.giorni.length;
      b.giorni.forEach((g, i) => {
        const x = MARGINE + i * w;
        const h = Math.max(1, (alto * g.valore) / max);
        doc.rect(x + 4, y0 + alto - h, w - 8, h).fill(g.forte ? NAVY : "#A9B6C0");
        doc.font("testo").fontSize(7.5).fillColor("#111111").text(g.valore.toLocaleString("it-IT", { useGrouping: "always" }), x, y0 + alto - h - 10, { width: w, align: "center", lineBreak: false });
        doc.fillColor(GRIGIO).text(g.etichetta, x, y0 + alto + 3, { width: w, align: "center", lineBreak: false });
      });
      doc.y = y0 + alto + 18;
      doc.x = MARGINE;
    } else if (b.t === "giudizio") {
      doc.font("testo").fontSize(10.5);
      const h = doc.heightOfString(s(b.testo), { width: L - 16 }) + 10;
      if (doc.y + h > doc.page.height - MARGINE) doc.addPage();
      const y = doc.y;
      doc.rect(MARGINE, y, 3.5, h).fill(NAVY);
      doc.fillColor("#111111").text(s(b.testo), MARGINE + 12, y + 5, { width: L - 16 });
      doc.y = y + h + 6;
      doc.x = MARGINE;
    } else if (b.t === "kpi") {
      const n = b.voci.length, g = 8, w = (L - g * (n - 1)) / n, h = 58, y = doc.y;
      b.voci.forEach((k, i) => {
        const x = MARGINE + i * (w + g);
        doc.rect(x, y, w, h).fill("#F1F4F6");
        doc.font("testo").fontSize(8).fillColor(GRIGIO).text(s(k.nome), x + 7, y + 6, { width: w - 14 });
        doc.font("forte").fontSize(18).fillColor(NAVY).text(s(k.valore), x + 7, y + 20, { width: w - 14, lineBreak: false });
        doc.font("testo").fontSize(7.5).fillColor(GRIGIO).text(s(k.confronto), x + 7, y + 43, { width: w - 14, lineBreak: false, ellipsis: true });
      });
      doc.y = y + h + 10;
      doc.x = MARGINE;
    } else if (b.t === "stato") {
      const col = [0, 0.3, 0.62, 0.8].map((p) => MARGINE + p * L);
      let y = doc.y;
      doc.font("forte").fontSize(8.5).fillColor(GRIGIO);
      ["Area", "Rischio (0-100)", "Giudizio", "Ultime settimane"].forEach((c, i) => doc.text(c, col[i], y, { lineBreak: false }));
      y += 14;
      for (const a of b.aree) {
        doc.moveTo(MARGINE, y - 3).lineTo(MARGINE + L, y - 3).lineWidth(0.4).strokeColor("#C9D2D9").stroke();
        doc.font("testo").fontSize(9.5).fillColor("#111111").text(s(a.nome), col[0], y + 2, { width: col[1] - col[0] - 6, lineBreak: false });
        const wb = col[2] - col[1] - 16;
        doc.rect(col[1], y + 3, wb, 8).fill("#E5E9EC");
        doc.rect(col[1], y + 3, (wb * a.rischio) / 100, 8).fill(a.rischio >= 70 ? NAVY : a.rischio >= 40 ? "#5A6B78" : "#A9B6C0");
        forma(doc, a.segno, col[2], y + 3);
        doc.font("testo").fontSize(9).fillColor("#111111").text(a.giudizio, col[2] + 13, y + 2, { lineBreak: false });
        a.storia.forEach((v, i) => doc.rect(col[3] + i * 9, y + 12 - (10 * v) / 100, 6, Math.max(1, (10 * v) / 100)).fill("#5A6B78"));
        doc.font("testo").fontSize(8).fillColor(GRIGIO).text(a.andamento, col[3] + a.storia.length * 9 + 4, y + 3, { lineBreak: false });
        y += 20;
      }
      doc.y = y + 4;
      doc.x = MARGINE;
    } else if (b.t === "barre") {
      if (b.barre.length === 0) continue;
      if (doc.y > doc.page.height - 60 - b.barre.length * 15) doc.addPage();
      doc.font("forte").fontSize(10).fillColor(NAVY).text(s(b.titolo), MARGINE, doc.y, { width: L });
      doc.moveDown(0.3);
      const max = Math.max(...b.barre.map((x) => x.valore), 1);
      const xe = MARGINE, we = L * 0.26, xb = MARGINE + L * 0.27, wb = L * 0.3, xn = MARGINE + L * 0.64;
      let y = doc.y;
      for (const x of b.barre) {
        doc.font("testo").fontSize(8.5).fillColor("#111111").text(s(x.etichetta), xe, y, { width: we, height: 11, lineBreak: false, ellipsis: true });
        const w = (wb * x.valore) / max;
        doc.rect(xb, y + 1, Math.max(1, w), 9).fill("#5A6B78");
        doc.font("forte").fontSize(8).fillColor(NAVY).text(x.valore.toLocaleString("it-IT", { useGrouping: "always" }), xb + w + 4, y + 1, { lineBreak: false });
        doc.font("testo").fontSize(8).fillColor(GRIGIO).text(s(x.nota), xn, y + 1, { width: L * 0.36, height: 10, lineBreak: false, ellipsis: true });
        y += 15;
      }
      doc.y = y + 6;
      doc.x = MARGINE;
    } else {
      doc.moveDown(0.6);
    }
  }

  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // sotto il margine pdfkit aprirebbe una pagina nuova solo per il piede
    doc.font("testo").fontSize(8).fillColor(GRIGIO).text(`DA-IPAM · ${s(o.cliente)} · pagina ${i + 1} di ${n}`, MARGINE, doc.page.height - 30, { width: L, align: "right", lineBreak: false });
  }
  doc.end();
  await fine;
  return Buffer.concat(pezzi);
}
