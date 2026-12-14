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
import { pdfRapporto, type Blocco } from "./pdf";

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
  pdfTecnico: () => Promise<Buffer>;
  pdfCliente: () => Promise<Buffer>;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (n: number) => n.toLocaleString("it-IT");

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

/** Come è cambiata una voce rispetto all'ultimo invio riuscito. */
export type Andamento = "nuova" | "peggiora" | "migliora" | "uguale" | "risolta" | null;
export function andamento(id: string, ora: number, prima: Record<string, number> | null): Andamento {
  if (!prima) return null;
  const p = prima[id];
  if (p === undefined || p === 0) return ora > 0 ? "nuova" : null;
  if (ora === 0) return "risolta";
  return ora > p ? "peggiora" : ora < p ? "migliora" : "uguale";
}
const PAROLA: Record<Exclude<Andamento, null>, string> = { nuova: "NUOVA", peggiora: "in aumento", migliora: "in calo", uguale: "invariata", risolta: "risolta" };

/** «nb-marzia, da-dc01 e altre 19»: i primi nomi della voce, senza il dettaglio dopo «·». */
const VOCI_DI_COSE = new Set(["os_fuori_supporto", "falle_colpite", "ad_utenti_fermi", "ad_password_vecchie", "ad_amministratori", "ad_computer_fermi", "wazuh_scollegati", "eset_ferme", "porte_in_chiaro", "servizi_nuovi"]);
function dove(f: Fatto, totale: number | null): string {
  const nomi = [...new Set(f.righe.map((r) => r.split(" · ")[0]))].slice(0, 2);
  if (nomi.length === 0) return "";
  if (totale === null) return f.righe.slice(0, 2).join("; ");
  const altre = Math.max(0, totale - nomi.length);
  return altre > 0 ? `${nomi.join(", ")} e altre ${fmt(altre)}` : nomi.join(", ");
}
/** La prima frase dell'azione, per la tabella della posta. */
const primaFrase = (s: string) => s.split(/(?<=[.;])\s/)[0].replace(/[.;]$/, "");

/** Per il cliente: parole semplici, niente indirizzi, account o firme. */
const PER_CLIENTE: Record<string, (n: number) => string> = {
  os_fuori_supporto: (n) => `${n} sistemi non ricevono più aggiornamenti di sicurezza dal produttore: ne pianifichiamo sostituzione o isolamento.`,
  falle_colpite: (n) => `${n} server sono esposti a una vulnerabilità sfruttata in queste settimane: applichiamo la correzione.`,
  cve_sfruttate: (n) => `${n} computer hanno vulnerabilità già usate dagli attaccanti: li aggiorniamo per primi.`,
  wazuh_critiche: () => `Restano vulnerabilità critiche da aggiornare: procediamo per ordine di rischio.`,
  accessi_falliti: (n) => `${fmt(n)} tentativi di accesso falliti al dominio: verifichiamo le sorgenti più insistenti (spesso password vecchie salvate su PC o servizi).`,
  modifiche_account: () => `Controlliamo le modifiche agli account e ai gruppi della settimana.`,
  ad_utenti_fermi: (n) => `${n} account attivi non sono usati da oltre due mesi: proponiamo di disattivarli.`,
  ad_password_vecchie: (n) => `${n} account hanno la password invariata da oltre un anno: va cambiata.`,
  ad_amministratori: (n) => `${n} account hanno diritti di amministratore: proponiamo di ridurli.`,
  ad_computer_fermi: (n) => `${n} computer del dominio non si collegano da mesi: li togliamo dall'elenco.`,
  wazuh_scollegati: (n) => `${n} computer non inviano i dati di sicurezza: ripristiniamo il collegamento.`,
  eset_ferme: (n) => `${n} computer non aggiornano l'antivirus da oltre una settimana: verifichiamo.`,
  eset_patch_fallite: (n) => `${n} aggiornamenti automatici non sono andati a buon fine: li completiamo a mano.`,
  eset_incidenti: (n) => `${n} segnalazioni dell'antivirus nella settimana: le stiamo esaminando.`,
  porte_in_chiaro: (n) => `${n} servizi trasmettono password in chiaro sulla rete: li sostituiamo con versioni sicure.`,
  porte_gestione: () => `Verifichiamo che gli accessi di gestione siano raggiungibili solo dai tecnici.`,
  servizi_nuovi: (n) => `${n} servizi nuovi comparsi in rete: verifichiamo che siano voluti.`,
  traffico_avvisi: (n) => `${n} segnalazioni del controllo del traffico di rete: le stiamo esaminando.`,
  esche: () => `Qualcuno ha provato ad accedere ai sistemi trappola: verifichiamo da dove.`,
};
const AREE_CLIENTE: { nome: string; aree: string[] }[] = [
  { nome: "Vulnerabilità", aree: ["vulnerabilita"] },
  { nome: "Accessi", aree: ["accessi"] },
  { nome: "Account", aree: ["ad"] },
  { nome: "Protezione dei computer", aree: ["agenti"] },
  { nome: "Rete", aree: ["porte", "traffico"] },
];
const statoCliente = (p: number) => (p >= 70 ? "Da intervenire" : p >= 40 ? "Da migliorare" : "Sotto controllo");

