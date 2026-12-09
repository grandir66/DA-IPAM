"use client";

/**
 * «Esporta»: il pulsante dei report degli elenchi (Riccardo, 08/12/2026). Uno per elenco, nella sua intestazione.
 *
 * La pagina dichiara le colonne una per una (mai «tutte quelle della tabella»: password, community e chiavi non
 * escono) e passa le righe che sta mostrando, già filtrate e ordinate: tutte, non solo la pagina visibile.
 * `righe` può essere una funzione, anche asincrona: i dati si leggono al clic, l'apertura della pagina non paga niente.
 */
import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useEAdmin } from "@/hooks/use-e-admin";
import { parseDbDate } from "@/lib/db-date";
import { csvReport } from "@/lib/report/csv";
import { giornoPerFile } from "@/lib/report/tipi";

export interface ColonnaEsporta<T> {
  titolo: string;
  valore: (riga: T) => string | number | null | undefined;
  /** Numeri e conteggi a destra. */
  allinea?: "dx";
  /** Valori tecnici in monospazio: IP, MAC, CIDR, porte. */
  mono?: boolean;
}

export interface EsportaElencoProps<T> {
  /** Titolo del report: «Apparati», «Host della rete 192.168.1.0/24». */
  titolo: string;
  /** Base del nome del file: minuscole, cifre e trattini. */
  nomeFile: string;
  colonne: ColonnaEsporta<T>[];
  /** Colonne del CSV, se più di quelle del PDF: il foglio non ha il limite di larghezza della pagina (Riccardo, 08/12/2026: «il CSV deve essere il più completo possibile»). */
  colonneCsv?: ColonnaEsporta<T>[];
  /** Le righe filtrate e ordinate, o la funzione che le legge al clic. */
  righe: T[] | (() => T[] | Promise<T[]>);
  /** Riduce le righe del solo PDF quando l'elenco intero non ci sta (Riccardo, 10/12/2026: CVE di Aggiornamenti accorpate a critiche e alte). Il CSV resta intero. */
  righePdf?: (righe: T[]) => T[];
  /** Si scrive fra i filtri del PDF quando `righePdf` ha tolto righe. */
  notaPdf?: string;
  /** Filtri attivi, come si leggono: «Stato: in linea». I vuoti si scartano. */
  filtri?: Array<string | null | undefined | false>;
  /** Ordinamento attivo, come si legge: «Nome, crescente». */
  ordinamento?: string | null;
  /** Scarichi propri della pagina, in coda al menu (Riccardo, 09/12/2026: «un solo Esporta»): il foglio di ogni campo, il tracciato ITAM/NIS2. */
  altreVoci?: VoceEsporta[];
  /** Solo l'icona, per le intestazioni strette. */
  compatto?: boolean;
  className?: string;
}

export interface VoceEsporta {
  etichetta: string;
  /** Mezza riga in grigio accanto all'etichetta. */
  nota?: string;
  azione: () => void | Promise<void>;
}

const MAX_PDF = 5000;

/** Scarica un file che compone il server (CSV già pronti delle singole pagine): errore a schermo, mai un file vuoto. */
export async function scaricaDalServer(url: string, opz?: { corpo?: unknown; nomeRipiego?: string }): Promise<void> {
  const res = await fetch(url, opz?.corpo === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opz.corpo),
  });
  if (!res.ok) {
    const errore = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errore?.error ?? `il server ha risposto ${res.status}`);
  }
  const blob = await res.blob();
  const indirizzo = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = indirizzo;
  a.download = nomeDaRisposta(res, opz?.nomeRipiego ?? "esportazione.csv");
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(indirizzo);
}

function nomeDaRisposta(res: Response, ripiego: string): string {
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? ripiego;
}

