/**
 * PDF di un elenco: A4 orizzontale, intestazione col cliente, il titolo, data e ora italiane, i filtri
 * attivi e il numero di righe; sotto la tabella, con le intestazioni ripetute a ogni pagina.
 *
 * Font Signika e palette Domarc. Nessun significato è affidato al colore: gli stati arrivano come
 * parole nelle celle (Riccardo è daltonico), il colore qui è solo cornice.
 *
 * pdfkit lavora in modo sincrono: ogni 200 righe si cede il passo al ciclo degli eventi, così un
 * report lungo non tiene ferme le altre pagine (il processo Node è uno solo).
 */
import { readFileSync } from "node:fs";
import PDFDocument from "pdfkit";
import { unisci } from "@/lib/percorsi";
import { dataOraItaliana, type CellaReport, type ColonnaReport } from "./tipi";

const NAVY = "#0D2537";
const CIAN = "#00A7E7";
const GRIGIO_TESTO = "#4A5A66";
const RIGA_PARI = "#F1F4F6";
const FILO = "#C9D2D9";

const MARGINE = 28;
const CORPO = 8;
const CORPO_MONO = 7.5;
const INTERLINEA = 10;
const MAX_LINEE = 3;
const PAD_X = 4;
const PAD_Y = 3;
const LARGH_MIN = 34;
const LARGH_MAX = 240;
const MAX_CARATTERI = 300;

export interface DatiPdf {
  cliente: string;
  titolo: string;
  filtri: string[];
  ordinamento?: string;
  utente: string;
  generatoIl: Date;
  colonne: ColonnaReport[];
  righe: CellaReport[][];
}

let fontLetti: { normale: Buffer; forte: Buffer; logo: Buffer | null } | null = null;

function risorse(): { normale: Buffer; forte: Buffer; logo: Buffer | null } {
  if (fontLetti) return fontLetti;
  const dir = unisci(process.cwd(), "src", "lib", "report", "font");
  let logo: Buffer | null = null;
  try {
    logo = readFileSync(unisci(process.cwd(), "public", "simbolo-domarc.png"));
  } catch {
    logo = null; // senza logo il report esce lo stesso: è cornice
  }
  fontLetti = {
    normale: readFileSync(unisci(dir, "signika-latin-400-normal.woff")),
    forte: readFileSync(unisci(dir, "signika-latin-600-normal.woff")),
    logo,
  };
  return fontLetti;
}

const SOSTITUZIONI: Record<string, string> = {
  "→": "->", "←": "<-", "↔": "<->", "✓": "sì", "✔": "sì", "✗": "no", "✘": "no",
  "≥": ">=", "≤": "<=", "≠": "!=", "×": "x", "●": "•", "○": "o", "▲": "^", "▼": "v",
};

/** Il sottoinsieme latino di Signika non ha frecce né spunte: si scrivono a parole invece di un quadratino vuoto. */
export function testoPerPdf(v: CellaReport): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? String(v) : v;
  if (s.length > MAX_CARATTERI) s = s.slice(0, MAX_CARATTERI - 1) + "…";
  return s
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[→←↔✓✔✗✘≥≤≠×●○▲▼]/g, (c) => SOSTITUZIONI[c] ?? "?")
    .replace(/[^ -~ -ÿıŒœ‐-‧‰-›€™−]/g, "?");
}

