/**
 * Findings a gruppi (revisione d'uso del 10/11/2026, Riccardo: «Sì, scrivila»; poi «le voci
 * Vulnerabilità e Findings dovrebbero dire la stessa cosa con motori diversi e raggruppati in
 * tutti i migliori modi»).
 *
 * Sull'hub c'erano 2.705 rilievi da rivedere e nessuno rivisto: una riga per CVE non si
 * smaltisce. Qui gli stessi rilievi si leggono in tre modi: per **cosa aggiornare** (il software
 * che li chiude), per **host** e per **rete**. Modulo puro: niente database, lo stato resta per
 * rilievo in `triage_rilievi`.
 */
import { SEVERITY_RANK } from "@/lib/severity-style";
import type { StatoTriage } from "@/lib/triage/db";
import type { OspiteRilievo, RilievoUnito, RollupRilievi } from "./tipi";

export const RAGGRUPPAMENTI = ["software", "host", "rete"] as const;
export type Raggruppamento = (typeof RAGGRUPPAMENTI)[number];

/** `kernel_vecchio`: i kernel Linux installati ma non avviati, una riga sola «da togliere». */
export type TipoGruppo = "software" | "kernel_vecchio" | "edge" | "senza" | "host" | "rete";

export interface GruppoRilievi {
  /** Chiave stabile del gruppo (`sw:<nome>`, `edge`, `senza`, `host:<id>`, `ip:<ip>`, `rete:<id>`…). */
  chiave: string;
  tipo: TipoGruppo;
  nome: string;
  /** Riga sotto il nome: l'IP e la rete di un host; null dove non serve. */
  dettaglio: string | null;
  /** Quanti rilievi raccoglie. */
  rilievi: number;
  /** Host distinti toccati dal gruppo (per un host vale 1). */
  host: number;
  gravita: RollupRilievi;
  /** Rilievi sfruttati attivamente (CISA KEV) e con exploit pubblico (Exploit-DB). */
  kev: number;
  edb: number;
  /**
   * I rilievi da guardare uno per uno: sfruttati attivamente o con un exploit pubblico (Riccardo, 02/12/2026: «a parte
   * quelle che hanno degli exploit noti… le altre verranno condensate»). Gli altri sono `rilievi - daGuardare` e si
   * chiudono con l'aggiornamento: la pagina li mostra come un numero.
   */
  daGuardare: number;
  /** I titoli di quelli da guardare, gli sfruttati in testa (i primi). */
  titoliDaGuardare: string[];
  /** Fra quelli condensati, quanti sono critici. */
  criticiCondensati: number;
  triage: Record<StatoTriage, number>;
  /** Solo i rilievi ancora «Da rivedere»: «Prendi in carico» non tocca ciò che è già deciso. */
  chiaviDaFare: string[];
  /** I primi titoli, i più gravi in testa: l'anteprima del gruppo aperto. */
  anteprima: string[];
  /**
   * Per «cosa aggiornare»: su quali host sta il software (per nome, i primi) e in quali versioni
   * (Riccardo, 17/11/2026: «non si capisce che software e su che pc»).
   */
  nomiHost?: string[];
  /**
   * Le macchine del gruppo, una per una (le prime): nome, indirizzo e scheda. Riccardo, 02/12/2026: «i nomi delle
   * macchine… sono una righina nascosta… devono essere ben definite e anche separate l'una dalle altre».
   */
  macchine?: Array<{ host_id: number | null; nome: string; ip: string }>;
  versioni?: string[];
  /** Quante versioni diverse sono installate (le `versioni` sono solo le prime). */
  numeroVersioni?: number;
  /** Come restringere l'elenco per rilievo a questo gruppo («Apri l'elenco»). */
  filtro: { q?: string; rete?: number; ospite?: number } | null;
}

const ANTEPRIMA = 12;