export function componi(db: Db, opz: { cliente: string; url: string; adesso?: Date }): Rapporto {
  const adesso = opz.adesso ?? new Date();
  const dati: Fatti = raccogliFatti(db, adesso);
  const esche = fattoEsche(adesso);
  if (esche) dati.fatti.push(esche);
  dati.fatti.sort((a, b) => b.peso - a.peso);

  const invii = storico(db).filter((s) => s.ok);
  const prima = invii[0]?.numeri ?? null;
  const giorno = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(adesso);
  const link = (p: string) => `${opz.url.replace(/\/$/, "")}${p}`;
  const da = dati.fatti.filter((f) => f.peso > 0);
  const and = new Map(dati.fatti.map((f) => [f.id, andamento(f.id, f.numero, prima)]));
  // In cima le nuove e quelle in aumento, a parità di peso: sono il motivo per cui si legge la posta.
  const urgenza = (f: Fatto) => f.peso + (and.get(f.id) === "nuova" ? 15 : and.get(f.id) === "peggiora" ? 5 : 0);
  const ordinate = [...da].sort((a, b) => urgenza(b) - urgenza(a));
  const inTabella = ordinate.slice(0, 5);
  const resto = ordinate.slice(5);
  const nuove = da.filter((f) => and.get(f.id) === "nuova").length;
  const risolte = dati.fatti.filter((f) => and.get(f.id) === "risolta");
  const uguali = da.filter((f) => and.get(f.id) === "uguale").length;
  const subito = da.filter((f) => f.peso >= 70).length;

  const oggetto = `[${opz.cliente}] Rapporto settimanale ${giorno} · ${subito > 0 ? `${subito} da fare subito` : `${da.length} da sistemare`}${nuove ? ` · ${nuove} nuove` : ""}`;
  const frase = prima
    ? `Rispetto all'ultimo rapporto: ${nuove} ${nuove === 1 ? "problema nuovo" : "problemi nuovi"}, ${risolte.length} ${risolte.length === 1 ? "risolto" : "risolti"}, ${uguali} invariati.`
    : `Primo rapporto: il confronto con la settimana prima parte dal prossimo.`;
  /** Quante cose (macchine, account, servizi) conta la voce; null se conta eventi: allora niente «e altre N». */
  const totaleDi = (f: Fatto): number | null => {
    const m = f.titolo.match(/su ([\d.]+) macchine/);
    if (m) return Number(m[1].replace(/\./g, ""));
    return VOCI_DI_COSE.has(f.id) ? f.numero : null;
  };

  // ── Posta: oggetto, una frase, al più 5 righe, una riga per il resto ─────────────────────────
  const NAVY = "#002B49";
  const h: string[] = [];
  h.push(`<div style="font-family:Signika,Segoe UI,Arial,sans-serif;max-width:760px;color:#111827;font-size:14px;line-height:1.45">`);
  h.push(`<div style="background:${NAVY};color:#fff;padding:12px 16px"><div style="font-size:17px;font-weight:600">Rapporto settimanale · ${esc(opz.cliente)}</div><div style="opacity:.85">${giorno}</div></div>`);
  h.push(`<p style="margin:12px 0">${esc(frase)}</p>`);
  if (inTabella.length === 0) h.push(`<p>✓ Niente da fare questa settimana.</p>`);
  else {
    h.push(`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:${NAVY};color:#fff;text-align:left"><th style="padding:6px">Peso</th><th style="padding:6px">Cosa</th><th style="padding:6px">Dove</th><th style="padding:6px">Da fare</th></tr>`);
    for (const f of inTabella) {
      const a = and.get(f.id);
      h.push(`<tr style="border-bottom:1px solid #e5e7eb;vertical-align:top"><td style="padding:6px;font-size:16px">${segno(f.peso)}</td><td style="padding:6px">${a === "nuova" ? "<b>NUOVA</b> · " : ""}<a href="${esc(link(f.pagina))}" style="color:${NAVY}">${esc(f.titolo)}</a>${a && a !== "nuova" ? `<div style="color:#6b7280;font-size:12px">${PAROLA[a]}</div>` : ""}</td><td style="padding:6px">${esc(dove(f, totaleDi(f)))}</td><td style="padding:6px">${esc(primaFrase(f.azione))}</td></tr>`);
    }
    h.push(`</table>`);
    h.push(`<div style="color:#4b5563;font-size:12px;margin-top:4px">■ prima di tutto · ▲ questa settimana · ● quando c'è tempo</div>`);
  }
  if (resto.length) h.push(`<p style="font-size:13px">Altre ${resto.length} voci minori${resto.every((f) => and.get(f.id) === "uguale") ? ", tutte invariate" : ""}: nel PDF tecnico.</p>`);
  if (risolte.length) h.push(`<p style="font-size:13px">✓ Risolte: ${risolte.map((f) => esc(f.titolo.replace(/^0 /, ""))).join("; ")}.</p>`);
  h.push(`<p style="font-size:12px;color:#4b5563">In allegato: il dettaglio per il tecnico e la versione da inoltrare al cliente.</p></div>`);

  const testo = [oggetto, "", frase, "", ...inTabella.map((f, i) => `${i + 1}. ${segno(f.peso)} ${and.get(f.id) === "nuova" ? "NUOVA · " : ""}${f.titolo} — ${dove(f, totaleDi(f))} — ${primaFrase(f.azione)}\n   ${link(f.pagina)}`), "", resto.length ? `Altre ${resto.length} voci minori nel PDF tecnico.` : ""].join("\n");

  // ── PDF tecnico ──────────────────────────────────────────────────────────────────────────────
  const pdfTecnico = () => {
    const b: Blocco[] = [{ t: "par", testo: frase }];
    b.push({ t: "titolo", testo: "Da fare, in ordine" });
    ordinate.forEach((f, i) => {
      const a = and.get(f.id);
      b.push({ t: "sotto", testo: `${i + 1}. ${segno(f.peso)} ${f.titolo}${a ? ` (${PAROLA[a]})` : ""}` });
      b.push({ t: "par", testo: `${NOME_AREA[f.area]} · peso ${f.peso} su 100${prima && f.id in prima ? ` · lunedì scorso ${fmt(prima[f.id])}` : ""}`, grigio: true });
      b.push({ t: "par", testo: `Cosa fare: ${f.azione}` });
      if (f.righe.length) b.push({ t: "elenco", voci: f.righe, mono: true });
      b.push({ t: "par", testo: link(f.pagina), grigio: true });
    });
    const storia = invii.slice(0, 4).reverse();
    if (storia.length) {
      b.push({ t: "titolo", testo: "Le ultime settimane" });
      b.push({
        t: "tabella",
        colonne: ["Voce", ...storia.map((s) => s.il.slice(5, 10).split("-").reverse().join("/")), "Oggi"],
        larghezze: [5, ...storia.map(() => 1.3), 1.3],
        righe: dati.fatti.map((f) => [f.titolo.replace(/^[\d.]+ /, ""), ...storia.map((s) => (f.id in s.numeri ? fmt(s.numeri[f.id]) : "—")), fmt(f.numero)]),
      });
    }
    if (dati.esclusi.length) {
      b.push({ t: "titolo", testo: "Escluso perché già noto" });
      b.push({ t: "tabella", colonne: ["Cosa", "Quanti", "Perché"], larghezze: [2.2, 1, 5], righe: dati.esclusi.map((e) => [e.cosa, fmt(e.n), e.perche]) });
    }
    const aPosto = dati.fatti.filter((f) => f.peso === 0);
    if (aPosto.length) b.push({ t: "titolo", testo: "A posto" }, { t: "elenco", voci: aPosto.map((f) => `✓ ${f.titolo}`) });
    if (dati.assenti.length) b.push({ t: "titolo", testo: "Non controllato" }, { t: "elenco", voci: dati.assenti.map((a) => `${a.cosa}: ${a.perche}`) });
    b.push({ t: "titolo", testo: "Inventario" });
    const inv = dati.inventario;
    b.push({ t: "par", testo: `${fmt(inv.host)} indirizzi conosciuti, ${fmt(inv.accesi)} accesi nelle ultime 24 ore, ${fmt(inv.nuovi7)} nuovi in settimana; ${fmt(inv.windows)} Windows, ${fmt(inv.linux)} Linux.` });
    if (inv.apparati.length) b.push({ t: "par", testo: `Apparati: ${inv.apparati.map((a) => `${a.tipo} ${a.n}`).join(", ")}.` });
    b.push({ t: "par", testo: "Il peso di ogni voce è calcolato dai dati (gravità, quante macchine, se è sfruttata, se è nuova), sempre allo stesso modo.", grigio: true });
    return pdfRapporto({ titolo: "Rapporto settimanale · dettaglio tecnico", cliente: opz.cliente, data: giorno, blocchi: b });
  };

  // ── PDF cliente ─────────────────────────────────────────────────────────────────────────────
  const pdfCliente = () => {
    const peggiore = Math.max(0, ...da.map((f) => f.peso));
    const b: Blocco[] = [{ t: "par", testo: `Stato complessivo: ${statoCliente(peggiore)}`, forte: true }];
    b.push({ t: "titolo", testo: "Le cinque aree" });
    b.push({
      t: "tabella",
      colonne: ["Area", "Stato", "Andamento"],
      larghezze: [3, 3, 3],
      righe: AREE_CLIENTE.map((ar) => {
        const fs = dati.fatti.filter((f) => ar.aree.includes(f.area));
        const p = Math.max(0, ...fs.map((f) => f.peso));
        const su = fs.filter((f) => ["nuova", "peggiora"].includes(and.get(f.id) ?? "")).length;
        const giu = fs.filter((f) => ["migliora", "risolta"].includes(and.get(f.id) ?? "")).length;
        return [ar.nome, fs.length ? statoCliente(p) : "non controllata", !prima ? "—" : su > giu ? "in peggioramento" : giu > su ? "in miglioramento" : "stabile"];
      }),
    });
    b.push({ t: "titolo", testo: "Cosa stiamo facendo" });
    b.push({ t: "elenco", voci: ordinate.filter((f) => PER_CLIENTE[f.id]).map((f) => PER_CLIENTE[f.id](f.numero)) });
    const inv = dati.inventario;
    b.push({ t: "titolo", testo: "I vostri sistemi" });
    b.push({ t: "par", testo: `${fmt(inv.host)} dispositivi conosciuti in rete, di cui ${fmt(inv.windows)} Windows e ${fmt(inv.linux)} Linux; ${fmt(inv.nuovi7)} nuovi questa settimana.` });
    if (inv.apparati.length) b.push({ t: "par", testo: `Apparati di rete: ${inv.apparati.map((a) => `${a.tipo} ${a.n}`).join(", ")}.` });
    return pdfRapporto({ titolo: "Rapporto settimanale sulla sicurezza", cliente: opz.cliente, data: giorno, blocchi: b });
  };

  const numeri: Record<string, number> = {};
  for (const f of dati.fatti) numeri[f.id] = f.numero;
  return { oggetto, html: h.join(""), testo, numeri, pdfTecnico, pdfCliente };
}

/** Compone e spedisce; registra l'esito nello storico (anche se fallisce, per vederlo nella pagina). */
export async function inviaRapporto(db: Db, opz: { cliente: string; url: string; a?: string[] }): Promise<Invio> {
  const r = componi(db, opz);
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
  };
  scriviImp(db, CHIAVE_STORICO, JSON.stringify([invio, ...storico(db)].slice(0, MAX_STORICO)));
  return invio;
}
