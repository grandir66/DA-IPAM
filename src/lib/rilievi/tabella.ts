/**
 * La «Tabella completa» di Findings (Riccardo, 02/12/2026: «una tabella aggiuntiva che mostra tutto quanto, con la
 * possibilità di filtrare con il tasto destro… e con anche una ricerca completa per un valore qualunque»; tavola
 * `docs/superpowers/plans/2026-12-02-findings-tabella-tavola.html`).
 *
 * Una riga = un rilievo su una macchina: una CVE su dieci macchine sono dieci righe, ognuna col nome della sua. Le righe
 * sono tante, quindi ricerca, filtri, ordine e pagine si fanno qui, sul server. Modulo puro: niente database.
 */
import { SEVERITY_RANK, type Severity } from "@/lib/severity-style";
import type { StatoTriage } from "@/lib/triage/db";
import { eNomeDiTest, nomeSoftware, versioneSoftware } from "./gruppi";
import { FONTI_RILIEVO_UI, type RilievoUnito } from "./tipi";

/** Le colonne su cui si filtra col tasto destro: lista chiusa, mai testo libero nel confronto. */
export const COLONNE_TABELLA = ["programma", "versione", "macchina", "rete", "cve", "gravita", "sfruttata", "fonte", "stato"] as const;
export type ColonnaTabella = (typeof COLONNE_TABELLA)[number];
export const ORDINI_TABELLA = ["programma", "macchina", "rete", "cve", "gravita", "sfruttata", "visto"] as const;
export type OrdineTabella = (typeof ORDINI_TABELLA)[number];

export interface FiltroTabella {
  colonna: ColonnaTabella;
  valore: string;
  /** `true` = «Nascondi questo valore». */
  escludi: boolean;
}

export interface RigaTabella {
  /** Stabile: il rilievo e la macchina. */
  id: string;
  programma: string | null;
  versione: string | null;
  macchina: string | null;
  host_id: number | null;
  ip: string | null;
  rete: string | null;
  /** Il codice della CVE, o il titolo del rilievo quando non è una CVE. */
  cve: string;
  gravita: Severity;
  /** `kev` = sfruttata attivamente, `edb` = exploit pubblico, vuoto = nessuno dei due. */
  sfruttata: "kev" | "edb" | "";
  /** I nomi delle fonti che la vedono. */
  fonti: string[];
  stato: StatoTriage;
  visto: string | null;
}

export interface TabellaRilievi {
  righe: RigaTabella[];
  /** Le righe dopo ricerca e filtri, su tutte le pagine; e quante sono senza. */
  totale: number;
  totaleSenzaFiltri: number;
  page: number;
  pageSize: number;
}

export interface RichiestaTabella {
  q?: string;
  filtri?: FiltroTabella[];
  ordina?: OrdineTabella;
  verso?: "asc" | "desc";
  page?: number;
  pageSize?: number;
  /** Tutte le righe filtrate in un colpo (per il CSV), fino a `TETTO_CSV`. */
  tutte?: boolean;
}

export const TETTO_CSV = 100_000;

const nomeFonte = (f: RilievoUnito["fonte"]): string => FONTI_RILIEVO_UI[f].nome.split(" · ")[0];

function programmaEVersione(etichetta: string | null | undefined): { programma: string | null; versione: string | null } {
  if (!etichetta) return { programma: null, versione: null };
  const nome = nomeSoftware(etichetta);
  if (!nome || eNomeDiTest(nome)) return { programma: null, versione: null };
  return { programma: nome, versione: versioneSoftware(etichetta) };
}

/** Un rilievo su N macchine diventa N righe; senza una macchina nota, una riga sola col trattino. */
export function righeTabella(rilievi: readonly RilievoUnito[]): RigaTabella[] {
  const out: RigaTabella[] = [];
  for (const r of rilievi) {
    const fonti = [...new Set((r.fonti ?? [r.fonte]).map(nomeFonte))];
    const comune = {
      cve: r.titolo,
      sfruttata: (r.exploit?.kev ? "kev" : r.exploit?.edb ? "edb" : "") as RigaTabella["sfruttata"],
      fonti,
      stato: r.triage?.stato ?? ("da_fare" as StatoTriage),
      visto: r.visto,
    };
    const ospiti = r.ospiti?.length
      ? r.ospiti
      : r.host_id != null || r.ip
        ? [{ host_id: r.host_id, ip: r.ip ?? "", nome: r.nome_host ?? null, network_id: r.network_id, network_name: r.network_name }]
        : [];
    if (ospiti.length === 0) {
      out.push({ id: r.id, ...programmaEVersione(r.pacchetto), macchina: null, host_id: null, ip: null, rete: r.network_name, gravita: r.gravita, ...comune });
      continue;
    }
    for (const o of ospiti) {
      out.push({
        id: `${r.id}|${o.host_id ?? o.ip}`,
        // La versione è quella installata su QUESTA macchina, quando la fonte la dice; altrimenti quella del rilievo.
        ...programmaEVersione(r.pacchetto ? (o.pacchetto ?? r.pacchetto) : null),
        macchina: o.nome || o.ip || null,
        host_id: o.host_id,
        ip: o.ip || null,
        rete: o.network_name,
        gravita: o.gravita ?? r.gravita,
        ...comune,
      });
    }
  }
  return out;
}

