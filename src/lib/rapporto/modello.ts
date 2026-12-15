/**
 * Il modello del rapporto (tavola approvata da Riccardo il 15/12/2026, dopo «i dati sono impresentabili, liste
 * inutili, senza schemi, senza indicazioni, senza considerazione»). Dai fatti (`fatti.ts`) costruisce ciò che si
 * legge: giudizio, quattro indicatori col confronto, stato per area, cosa è cambiato, le tre cose da fare con
 * l'effetto atteso, e per ogni area un grafico, la tabella delle CAUSE (non dei sintomi) e una considerazione.
 *
 * Le considerazioni sono REGOLE scritte qui (niente IA per ora: i dati dei clienti non escono). Ogni frase nasce da
 * un numero; una frase che il dato non dimostra si scrive come ipotesi («probabilmente»), mai come fatto.
 */
import type Database from "better-sqlite3";
import { daInternet, type Area, type Fatti, type Fatto, type OrigineRete } from "./fatti";
import { EVENTI_ACCOUNT, type AccountFallito, type Modo } from "./wazuh";

type Db = Database.Database;

export interface Precedente {
  il: string;
  numeri: Record<string, number>;
  nomi?: Record<string, string[]>;
  aree?: Record<string, number>;
}
export interface Indicatore { nome: string; valore: string; confronto: string }
export interface StatoArea { area: AreaRapporto; nome: string; rischio: number; giudizio: string; segno: "■" | "▲" | "●" | "?"; storia: number[]; andamento: string }
export interface Cambio { tipo: "Nuovo" | "Risolto" | "Peggiorato" | "Migliorato"; fatto: string; significa: string }
export interface Azione { azione: string; dove: string; effetto: string }
export interface Barra { etichetta: string; valore: number; nota: string }
export interface Tabella { titolo: string; colonne: string[]; larghezze: number[]; righe: string[][] }
export interface PaginaArea {
  area: AreaRapporto;
  titolo: string;
  barre: { titolo: string; barre: Barra[]; unita: string } | null;
  colonne: { titolo: string; giorni: { etichetta: string; valore: number; forte: boolean }[] } | null;
  tabelle: Tabella[];
  considerazione: string;
  aPosto: string[];
  /** Per il cliente: cosa abbiamo trovato e cosa facciamo, senza nomi né indirizzi. */
  cliente: { trovato: string; facciamo: string };
}
export interface Modello {
  giudizio: string;
  tono: string;
  indicatori: Indicatore[];
  aree: StatoArea[];
  cambi: Cambio[];
  azioni: Azione[];
  pagine: PaginaArea[];
  numeri: Record<string, number>;
  nomi: Record<string, string[]>;
  rischi: Record<string, number>;
}

export type AreaRapporto = "vulnerabilita" | "accessi" | "ad" | "protezione" | "rete";
export const AREE: { id: AreaRapporto; nome: string; breve: string; da: Area[] }[] = [
  { id: "vulnerabilita", nome: "Vulnerabilità", breve: "sulle vulnerabilità", da: ["vulnerabilita"] },
  { id: "accessi", nome: "Accessi falliti", breve: "sugli accessi falliti", da: ["accessi"] },
  { id: "ad", nome: "Account di Active Directory", breve: "sugli account", da: ["ad"] },
  { id: "protezione", nome: "Protezione dei PC", breve: "sulla protezione dei PC", da: ["agenti"] },
  { id: "rete", nome: "Rete, porte e traffico", breve: "sulla rete", da: ["porte", "traffico"] },
];

const fmt = (n: number) => Math.round(n).toLocaleString("it-IT", { useGrouping: "always" });
const pc = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
export const segnoDi = (p: number): "■" | "▲" | "●" => (p >= 70 ? "■" : p >= 40 ? "▲" : "●");
const giudizioDi = (p: number) => (p >= 70 ? "intervenire" : p >= 40 ? "migliorare" : "sotto controllo");
const elenco = (v: string[]) => (v.length < 2 ? (v[0] ?? "") : `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}`);
const primi = (v: string[], n: number) => (v.length > n + 1 ? `${v.slice(0, n).join(", ")} e altri ${v.length - n}` : elenco(v));
const taglia = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const corto = (n: string) => (/^[\d.]+$/.test(n) ? n : n.split(".")[0]);
const fatto = (d: Fatti, id: string) => d.fatti.find((f) => f.id === id);

function conta(db: Db, sql: string): number | null {
  try { return Number((db.prepare(sql).get() as { n: number }).n); } catch { return null; }
}
function nomeIp(db: Db, ip: string): string {
  try {
    const r = db.prepare(`SELECT COALESCE(NULLIF(custom_name,''), NULLIF(hostname,'')) n FROM hosts WHERE ip = ? ORDER BY last_seen DESC LIMIT 1`).get(ip) as { n: string | null } | undefined;
    return r?.n ? `${corto(r.n)} (${ip})` : ip;
  } catch { return ip; }
}

