/**
 * «Agenti» (Riccardo, 16/12/2026, tavola approvata): per ogni client e server, di qualunque sistema, chi lo usa, quali
 * agenti di base ha e quando è stato visto. Serve a trovare chi non ha le parti basilari.
 *
 * Qui solo i calcoli, senza database: le letture stanno in `lettura.ts`. Un agente nuovo è una voce di `AGENTI` più la
 * sua lettura in `FONTI` (`lettura.ts`): colonna, riquadro, filtro e CSV vengono da soli.
 */
import { nomeCorto } from "@/lib/integrations/eset-abbina";
import { nomeGenerico } from "@/lib/hosts/nomi-generici";
import { sistemaDi, type Famiglia } from "./sistema";

export type { Famiglia };
export type IdAgente = "wazuh" | "eset" | "glpi" | "choco" | "ad" | "mesh" | "sysmon";

export interface Agente {
  id: IdAgente;
  nome: string;
  /** Su quali sistemi la mancanza si segnala. Altrove l'agente si mostra se c'è, ma non si pretende. */
  atteso: readonly Famiglia[];
  /** Su quali sistemi può esistere. */
  possibile: readonly Famiglia[];
  /** Giorni di silenzio oltre i quali è «fermo», se non sono quelli di tutti. */
  fermoDopo?: number;
  /**
   * Non è un agente ma un'appartenenza (Active Directory): chi non c'è si vede e si filtra, ma non conta fra le parti
   * mancanti, non dice quando il computer è stato visto e non va negli agenti senza computer.
   */
  soloPresenza?: boolean;
  /** Arricchisce ma non è una parte di base (Sysmon): chi non ce l'ha si vede e si filtra, ma non conta fra le mancanze. */
  facoltativo?: boolean;
}

const TUTTE: readonly Famiglia[] = ["windows", "linux", "macos"];
export const AGENTI: readonly Agente[] = [
  { id: "wazuh", nome: "Wazuh", atteso: TUTTE, possibile: TUTTE },
  { id: "sysmon", nome: "Sysmon", atteso: ["windows"], possibile: ["windows"], facoltativo: true },
  { id: "eset", nome: "ESET", atteso: ["windows"], possibile: TUTTE },
  { id: "glpi", nome: "GLPI", atteso: TUTTE, possibile: TUTTE },
  { id: "choco", nome: "Chocolatey", atteso: ["windows"], possibile: ["windows"] },
  // AD aggiorna la data dell'ultimo accesso con un ritardo fino a 14 giorni: 7 darebbero falsi fermi.
  { id: "ad", nome: "Active Directory", atteso: ["windows"], possibile: TUTTE, fermoDopo: 45, soloPresenza: true },
  { id: "mesh", nome: "MeshCentral", atteso: [], possibile: TUTTE },
];

/** Oltre questi giorni senza contatto un agente installato è «fermo». */
export const GIORNI_FERMO = 7;
/** Di serie si vedono i computer sentiti negli ultimi 30 giorni. */
export const GIORNI_VISTI = 30;
const GIORNO = 86_400_000;
const SOLO_PRESENZA: ReadonlySet<IdAgente> = new Set(AGENTI.filter((a) => a.soloPresenza).map((a) => a.id));

/** Ciò che una fonte dice di un agente su una macchina. */
export interface Segnale {
  agente: IdAgente;
  hostId: number | null;
  nome: string | null;
  mac: readonly string[];
  sistema: string | null;
  visto: string | null;
  /** Solo dove la fonte lo sa dire (Chocolatey): presente, assente, o non si è potuto guardare. Senza: presente. */
  esito?: "presente" | "assente" | "non_letto";
  motivo?: string;
  /** L'account c'è ma è disattivato (Active Directory). */
  disattivato?: boolean;
}