/**
 * Il nome del software da un'etichetta «nome versione» di Wazuh. In coda possono esserci più
 * pezzi che non sono il nome: «67.0.2 (x64 it)», o la versione scritta due volte («… Standard
 * 10.0.17763.8880 10.0.17763.8880», visto sull'hub il 10/11). Un numero senza punti resta:
 * «Windows Server 2019» è un nome. I pacchetti del kernel Linux portano la versione dentro il
 * nome (`linux-image-6.8.0-147-generic`): sono lo stesso aggiornamento, un gruppo solo.
 */
export function nomeSoftware(etichetta: string | null | undefined): string | null {
  const t = (etichetta ?? "").trim().replace(/\s+/g, " ");
  if (!t) return null;
  let nome = t;
  for (;;) {
    const senzaParentesi = nome.replace(/\s*\([^()]*\)$/, "");
    // In coda: «1.2.3», «v1.2», con l'epoca di Debian davanti («7:4.4.2-0ubuntu0.22.04.1»), o un trattino rimasto solo.
    const senzaVersione = senzaParentesi.replace(/\s+(?:\d+:)?v?\d+(?:[._-][\w+~:]+)+$/i, "").replace(/\s+-$/, "");
    const prossimo = senzaVersione.trim();
    if (!prossimo || prossimo === nome) break;
    nome = prossimo;
  }
  if (/^linux-(image|headers|modules|tools)\b/i.test(nome)) return "Kernel Linux";
  return nome;
}

/**
 * La versione di un'etichetta «nome versione», scritta una volta sola: Wazuh su Windows la ripete («… Standard
 * 10.0.17763.8880 10.0.17763.8880»). Null se l'etichetta non porta una versione.
 */
export function versioneSoftware(etichetta: string | null | undefined): string | null {
  const t = (etichetta ?? "").trim().replace(/\s+/g, " ");
  const nome = nomeSoftware(t);
  if (!t || !nome || nome === "Kernel Linux") return nome === "Kernel Linux" ? t.split(" ")[0].replace(/^linux-[a-z-]*?-(?=\d)/i, "") || null : null;
  const resto = t.startsWith(nome) ? t.slice(nome.length).trim() : "";
  if (!resto) return null;
  return [...new Set(resto.split(" "))].join(" ");
}

/** L'etichetta è il nome di un test di scansione, non un software («… RCE Vulnerability …», «Debian: Security Advisory»). */
export function eNomeDiTest(nome: string): boolean {
  return /\b(vulnerabilit(y|ies)|security advisory|detection)\b/i.test(nome) || /:\s/.test(nome);
}

interface Appartenenza {
  /** La gravità del rilievo dentro questo gruppo, quando non è quella della riga. */
  gravita?: RilievoUnito["gravita"];
  chiave: string;
  tipo: TipoGruppo;
  nome: string;
  dettaglio: string | null;
  filtro: GruppoRilievi["filtro"];
}

function ospitiDi(r: RilievoUnito): OspiteRilievo[] {
  if (r.ospiti?.length) return r.ospiti;
  if (r.host_id != null || r.ip) {
    return [{ host_id: r.host_id, ip: r.ip ?? "", nome: null, network_id: r.network_id, network_name: r.network_name }];
  }
  return [];
}

const chiaveOspite = (o: OspiteRilievo): string => (o.host_id != null ? `host:${o.host_id}` : `ip:${o.ip}`);

