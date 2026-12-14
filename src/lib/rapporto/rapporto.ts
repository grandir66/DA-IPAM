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
import { NOME_AREA, raccogliFatti, segno, type Fatti, type Fatto } from "./fatti";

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
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (n: number) => n.toLocaleString("it-IT");

function variazione(f: Fatto, prima: Record<string, number> | null): string {
  if (!prima || !(f.id in prima)) return "";
  const d = f.numero - prima[f.id];
  if (d === 0) return "uguale alla settimana scorsa";
  return d > 0 ? `+${fmt(d)} rispetto alla settimana scorsa` : `${fmt(d)} rispetto alla settimana scorsa`;
}

/** Tentativi sulle esche negli ultimi 7 giorni: fuori dal database, nei file della protezione. */
function fattoEsche(adesso: Date): Fatto | null {
  const t = leggiTentativi(7, adesso).filter((x) => x.fonte === "esca");
  if (t.length === 0) return null;
  const perIp = new Map<string, number>();
  for (const x of t) if (x.indirizzo) perIp.set(x.indirizzo, (perIp.get(x.indirizzo) ?? 0) + 1);
  return {
    id: "esche",
    area: "accessi",
    titolo: `${fmt(t.length)} tentativi sulle esche in 7 giorni da ${fmt(perIp.size)} indirizzi`,
    numero: t.length,
    peso: Math.min(75, 50 + perIp.size),
    azione: "Un'esca non la usa nessuno: chi la tocca sta esplorando la rete. Se l'indirizzo è interno, controllare quella macchina.",
    righe: [...perIp].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([ip, n]) => `${ip} · ${n} tentativi`),
    pagina: "/protezione/esche",
  };
}

