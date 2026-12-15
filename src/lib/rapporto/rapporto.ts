/**
 * Rapporto settimanale: impaginazione (HTML per la posta e la pagina, testo semplice), confronto con la settimana
 * prima, invio e storico. I fatti stanno in `fatti.ts`. Impostazioni del cliente in `tenant_settings`:
 *   rapporto.settimanale   «1» = acceso (nasce spento)
 *   rapporto.destinatari   indirizzi separati da virgola; vuoto = i destinatari delle notifiche
 *   rapporto.storico       JSON, gli ultimi 12 invii con i numeri di ogni fatto (per il confronto)
 */
import type Database from "better-sqlite3";
import { getNotificationConfig, parseRecipients } from "@/lib/notifications/config";
import { inviaPosta } from "@/lib/notifications/notifier";
import { leggiTentativi } from "@/lib/protezione/tentativi";
import { raccogliFatti, type Fatti, type Fatto } from "./fatti";
import { pdfRapporto, type Blocco } from "./pdf";
import { costruisci, sparkline } from "./modello";
import { leggiWazuh, type LetturaWazuh } from "./wazuh";

type Db = Database.Database;

export const CHIAVE_ACCESO = "rapporto.settimanale";
export const CHIAVE_DESTINATARI = "rapporto.destinatari";
export const CHIAVE_STORICO = "rapporto.storico";
const MAX_STORICO = 12;

export interface Invio {
  il: string;
  ok: boolean;
  a: string[];
  esito: string;
  /** id del fatto → numero, per il confronto con la settimana dopo. */
  numeri: Record<string, number>;
  /** id del fatto → i nomi che conteneva; area → rischio (per «cosa è cambiato» e l'andamento). */
  nomi?: Record<string, string[]>;
  aree?: Record<string, number>;
}