function appartenenze(r: RilievoUnito, per: Raggruppamento): Appartenenza[] {
  if (per === "software") {
    if (r.kernelNonAvviato) {
      return [{ chiave: "kernel-vecchi", tipo: "kernel_vecchio", nome: "Kernel Linux vecchi, installati ma non avviati", dettaglio: null, filtro: null }];
    }
    const sw = nomeSoftware(r.pacchetto);
    // La CVE tocca kernel che girano e, su altre macchine, kernel rimasti sul disco: sta in tutte e due le righe,
    // ognuna con le sue macchine (Riccardo, 02/12/2026: i kernel non attivi non sono «un disastro»).
    if (sw && !eNomeDiTest(sw) && r.ospiti?.some((o) => o.kernelFermo)) {
      return [
        { chiave: `sw:${sw.toLowerCase()}`, tipo: "software", nome: sw, dettaglio: null, filtro: { q: sw === "Kernel Linux" ? "linux-" : sw } },
        { chiave: "kernel-vecchi", tipo: "kernel_vecchio", nome: "Kernel Linux vecchi, installati ma non avviati", dettaglio: null, filtro: null },
      ];
    }
    if (sw && !eNomeDiTest(sw)) {
      return [{ chiave: `sw:${sw.toLowerCase()}`, tipo: "software", nome: sw, dettaglio: null, filtro: { q: sw === "Kernel Linux" ? "linux-" : sw } }];
    }
    if (r.cve_key) return [{ chiave: "edge", tipo: "edge", nome: "Vulnerabilità senza un pacchetto indicato", dettaglio: null, filtro: null }];
    return [{ chiave: "senza", tipo: "senza", nome: "Senza un aggiornamento da fare", dettaglio: null, filtro: null }];
  }
  const ospiti = ospitiDi(r);
  if (per === "host") {
    if (ospiti.length === 0) return [{ chiave: "senza", tipo: "senza", nome: "Senza un host preciso", dettaglio: null, filtro: null }];
    return ospiti.map((o) => ({
      chiave: chiaveOspite(o),
      tipo: "host" as const,
      nome: o.nome || o.ip || "host senza nome",
      dettaglio: [o.nome ? o.ip : null, o.network_name].filter(Boolean).join(" · ") || null,
      filtro: o.host_id != null ? { ospite: o.host_id } : o.ip ? { q: o.ip } : null,
      gravita: o.gravita,
    }));
  }
  const reti = new Map<string, Appartenenza>();
  for (const o of ospiti) {
    if (o.network_id != null) {
      // In una rete il rilievo vale quanto il suo host più grave lì.
      const sua = o.gravita ?? r.gravita;
      const prima = reti.get(`rete:${o.network_id}`)?.gravita;
      reti.set(`rete:${o.network_id}`, {
        chiave: `rete:${o.network_id}`, tipo: "rete", nome: o.network_name ?? `rete ${o.network_id}`, dettaglio: null, filtro: { rete: o.network_id },
        gravita: prima && (SEVERITY_RANK[prima] ?? 0) >= (SEVERITY_RANK[sua] ?? 0) ? prima : sua,
      });
    } else if (o.network_name) {
      reti.set(`nome:${o.network_name}`, { chiave: `nome:${o.network_name}`, tipo: "rete", nome: o.network_name, dettaglio: null, filtro: { q: o.network_name } });
    }
  }
  if (reti.size === 0 && r.network_name) {
    reti.set(`nome:${r.network_name}`, { chiave: `nome:${r.network_name}`, tipo: "rete", nome: r.network_name, dettaglio: null, filtro: { q: r.network_name } });
  }
  if (reti.size === 0) return [{ chiave: "senza", tipo: "senza", nome: "Senza una rete di DA-IPAM", dettaglio: null, filtro: null }];
  return [...reti.values()];
}

const NOMI_HOST = 40;
const VERSIONI = 8;

interface InCostruzione extends GruppoRilievi {
  ordinati: RilievoUnito[];
  nomi: Map<string, string>;
  perMacchina: Map<string, { host_id: number | null; nome: string; ip: string }>;
  etichette: Set<string>;
  ospiti: Set<string>;
  hostDichiarati: number;
}

/**
 * Raccoglie i rilievi. Un rilievo su più host (una CVE) entra nel gruppo di ognuno dei suoi host
 * e di ognuna delle loro reti. Ordine: sfruttati attivamente, exploit pubblico, critici, alti.
 */
