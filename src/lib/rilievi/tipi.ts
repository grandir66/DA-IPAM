/**
 * Un rilievo della pagina Findings: CVE, trunk o giro di rete.
 * Niente database: lo usano API, adapter e client.
 */
import type { Severity } from "@/lib/severity-style";
import type { StatoTriage } from "@/lib/triage/db";

export const FONTI_RILIEVO = ["edge", "wazuh", "eset", "eset_sw", "trunk", "giro"] as const;
export type FonteRilievo = (typeof FONTI_RILIEVO)[number];

export const FONTI_RILIEVO_UI: Record<FonteRilievo, { nome: string; riga: string }> = {
  edge: { nome: "Edge", riga: "Vulnerabilità da Greenbone/Nuclei (VA)" },
  wazuh: { nome: "Wazuh", riga: "Vulnerabilità degli endpoint (Wazuh)" },
  // ESET, letto da DA-Link (17/11/2026). Due fonti perché non valgono uguale: quelle viste
  // dall'agente e quelle calcolate dall'elenco dei programmi. Si distinguono col testo.
  eset: { nome: "ESET", riga: "Vulnerabilità viste dall'agente ESET sulle postazioni" },
  eset_sw: { nome: "ESET · potenziale dal software", riga: "Vulnerabilità potenziali calcolate dal software che ESET elenca" },
  trunk: { nome: "Trunk", riga: "Allarmi del sensore sulla porta trunk" },
  giro: { nome: "Giri", riga: "Certificati, servizi aperti e login di fabbrica visti dalle sonde" },
};

// Tab per motore nella pagina Findings (Riccardo, 10/11): una vista comune più un tab per
// motore. IPAM/Nety raggruppa le fonti interne (trunk + giri); Edge e Wazuh sono distinti.
export const MOTORI_RILIEVO = ["tutti", "ipam", "edge", "wazuh", "eset"] as const;
export type MotoreRilievo = (typeof MOTORI_RILIEVO)[number];
export const MOTORI_RILIEVO_UI: Record<MotoreRilievo, { nome: string; fonti: readonly FonteRilievo[] }> = {
  tutti: { nome: "Tutti", fonti: [] },
  ipam: { nome: "IPAM / Nety", fonti: ["trunk", "giro"] },
  edge: { nome: "Edge (VA)", fonti: ["edge"] },
  wazuh: { nome: "Wazuh", fonti: ["wazuh"] },
  eset: { nome: "ESET", fonti: ["eset", "eset_sw"] },
};

/**
 * Le potenziali dal software restano nell'elenco ma fuori dai conteggi di gravità in testa
 * (Riccardo, 17/11/2026): sono calcolate, non viste, e da sole coprirebbero il resto.
 */
export const FONTI_FUORI_DAI_CONTEGGI: readonly FonteRilievo[] = ["eset_sw"];

/** Un host toccato da un rilievo. */
export interface OspiteRilievo {
  host_id: number | null;
  ip: string;
  nome: string | null;
  network_id: number | null;
  network_name: string | null;
  /** La gravità del rilievo su questo host, se diversa da quella della riga (che è la più alta). */
  gravita?: Severity;
  /** Il pacchetto «nome versione» installato su QUESTO host, quando la fonte lo dice (la riga ne porta uno solo). */
  pacchetto?: string;
  /** Su questo host la CVE sta solo su un kernel Linux installato ma non avviato: si chiude togliendo il pacchetto. */
  kernelFermo?: boolean;
}

export interface RilievoUnito {
  id: string;
  fonte: FonteRilievo;
  gravita: Severity;
  titolo: string;
  prova: string;
  rimedio: string;
  ip: string | null;
  /** Il nome dell'host della riga, quando DA-IPAM lo conosce: si legge meglio dell'IP. */
  nome_host?: string | null;
  host_id: number | null;
  network_id: number | null;
  network_name: string | null;
  visto: string | null;
  /** Chiave CVE aggregata, per aprire gli host. */
  cve_key: string | null;
  host_count: number;
  /** Pacchetto «nome versione» quando la fonte lo dice (Wazuh): serve alla vista «Cosa aggiornare». */
  pacchetto?: string | null;
  /** Tutte le etichette «nome versione» del pacchetto sui vari host: la CVE ne mostra una, ma le versioni in giro sono di più. */
  pacchetti?: string[];
  /** Exploit noti della CVE: sfruttata attivamente (CISA KEV), exploit pubblico (Exploit-DB). */
  exploit?: { kev: boolean; edb: boolean; epss?: number | null } | null;
  /** Tutte le fonti che vedono il rilievo (una CVE può arrivare da Wazuh e da ESET): la colonna «Vista da». */
  fonti?: FonteRilievo[];
  /**
   * La CVE sta solo su kernel Linux installati ma non avviati (`kernel.ts`): si chiude togliendo il pacchetto. Sta in
   * un gruppo suo ed è fuori dai numeri in cima (Riccardo, 02/12/2026).
   */
  kernelNonAvviato?: boolean;
  /** Le etichette dei kernel non avviati, quando la CVE tocca anche kernel che girano (vedi `OspiteRilievo.kernelFermo`). */
  pacchettiFermi?: string[];
  /** Tutti gli host del rilievo (una CVE ne tocca molti). Solo lato server: non viaggia nell'elenco. */
  ospiti?: OspiteRilievo[];
  /**
   * Chiave stabile del triage del rilievo (una per `triage_rilievi`): per le CVE è `cve_key`
   * (`CVE-…`/`nvt:…`), così il triage è lo stesso della scheda Vulnerabilità; per trunk e giri è
   * l'`id` del rilievo (`trunk:<id>`, `giro:<slug>:<host_id>:<porta>`).
   */
  chiaveTriage: string;
  /** Stato/nota del triage, agganciati in `elencoRilievi`. Assente = «Da rivedere». */
  triage?: { stato: StatoTriage; nota: string; aggiornato_il: string; aggiornato_da: string | null };
}

export interface RollupRilievi {
  Critical: number;
  High: number;
  Medium: number;
  Low: number;
}

export interface ElencoRilievi {
  data: RilievoUnito[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  rollup: RollupRilievi;
  perFonte: Record<FonteRilievo, number>;
  totaleGlobale: number;
  nonDisponibili: FonteRilievo[];
  parziali: FonteRilievo[];
  /** Conteggi del triage per stato su tutti i rilievi dell'elenco (dopo i filtri, tutte le pagine). */
  conteggiTriage: Record<StatoTriage, number>;
  /** Quanto si sa dei kernel Linux (righe = una CVE su un host): dove la regola dei kernel non in uso può lavorare. */
  kernel?: { righe: number; conAvviatoNoto: number; nonAvviate: number };
  /** La «Tabella completa»: una riga per rilievo su una macchina; presente solo se chiesta (`tabella`). */
  tabella?: import("./tabella").TabellaRilievi;
  /** I rilievi raccolti per software, host o rete; presente solo se chiesto (`raggruppa=…`). */
  gruppi?: import("./gruppi").GruppoRilievi[];
  /** I numeri della fascia in testata, sugli stessi rilievi dell'elenco: seguono i filtri. */
  indicatori?: import("./gruppi").IndicatoriRilievi;
  /** Le barre per rete della fascia: seguono tutti i filtri tranne quello per rete, così si può cambiare rete. */
  perRete?: import("./gruppi").BarraRete[];
}