/** «▲ +2 · erano 19». */
function confronto(ora: number | null, prima: number | undefined): string {
  if (ora === null) return "non controllato";
  if (prima === undefined) return "primo rapporto";
  const d = ora - prima;
  if (d === 0) return "= come la settimana prima";
  return `${d > 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(d))} · erano ${fmt(prima)}`;
}
export function sparkline(v: number[]): string {
  return v.map((x) => "▁▂▃▄▅▆▇█"[Math.min(7, Math.floor(x / 12.5))]).join("");
}

// ── Accessi falliti: dal tipo di accesso di Windows alla causa ───────────────────────────────────────
const MOTIVO: Record<string, string> = {
  "0xc000006a": "password errata", "0xc0000064": "l'utente non esiste", "0xc000006e": "accesso non permesso all'account",
  "0xc0000234": "account bloccato", "0xc0000072": "account disabilitato", "0xc0000071": "password scaduta", "0xc0000193": "account scaduto",
};
export interface Causa { account: string; n: number; come: string; fare: string; /** macchine con la credenziale salvata (tipo 4 o 5) */ salvata: string[]; nSalvata: number }
export function causaDi(a: AccountFallito, nome: (ip: string) => string): Causa {
  const di = (t: string[]) => a.modi.filter((m) => t.includes(m.tipo));
  const macchine = (m: Modo[]) => [...new Set(m.map((x) => corto(x.macchina)))];
  const somma = (m: Modo[]) => m.reduce((s, x) => s + x.n, 0);
  const piani = di(["4"]), servizi = di(["5"]), salvati = [...piani, ...servizi];
  const fuori = [...new Set(a.modi.flatMap((m) => m.ip))].filter(daInternet);
  const guida = a.modi.reduce<Modo | null>((x, m) => (MOTIVO[m.motivo] && (!x || m.n > x.n) ? m : x), null);
  const motivo = guida ? MOTIVO[guida.motivo] : "";
  // Macchine e indirizzi del solo modo che spiega il fallimento, non di tutti.
  const suoi = guida ? a.modi.filter((m) => m.motivo === guida.motivo) : a.modi;
  const da = [...new Set(suoi.flatMap((m) => m.ip))].filter((i) => !/^fe80:/i.test(i)).slice(0, 3).map(nome);
  const base = { account: a.account, n: a.n, salvata: macchine(salvati), nSalvata: somma(salvati) };
  if (fuori.length) return { ...base, come: `da Internet: ${primi(fuori, 3)}${motivo ? `, ${motivo}` : ""}`, fare: "Chiudere sul firewall il servizio raggiunto da fuori" };
  if (salvati.length) {
    const che = piani.length && servizi.length ? "operazioni pianificate e servizi" : piani.length ? "operazioni pianificate" : "servizi";
    return { ...base, come: `${che} su ${elenco(macchine(salvati))}${motivo ? `: ${MOTIVO[salvati[0].motivo] ?? motivo}` : ""}`, fare: `Rimettere la password ${piani.length ? "in Utilità di pianificazione" : "nel servizio"} su ${elenco(macchine(salvati))}` };
  }
  if (a.account.endsWith("$")) return { ...base, come: `account del computer, rifiutato da ${elenco(macchine(a.modi))}`, fare: "Controllare ora e legame del computer col dominio" };
  if (guida?.motivo === "0xc0000064") return { ...base, come: `${motivo} su ${elenco(macchine(suoi))}${da.length ? `, da ${elenco(da)}` : ""}`, fare: da.length ? `Correggere l'utente in chi si collega da ${da[0]}` : `Cercare su ${macchine(suoi)[0]} chi usa questo nome` };
  return { ...base, come: `${motivo || "richiesta rifiutata"} su ${elenco(macchine(suoi))}${da.length ? `, da ${elenco(da)}` : ""}`, fare: da.length ? `Correggere la password salvata su ${da[0]}` : `Controllare chi usa l'account su ${macchine(suoi)[0]}` };
}

const TIPO_ORIGINE: Partial<Record<OrigineRete["tipo"], [string, string]>> = {
  malware: ["Malware o phishing", "Isolare la macchina e controllarla"],
  attacchi: ["Tentativo di attacco", "Vedere quale programma lo genera; se è voluto, falso positivo"],
  scansioni: ["Scansione", "Confermare che sia uno strumento nostro"],
  fama: ["Verso un indirizzo di cattiva fama", "Vedere quale programma apre la connessione"],
};

interface Contesto { db: Db; d: Fatti; cause: Causa[]; prima?: Precedente }