export function raggruppa(righe: readonly RilievoUnito[], per: Raggruppamento): GruppoRilievi[] {
  const mappa = new Map<string, InCostruzione>();
  for (const r of righe) {
    const tuttiGliOspiti = ospitiDi(r);
    for (const a of appartenenze(r, per)) {
      let gr = mappa.get(a.chiave);
      if (!gr) {
        gr = {
          ...a,
          rilievi: 0,
          host: 0,
          gravita: { Critical: 0, High: 0, Medium: 0, Low: 0 },
          kev: 0,
          edb: 0,
          daGuardare: 0,
          titoliDaGuardare: [],
          criticiCondensati: 0,
          triage: { da_fare: 0, in_corso: 0, fatto: 0, ignorato: 0 },
          chiaviDaFare: [],
          anteprima: [],
          ordinati: [],
          nomi: new Map(),
          perMacchina: new Map(),
          etichette: new Set(),
          ospiti: new Set(),
          hostDichiarati: 0,
        };
        mappa.set(a.chiave, gr);
      }
      gr.rilievi += 1;
      // Per host e per rete conta la gravità che il rilievo ha LÌ, non la più alta fra tutti gli host.
      const grav = a.gravita ?? r.gravita;
      if (grav in gr.gravita) gr.gravita[grav as keyof RollupRilievi] += 1;
      if (r.exploit?.kev) gr.kev += 1;
      if (r.exploit?.edb) gr.edb += 1;
      if (r.exploit?.kev || r.exploit?.edb) gr.daGuardare += 1;
      else if (grav === "Critical") gr.criticiCondensati += 1;
      const stato = r.triage?.stato ?? "da_fare";
      gr.triage[stato] += 1;
      if (stato === "da_fare") gr.chiaviDaFare.push(r.chiaveTriage);
      gr.ordinati.push(r);
      if (a.tipo === "host") gr.ospiti.add(a.chiave);
      else if (a.tipo === "rete") {
        for (const o of tuttiGliOspiti) {
          if (a.filtro?.rete != null && o.network_id !== a.filtro.rete) continue;
          gr.ospiti.add(chiaveOspite(o));
          gr.perMacchina.set(chiaveOspite(o), { host_id: o.host_id, nome: o.nome || o.ip || "host senza nome", ip: o.ip });
        }
      } else {
        const misto = (r.ospiti ?? []).some((o) => o.kernelFermo);
        const suoi = !misto ? tuttiGliOspiti : tuttiGliOspiti.filter((o) => !!o.kernelFermo === (a.tipo === "kernel_vecchio"));
        for (const o of suoi) {
          gr.ospiti.add(chiaveOspite(o));
          gr.perMacchina.set(chiaveOspite(o), { host_id: o.host_id, nome: o.nome || o.ip || "host senza nome", ip: o.ip });
          if (a.tipo === "software" || a.tipo === "kernel_vecchio") gr.nomi.set(chiaveOspite(o), o.nome || o.ip || "host senza nome");
        }
        if (a.tipo === "software" || a.tipo === "kernel_vecchio") {
          // Le versioni dello stesso prodotto: una CVE può stare su più versioni, la riga ne porta una sola.
          const sue = misto && a.tipo === "kernel_vecchio" ? (r.pacchettiFermi ?? []) : (r.pacchetti ?? (r.pacchetto ? [r.pacchetto] : []));
          for (const e of sue) if (nomeSoftware(e) === nomeSoftware(r.pacchetto)) gr.etichette.add(e.trim());
        }
        if (!misto) gr.hostDichiarati = Math.max(gr.hostDichiarati, r.host_count);
      }
    }
  }
  const gruppi = [...mappa.values()].map(({ ordinati, ospiti, hostDichiarati, nomi, perMacchina, etichette, ...g }): GruppoRilievi => {
    ordinati.sort((a, b) => (SEVERITY_RANK[b.gravita] ?? 0) - (SEVERITY_RANK[a.gravita] ?? 0) || a.titolo.localeCompare(b.titolo));
    return {
      ...g,
      host: Math.max(ospiti.size, hostDichiarati),
      chiaviDaFare: [...new Set(g.chiaviDaFare)],
      anteprima: ordinati.slice(0, ANTEPRIMA).map((r) => r.titolo),
      ...(perMacchina.size > 0 ? { macchine: [...perMacchina.values()].sort((x, y) => x.nome.localeCompare(y.nome)).slice(0, NOMI_HOST) } : {}),
      titoliDaGuardare: ordinati
        .filter((r) => r.exploit?.kev || r.exploit?.edb)
        .sort((a, b) => Number(!!b.exploit?.kev) - Number(!!a.exploit?.kev))
        .slice(0, ANTEPRIMA)
        .map((r) => r.titolo),
      ...(g.tipo === "software" || g.tipo === "kernel_vecchio"
        ? {
            nomiHost: [...nomi.values()].sort((x, y) => x.localeCompare(y)).slice(0, NOMI_HOST),
            versioni: [...etichette].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })).slice(0, VERSIONI),
            numeroVersioni: etichette.size,
          }
        : {}),
    };
  });
  // I gruppi-contenitore stanno in fondo: non sono «una cosa da fare».
  const peso = (g: GruppoRilievi) => (g.tipo === "kernel_vecchio" ? 1 : g.tipo === "edge" ? 2 : g.tipo === "senza" ? 3 : 0);
  gruppi.sort(
    (a, b) =>
      peso(a) - peso(b) ||
      Number(b.kev > 0) - Number(a.kev > 0) ||
      Number(b.edb > 0) - Number(a.edb > 0) ||
      b.gravita.Critical - a.gravita.Critical ||
      b.gravita.High - a.gravita.High ||
      b.rilievi - a.rilievi ||
      a.nome.localeCompare(b.nome),
  );
  return gruppi;
}