export interface HostComputer {
  id: number;
  /** La riga principale dello stesso apparato (più indirizzi, un computer). */
  capo: number;
  ip: string;
  mac: string | null;
  nomi: readonly (string | null)[];
  classificazione: string | null;
  /** Ciò che ha scritto la scansione, e ciò che IPAM ha concluso incrociando le fonti (0-100). */
  sistema: string | null;
  attribuito?: string | null;
  certezza?: number | null;
  visto: string | null;
  seriale?: string | null;
}

export type StatoAgente =
  | { stato: "attivo"; visto: string | null }
  /** `giorni` null: registrato ma mai sentito. */
  | { stato: "fermo"; giorni: number | null; visto: string | null; disattivato?: boolean }
  | { stato: "manca" }
  | { stato: "ignoto"; motivo: string }
  | { stato: "non_atteso"; motivo: string };

export interface Computer {
  hostId: number;
  hostIds: number[];
  nome: string;
  ip: string;
  /** Gli altri indirizzi su cui IPAM ha visto lo stesso computer. */
  altriIp: string[];
  /** Quando il nome è solo «mac» o manca: il seriale, o il MAC, per capire quale sia. */
  segno: string | null;
  sistema: string | null;
  famiglia: Famiglia | null;
  /** Nessuno ha letto il sistema: viene dal nome o dalla rete. */
  sistemaDedotto: boolean;
  sistemaFonte: string | null;
  tipo: "client" | "server" | "vm";
  agenti: Partial<Record<IdAgente, StatoAgente>>;
  /** La data più recente fra la rete e gli agenti, e chi l'ha data. */
  visto: string | null;
  vistoDa: string | null;
  mancanti: number;
}

export interface Copertura {
  computer: Computer[];
  /** Agenti che nessun computer di IPAM reclama. */
  orfani: Segnale[];
  /** Agenti di cui questa installazione riceve dati: solo questi hanno una colonna. */
  letti: IdAgente[];
}

const CLASSI = new Set(["server", "vm", "workstation", "notebook", "windows", "hypervisor"]);
/** Nomi che non identificano un computer: due «localhost» non sono la stessa macchina. */
export const NOME_GENERICO = /^(localhost|debian|ubuntu|raspberrypi|android.*|iphone|ipad|workgroup|unknown|mac|macbook|macbook-pro|macbook-air|windows|desktop|server|\d+(-\d+){3})$/;

/** Data in millisecondi; il formato del DB («2026-12-16 12:00:00») è UTC. */
export function ms(v: string | null): number | null {
  if (!v) return null;
  const t = Date.parse(v.includes("T") ? v : `${v.replace(" ", "T")}Z`);
  return Number.isNaN(t) ? null : t;
}

const macNorm = (m: string | null): string | null => {
  const v = (m ?? "").toLowerCase().replace(/[^0-9a-f]/g, "");
  return v.length === 12 && !/^0+$/.test(v) ? v : null;
};
const nomeUtile = (n: string | null): string | null => {
  const c = nomeCorto(n);
  return c && !NOME_GENERICO.test(c) ? c : null;
};

function tipoDi(classe: string | null, sistema: string | null, famiglia: Famiglia | null): Computer["tipo"] {
  const s = (sistema ?? "").toLowerCase();
  if (/windows (7|8|10|11)\b/.test(s)) return "client";
  if (/server/.test(s) || classe === "server" || classe === "hypervisor") return "server";
  if (classe === "workstation" || classe === "notebook" || famiglia === "macos") return "client";
  if (famiglia === "linux") return "server";
  return classe === "vm" ? "vm" : "client";
}