export function EsportaElenco<T>({ titolo, nomeFile, colonne: colonnePdf, colonneCsv, righe, righePdf, notaPdf, filtri, ordinamento, altreVoci, compatto, className }: EsportaElencoProps<T>) {
  const eAdmin = useEAdmin();
  const [inCorso, setInCorso] = useState<"csv" | "pdf" | "altra" | null>(null);

  async function eseguiVoce(voce: VoceEsporta) {
    if (inCorso) return;
    setInCorso("altra");
    try {
      await voce.azione();
    } catch (e) {
      toast.error(e instanceof Error ? `Esportazione non riuscita: ${e.message}` : "Esportazione non riuscita");
    } finally {
      setInCorso(null);
    }
  }

  async function esporta(formato: "csv" | "pdf") {
    if (inCorso) return;
    setInCorso(formato);
    try {
      const tutte = typeof righe === "function" ? await righe() : righe;
      const dati = formato === "pdf" && righePdf ? righePdf(tutte) : tutte;
      const ridotto = dati.length < tutte.length;
      if (formato === "pdf" && dati.length > MAX_PDF) {
        toast.error(`Il PDF arriva a ${MAX_PDF.toLocaleString("it-IT")} righe, qui sono ${dati.length.toLocaleString("it-IT")}: restringi i filtri o scarica il CSV.`);
        return;
      }
      const colonne = formato === "csv" && colonneCsv ? colonneCsv : colonnePdf;
      const celle = dati.map((r) => colonne.map((c) => {
        const v = c.valore(r);
        if (v === null || v === undefined || v === "") return null;
        return typeof v === "number" ? (Number.isFinite(v) ? v : null) : String(v).slice(0, 4000);
      }));
      let blob: Blob;
      let nome: string;
      if (formato === "csv") {
        // Il CSV si compone qui: è solo testo, e un elenco di decine di migliaia di righe spedito al
        // server per farselo rimandare veniva rifiutato perché troppo grosso (413, 08/12/2026).
        blob = new Blob([csvReport(colonne.map((c) => ({ titolo: c.titolo })), celle)], { type: "text/csv;charset=utf-8" });
        nome = `${nomeFile}-${giornoPerFile(new Date())}.csv`;
      } else {
        const res = await fetch("/api/report/esporta", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            formato,
            titolo,
            nomeFile,
            filtri: [...(filtri ?? []), ridotto && notaPdf].filter((f): f is string => typeof f === "string" && f.trim() !== ""),
            ordinamento: ordinamento || undefined,
            colonne: colonne.map((c) => ({ titolo: c.titolo, allinea: c.allinea, mono: c.mono })),
            righe: celle,
          }),
        });
        if (!res.ok) {
          const errore = (await res.json().catch(() => null)) as { error?: string } | null;
          toast.error(errore?.error ?? `Esportazione non riuscita (${res.status})`);
          return;
        }
        blob = await res.blob();
        nome = nomeDaRisposta(res, `${nomeFile}.pdf`);
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${formato === "pdf" ? "PDF" : "CSV"} scaricato: ${dati.length.toLocaleString("it-IT")} ${dati.length === 1 ? "riga" : "righe"}`);
    } catch (e) {
      toast.error(e instanceof Error ? `Esportazione non riuscita: ${e.message}` : "Esportazione non riuscita");
    } finally {
      setInCorso(null);
    }
  }

  const titoloPulsante = !eAdmin
    ? "Le esportazioni le scarica solo un amministratore"
    : "Scarica l'elenco che vedi, con i filtri attivi: tutte le righe, non solo questa pagina";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size={compatto ? "icon" : "sm"} disabled={!eAdmin || inCorso !== null} title={titoloPulsante} aria-label="Esporta l'elenco" className={className}>
            <Download className={compatto ? "h-4 w-4" : "h-4 w-4 mr-1.5"} />
            {!compatto && (inCorso ? "Esporto…" : "Esporta")}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem onClick={() => void esporta("pdf")}>
          <FileText className="h-4 w-4 mr-2" />
          <span>PDF <span className="text-muted-foreground">— report da leggere o stampare</span></span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void esporta("csv")}>
          <FileSpreadsheet className="h-4 w-4 mr-2" />
          <span>CSV <span className="text-muted-foreground">— si apre in Excel</span></span>
        </DropdownMenuItem>
        {(altreVoci ?? []).map((v) => (
          <DropdownMenuItem key={v.etichetta} onClick={() => void eseguiVoce(v)}>
            <FileSpreadsheet className="h-4 w-4 mr-2" />
            <span>{v.etichetta}{v.nota ? <span className="text-muted-foreground"> — {v.nota}</span> : null}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Data e ora italiane per una cella del report, da un valore del database (UTC): «08/12/2026 14:35». Vuoto se manca. */
export function dataOraReport(v: string | number | Date | null | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  const d = parseDbDate(v);
  if (Number.isNaN(d.getTime())) return typeof v === "string" ? v : "";
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d).replace(",", "");
}

/**
 * Tutte le righe di un elenco che il server dà a pagine: le legge una pagina dopo l'altra, al clic su «Esporta».
 * A pagine e non in un colpo solo perché ogni lettura tiene fermo il processo (SQLite è sincrono): fra una pagina
 * e l'altra il server serve anche gli altri.
 */
export async function leggiTuttePagine<T>(
  urlPagina: (pagina: number) => string,
  estrai: (json: unknown) => { righe: T[]; totale: number },
  maxPagine = 500,
): Promise<T[]> {
  const tutte: T[] = [];
  for (let pagina = 1; pagina <= maxPagine; pagina++) {
    const res = await fetch(urlPagina(pagina));
    if (!res.ok) throw new Error(`lettura dell'elenco non riuscita (${res.status})`);
    const { righe, totale } = estrai(await res.json());
    tutte.push(...righe);
    if (righe.length === 0 || tutte.length >= totale) break;
  }
  return tutte;
}

/**
 * Come `leggiTuttePagine`, per gli elenchi che il server dà con `limit` e `offset` senza dire il totale:
 * si va avanti finché torna qualcosa. Il passo è quello che il server concede davvero, non quello chiesto.
 */
export async function leggiAOffset<T>(urlDa: (offset: number, limite: number) => string, estrai: (json: unknown) => T[], limite = 200, maxRighe = 20000): Promise<T[]> {
  const tutte: T[] = [];
  while (tutte.length < maxRighe) {
    const res = await fetch(urlDa(tutte.length, limite), { cache: "no-store" });
    if (!res.ok) throw new Error(`lettura dell'elenco non riuscita (${res.status})`);
    const righe = estrai(await res.json());
    if (righe.length === 0) break;
    tutte.push(...righe);
    if (righe.length < Math.min(limite, 50)) break;
  }
  return tutte;
}

/** Una riga già fatta di celle, per gli elenchi che cambiano colonne secondo la vista. */
export type CelleElenco = Array<string | number | null>;

/** Colonna che legge la cella `i` di una riga `CelleElenco`. */
export function colonnaCella(titolo: string, i: number, opz?: { dx?: boolean; mono?: boolean }): ColonnaEsporta<CelleElenco> {
  return { titolo, valore: (r) => r[i] ?? null, allinea: opz?.dx ? "dx" : undefined, mono: opz?.mono };
}