/** Larghezze delle colonne: dal contenuto (campione delle prime righe), poi scalate sulla pagina. */
export function larghezzeColonne(colonne: ColonnaReport[], righe: string[][], disponibile: number): number[] {
  const campione = righe.slice(0, 400);
  const naturali = colonne.map((c, i) => {
    const lunghezze = campione.map((r) => (r[i] ?? "").length).sort((a, b) => a - b);
    // il 90° percentile: una cella lunghissima va a capo, non allarga la colonna a tutti
    // (i valori tecnici no: un IP spezzato su due linee non si legge, lì conta il più lungo)
    const quota = c.mono ? 1 : 0.9;
    const p90 = lunghezze.length ? lunghezze[Math.min(lunghezze.length - 1, Math.floor(lunghezze.length * quota))] : 0;
    const perCarattere = c.mono ? CORPO_MONO * 0.62 : CORPO * 0.5;
    const daContenuto = p90 * perCarattere;
    const daTitolo = c.titolo.length * CORPO * 0.56;
    return Math.min(LARGH_MAX, Math.max(LARGH_MIN, Math.max(daContenuto, daTitolo) + PAD_X * 2));
  });
  const somma = naturali.reduce((a, b) => a + b, 0);
  const scala = disponibile / somma;
  const scalate = naturali.map((w) => Math.max(LARGH_MIN, w * scala));
  // il minimo può far sforare: l'eccesso si toglie alle colonne larghe
  const eccesso = scalate.reduce((a, b) => a + b, 0) - disponibile;
  if (eccesso > 0.5) {
    const larghe = scalate.map((w) => Math.max(0, w - LARGH_MIN));
    const sommaLarghe = larghe.reduce((a, b) => a + b, 0);
    if (sommaLarghe > 0) return scalate.map((w, i) => w - (eccesso * larghe[i]) / sommaLarghe);
  }
  return scalate;
}

function cedi(): Promise<void> {
  return new Promise((ok) => setImmediate(ok));
}

