/**
 * Catalogo delle porte per modello di apparato (30/11/2026).
 *
 * I dati vengono dalla `devicetype-library` di NetBox (CC0), ridotta da
 * `scripts/build-catalogo-porte.ts` nel file `data/catalogo-porte.json.gz`.
 * Il catalogo dice QUALI porte ha un modello (nome, tipo, PoE), non DOVE stanno
 * sul pannello: la disposizione la decide `disponi.ts`.
 */

/** Una porta del catalogo. */
export interface PortaCatalogo {
  nome: string;
  /** Tipo NetBox così com'è: `1000base-t`, `10gbase-x-sfpp`, … */
  tipo: string;
  /** Classe PoE erogata (`type2-ieee802.3at`, …) o null se la porta non eroga. */
  poe: string | null;
  /** Porta di sola gestione (out-of-band). */
  gestione: boolean;
}

/** Un modello del catalogo. */
export interface ModelloCatalogo {
  produttore: string;
  modello: string;
  partNumber: string | null;
  slug: string;
  /** Altezza in unità rack; null se la libreria non la dichiara. */
  u: number | null;
  porte: PortaCatalogo[];
}

/** Provenienza dei dati, scritta nell'artefatto. */
export interface FonteCatalogo {
  url: string;
  commit: string;
  data: string;
  licenza: string;
}

/**
 * Forma compatta dell'artefatto su disco. Le porte sono tuple
 * `[nome, indice in tipi, indice in poe (-1 = nessuno), gestione 0|1]`,
 * i modelli tuple `[produttore, modello, partNumber, slug, u, porte]`.
 */
export interface ArtefattoCatalogo {
  v: 1;
  fonte: FonteCatalogo;
  tipi: string[];
  poe: string[];
  /** Sigla interna → indice in `modelli` (oggi: le sigle UniFi dal catalogo pubblico Ubiquiti). Chiave normalizzata. */
  alias: Record<string, number>;
  modelli: Array<[string, string, string | null, string, number | null, Array<[string, number, number, 0 | 1]>]>;
}

/** Famiglia fisica di una porta, per raggrupparla sul pannello. */
export type FamigliaPorta = "rame" | "sfp" | "altro";

/** `true` se il tipo NetBox è una porta di rete fisica (rame o gabbia ottica). */
export function ePortaDiRete(tipo: string): boolean {
  return famigliaPorta(tipo) !== "altro";
}

export function famigliaPorta(tipo: string): FamigliaPorta {
  const t = tipo.toLowerCase();
  if (/sfp|qsfp|xfp|cfp|osfp|gbic|x2$|xenpak/.test(t)) return "sfp";
  if (/base-t(x|1)?$/.test(t)) return "rame";
  return "altro";
}

/** Velocità nominale in Mbps dal tipo NetBox (`2.5gbase-t` → 2500); null se non si ricava. */
export function velocitaNominaleMbps(tipo: string): number | null {
  const m = /^(\d+(?:\.\d+)?)(g)?base/i.exec(tipo);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] ? Math.round(n * 1000) : n;
}

/** Etichetta breve della gabbia: `SFP`, `SFP+`, `SFP28`, `QSFP+`, `QSFP28`, … */
export function etichettaGabbia(tipo: string): string {
  const t = tipo.toLowerCase();
  if (t.includes("qsfp-dd") || t.includes("qsfpdd")) return "QSFP-DD";
  if (t.includes("qsfp56")) return "QSFP56";
  if (t.includes("qsfp28")) return "QSFP28";
  if (t.includes("qsfpp")) return "QSFP+";
  if (t.includes("osfp")) return "OSFP";
  if (t.includes("sfp56")) return "SFP56";
  if (t.includes("sfp28")) return "SFP28";
  if (t.includes("sfpp")) return "SFP+";
  if (t.includes("sfp")) return "SFP";
  return "ottica";
}

/** Watt massimi per porta della classe PoE (norma IEEE); null se la classe non è nota. */
export function wattPoe(poe: string | null): number | null {
  if (!poe) return null;
  if (poe.includes("802.3af")) return 15;
  if (poe.includes("802.3at")) return 30;
  if (poe.startsWith("type3")) return 60;
  if (poe.startsWith("type4")) return 90;
  return null;
}

/** Nome corrente della classe PoE: `PoE`, `PoE+`, `PoE++`. */
export function nomePoe(poe: string | null): string | null {
  if (!poe) return null;
  if (poe.includes("802.3af")) return "PoE";
  if (poe.includes("802.3at")) return "PoE+";
  if (poe.includes("802.3bt")) return "PoE++";
  return "PoE";
}

/** Testo normalizzato per i confronti: maiuscolo, solo lettere e cifre (`USW-Pro-48-PoE` → `USWPRO48POE`). */
export function normalizza(s: string | null | undefined): string {
  return (s ?? "").toUpperCase().replace(/\+/g, "PLUS").replace(/[^A-Z0-9]/g, "");
}