function paginaArea(area: AreaRapporto, c: Contesto): Omit<PaginaArea, "area" | "titolo" | "aPosto"> {
  const { d, db } = c;
  const x = d.dettagli;
  const vuota = { barre: null, colonne: null, tabelle: [] as Tabella[] };
  const num = (id: string) => fatto(d, id)?.numero ?? 0;

  if (area === "vulnerabilita") {
    const m = x.macchine;
    if (!fatto(d, "cve_sfruttate")) return { ...vuota, considerazione: "Non controllata: ESET non è collegato.", cliente: { trovato: "Controllo non attivo.", facciamo: "Proponiamo di attivarlo." } };
    const tot = m.reduce((s, r) => s + r.tot, 0);
    const top = m.slice(0, 5);
    const quota = pc(top.reduce((s, r) => s + r.tot, 0), tot);
    const frasi: string[] = [];
    if (m.length > 5 && quota >= 50) frasi.push(`Il problema è concentrato: 5 macchine su ${m.length} hanno il ${quota}% delle vulnerabilità sfruttate.`);
    else if (m.length) frasi.push(`Le vulnerabilità sfruttate sono sparse su ${m.length} macchine: gli aggiornamenti non arrivano dappertutto.`);
    else frasi.push("Nessuna vulnerabilità sfruttata sulle macchine attive.");
    const terzi = x.programmi.filter((p) => !/^Windows/i.test(p.nome)).slice(0, 3);
    if (terzi.length) frasi.push(`Windows Update da solo non basta: ${elenco(terzi.map((p) => p.nome))} si aggiornano a parte, o si tolgono se non servono.`);
    const w10 = x.programmi.find((p) => /^Windows 10/i.test(p.nome));
    if (w10) frasi.push(`Windows 10 è fuori supporto da ottobre 2025: senza il programma ESU ${w10.macchine.length === 1 ? "il PC indicato non riceve" : `i ${w10.macchine.length} PC indicati non ricevono`} più patch, la strada è Windows 11.`);
    if (num("falle_colpite")) frasi.push(`${num("falle_colpite")} server colpiti da una falla del momento: è la cosa più urgente.`);
    if (num("os_fuori_supporto")) frasi.push(`${num("os_fuori_supporto")} sistemi non ricevono più patch: servono sostituzione o isolamento.`);
    return {
      ...vuota,
      considerazione: frasi.join(" "),
      barre: m.length ? { titolo: "Vulnerabilità sfruttate per macchina, e da quali programmi vengono", unita: "", barre: m.slice(0, 8).map((r) => ({ etichetta: corto(r.nome), valore: r.tot, nota: r.programmi.slice(0, 3).join(", ") })) } : null,
      tabelle: x.programmi.length ? [{
        titolo: "Cosa aggiornare", colonne: ["Programma", "Falle", "PC", "Dove", "Come"], larghezze: [2.6, 0.8, 0.6, 4.2, 2.6],
        righe: x.programmi.slice(0, 8).map((p) => [p.nome, fmt(p.cve), fmt(p.macchine.length), primi(p.macchine.map(corto), 4),
          /^Windows Defender/i.test(p.nome) ? "si aggiorna da solo: controllare che sia attivo" : /^Windows 10/i.test(p.nome) ? "passare a Windows 11" : /^Windows/i.test(p.nome) ? "Windows Update" : /Flash/i.test(p.nome) ? "togliere: non esiste più" : /^Java/i.test(p.nome) ? "togliere se non serve, o aggiornare" : "aggiornare"]),
      }] : [],
      cliente: m.length
        ? { trovato: `${m.length} computer con programmi da aggiornare, per falle già usate dagli attaccanti.`, facciamo: `Aggiorniamo i programmi, partendo dai ${Math.min(5, m.length)} computer più esposti.` }
        : { trovato: "Nessuna falla sfruttata sui computer attivi.", facciamo: "Continuiamo il controllo." },
    };
  }

  if (area === "accessi") {
    const w = x.accessi;
    if (!w) return { ...vuota, considerazione: `Non controllati: ${d.assenti.find((a) => a.cosa.startsWith("Accessi"))?.perche ?? "Wazuh non è collegato"}.`, cliente: { trovato: "Controllo non disponibile questa settimana.", facciamo: "Ripristiniamo la lettura." } };
    const primo = c.cause[0];
    const q = primo ? pc(primo.n, w.falliti) : 0;
    const daFuori = w.indirizzi.filter(daInternet);
    const frasi: string[] = [];
    if (daFuori.length) frasi.push(`Ci sono tentativi da Internet (${primi(daFuori, 3)}): un servizio è raggiungibile da fuori e va chiuso.`);
    else if (w.falliti) frasi.push("Nessun indirizzo di Internet tra le origini registrate.");
    if (primo && q >= 40 && primo.salvata.length) {
      const cambio = (() => { try { return (db.prepare("SELECT password_last_set_at p FROM ad_users WHERE lower(sam_account_name)=lower(?)").get(primo.account) as { p: string | null } | undefined)?.p; } catch { return null; } })();
      frasi.push(`Il ${q}% riguarda ${primo.account}: su ${elenco(primo.salvata)} ci sono ${primo.come.split(" su ")[0]} con una password sbagliata${cambio ? ` (è stata cambiata il ${cambio.slice(8, 10)}/${cambio.slice(5, 7)}/${cambio.slice(0, 4)})` : ""}. Finché restano, coprono i tentativi veri.`);
    } else if (primo && q >= 40) frasi.push(`Il ${q}% riguarda un solo account, ${primo.account}.`);
    const inesist = c.cause.filter((k) => k.come.includes("non esiste"));
    if (inesist.length) frasi.push(`${inesist.length === 1 ? "Un nome usato non esiste" : `${inesist.length} nomi usati non esistono`} dove vengono provati (${primi(inesist.map((k) => k.account), 3)}): di solito è un programma configurato male.`);
    return {
      ...vuota,
      considerazione: frasi.join(" ") || "Nessun accesso fallito.",
      colonne: { titolo: "Accessi falliti al giorno (scuri: questa settimana; l'ultimo giorno è parziale)", giorni: w.giorni.slice(-14).map((g, i, v) => ({ etichetta: `${g.giorno.slice(8, 10)}/${g.giorno.slice(5, 7)}`, valore: g.n, forte: i >= v.length - 7 })) },
      tabelle: c.cause.length ? [{ titolo: "Le cause, dalla più frequente", colonne: ["Account", "Volte", "Come fallisce", "Cosa fare"], larghezze: [1.7, 0.8, 4.4, 4], righe: c.cause.slice(0, 8).map((k) => [k.account, fmt(k.n), k.come, k.fare]) }] : [],
      cliente: w.falliti
        ? { trovato: `${fmt(w.falliti)} accessi falliti, ${daFuori.length ? "alcuni da Internet" : "nessuno da Internet"}${primo && primo.salvata.length && q >= 40 ? `; il ${q}% riguarda un solo account, con una password sbagliata in un automatismo` : ""}.`, facciamo: daFuori.length ? "Chiudiamo l'accesso dall'esterno." : "Correggiamo le password salvate." }
        : { trovato: "Nessun accesso fallito.", facciamo: "Continuiamo il controllo." },
    };
  }

  if (area === "ad") {
    const fermi = fatto(d, "ad_utenti_fermi");
    if (!fermi) return { ...vuota, considerazione: "Non controllata: l'integrazione con Active Directory non è configurata.", cliente: { trovato: "Controllo non attivo.", facciamo: "Proponiamo di attivarlo." } };
    const attivi = conta(db, "SELECT count(*) n FROM ad_users WHERE enabled = 1") ?? 0;
    const pw = num("ad_password_vecchie"), adm = fatto(d, "ad_amministratori"), comp = num("ad_computer_fermi");
    const compTot = conta(db, "SELECT count(*) n FROM ad_computers WHERE enabled = 1") ?? 0;
    // Il peggio è l'incrocio: un amministratore fermo, o con la password vecchia.
    const inc = (adm?.nomi ?? []).map((n) => ({ n, f: fermi.nomi?.includes(n), p: fatto(d, "ad_password_vecchie")?.nomi?.includes(n) }));
    const gravi = inc.filter((i) => i.f || i.p);
    const frasi = [`${fermi.numero} account attivi su ${attivi} (${pc(fermi.numero, attivi)}%) non si usano da due mesi.`];
    if (gravi.length) frasi.push(`Si parte da qui: ${gravi.length} dei ${adm!.numero} amministratori del dominio ${gravi.length === 1 ? "è fermo o ha" : "sono fermi o hanno"} la password vecchia di oltre un anno.`);
    else if (adm && adm.numero > 5) frasi.push(`Gli amministratori del dominio sono ${adm.numero}: di solito ne bastano 2 o 3.`);
    if (comp > 20) frasi.push(`${comp} computer su ${compTot} non si collegano da due mesi: tolti quelli, i nuovi si vedono.`);
    const mod = fatto(d, "modifiche_account");
    const tabelle: Tabella[] = [];
    if (gravi.length) tabelle.push({ titolo: "Amministratori da sistemare", colonne: ["Account", "Problema", "Cosa fare"], larghezze: [2, 4, 4], righe: gravi.slice(0, 12).map((g) => [g.n, [g.f && "non usato da oltre 60 giorni", g.p && "password di oltre un anno"].filter(Boolean).join(", "), g.f ? "Verificare che nessun servizio lo usi, poi disabilitarlo" : "Cambiare la password"]) });
    if (x.accessi && mod && mod.numero) {
      const umane = x.accessi.modifiche.filter((m) => !m.chi.endsWith("$") && m.chi !== "-" && m.chi !== "SYSTEM");
      tabelle.push({ titolo: "Modifiche della settimana, da confermare", colonne: ["Cosa", "Su", "Fatta da"], larghezze: [3, 4, 3], righe: umane.slice(0, 10).map((m) => [`${EVENTI_ACCOUNT[m.evento]}${m.n > 1 ? ` (${m.n} volte)` : ""}`, m.su === "-" ? "nome non registrato" : m.su, m.chi]) });
    }
    return {
      ...vuota, tabelle, considerazione: frasi.join(" "),
      barre: { titolo: `Account attivi: ${attivi} in tutto`, unita: "", barre: [
        { etichetta: "Password oltre un anno", valore: pw, nota: `${pc(pw, attivi)}% degli account` },
        { etichetta: "Non usati da 60 giorni", valore: fermi.numero, nota: `${pc(fermi.numero, attivi)}% degli account` },
        { etichetta: "Amministratori", valore: adm?.numero ?? 0, nota: gravi.length ? `${gravi.length} da sistemare` : "nessuno fermo o con password vecchia" },
      ] },
      cliente: { trovato: `${fermi.numero} account non usati da due mesi e ${pw} con la password ferma da un anno, su ${attivi}.`, facciamo: "Vi mandiamo l'elenco: disattiviamo quelli che confermate." },
    };
  }

  if (area === "protezione") {
    const e = x.eset, wz = num("wazuh_scollegati"), patch = fatto(d, "eset_patch_fallite");
    if (!e && !fatto(d, "wazuh_scollegati")) return { ...vuota, considerazione: "Non controllata: né ESET né Wazuh sono collegati.", cliente: { trovato: "Controllo non attivo.", facciamo: "Proponiamo di attivarlo." } };
    const frasi: string[] = [];
    if (e) {
      frasi.push(e.mute.length ? `${e.mute.length} PC hanno l'antivirus fermo: ${primi(e.mute.map(corto), 6)}.` : "Tutti i PC attivi aggiornano l'antivirus.");
      if (e.dismesse.length) frasi.push(`Altre ${e.dismesse.length} macchine in console sono mute da oltre due mesi: probabilmente dismesse, si tolgono e liberano le licenze.`);
    }
    const gravi = x.incidenti.filter((i) => i.grave).length;
    if (x.incidenti.length) frasi.push(`${x.incidenti.length} incidenti della settimana sono ancora aperti${gravi ? `, ${gravi === 1 ? "uno è grave" : `${gravi} sono gravi`}: si parte da lì` : ""}.`);
    const tabelle: Tabella[] = [];
    if (x.incidenti.length) tabelle.push({ titolo: "Incidenti ESET aperti (testo della console)", colonne: ["Gravità", "Giorno", "Cosa segnala"], larghezze: [1.1, 1, 8], righe: x.incidenti.slice(0, 8).map((i) => [i.grave ? "Grave" : "Media", `${i.il.slice(8, 10)}/${i.il.slice(5, 7)}`, taglia(i.nome, 150)]) });
    if (patch && patch.numero) tabelle.push({ titolo: "Aggiornamenti che falliscono: farli a mano", colonne: ["Macchina", "Falliti in 30 giorni"], larghezze: [4, 3], righe: patch.righe.map((r) => { const [a, b] = r.split(" · "); return [corto(a), b.replace(" falliti", "")]; }) });
    return {
      ...vuota, tabelle, considerazione: frasi.join(" "),
      barre: { titolo: "Copertura delle macchine", unita: "", barre: [
        ...(e ? [{ etichetta: "Antivirus attivo", valore: e.attive, nota: "sentite negli ultimi 7 giorni" }, { etichetta: "Antivirus fermo", valore: e.mute.length, nota: "da 7 a 60 giorni: da verificare" }, { etichetta: "Da togliere", valore: e.dismesse.length, nota: "mute da oltre 60 giorni" }] : []),
        ...(fatto(d, "wazuh_scollegati") ? [{ etichetta: "Wazuh scollegato", valore: wz, nota: "non se ne vedono gli eventi" }] : []),
      ] },
      cliente: { trovato: e ? `Antivirus attivo su ${e.attive} macchine, fermo su ${e.mute.length}${x.incidenti.length ? `; ${x.incidenti.length} segnalazioni da chiudere` : ""}.` : `${wz} macchine non mandano i dati di sicurezza.`, facciamo: "Verifichiamo le macchine ferme e chiudiamo le segnalazioni." },
    };
  }

  const tr = fatto(d, "traffico_avvisi"), chiaro = fatto(d, "porte_in_chiaro"), nuovi = fatto(d, "servizi_nuovi");
  const interne = x.origini.filter((o) => o.interno), esterne = x.origini.filter((o) => !o.interno);
  const frasi: string[] = [];
  if (!tr) frasi.push("Traffico non controllato: nessuna sonda installata.");
  else if (!x.origini.length) frasi.push("Il traffico non mostra attacchi.");
  else {
    if (interne.length) frasi.push(`${new Set(interne.map((o) => o.ip)).size} macchine interne fanno traffico sospetto, dalla più seria alla meno.`);
    const mal = [...new Set(interne.filter((o) => o.tipo === "malware" && !o.dubbio).map((o) => (o.nome ? corto(o.nome) : o.ip)))];
    if (mal.length) frasi.unshift(`${elenco(mal)}: la sonda ha visto traffico tipico di un malware che chiama casa. Può essere un falso allarme, ma va controllat${mal.length > 1 ? "e" : "a"} subito.`);
    if (esterne.length) frasi.push(`${new Set(esterne.map((o) => o.ip)).size} indirizzi di Internet hanno provato attacchi o scansioni: la sonda vede il tentativo, non se è riuscito.`);
  }
  if (chiaro?.numero) frasi.push(`${chiaro.numero} servizi Telnet o FTP mandano le password in chiaro.`);
  if (!tr && !chiaro) frasi.push("Porte non controllate.");
  const tabelle: Tabella[] = [];
  if (interne.length) tabelle.push({ titolo: `Macchine interne da controllare${interne.length > 10 ? ` (le prime 10 voci su ${interne.length}, il resto in allegato)` : ""}`, colonne: ["Macchina", "Cosa si è visto", "Volte", "Cosa fare"], larghezze: [2.6, 4.2, 0.8, 3.2], righe: [...interne.filter((o) => !o.dubbio).slice(0, 9), ...interne.filter((o) => o.dubbio).slice(0, 2)].map((o) => [o.nome ? `${corto(o.nome)} (${o.ip})` : o.ip, `${TIPO_ORIGINE[o.tipo]?.[0] ?? "Altro"}: ${taglia(o.firma.replace(/^(ET|GPL) /, ""), 70)}`, fmt(o.volte), o.dubbio ? `Probabile falso allarme (${o.dubbio}): confermare e segnarlo` : TIPO_ORIGINE[o.tipo]?.[1] ?? "Guardare il dettaglio in Avvisi di rete"]) });
  if (chiaro?.numero) tabelle.push({ titolo: "Password in chiaro sulla rete", colonne: ["Apparato", "Servizio", "Cosa fare"], larghezze: [3, 2, 4], righe: chiaro.righe.map((r) => { const [a, b] = r.split(" · "); return [corto(a), b, /Telnet/.test(b) ? "Spegnere Telnet, usare SSH" : "Spegnere FTP, usare SFTP"]; }) });
  if (nuovi?.numero) tabelle.push({ titolo: "Servizi comparsi in settimana, da confermare", colonne: ["Macchina", "Porte"], larghezze: [3, 7], righe: nuovi.righe.slice(0, 10).map((r) => { const [a, b] = r.split(" · "); return [corto(a), taglia(b.replace(/^porte /, ""), 110)]; }) });
  const perPorta = fatto(d, "porte_gestione")?.righe.map((r) => r.split(" · ")) ?? [];
  return {
    ...vuota, tabelle, considerazione: frasi.join(" "),
    barre: perPorta.length ? { titolo: "Porte di gestione aperte nella rete interna, per tipo", unita: "", barre: perPorta.slice(0, 8).map(([a, n]) => ({ etichetta: a, valore: Number(n.replace(/\./g, "")), nota: a === "Telnet" || a === "FTP" ? "password in chiaro" : "" })) } : null,
    cliente: { trovato: `${tr ? (interne.length ? `${new Set(interne.map((o) => o.ip)).size} apparati interni con traffico da chiarire` : "Nessun traffico sospetto dall'interno") : "Traffico non controllato"}${chiaro?.numero ? `; ${chiaro.numero} servizi con password in chiaro` : ""}.`, facciamo: "Controlliamo gli apparati e sostituiamo i servizi non sicuri." },
  };
}

