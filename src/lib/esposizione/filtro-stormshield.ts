/**
 * Chi arriva davvero a una pubblicazione dello Stormshield (01/12/2026, Riccardo: «ci sono molti blocchi geoip e siti
 * precedenti alla pubblicazione dei servizi»). Il NAT dice solo dove va il traffico; se passa lo decide la politica di
 * filtro, letta in ordine come la legge il firewall: la prima regola che corrisponde vince, e in fondo c'è il blocco.
 * Il filtro guarda la destinazione PRIMA della traduzione (l'indirizzo pubblico), quindi si confronta con quella.
 * Modulo puro.
 */

export interface RegolaFiltro {
  azione: "pass" | "block";
  sorgenti: string[];
  geo: string[];
  iprep: string[];
  destinazioni: string[];
  porte: string[];
  /** Regola solo ICMP: non riguarda una pubblicazione tcp/udp. */
  icmp: boolean;
  commento: string | null;
}

export interface Raggiungibilita {
  /** Una regola lascia passare chiunque da internet. */
  mondo: boolean;
  /** Le aperture parziali, nell'ordine: «Italia, Francia», «Centralini_cloud_clienti». */
  ammessi: { chi: string; soloPaesi: boolean; soloOggetti: boolean }[];
  /** Blocchi che il traffico incontra prima di arrivare all'apertura: «rifiuta Asia, Africa…», «reputazione cattiva». */
  filtriPrima: string[];
}

const PAESI: Record<string, string> = {
  eu: "Europa", af: "Africa", as: "Asia", sa: "Sudamerica", na: "Nordamerica", oc: "Oceania",
  it: "Italia", fr: "Francia", de: "Germania", es: "Spagna", us: "Stati Uniti", ru: "Russia", cn: "Cina", kp: "Corea del Nord",
  ua: "Ucraina", ir: "Iran", md: "Moldavia", kz: "Kazakistan", uz: "Uzbekistan", sy: "Siria", ro: "Romania", ee: "Estonia",
  ch: "Svizzera", at: "Austria", gb: "Regno Unito", nl: "Paesi Bassi", be: "Belgio", pt: "Portogallo", pl: "Polonia",
};
const CONTINENTI = new Set(["eu", "af", "as", "sa", "na", "oc"]);

/** «eu:it» → «Italia», «as» → «Asia». */
export function paese(codice: string): string {
  const c = codice.split(":").pop()!.toLowerCase();
  return PAESI[c] ?? c.toUpperCase();
}
/** Solo paesi, nessun continente intero («eu|eu:it» vale l'Europa intera). */
const soloPaesi = (geo: string[]) => geo.length > 0 && geo.every((g) => g.includes(":") || !CONTINENTI.has(g.toLowerCase()));

const INTERNET = new Set(["internet", "any"]);

/** Una riga della sezione [Filter] → regola; null per separatori, regole spente e righe che non si capiscono. */
export function leggiRegola(riga: string): RegolaFiltro | null {
  const [corpo, ...resto] = riga.split("\t#");
  const t = corpo.trim();
  const m = /^(pass|block|reset)\b(.*?)\bfrom\s+(.*?)\s+to\s+(.*)$/.exec(t);
  if (!m) return null;
  const lista = (s: string | undefined) => (s ? s.split("|").filter(Boolean) : []);
  const da = m[3], a = m[4].replace(/\s+rulename\s+"[^"]*"/, "");
  return {
    azione: m[1] === "pass" ? "pass" : "block",
    sorgenti: lista(/^(\S+)/.exec(da)?.[1]),
    geo: lista(/\bgeo\s+(\S+)/.exec(da)?.[1]),
    iprep: lista(/\biprep\s+(\S+)/.exec(da)?.[1]),
    destinazioni: lista(/^(\S+)/.exec(a)?.[1]),
    porte: lista(/\bport\s+(\S+)/.exec(a)?.[1]),
    icmp: /\bipproto\s+icmp\b/.test(m[2]),
    commento: resto.join("\t#").trim() || null,
  };
}

export interface Contesto {
  /** Gruppo → membri (oggetti di rete e servizi). */
  gruppi: Map<string, string[]>;
  /** Nome di servizio → porta («https» → «443/tcp»), per riconoscere lo stesso servizio con due nomi. */
  porta: (nome: string) => string;
}

function espandi(nomi: string[], gruppi: Map<string, string[]>, visti = new Set<string>()): Set<string> {
  const out = new Set<string>();
  for (const n of nomi) {
    out.add(n);
    const g = gruppi.get(n);
    if (g && !visti.has(n)) { visti.add(n); for (const x of espandi(g, gruppi, visti)) out.add(x); }
  }
  return out;
}

/** Percorre il filtro per il traffico da internet verso `destinazione` (indirizzo pubblico) su una delle `porte`. */
export function raggiungibilita(regole: RegolaFiltro[], destinazione: string, porte: string[], ctx: Contesto): Raggiungibilita {
  const out: Raggiungibilita = { mondo: false, ammessi: [], filtriPrima: [] };
  const mie = new Set(porte.flatMap((p) => [...espandi([p], ctx.gruppi)]).map(ctx.porta));
  for (const r of regole) {
    if (r.icmp) continue;
    const dest = espandi(r.destinazioni, ctx.gruppi);
    if (!dest.has(destinazione) && !dest.has("any")) continue;
    if (r.porte.length && porte.length) {
      const sue = [...espandi(r.porte, ctx.gruppi)].map(ctx.porta);
      if (!sue.some((p) => mie.has(p))) continue;
    }
    const daInternet = r.sorgenti.some((s) => INTERNET.has(s));
    const condizionata = r.geo.length > 0 || r.iprep.length > 0;
    if (r.azione === "block") {
      if (daInternet && !condizionata) return out; // il resto da internet è chiuso
      if (out.ammessi.length || out.mondo) continue; // viene dopo un'apertura: non la tocca
      if (r.geo.length) out.filtriPrima.push(`rifiuta ${r.geo.map(paese).join(", ")}`);
      else if (r.iprep.length) out.filtriPrima.push(`blocca la reputazione cattiva (${r.iprep.join(", ")})`);
      else out.filtriPrima.push(`blocca ${r.sorgenti.join(", ")}`);
      continue;
    }
    if (daInternet && !condizionata) { out.mondo = true; return out; }
    if (daInternet && r.geo.length) out.ammessi.push({ chi: r.geo.map(paese).join(", "), soloPaesi: soloPaesi(r.geo), soloOggetti: false });
    else if (daInternet) out.ammessi.push({ chi: `reputazione ${r.iprep.join(", ")}`, soloPaesi: false, soloOggetti: false });
    else out.ammessi.push({ chi: r.sorgenti.join(", "), soloPaesi: false, soloOggetti: true });
  }
  return out;
}

/** La frase per il motivo: chi passa e cosa incontra prima. */
export function descrivi(r: Raggiungibilita): string {
  const chi = r.mondo
    ? r.ammessi.length ? `aperta a tutto il mondo (prima ammette solo ${r.ammessi.map((a) => a.chi).join("; ")})` : "aperta a tutto il mondo"
    : r.ammessi.length ? `ammessa solo da ${r.ammessi.map((a) => a.chi).join("; ")}` : "il filtro non la lascia passare";
  return r.filtriPrima.length ? `${chi}; prima: ${r.filtriPrima.join("; ")}` : chi;
}
