/**
 * Regola di correzione di NemesIIS (CVE-2026-142748), dai build corretti di `System.Web.dll` che Microsoft elenca
 * nell'avviso MSRC (riassunti su https://nemesiis.org, letti il 14/12/2026). Un server è corretto quando OGNI copia della
 * DLL è al build indicato o oltre e il server è stato riavviato. Windows Server 2012 e 2012 R2 non hanno correzione.
 * Modulo puro: lo provano i test con le forme vere delle versioni.
 */

export const FONTE_NEMESIIS = "https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-142748";

export type Esito = "colpito" | "corretto" | "da_riavviare" | "non_riguarda" | "senza_correzione" | "non_si_sa";

export interface LetturaWindows {
  /** CurrentBuildNumber del registro, es. "17763". */
  build: string | null;
  /** Caption del sistema, es. "Microsoft Windows Server 2019 Standard". */
  sistema: string | null;
  iis: boolean;
  /** Versioni delle copie di System.Web.dll trovate, nella forma «4.8.4797.0». */
  systemWeb: { percorso: string; versione: string }[];
  riavvioInSospeso: boolean;
}

export interface Verdetto {
  esito: Esito;
  motivo: string;
  /** Cosa fare, in una riga; null se non c'è niente da fare. */
  rimedio: string | null;
}

/** KB per build di Windows e linea di .NET (4.8.1, 4.8, 4.7 = da 4.6.2 a 4.7.2). */
const KB: Record<string, Partial<Record<"4.8.1" | "4.8" | "4.7", string>>> = {
  "26100": { "4.8.1": "KB5137282" },
  "20348": { "4.8.1": "KB5137284", "4.8": "KB5137287" },
  "17763": { "4.8": "KB5137289", "4.7": "KB5137290" },
  "14393": { "4.8": "KB5137295", "4.7": "KB5134786" },
  "26300": { "4.8.1": "KB5137299" },
  "28000": { "4.8.1": "KB5137297" },
  "26200": { "4.8.1": "KB5137282" },
  "19045": { "4.8.1": "KB5137285", "4.8": "KB5137288" },
  "19044": { "4.8.1": "KB5137285", "4.8": "KB5137288" },
};

/** Build minimo della copia 2.0 (.NET 3.5) per build di Windows. */
const MINIMO_20: Record<string, number> = { "26100": 9192, "20348": 9192, "26300": 9192, "28000": 9192, "26200": 9192, "22631": 9192, "19045": 9192, "19044": 9192, "17763": 9077, "14393": 8990 };

function parti(v: string): number[] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? m.slice(1).map(Number) : null;
}

/** La linea di .NET 4 di una versione di System.Web e il suo minimo corretto. */
function linea4(p: number[], build: string | null): { linea: "4.8.1" | "4.8" | "4.7"; minimo: number[] } | null {
  if (p[0] !== 4) return null;
  if (p[1] === 8 && p[2] >= 9000) return { linea: "4.8.1", minimo: build === "26300" ? [4, 8, 10011, 0] : [4, 8, 9366, 0] };
  if (p[1] === 8 && p[2] >= 10000) return { linea: "4.8.1", minimo: [4, 8, 10011, 0] };
  if (p[1] === 8) return { linea: "4.8", minimo: [4, 8, 4813, 0] };
  if (p[1] === 7 || p[1] === 6) return { linea: "4.7", minimo: [4, 7, 4152, 0] };
  return null;
}

function minore(a: number[], b: number[]): boolean {
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

export function eWindows2012(sistema: string | null, build: string | null): boolean {
  return build === "9200" || build === "9600" || /\b2012\b/.test(sistema ?? "");
}

export function verdettoNemesiis(l: LetturaWindows): Verdetto {
  if (!l.iis) return { esito: "non_riguarda", motivo: "IIS non è installato", rimedio: null };
  if (eWindows2012(l.sistema, l.build)) {
    return { esito: "senza_correzione", motivo: "Windows 2012: Microsoft non pubblica la correzione", rimedio: "Togliere il server da internet o spegnere i siti ASP.NET; migrare a una versione di Windows supportata" };
  }
  if (l.systemWeb.length === 0) return { esito: "non_riguarda", motivo: "Nessun System.Web.dll: niente ASP.NET classico", rimedio: null };
  const vecchie: string[] = [];
  const linee = new Set<"4.8.1" | "4.8" | "4.7">();
  let lette = 0;
  for (const c of l.systemWeb) {
    const p = parti(c.versione);
    if (!p) continue;
    if (p[0] === 2) {
      const min = l.build ? MINIMO_20[l.build] : undefined;
      if (min == null) continue;
      lette++;
      if (p[3] < min) vecchie.push(`${c.versione} (serve 2.0.50727.${min})`);
      continue;
    }
    const l4 = linea4(p, l.build);
    if (!l4) continue;
    lette++;
    linee.add(l4.linea);
    if (minore(p, l4.minimo)) vecchie.push(`${c.versione} (serve ${l4.minimo.join(".")})`);
  }
  if (lette === 0) return { esito: "non_si_sa", motivo: `Versioni di System.Web non riconosciute per il build ${l.build ?? "?"}`, rimedio: null };
  const kb = [...linee].map((x) => (l.build ? KB[l.build]?.[x] : undefined)).filter(Boolean) as string[];
  const quale = kb.length ? `Installare ${[...new Set(kb)].join(" e ")}` : "Installare l'aggiornamento di dicembre 2026 di .NET Framework per questa versione di Windows";
  if (vecchie.length) {
    return { esito: "colpito", motivo: `System.Web.dll non corretto: ${vecchie.slice(0, 2).join("; ")}`, rimedio: `${quale}, poi riavviare il server e cambiare le machineKey di ASP.NET` };
  }
  if (l.riavvioInSospeso) return { esito: "da_riavviare", motivo: "Correzione installata, riavvio in sospeso", rimedio: "Riavviare il server: fino ad allora IIS usa la DLL vecchia" };
  return { esito: "corretto", motivo: `System.Web.dll al build corretto (${l.systemWeb.map((c) => c.versione).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2).join(", ")})`, rimedio: null };
}