// ── Cosa è cambiato ──────────────────────────────────────────────────────────────────────────────────
/** Voci fatte di nomi (macchine, account): si confrontano i nomi. «%» nella frase è il numero. */
const CAMBI: Record<string, [string, string]> = {
  falle_colpite: ["Server colpiti da una falla del momento", "esposti a un attacco in corso in rete"],
  cve_sfruttate: ["Macchine con vulnerabilità sfruttate", "mancano aggiornamenti"],
  os_fuori_supporto: ["Sistemi fuori supporto", "non ricevono più patch"],
  eset_mute: ["PC con l'antivirus fermo", "non sono protetti dalle minacce nuove"],
  wazuh_scollegati: ["Agenti Wazuh scollegati", "non se ne vedono gli eventi"],
  ad_amministratori: ["Amministratori del dominio", "hanno le chiavi di tutto"],
  ad_utenti_fermi: ["Account non usati", "accessi aperti che nessuno guarda"],
  ad_password_vecchie: ["Password di oltre un anno", "più facili da riusare se rubate"],
  porte_in_chiaro: ["Servizi con password in chiaro", "chi ascolta la rete le legge"],
  traffico_avvisi: ["Macchine con traffico sospetto", "da chiarire una per una"],
};

function cambiamenti(c: Contesto): Cambio[] {
  const out: (Cambio & { p: number })[] = [];
  for (const f of c.prima ? c.d.fatti : []) {
    const def = CAMBI[f.id];
    const prec = c.prima!.nomi?.[f.id];
    if (!def || !prec || !f.nomi) continue;
    const ora = new Set(f.nomi), allora = new Set(prec);
    const entrati = [...ora].filter((n) => !allora.has(n)), usciti = [...allora].filter((n) => !ora.has(n));
    if (entrati.length) out.push({ tipo: allora.size ? "Peggiorato" : "Nuovo", fatto: `${def[0]}, ${entrati.length} in più: ${primi(entrati.map(corto), 4)}`, significa: def[1], p: f.peso });
    if (usciti.length) out.push({ tipo: ora.size ? "Migliorato" : "Risolto", fatto: `${def[0]}, ${usciti.length} in meno: ${primi(usciti.map(corto), 4)}`, significa: ora.size ? `ne restano ${ora.size}` : "non ne restano", p: f.peso });
  }
  // Ciò che ha già una data non aspetta un rapporto precedente.
  const w = c.d.dettagli.accessi;
  if (w && w.fallitiPrima) {
    const q = Math.round((100 * (w.falliti - w.fallitiPrima)) / w.fallitiPrima);
    if (Math.abs(q) >= 20) out.push({ tipo: q > 0 ? "Peggiorato" : "Migliorato", fatto: `Accessi falliti ${q > 0 ? "saliti" : "scesi"} del ${Math.abs(q)}%: ${fmt(w.falliti)}, erano ${fmt(w.fallitiPrima)}`, significa: q > 0 ? "guardare i giorni di picco nel grafico" : "la causa principale però resta", p: 65 });
  }
  if (w) {
    const creati = [...new Set(w.modifiche.filter((m) => m.evento === "4720" && !m.chi.endsWith("$")).map((m) => `${m.su} (da ${m.chi})`))];
    if (creati.length) out.push({ tipo: "Nuovo", fatto: `${creati.length === 1 ? "Account creato" : `${creati.length} account creati`}: ${primi(creati, 4)}`, significa: "da confermare se non li conosci", p: 60 });
  }
  const inc = c.d.dettagli.incidenti.filter((i) => i.grave);
  if (inc.length) out.push({ tipo: "Nuovo", fatto: `Incidente ESET grave: ${taglia(inc[0].nome, 70)}${inc.length > 1 ? ` e altri ${inc.length - 1}` : ""}`, significa: "da aprire e chiudere con una decisione", p: 90 });
  const host = c.d.inventario.nuovi7;
  if (host) out.push({ tipo: "Nuovo", fatto: `${host} indirizzi mai visti prima sulla rete`, significa: "riconoscerli in Inventario", p: 30 });
  const ord = { Nuovo: 0, Peggiorato: 0, Risolto: 1, Migliorato: 1 };
  // Al più 5 in peggio e 3 in meglio: la tabella si legge in un colpo d'occhio.
  const ordinati = out.sort((a, b) => ord[a.tipo] - ord[b.tipo] || b.p - a.p);
  return [...ordinati.filter((x) => ord[x.tipo] === 0).slice(0, 5), ...ordinati.filter((x) => ord[x.tipo] === 1).slice(0, 3)].map(({ tipo, fatto: t, significa }) => ({ tipo, fatto: t, significa }));
}