export interface IndicatoriRilievi {
  /** Rilievi con una CVE sfruttata attivamente, e su quanti host. */
  kev: number;
  kevHost: number;
  /** Quanti aggiornamenti bastano a chiudere metà dei rilievi critici (0 = nessun critico con un software). */
  aggiornamentiPerMeta: number;
  criticiConSoftware: number;
  /** Le cose da aggiornare (un software = una), e quante hanno ancora rilievi da rivedere. */
  cose: number;
  coseDaRivedere: number;
  /** L'host con più rilievi critici; null se nessun host ne ha. */
  hostPiuEsposto: { nome: string; critici: number; ospite: number | null } | null;
}

/** I numeri della fascia in testata: dicono dove guardare, e un clic li usa come filtro. */
export function indicatori(righe: readonly RilievoUnito[]): IndicatoriRilievi {
  const kevRighe = righe.filter((r) => r.exploit?.kev);
  const kevOspiti = new Set<string>();
  for (const r of kevRighe) for (const o of ospitiDi(r)) kevOspiti.add(chiaveOspite(o));

  const tuttoIlSoftware = raggruppa(righe, "software").filter((g) => g.tipo === "software");
  const perSoftware = tuttoIlSoftware.filter((g) => g.gravita.Critical > 0);
  const criticiConSoftware = perSoftware.reduce((a, g) => a + g.gravita.Critical, 0);
  let somma = 0;
  let aggiornamentiPerMeta = 0;
  for (const g of [...perSoftware].sort((a, b) => b.gravita.Critical - a.gravita.Critical)) {
    if (somma * 2 >= criticiConSoftware) break;
    somma += g.gravita.Critical;
    aggiornamentiPerMeta += 1;
  }

  const peggiore = raggruppa(righe, "host")
    .filter((g) => g.tipo === "host" && g.gravita.Critical > 0)
    .sort((a, b) => b.gravita.Critical - a.gravita.Critical || a.nome.localeCompare(b.nome))[0];

  return {
    kev: kevRighe.length,
    kevHost: kevOspiti.size,
    aggiornamentiPerMeta,
    criticiConSoftware,
    cose: tuttoIlSoftware.length,
    coseDaRivedere: tuttoIlSoftware.filter((g) => g.triage.da_fare > 0).length,
    hostPiuEsposto: peggiore ? { nome: peggiore.nome, critici: peggiore.gravita.Critical, ospite: peggiore.filtro?.ospite ?? null } : null,
  };
}