export function componi(db: Db, opz: { cliente: string; url: string; adesso?: Date }): Rapporto {
  const adesso = opz.adesso ?? new Date();
  const dati: Fatti = raccogliFatti(db, adesso);
  const esche = fattoEsche(adesso);
  if (esche) dati.fatti.push(esche);
  dati.fatti.sort((a, b) => b.peso - a.peso);

  const prima = storico(db).find((s) => s.ok)?.numeri ?? null;
  const daFare = dati.fatti.filter((f) => f.peso > 0);
  const aPosto = dati.fatti.filter((f) => f.peso === 0);
  const giorno = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(adesso);
  const prime = daFare.filter((f) => f.peso >= 70).length;
  const oggetto = `[${opz.cliente}] Rapporto settimanale ${giorno} — ${prime > 0 ? `${prime} cose da fare subito` : daFare.length > 0 ? `${daFare.length} cose da sistemare` : "niente di urgente"}`;
  const link = (p: string) => `${opz.url.replace(/\/$/, "")}${p}`;

  // ── Testo semplice ────────────────────────────────────────────────────────────────────────────
  const t: string[] = [oggetto, ""];
  t.push(`Rete: ${fmt(dati.inventario.host)} indirizzi conosciuti, ${fmt(dati.inventario.accesi)} accesi nelle ultime 24 ore, ${fmt(dati.inventario.nuovi7)} nuovi in settimana.`, "");
  t.push("DA FARE, IN ORDINE (■ prima di tutto · ▲ questa settimana · ● quando c'è tempo)", "");
  daFare.forEach((f, i) => {
    t.push(`${i + 1}. ${segno(f.peso)} ${f.titolo}  [${NOME_AREA[f.area]}]`);
    const v = variazione(f, prima);
    if (v) t.push(`   ${v}`);
    t.push(`   Cosa fare: ${f.azione}`);
    for (const r of f.righe) t.push(`   - ${r}`);
    t.push(`   ${link(f.pagina)}`, "");
  });
  if (aPosto.length) t.push("A POSTO: " + aPosto.map((f) => f.titolo).join("; "), "");
  if (dati.assenti.length) t.push("NON CONTROLLATO: " + dati.assenti.map((a) => `${a.cosa} (${a.perche})`).join("; "), "");

  // ── HTML (stili in linea: la posta non legge i fogli di stile) ────────────────────────────────
  const NAVY = "#002B49";
  const fondo = (p: number) => (p >= 70 ? "#1f2937" : p >= 40 ? "#6b7280" : "#d1d5db");
  const testoSegno = (p: number) => (p >= 40 ? "#ffffff" : "#111827");
  const h: string[] = [];
  h.push(`<div style="font-family:Signika,Segoe UI,Arial,sans-serif;max-width:820px;color:#111827;font-size:14px;line-height:1.45">`);
  h.push(`<div style="background:${NAVY};color:#fff;padding:14px 18px"><div style="font-size:18px;font-weight:600">Rapporto settimanale · ${esc(opz.cliente)}</div><div style="opacity:.85">${giorno} · dati raccolti da DA-IPAM</div></div>`);
  const conteggi = [
    { n: dati.inventario.host, t: "indirizzi conosciuti" },
    { n: dati.inventario.accesi, t: "accesi nelle ultime 24 ore" },
    { n: dati.inventario.nuovi7, t: "nuovi in settimana" },
    { n: dati.inventario.windows, t: "Windows" },
    { n: dati.inventario.linux, t: "Linux" },
  ];
  h.push(`<table style="width:100%;border-collapse:collapse;margin:12px 0"><tr>${conteggi.map((c) => `<td style="border:1px solid #e5e7eb;padding:8px;text-align:center"><div style="font-size:20px;font-weight:600">${fmt(c.n)}</div><div style="color:#4b5563;font-size:12px">${c.t}</div></td>`).join("")}</tr></table>`);
  if (dati.inventario.apparati.length)
    h.push(`<div style="color:#4b5563;font-size:12px;margin-bottom:10px">Apparati: ${dati.inventario.apparati.map((a) => `${esc(a.tipo)} ${a.n}`).join(" · ")}</div>`);

  h.push(`<h2 style="font-size:16px;color:${NAVY};margin:18px 0 6px">Da fare, in ordine</h2>`);
  h.push(`<div style="color:#4b5563;font-size:12px;margin-bottom:8px">■ prima di tutto · ▲ questa settimana · ● quando c'è tempo</div>`);
  if (daFare.length === 0) h.push(`<p>Niente da segnalare questa settimana.</p>`);
  daFare.forEach((f, i) => {
    const v = variazione(f, prima);
    h.push(`<div style="border:1px solid #e5e7eb;border-left:6px solid ${fondo(f.peso)};padding:10px 12px;margin:8px 0">`);
    h.push(`<div><span style="display:inline-block;min-width:22px;text-align:center;background:${fondo(f.peso)};color:${testoSegno(f.peso)};font-weight:700;margin-right:6px">${segno(f.peso)}</span><b>${i + 1}. ${esc(f.titolo)}</b> <span style="color:#6b7280;font-size:12px">· ${NOME_AREA[f.area]}</span></div>`);
    if (v) h.push(`<div style="color:#4b5563;font-size:12px;margin-top:2px">${esc(v)}</div>`);
    h.push(`<div style="margin-top:6px"><b>Cosa fare:</b> ${esc(f.azione)}</div>`);
    if (f.righe.length) h.push(`<ul style="margin:6px 0 0 18px;padding:0;font-family:Menlo,Consolas,monospace;font-size:12px">${f.righe.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`);
    h.push(`<div style="margin-top:6px;font-size:12px"><a href="${esc(link(f.pagina))}" style="color:${NAVY}">Apri in DA-IPAM ›</a></div></div>`);
  });
  if (aPosto.length) {
    h.push(`<h2 style="font-size:16px;color:${NAVY};margin:18px 0 6px">A posto</h2><ul style="margin:0 0 0 18px;padding:0">`);
    for (const f of aPosto) h.push(`<li>✓ ${esc(f.titolo)}</li>`);
    h.push(`</ul>`);
  }
  if (dati.assenti.length) {
    h.push(`<h2 style="font-size:16px;color:${NAVY};margin:18px 0 6px">Non controllato</h2><ul style="margin:0 0 0 18px;padding:0">`);
    for (const a of dati.assenti) h.push(`<li>? ${esc(a.cosa)} — ${esc(a.perche)}</li>`);
    h.push(`</ul>`);
  }
  h.push(`<p style="color:#6b7280;font-size:11px;margin-top:18px">Il peso di ogni voce è calcolato dai dati (gravità, quante macchine, se è sfruttata, se è nuova), sempre allo stesso modo. Rapporto generato da DA-IPAM.</p></div>`);

  const numeri: Record<string, number> = {};
  for (const f of dati.fatti) numeri[f.id] = f.numero;
  return { oggetto, html: h.join(""), testo: t.join("\n"), numeri };
}

/** Compone e spedisce; registra l'esito nello storico (anche se fallisce, per vederlo nella pagina). */
export async function inviaRapporto(db: Db, opz: { cliente: string; url: string; a?: string[] }): Promise<Invio> {
  const r = componi(db, opz);
  const a = opz.a ?? destinatari(db).a;
  const esito = await inviaPosta({ to: a, subject: r.oggetto, text: r.testo, html: r.html });
  const invio: Invio = {
    il: new Date().toISOString().replace("T", " ").slice(0, 19),
    ok: esito.ok,
    a,
    esito: esito.ok ? "inviato" : (esito.error ?? "errore").slice(0, 300),
    numeri: r.numeri,
  };
  scriviImp(db, CHIAVE_STORICO, JSON.stringify([invio, ...storico(db)].slice(0, MAX_STORICO)));
  return invio;
}