function statoDi(a: Agente, famiglia: Famiglia | null, s: Segnale | undefined, adesso: number): StatoAgente {
  if (s && (s.esito ?? "presente") === "presente") {
    // Chocolatey non «si sente»: vale l'ultima verifica riuscita.
    if (a.id === "choco") return { stato: "attivo", visto: s.visto };
    const t = ms(s.visto);
    if (s.disattivato) return { stato: "fermo", giorni: t === null ? null : Math.floor((adesso - t) / GIORNO), visto: s.visto, disattivato: true };
    if (t === null) return { stato: "fermo", giorni: null, visto: null };
    const giorni = Math.floor((adesso - t) / GIORNO);
    return giorni > (a.fermoDopo ?? GIORNI_FERMO) ? { stato: "fermo", giorni, visto: s.visto } : { stato: "attivo", visto: s.visto };
  }
  if (famiglia && !a.possibile.includes(famiglia)) return { stato: "non_atteso", motivo: "solo Windows" };
  if (famiglia && !a.atteso.includes(famiglia)) return { stato: "non_atteso", motivo: "non richiesto" };
  if (a.atteso.length === 0) return { stato: "non_atteso", motivo: "non richiesto" };
  if (s?.esito === "assente") return { stato: "manca" };
  if (a.id === "choco") return { stato: "ignoto", motivo: s?.motivo ?? "mai provato" };
  // Senza sistema non si sa se l'agente è previsto: lo si dice solo per quelli previsti ovunque.
  if (!famiglia && a.atteso.length < TUTTE.length) return { stato: "ignoto", motivo: "sistema non letto" };
  return { stato: "manca" };
}

/** Il primo nome che distingue una macchina da un'altra («Mac» e «iPhone» no). */
const nomeVero = (nomi: ReadonlyArray<string | null>): string | null => nomi.map(nomeUtile).find((n) => n !== null && !nomeGenerico(n)) ?? null;

interface Gruppo { host: HostComputer[]; segnali: Segnale[] }