// ── Le tre azioni: una per area, concreta ────────────────────────────────────────────────────────────
function azioneDi(f: Fatto, c: Contesto): Azione {
  const x = c.d.dettagli;
  if (f.id === "cve_sfruttate") {
    const t = x.macchine.slice(0, 3), tot = x.macchine.reduce((s, m) => s + m.tot, 0);
    return { azione: "Aggiornare o togliere i programmi con falle sfruttate, dai PC messi peggio", dove: t.map((m) => `${corto(m.nome)} (${m.programmi.slice(0, 2).join(", ")})`).join("; "), effetto: `−${pc(t.reduce((s, m) => s + m.tot, 0), tot)}% delle falle sfruttate` };
  }
  if (f.id === "accessi_falliti" && c.cause[0]) {
    const k = c.cause[0];
    return { azione: `${k.fare.split(" su ")[0]}${k.salvata.length ? ` di ${k.account}` : ""}`, dove: k.salvata.length ? elenco(k.salvata) : k.come, effetto: `fino a −${pc(k.n, f.numero)}% di accessi falliti` };
  }
  if (f.id === "eset_incidenti") {
    const i = x.incidenti[0];
    return { azione: `Aprire ${i?.grave ? "l'incidente grave" : "gli incidenti"} nella console ESET e decidere: falso allarme o intervento`, dove: i ? taglia(i.nome, 60) : "console ESET", effetto: `poi gli altri ${Math.max(0, x.incidenti.length - 1)} aperti` };
  }
  if (f.id === "eset_mute") return { azione: "Far ripartire l'antivirus", dove: primi(x.eset?.mute.map(corto) ?? [], 5), effetto: "tutti i PC attivi protetti" };
  if (f.id === "traffico_avvisi") {
    const mal = [...new Set(x.origini.filter((z) => z.interno && z.tipo === "malware" && !z.dubbio).map((z) => (z.nome ? corto(z.nome) : z.ip)))];
    if (mal.length) return { azione: `Isolare e controllare ${primi(mal, 3)}: traffico tipico di un malware`, dove: primi([...new Set(x.origini.filter((z) => z.interno && z.tipo === "malware" && !z.dubbio).map((z) => z.ip))], 3), effetto: "malware escluso, o fermato" };
    const o = [...new Set(x.origini.filter((z) => z.interno).map((z) => (z.nome ? corto(z.nome) : z.ip)))];
    return { azione: "Controllare le macchine interne con traffico sospetto", dove: primi(o, 3) || "pagina Avvisi di rete", effetto: "ogni avviso spiegato o chiuso" };
  }
  return { azione: f.azione.replace(/\.$/, ""), dove: primi((f.nomi ?? f.righe.map((r) => r.split(" · ")[0])).map(corto), 4), effetto: "voce chiusa" };
}