const GRAVITA_A_PAROLE: Record<string, string> = { Critical: "critica", High: "alta", Medium: "media", Low: "bassa" };
const SFRUTTATA_A_PAROLE = { kev: "sfruttata attivamente", edb: "exploit pubblico", "": "" } as const;

/** Il valore di una riga in una colonna, come lo confronta un filtro. La fonte è un elenco: basta che ci sia. */
function vale(r: RigaTabella, f: FiltroTabella): boolean {
  const uguale =
    f.colonna === "fonte" ? r.fonti.includes(f.valore)
      : f.colonna === "gravita" ? r.gravita === f.valore
        : f.colonna === "sfruttata" ? r.sfruttata === f.valore
          : f.colonna === "stato" ? r.stato === f.valore
            : (r[f.colonna] ?? "") === f.valore;
  return f.escludi ? !uguale : uguale;
}

const ORDINE_SFRUTTATA = { kev: 2, edb: 1, "": 0 } as const;
const testo = (a: string | null, b: string | null): number => (a ?? "￿").localeCompare(b ?? "￿", "it", { numeric: true });

/** Di serie: sfruttate attivamente, exploit pubblico, poi gravità, programma, macchina. */
function diSerie(a: RigaTabella, b: RigaTabella): number {
  return (
    ORDINE_SFRUTTATA[b.sfruttata] - ORDINE_SFRUTTATA[a.sfruttata] ||
    (SEVERITY_RANK[b.gravita] ?? 0) - (SEVERITY_RANK[a.gravita] ?? 0) ||
    testo(a.programma, b.programma) ||
    testo(a.macchina, b.macchina) ||
    a.cve.localeCompare(b.cve)
  );
}

/** Ricerca su qualunque valore della riga, filtri del tasto destro, ordine. Non pagina. */
export function applicaTabella(righe: readonly RigaTabella[], richiesta: RichiestaTabella): RigaTabella[] {
  const q = richiesta.q?.trim().toLowerCase();
  const filtri = richiesta.filtri ?? [];
  let out = righe.filter((r) => filtri.every((f) => vale(r, f)));
  if (q) {
    out = out.filter((r) =>
      [r.programma, r.versione, r.macchina, r.ip, r.rete, r.cve, GRAVITA_A_PAROLE[r.gravita], SFRUTTATA_A_PAROLE[r.sfruttata], r.fonti.join(" ")]
        .some((v) => !!v && v.toLowerCase().includes(q)),
    );
  }
  const ordina = richiesta.ordina;
  const su = (richiesta.verso ?? (ordina === "gravita" || ordina === "sfruttata" || ordina === "visto" ? "desc" : "asc")) === "asc" ? 1 : -1;
  out.sort((a, b) => {
    let c = 0;
    if (ordina === "gravita") c = ((SEVERITY_RANK[a.gravita] ?? 0) - (SEVERITY_RANK[b.gravita] ?? 0)) * su;
    else if (ordina === "sfruttata") c = (ORDINE_SFRUTTATA[a.sfruttata] - ORDINE_SFRUTTATA[b.sfruttata]) * su;
    else if (ordina === "visto") c = (a.visto ?? "").localeCompare(b.visto ?? "") * su;
    else if (ordina === "programma" || ordina === "macchina" || ordina === "rete") c = testo(a[ordina], b[ordina]) * su;
    else if (ordina === "cve") c = a.cve.localeCompare(b.cve, "it", { numeric: true }) * su;
    return c || diSerie(a, b);
  });
  return out;
}

/** I filtri dall'indirizzo: `colonna|=|valore` (mostra solo) o `colonna|!|valore` (nascondi). Quello che non torna si scarta. */
export function leggiFiltriTabella(valori: readonly string[]): FiltroTabella[] {
  const out: FiltroTabella[] = [];
  for (const v of valori) {
    const [colonna, segno, ...resto] = v.split("|");
    if (!(COLONNE_TABELLA as readonly string[]).includes(colonna) || (segno !== "=" && segno !== "!")) continue;
    out.push({ colonna: colonna as ColonnaTabella, valore: resto.join("|"), escludi: segno === "!" });
  }
  return out.slice(0, 20);
}

const TRIAGE_A_PAROLE: Record<string, string> = { da_fare: "Da rivedere", in_corso: "In corso", fatto: "Rivisto", ignorato: "Ignorato" };

/** Il CSV delle righe filtrate, col punto e virgola (si apre in Excel in italiano). Una cella che comincia con = + - @ prende un apostrofo. */
export function csvTabella(righe: readonly RigaTabella[]): string {
  const cella = (v: string | null): string => {
    const t = (v ?? "").replace(/"/g, '""');
    return `"${/^[=+\-@]/.test(t) ? `'${t}` : t}"`;
  };
  const testa = ["Programma", "Versione", "Macchina", "IP", "Rete", "CVE o rilievo", "Gravità", "Sfruttata", "Vista da", "A che punto", "Vista"];
  const corpo = righe.map((r) =>
    [r.programma, r.versione, r.macchina, r.ip, r.rete, r.cve, GRAVITA_A_PAROLE[r.gravita] ?? r.gravita, SFRUTTATA_A_PAROLE[r.sfruttata], r.fonti.join(", "), TRIAGE_A_PAROLE[r.stato] ?? r.stato, r.visto]
      .map(cella)
      .join(";"),
  );
  return `﻿${[testa.map(cella).join(";"), ...corpo].join("\r\n")}\r\n`;
}