export interface BarraRete {
  network_id: number;
  network_name: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}

/**
 * Le barre «rilievi per rete» della fascia in testata, sugli stessi rilievi dell'elenco: una
 * tacca per ogni cosa da sistemare su un host (un pacchetto con tutte le sue CVE, o un rilievo). `soloOspite` restringe
 * il conto a un host, quando l'elenco è filtrato su di lui.
 */
export function barrePerRete(righe: readonly RilievoUnito[], soloOspite?: number): BarraRete[] {
  // Si contano le COSE DA SISTEMARE, non le CVE (Riccardo, 10/11/2026: «il numero di rilievi è ancora
  // completamente fuori senso», LAN Server 26.808). Un kernel o una build di Windows portano migliaia
  // di CVE e si chiudono con un aggiornamento: tutte le CVE dello stesso pacchetto sullo stesso host
  // sono una tacca sola, con la gravità più alta. I rilievi senza pacchetto (Edge, giri, trunk)
  // contano uno per host come prima.
  const RANGO: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const cose = new Map<string, { network_id: number; network_name: string; rango: number }>();
  for (const r of righe) {
    for (const o of ospitiDi(r)) {
      if (o.network_id == null) continue;
      if (soloOspite != null && o.host_id !== soloOspite) continue;
      // Su questo host la CVE sta solo su kernel installati ma non avviati: non conta (Riccardo, 02/12/2026,
      // decisione 1: i conti della Dashboard come quelli di Findings, i kernel non in uso fuori). Le righe
      // tutte su kernel fermi (`kernelNonAvviato`) le toglie già chi chiama (`nelConteggio` in unione.ts).
      if (o.kernelFermo || r.kernelNonAvviato) continue;
      const sw = nomeSoftware(r.pacchetto);
      const cosa = sw && !eNomeDiTest(sw) ? `sw:${sw.toLowerCase()}` : r.id;
      const chiave = `${o.network_id}|${chiaveOspite(o)}|${cosa}`;
      const rango = RANGO[o.gravita ?? r.gravita] ?? 3;
      const c = cose.get(chiave);
      if (!c) cose.set(chiave, { network_id: o.network_id, network_name: o.network_name ?? `rete ${o.network_id}`, rango });
      else if (rango < c.rango) c.rango = rango;
    }
  }
  const reti = new Map<number, BarraRete>();
  for (const c of cose.values()) {
    let b = reti.get(c.network_id);
    if (!b) {
      b = { network_id: c.network_id, network_name: c.network_name, critical: 0, high: 0, medium: 0, low: 0, total: 0 };
      reti.set(c.network_id, b);
    }
    if (c.rango === 0) b.critical += 1;
    else if (c.rango === 1) b.high += 1;
    else if (c.rango === 2) b.medium += 1;
    else b.low += 1;
    b.total += 1;
  }
  return [...reti.values()].sort((a, b) => b.total - a.total || a.network_name.localeCompare(b.network_name));
}

/**
 * Le tessere «Critiche / Alte da sistemare» della Dashboard: la somma delle barre per rete di Findings, niente
 * secondo conto (Riccardo, 11/11/2026: «i dati devono essere coerenti tra le schermate»). Pura.
 */
export function contiDaSistemare(barre: readonly BarraRete[]): { critiche: number; alte: number; reti: number } {
  return { critiche: barre.reduce((n, b) => n + b.critical, 0), alte: barre.reduce((n, b) => n + b.high, 0), reti: barre.length };
}