export async function pdfReport(dati: DatiPdf): Promise<Buffer> {
  const { normale, forte, logo } = risorse();
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: MARGINE,
    bufferPages: true,
    info: { Title: `${dati.titolo} — ${dati.cliente}`, Author: "DA-IPAM", Creator: "DA-IPAM" },
  });
  const pezzi: Buffer[] = [];
  doc.on("data", (p: Buffer) => pezzi.push(p));
  const finito = new Promise<void>((ok, ko) => {
    doc.on("end", () => ok());
    doc.on("error", ko);
  });
  doc.registerFont("testo", normale);
  doc.registerFont("forte", forte);

  const larghezza = doc.page.width - MARGINE * 2;
  const fondoPagina = doc.page.height - MARGINE - 16; // 16 pt per il piede
  const righe = dati.righe.map((r) => dati.colonne.map((_, i) => testoPerPdf(r[i] ?? null)));
  const larghezze = larghezzeColonne(dati.colonne, righe, larghezza);
  const xColonne: number[] = [];
  larghezze.reduce((x, w) => {
    xColonne.push(x);
    return x + w;
  }, MARGINE);

  // ---------- intestazione del report (solo prima pagina) ----------
  let y = MARGINE;
  if (logo) {
    try {
      doc.image(logo, MARGINE + larghezza - 26, y + 2, { fit: [26, 26] });
    } catch {
      // un logo illeggibile non ferma il report
    }
  }
  doc.font("forte").fontSize(10).fillColor(NAVY).text("DA-IPAM", MARGINE, y + 10, { width: larghezza - 32, align: "right", lineBreak: false });
  doc.font("forte").fontSize(18).fillColor(NAVY).text(testoPerPdf(dati.titolo), MARGINE, y, { width: larghezza - 110, lineBreak: false });
  y += 24;
  doc.font("testo").fontSize(11).fillColor(NAVY).text(testoPerPdf(dati.cliente), MARGINE, y, { width: larghezza - 110, lineBreak: false });
  y += 17;
  doc.rect(MARGINE, y, larghezza, 2).fill(CIAN);
  y += 8;
  const nRighe = dati.righe.length;
  const sommario = [
    `${nRighe.toLocaleString("it-IT")} ${nRighe === 1 ? "riga" : "righe"}`,
    `Generato il ${dataOraItaliana(dati.generatoIl)} da ${dati.utente}`,
    ...(dati.ordinamento ? [`Ordinamento: ${dati.ordinamento}`] : []),
  ].join("   ·   ");
  doc.font("forte").fontSize(9).fillColor(NAVY).text(testoPerPdf(sommario), MARGINE, y, { width: larghezza });
  y = doc.y + 2;
  const filtri = dati.filtri.length ? `Filtri attivi: ${dati.filtri.join("   ·   ")}` : "Nessun filtro: elenco completo";
  doc.font("testo").fontSize(9).fillColor(GRIGIO_TESTO).text(testoPerPdf(filtri), MARGINE, y, { width: larghezza });
  y = doc.y + 8;

  // ---------- tabella ----------
  const lineeTestata = dati.colonne.some((c, i) => c.titolo.length * CORPO * 0.56 > larghezze[i] - PAD_X * 2) ? 2 : 1;
  const altezzaTestata = INTERLINEA * lineeTestata + PAD_Y * 2 + 2;
  const testata = (): void => {
    doc.rect(MARGINE, y, larghezza, altezzaTestata).fill(NAVY);
    doc.font("forte").fontSize(CORPO).fillColor("#FFFFFF");
    dati.colonne.forEach((c, i) => {
      doc.text(testoPerPdf(c.titolo), xColonne[i] + PAD_X, y + PAD_Y + 1, {
        width: larghezze[i] - PAD_X * 2,
        height: INTERLINEA * lineeTestata,
        align: c.allinea === "dx" ? "right" : "left",
        ellipsis: true,
        lineGap: 0,
      });
    });
    y += altezzaTestata;
  };
  testata();

  for (let n = 0; n < righe.length; n++) {
    if (n > 0 && n % 200 === 0) await cedi();
    const r = righe[n];
    // altezza della riga: si misura solo la cella che a occhio non sta su una linea
    let linee = 1;
    for (let i = 0; i < r.length && linee < MAX_LINEE; i++) {
      const c = dati.colonne[i];
      const utile = larghezze[i] - PAD_X * 2;
      const stima = r[i].length * (c.mono ? CORPO_MONO * 0.6 : CORPO * 0.5);
      if (stima <= utile * 0.9) continue;
      doc.font(c.mono ? "Courier" : "testo").fontSize(c.mono ? CORPO_MONO : CORPO);
      const h = doc.heightOfString(r[i], { width: utile, lineGap: 0 });
      linee = Math.max(linee, Math.min(MAX_LINEE, Math.ceil(h / INTERLINEA - 0.2)));
    }
    const altezza = linee * INTERLINEA + PAD_Y * 2;
    if (y + altezza > fondoPagina) {
      doc.addPage();
      y = MARGINE;
      testata();
    }
    if (n % 2 === 1) doc.rect(MARGINE, y, larghezza, altezza).fill(RIGA_PARI);
    doc.fillColor(NAVY);
    for (let i = 0; i < r.length; i++) {
      if (!r[i]) continue;
      const c = dati.colonne[i];
      doc.font(c.mono ? "Courier" : "testo").fontSize(c.mono ? CORPO_MONO : CORPO);
      doc.text(r[i], xColonne[i] + PAD_X, y + PAD_Y + (c.mono ? 2.2 : 0), {
        width: larghezze[i] - PAD_X * 2,
        height: linee * INTERLINEA,
        align: c.allinea === "dx" ? "right" : "left",
        ellipsis: true,
        lineGap: 0,
      });
    }
    y += altezza;
    doc.moveTo(MARGINE, y).lineTo(MARGINE + larghezza, y).lineWidth(0.4).strokeColor(FILO).stroke();
  }
  if (righe.length === 0) {
    doc.font("testo").fontSize(10).fillColor(GRIGIO_TESTO).text("Nessuna riga con i filtri attivi.", MARGINE, y + 10, { width: larghezza });
  }

  // ---------- piede di ogni pagina ----------
  const pagine = doc.bufferedPageRange();
  const piedeSx = testoPerPdf(`${dati.cliente} · ${dati.titolo}`);
  const piedeCentro = `DA-IPAM · ${dataOraItaliana(dati.generatoIl)}`;
  for (let p = 0; p < pagine.count; p++) {
    doc.switchToPage(pagine.start + p);
    doc.page.margins.bottom = 0; // sotto il margine pdfkit aprirebbe una pagina nuova
    const yPiede = doc.page.height - MARGINE - 8;
    doc.font("testo").fontSize(8).fillColor(GRIGIO_TESTO);
    doc.text(piedeSx, MARGINE, yPiede, { width: larghezza / 2, lineBreak: false, ellipsis: true });
    doc.text(piedeCentro, MARGINE, yPiede, { width: larghezza, align: "center", lineBreak: false });
    doc.text(`Pagina ${p + 1} di ${pagine.count}`, MARGINE, yPiede, { width: larghezza, align: "right", lineBreak: false });
  }
  doc.end();
  await finito;
  return Buffer.concat(pezzi);
}