function leggiImp(db: Db, k: string): string | null {
  const r = db.prepare("SELECT value FROM tenant_settings WHERE key = ?").get(k) as { value: string } | undefined;
  return r?.value ?? null;
}
export function scriviImp(db: Db, k: string, v: string): void {
  db.prepare(
    `INSERT INTO tenant_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(k, v);
}

export const rapportoAcceso = (db: Db) => leggiImp(db, CHIAVE_ACCESO) === "1";

export function destinatari(db: Db): { a: string[]; daNotifiche: boolean } {
  const propri = parseRecipients(leggiImp(db, CHIAVE_DESTINATARI) ?? "");
  if (propri.length > 0) return { a: propri, daNotifiche: false };
  return { a: parseRecipients(getNotificationConfig().smtpTo), daNotifiche: true };
}

export function storico(db: Db): Invio[] {
  try {
    const v = JSON.parse(leggiImp(db, CHIAVE_STORICO) ?? "[]");
    return Array.isArray(v) ? (v as Invio[]) : [];
  } catch {
    return [];
  }
}

export interface Rapporto {
  oggetto: string;
  html: string;
  testo: string;
  numeri: Record<string, number>;
  nomi: Record<string, string[]>;
  rischi: Record<string, number>;
  pdfTecnico: () => Promise<Buffer>;
  pdfCliente: () => Promise<Buffer>;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (n: number) => n.toLocaleString("it-IT", { useGrouping: "always" });

/** Tentativi sulle esche negli ultimi 7 giorni: fuori dal database, nei file della protezione. */
function fattoEsche(adesso: Date): Fatto | null {
  const t = leggiTentativi(7, adesso).filter((x) => x.fonte === "esca");
  if (t.length === 0) return null;
  const perIp = new Map<string, number>();
  for (const x of t) if (x.indirizzo) perIp.set(x.indirizzo, (perIp.get(x.indirizzo) ?? 0) + 1);
  return {
    id: "esche",
    area: "accessi",
    titolo: `${fmt(t.length)} tentativi sulle esche da ${fmt(perIp.size)} indirizzi`,
    numero: t.length,
    peso: Math.min(75, 50 + perIp.size),
    azione: "Un'esca non la usa nessuno: chi la tocca sta esplorando la rete. Se l'indirizzo è interno, controllare quella macchina.",
    righe: [...perIp].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([ip, n]) => `${ip} · ${n} tentativi`),
    pagina: "/protezione/esche",
  };
}

/** Legge Wazuh (per data) e compone. `componi` resta pura rispetto alla rete. */
export async function componiAdesso(db: Db, opz: { cliente: string; url: string }): Promise<Rapporto> {
  const adesso = new Date();
  return componi(db, { ...opz, adesso, wazuh: await leggiWazuh(db, adesso) });
}

export function componi(db: Db, opz: { cliente: string; url: string; adesso?: Date; wazuh?: LetturaWazuh | { errore: string } | null }): Rapporto {
  const adesso = opz.adesso ?? new Date();
  const dati: Fatti = raccogliFatti(db, adesso, opz.wazuh ?? null);
  const esche = fattoEsche(adesso);
  if (esche) dati.fatti.push(esche);
  dati.fatti.sort((a, b) => b.peso - a.peso);
  const invii = storico(db).filter((s) => s.ok);
  const m = costruisci(db, dati, invii);
  const giorno = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(adesso);
  const dal = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" }).format(new Date(adesso.getTime() - 7 * 86_400_000));
  const al = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long", year: "numeric" }).format(adesso);
  const periodo = `${dal} – ${al}`;
  const link = (p: string) => `${opz.url.replace(/\/$/, "")}${p}`;
  const subito = m.aree.filter((a) => a.segno === "■").length;
  const oggetto = `[${opz.cliente}] Sicurezza, ${periodo} · ${subito ? (subito === 1 ? "1 area su cui intervenire" : `${subito} aree su cui intervenire`) : "nessun intervento urgente"}`;

  // ── Posta = la prima pagina ────────────────────────────────────────────────────────────────
  const NAVY = "#0D2537";
  const sez = (n: number, t: string) => `<div style="margin:18px 0 6px;font-weight:600;color:${NAVY}"><span style="display:inline-block;width:18px;height:18px;border-radius:9px;background:${NAVY};color:#fff;text-align:center;font-size:11px;line-height:18px;margin-right:6px">${n}</span>${esc(t)}</div>`;
  const td = "padding:6px;border-bottom:1px solid #e5e7eb;vertical-align:top";
  const th = "padding:6px;border-bottom:1px solid #c9d2d9;text-align:left;color:#4A5A66;font-weight:600";
  const h: string[] = [];
  h.push(`<div style="font-family:Signika,Segoe UI,Arial,sans-serif;max-width:760px;color:#111827;font-size:14px;line-height:1.5">`);
  h.push(`<div style="border-bottom:3px solid #00A7E7;padding-bottom:6px"><div style="font-size:19px;font-weight:600;color:${NAVY}">Sicurezza della rete · ${esc(periodo)}</div><div style="color:#4A5A66">${esc(opz.cliente)} · rapporto tecnico</div></div>`);
  h.push(sez(1, "Giudizio della settimana"));
  h.push(`<div style="border-left:4px solid ${NAVY};padding:6px 12px;font-size:15px">${esc(m.giudizio)}</div>`);
  h.push(sez(2, "Indicatori, con la settimana prima"));
  h.push(`<table style="width:100%;border-collapse:separate;border-spacing:6px 0"><tr>${m.indicatori.map((k) => `<td style="background:#F1F4F6;padding:10px;vertical-align:top;width:25%"><div style="font-size:12px;color:#4A5A66">${esc(k.nome)}</div><div style="font-size:24px;font-weight:600;color:${NAVY}">${esc(k.valore)}</div><div style="font-size:12px;color:#4A5A66">${esc(k.confronto)}</div></td>`).join("")}</tr></table>`);
  h.push(sez(3, "Stato per area"));
  h.push(`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th style="${th}">Area</th><th style="${th};width:38%">Rischio</th><th style="${th}">Giudizio</th><th style="${th}">Ultime settimane</th></tr>${m.aree
    .map((a) => `<tr><td style="${td}">${esc(a.nome)}</td><td style="${td}"><div style="background:#E5E9EC;height:10px"><div style="width:${a.rischio}%;height:10px;background:${a.rischio >= 70 ? NAVY : a.rischio >= 40 ? "#5A6B78" : "#A9B6C0"}"></div></div></td><td style="${td}">${a.segno} ${esc(a.giudizio)}</td><td style="${td}">${sparkline(a.storia)} ${esc(a.andamento)}</td></tr>`)
    .join("")}</table><div style="font-size:11px;color:#4A5A66">■ intervenire · ▲ migliorare · ● sotto controllo · ? non controllata</div>`);
  h.push(sez(4, "Cosa è cambiato"));
  h.push(
    m.cambi.length
      ? `<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th style="${th}"></th><th style="${th}">Fatto</th><th style="${th}">Cosa vuol dire</th></tr>${m.cambi.slice(0, 8).map((c) => `<tr><td style="${td};font-weight:600">${c.tipo}</td><td style="${td}">${esc(c.fatto)}</td><td style="${td}">${esc(c.significa)}</td></tr>`).join("")}</table>`
      : `<p style="font-size:13px;color:#4A5A66">${invii.length ? "Niente di cambiato rispetto all'ultimo rapporto." : "Primo rapporto: i cambiamenti si vedono dal prossimo."}</p>`,
  );
  h.push(sez(5, "Le tre cose da fare questa settimana"));
  h.push(`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th style="${th}">#</th><th style="${th}">Azione</th><th style="${th}">Dove</th><th style="${th}">Effetto atteso</th></tr>${m.azioni.map((a, i) => `<tr><td style="${td}">${i + 1}</td><td style="${td}">${esc(a.azione)}</td><td style="${td}">${esc(a.dove)}</td><td style="${td}">${esc(a.effetto)}</td></tr>`).join("")}</table>`);
  h.push(`<p style="font-size:12px;color:#4A5A66;margin-top:16px">In allegato il dettaglio tecnico (una pagina per area, con grafici e considerazioni) e la versione da inoltrare al cliente. <a href="${esc(link("/rapporto"))}" style="color:${NAVY}">Apri in DA-IPAM</a></p></div>`);

  const testo = [oggetto, "", m.giudizio, "", ...m.indicatori.map((k) => `${k.nome}: ${k.valore} (${k.confronto})`), "", ...m.azioni.map((a, i) => `${i + 1}. ${a.azione} — ${a.dove} — ${a.effetto}`)].join("\n");

  const primaPagina = (): Blocco[] => [
    { t: "sotto", testo: "1  Giudizio della settimana" },
    { t: "giudizio", testo: m.giudizio },
    { t: "sotto", testo: "2  Indicatori, con la settimana prima" },
    { t: "kpi", voci: m.indicatori },
    { t: "sotto", testo: "3  Stato per area" },
    { t: "stato", aree: m.aree },
  ];

  // ── PDF tecnico ─────────────────────────────────────────────────────────────────────────────
  const pdfTecnico = () => {
    const b: Blocco[] = primaPagina();
    b.push({ t: "sotto", testo: "4  Cosa è cambiato" });
    if (m.cambi.length) b.push({ t: "tabella", colonne: ["", "Fatto", "Cosa vuol dire"], larghezze: [1.2, 5, 3], righe: m.cambi.slice(0, 8).map((c) => [c.tipo, c.fatto, c.significa]) });
    else b.push({ t: "par", testo: invii.length ? "Niente di cambiato rispetto all'ultimo rapporto." : "Primo rapporto: i cambiamenti si vedono dal prossimo.", grigio: true });
    b.push({ t: "sotto", testo: "5  Le tre cose da fare questa settimana" });
    b.push({ t: "tabella", colonne: ["#", "Azione", "Dove", "Effetto atteso"], larghezze: [0.4, 4, 3.4, 2.4], righe: m.azioni.map((a, i) => [String(i + 1), a.azione, a.dove, a.effetto]) });
    for (const p of m.pagine) {
      const righe = (p.barre?.barre.length ?? 0) * 15 + (p.colonne ? 110 : 0) + p.tabelle.reduce((t, x) => t + 40 + x.righe.length * 24, 0);
      b.push({ t: "area", testo: p.titolo, alto: Math.min(680, 110 + righe) });
      b.push({ t: "giudizio", testo: p.considerazione });
      if (p.colonne) b.push({ t: "colonne", ...p.colonne });
      if (p.barre) b.push({ t: "barre", ...p.barre });
      for (const x of p.tabelle) b.push({ t: "sotto", testo: x.titolo }, { t: "tabella", colonne: x.colonne, larghezze: x.larghezze, righe: x.righe });
      if (p.aPosto.length) b.push({ t: "par", testo: `A posto, nessun caso: ${p.aPosto.join("; ")}.`, grigio: true });
    }
    b.push({ t: "area", testo: "Allegato · dettaglio delle voci", alto: 250 });
    for (const f of dati.fatti.filter((x) => x.peso > 0)) {
      b.push({ t: "sotto", testo: f.titolo });
      b.push({ t: "par", testo: `${f.azione} · ${link(f.pagina)}`, grigio: true });
      if (f.righe.length) b.push({ t: "elenco", voci: f.righe });
    }
    if (dati.esclusi.length) b.push({ t: "sotto", testo: "Escluso perché già noto" }, { t: "tabella", colonne: ["Cosa", "Quanti", "Perché"], larghezze: [2.2, 1, 5], righe: dati.esclusi.map((e) => [e.cosa, fmt(e.n), e.perche]) });
    if (dati.assenti.length) b.push({ t: "sotto", testo: "Non controllato" }, { t: "elenco", voci: dati.assenti.map((a) => `${a.cosa}: ${a.perche}`) });
    const inv = dati.inventario;
    b.push({ t: "sotto", testo: "Inventario" }, { t: "par", testo: `${fmt(inv.host)} indirizzi conosciuti, ${fmt(inv.accesi)} accesi nelle ultime 24 ore, ${fmt(inv.nuovi7)} nuovi in settimana; ${fmt(inv.windows)} Windows, ${fmt(inv.linux)} Linux.${inv.apparati.length ? ` Apparati: ${inv.apparati.map((a) => `${a.tipo} ${a.n}`).join(", ")}.` : ""}` });
    b.push({ t: "par", testo: "Rischio e considerazioni sono calcolati dai dati con regole fisse (gravità, quante macchine, se è sfruttata, se è nuova): stessi dati, stesso rapporto.", grigio: true });
    return pdfRapporto({ titolo: `Sicurezza della rete · ${periodo}`, cliente: `${opz.cliente} · rapporto tecnico`, data: giorno, blocchi: b });
  };

  // ── PDF cliente: niente indirizzi, account, nomi di macchine o firme ──────────────────────
  const pdfCliente = () => {
    const b: Blocco[] = [
      { t: "giudizio", testo: `${m.tono ? `${m.tono} ` : ""}Qui sotto, area per area, cosa abbiamo trovato e cosa facciamo.` },
      { t: "kpi", voci: m.indicatori },
      { t: "sotto", testo: "Stato per area" },
      { t: "stato", aree: m.aree },
      { t: "sotto", testo: "Cosa abbiamo trovato e cosa facciamo" },
      { t: "tabella", colonne: ["Area", "Trovato", "Cosa facciamo"], larghezze: [2, 4.6, 3.6], righe: m.pagine.map((p) => [p.titolo, p.cliente.trovato, p.cliente.facciamo]) },
    ];
    const inv = dati.inventario;
    b.push({ t: "sotto", testo: "I vostri sistemi" }, { t: "par", testo: `${fmt(inv.host)} dispositivi conosciuti in rete, di cui ${fmt(inv.windows)} Windows e ${fmt(inv.linux)} Linux; ${fmt(inv.nuovi7)} nuovi questa settimana.` });
    return pdfRapporto({ titolo: `Rapporto sulla sicurezza · ${periodo}`, cliente: opz.cliente, data: giorno, blocchi: b });
  };

  return { oggetto, html: h.join(""), testo, numeri: m.numeri, nomi: m.nomi, rischi: m.rischi, pdfTecnico, pdfCliente };
}

/** Compone e spedisce; registra l'esito nello storico (anche se fallisce, per vederlo nella pagina). */
export async function inviaRapporto(db: Db, opz: { cliente: string; url: string; a?: string[] }): Promise<Invio> {
  const r = await componiAdesso(db, opz);
  const a = opz.a ?? destinatari(db).a;
  const g = new Date().toISOString().slice(0, 10);
  const allegati = [
    { nome: `rapporto-tecnico-${g}.pdf`, dati: await r.pdfTecnico() },
    { nome: `rapporto-cliente-${g}.pdf`, dati: await r.pdfCliente() },
  ];
  const esito = await inviaPosta({ to: a, subject: r.oggetto, text: r.testo, html: r.html, allegati });
  const invio: Invio = {
    il: new Date().toISOString().replace("T", " ").slice(0, 19),
    ok: esito.ok,
    a,
    esito: esito.ok ? "inviato" : (esito.error ?? "errore").slice(0, 300),
    numeri: r.numeri,
    nomi: r.nomi,
    aree: r.rischi,
  };
  scriviImp(db, CHIAVE_STORICO, JSON.stringify([invio, ...storico(db)].slice(0, MAX_STORICO)));
  return invio;
}