export function componi(host: readonly HostComputer[], segnali: readonly Segnale[], adesso: number, sempre: readonly IdAgente[] = []): Copertura {
  // 1. Un computer per apparato: stessa riga principale, oppure stesso nome (un portatile fra cavo e wifi).
  const perCapo = new Map<number, Gruppo>();
  const perNome = new Map<string, Gruppo>();
  const perMac = new Map<string, Gruppo>();
  const perId = new Map<number, Gruppo>();
  const gruppi = new Set<Gruppo>();
  for (const h of [...host].sort((x, y) => (ms(y.visto) ?? 0) - (ms(x.visto) ?? 0))) {
    const nomi = h.nomi.map(nomeUtile).filter((n): n is string => n !== null);
    const g = perCapo.get(h.capo) ?? nomi.map((n) => perNome.get(n)).find((x) => x) ?? { host: [], segnali: [] };
    g.host.push(h);
    gruppi.add(g);
    perCapo.set(h.capo, g);
    perId.set(h.id, g);
    for (const n of nomi) if (!perNome.has(n)) perNome.set(n, g);
    const m = macNorm(h.mac);
    if (m && !perMac.has(m)) perMac.set(m, g);
  }
  // 2. Ogni segnale al suo computer: aggancio già fatto, poi MAC, poi nome.
  const orfani: Segnale[] = [];
  for (const s of segnali) {
    const g = (s.hostId !== null ? perId.get(s.hostId) : undefined)
      ?? s.mac.map(macNorm).map((m) => (m ? perMac.get(m) : undefined)).find((x) => x)
      ?? perNome.get(nomeUtile(s.nome) ?? "");
    if (g) g.segnali.push(s);
    else if ((s.esito ?? "presente") === "presente" && !SOLO_PRESENZA.has(s.agente) && s.agente !== "sysmon") orfani.push(s);
  }
  const letti = AGENTI.filter((a) => sempre.includes(a.id) || segnali.some((s) => s.agente === a.id)).map((a) => a.id);

  // 3. Le righe.
  const computer: Computer[] = [];
  for (const g of gruppi) {
    const presenti = g.segnali.filter((s) => (s.esito ?? "presente") === "presente");
    const classe = g.host.map((h) => h.classificazione).find((c) => c && CLASSI.has(c)) ?? null;
    if (!classe && presenti.every((s) => SOLO_PRESENZA.has(s.agente))) continue;
    const recenti = [...presenti].sort((x, y) => (ms(y.visto) ?? 0) - (ms(x.visto) ?? 0));
    const os = sistemaDi(
      recenti.filter((s) => s.agente !== "choco" && !SOLO_PRESENZA.has(s.agente)).map((s) => ({ testo: s.sistema, recente: adesso - (ms(s.visto) ?? 0) <= GIORNI_VISTI * GIORNO })),
      g.host.map((h) => ({ info: h.sistema, attribuito: h.attribuito ?? null, certezza: h.certezza ?? null, nomi: h.nomi })),
    );
    const { nome: sistema, famiglia } = os;
    const agenti: Computer["agenti"] = {};
    let mancanti = 0;
    for (const a of AGENTI) {
      if (!letti.includes(a.id)) continue;
      const suoi = g.segnali.filter((s) => s.agente === a.id);
      const scelto = recenti.find((s) => s.agente === a.id) ?? suoi.find((s) => s.esito === "assente") ?? suoi[0];
      const st = statoDi(a, famiglia, scelto, adesso);
      agenti[a.id] = st;
      if (!a.soloPresenza && !a.facoltativo && (st.stato === "manca" || (st.stato === "fermo" && a.atteso.length > 0))) mancanti++;
    }
    const primo = g.host[0];
    const date: Array<[string | null, string]> = [[primo.visto, "rete"], ...recenti.filter((s) => s.agente !== "choco" && !SOLO_PRESENZA.has(s.agente)).map((s): [string | null, string] => [s.visto, AGENTI.find((a) => a.id === s.agente)!.nome])];
    const ultimo = date.filter(([d]) => ms(d) !== null).sort((x, y) => ms(y[0])! - ms(x[0])!)[0] ?? [null, null];
    // Un Mac in rete si chiama «Mac»: il nome vero lo sanno le altre righe dello stesso computer, o l'agente.
    const vero = nomeVero(g.host.flatMap((h) => h.nomi)) ?? nomeVero(recenti.map((s) => s.nome));
    const seriale = g.host.map((h) => h.seriale).find((x) => x);
    const segno = vero ? null : seriale ? `seriale ${seriale}` : primo.mac ? `MAC ${primo.mac}` : null;
    const nome = vero ?? primo.nomi.map(nomeCorto).find((n) => n) ?? recenti.map((s) => nomeCorto(s.nome)).find((n) => n) ?? primo.ip;
    computer.push({
      hostId: primo.id, hostIds: g.host.map((h) => h.id), nome, ip: primo.ip, altriIp: g.host.slice(1).map((h) => h.ip).filter((x) => x !== primo.ip), segno, sistema, famiglia, sistemaDedotto: os.dedotto, sistemaFonte: os.fonte,
      tipo: tipoDi(classe, sistema, famiglia), agenti, visto: ultimo[0], vistoDa: ultimo[1], mancanti,
    });
  }
  computer.sort((x, y) => y.mancanti - x.mancanti || x.nome.localeCompare(y.nome, "it"));
  orfani.sort((x, y) => (ms(y.visto) ?? 0) - (ms(x.visto) ?? 0));
  return { computer, orfani, letti };
}

export interface Filtri { tipo: string; os: string; manca: string; q: string; tutti: boolean; ord?: string; giu?: boolean }

/** I computer sentiti nel periodo: la base dei riquadri e della tabella. */
export function nelPeriodo(c: readonly Computer[], tutti: boolean, adesso: number): Computer[] {
  return tutti ? [...c] : c.filter((x) => { const t = ms(x.visto); return t !== null && adesso - t <= GIORNI_VISTI * GIORNO; });
}

/** «manca» comprende il fermo: in tutti e due i casi l'agente non sta lavorando. */
const daSistemare = (s: StatoAgente | undefined): boolean => s?.stato === "manca" || s?.stato === "fermo";

/** Gli stessi computer che conta il riquadro: dove l'agente si pretende, e il sistema è noto. */
const eAtteso = (x: Computer, id: string): boolean => {
  const a = AGENTI.find((y) => y.id === id);
  return !!a && x.famiglia !== null && a.atteso.includes(x.famiglia);
};