export function costruisci(db: Db, d: Fatti, precedenti: Precedente[]): Modello {
  const prima = precedenti[0];
  const w = d.dettagli.accessi;
  const cause = (w?.account ?? []).filter((a) => a.account !== "-").map((a) => causaDi(a, (ip) => nomeIp(db, ip)));
  const c: Contesto = { db, d, cause, prima };
  const numeri = Object.fromEntries(d.fatti.map((f) => [f.id, f.numero]));
  const nomi = Object.fromEntries(d.fatti.filter((f) => f.nomi).map((f) => [f.id, f.nomi!]));

  const rischi: Record<string, number> = {};
  const aree: StatoArea[] = AREE.map((a) => {
    const fs = d.fatti.filter((f) => a.da.includes(f.area));
    const rischio = Math.max(0, ...fs.map((f) => f.peso));
    if (fs.length) rischi[a.id] = rischio;
    const storia = [...precedenti.slice(0, 3).reverse().map((p) => p.aree?.[a.id]).filter((v): v is number => v !== undefined), ...(fs.length ? [rischio] : [])];
    const dp = prima?.aree?.[a.id];
    return { area: a.id, nome: a.nome, rischio, storia, segno: fs.length ? segnoDi(rischio) : "?", giudizio: fs.length ? giudizioDi(rischio) : "non controllata",
      andamento: !fs.length ? "" : dp === undefined ? "primo rapporto" : rischio > dp + 4 ? "peggiora" : rischio < dp - 4 ? "migliora" : "uguale" };
  });

  const val = (id: string) => fatto(d, id)?.numero ?? null;
  const ind = (nome: string, id: string): Indicatore => ({ nome, valore: val(id) === null ? "—" : fmt(val(id)!), confronto: confronto(val(id), prima?.numeri[id]) });
  const indicatori: Indicatore[] = [
    ind("Macchine con falle sfruttate", "cve_sfruttate"),
    { nome: "Accessi falliti in 7 giorni", valore: w ? fmt(w.falliti) : "—", confronto: confronto(w ? w.falliti : null, w?.fallitiPrima) },
    ind("PC con l'antivirus fermo", "eset_mute"),
    ind("Macchine con traffico sospetto", "traffico_avvisi"),
  ];

  const ordinati = d.fatti.filter((f) => f.peso > 0).sort((a, b) => b.peso - a.peso);
  const scelti: Fatto[] = [];
  for (const f of ordinati) {
    if (scelti.length === 3) break;
    const area = AREE.find((a) => a.da.includes(f.area))?.id;
    if (!area || scelti.some((s) => AREE.find((a) => a.da.includes(s.area))?.id === area)) continue;
    scelti.push(f);
  }
  const azioni = scelti.map((f) => azioneDi(f, c));

  const rosse = aree.filter((a) => a.segno === "■");
  const su = aree.filter((a) => a.andamento === "peggiora").length, giu = aree.filter((a) => a.andamento === "migliora").length;
  const tono = !prima ? "" : su > giu ? "In peggioramento rispetto alla settimana prima." : giu > su ? "In miglioramento rispetto alla settimana prima." : "Stabile rispetto alla settimana prima.";
  const breve = (a: StatoArea) => AREE.find((z) => z.id === a.area)!.breve;
  const giudizio = [
    tono,
    rosse.length ? `${rosse.length === 1 ? "Serve un intervento" : "Servono interventi"} ${elenco(rosse.map(breve))}.` : "Nessuna area chiede un intervento immediato.",
    azioni[0] ? `Prima cosa: ${azioni[0].azione.charAt(0).toLowerCase()}${azioni[0].azione.slice(1)} (${azioni[0].effetto}).` : "",
    w ? (w.indirizzi.some(daInternet) ? "Ci sono tentativi di accesso da Internet." : "Nessun tentativo di accesso risulta da Internet.") : "",
  ].filter(Boolean).join(" ");

  const pagine: PaginaArea[] = AREE.map((a) => ({
    area: a.id, titolo: a.nome, ...paginaArea(a.id, c),
    aPosto: d.fatti.filter((f) => a.da.includes(f.area) && f.numero === 0).map((f) => f.titolo.replace(/^0 /, "")),
  }));
  return { giudizio, tono, indicatori, aree, cambi: cambiamenti(c), azioni, pagine, numeri, nomi, rischi };
}