export function filtra(c: readonly Computer[], f: Filtri): Computer[] {
  const q = f.q.trim().toLowerCase();
  return c.filter((x) =>
    (!f.tipo || x.tipo === f.tipo)
    && (!f.os || (f.os === "ignoto" ? x.famiglia === null : x.famiglia === f.os))
    && (!f.manca || (f.manca === "uno" ? x.mancanti > 0 : eAtteso(x, f.manca) && (daSistemare(x.agenti[f.manca as IdAgente]) || x.agenti[f.manca as IdAgente]?.stato === "ignoto")))
    && (!q || `${x.nome} ${x.ip} ${x.altriIp.join(" ")} ${x.segno ?? ""} ${x.sistema ?? ""}`.toLowerCase().includes(q)));
}

/** Per un agente, sui computer dati: quanti lo dovrebbero avere, quanti non ce l'hanno, quanti ce l'hanno fermo, quanti non si sa. */
export function conti(c: readonly Computer[], id: IdAgente): { attesi: number; manca: number; fermo: number; ignoto: number; attivo: number } {
  const a = AGENTI.find((x) => x.id === id)!;
  const r = { attesi: 0, manca: 0, fermo: 0, ignoto: 0, attivo: 0 };
  for (const x of c) {
    if (!x.famiglia || !a.atteso.includes(x.famiglia)) continue;
    r.attesi++;
    const s = x.agenti[id]?.stato;
    if (s === "manca" || s === "fermo" || s === "ignoto" || s === "attivo") r[s]++;
  }
  return r;
}

/** Lo stato in parole, per la tabella e il CSV. */
export function statoTesto(s: StatoAgente | undefined, id?: IdAgente): string {
  if (!s) return "";
  if (id && SOLO_PRESENZA.has(id)) {
    if (s.stato === "attivo") return "nel dominio";
    if (s.stato === "manca") return "no";
  }
  if (s.stato === "fermo" && s.disattivato) return "disattivato";
  switch (s.stato) {
    case "attivo": return "attivo";
    case "fermo": return s.giorni === null ? "mai sentito" : `fermo da ${s.giorni} giorni`;
    case "manca": return "manca";
    case "ignoto": return `non si sa: ${s.motivo}`;
    case "non_atteso": return s.motivo;
  }
}

/** Le colonne che si ordinano con un clic sull'intestazione, oltre agli agenti. */
export const COLONNE_ORDINE: readonly string[] = ["nome", "sistema", "tipo", "utente", "visto", ...AGENTI.map((a) => a.id)];

/** Prima i problemi: manca, fermo da più tempo, non si sa, attivo, non richiesto. */
function pesoStato(s: StatoAgente | undefined): number {
  switch (s?.stato) {
    case "manca": return 0;
    case "fermo": return 2 - Math.min(s.giorni ?? 9999, 9999) / 10_000;
    case "ignoto": return 3;
    case "attivo": return 4;
    default: return 5;
  }
}

/** Ordine per colonna. Chi non ha il valore resta in fondo in tutti e due i versi. */
export function ordina(c: readonly Computer[], ord: string, giu: boolean, utente: (x: Computer) => string | null): Computer[] {
  if (!COLONNE_ORDINE.includes(ord)) return [...c];
  const verso = giu ? -1 : 1;
  const valore = (x: Computer): string | number | null => {
    switch (ord) {
      case "nome": return x.nome;
      case "sistema": return x.sistema;
      case "tipo": return x.tipo;
      case "utente": return utente(x);
      case "visto": return ms(x.visto);
      default: return pesoStato(x.agenti[ord as IdAgente]);
    }
  };
  return c.map((x) => ({ x, v: valore(x) })).sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
    const d = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "it", { numeric: true, sensitivity: "base" });
    return d * verso || a.x.nome.localeCompare(b.x.nome, "it", { numeric: true });
  }).map((r) => r.x);
}
