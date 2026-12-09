"use client";

/**
 * «ESET → Incidenti e rilevamenti» (02/12/2026, Task E4). Un elenco solo, come deciso il 01/12: incidenti, rilevamenti e
 * siti pericolosi bloccati («basta visualizzare gli incidenti, poi si consulterà nel dettaglio»). Il dettaglio al clic.
 */
import { Fragment, useMemo, useState } from "react";
import { Pannello } from "@/components/shared/console";
import { EsportaElenco } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { livello, ORDINE_LIVELLO, STATI_INCIDENTE_APERTI, statoIncidente, tipoRilevamento } from "@/lib/integrations/eset-parole";
import type { RigaRecente, TestataEset as DatiTestata } from "@/lib/integrations/eset-pannello";
import { Filtro, Gravita, NomeMacchina, Scelte, StatoLettura, TestataEset, quando, useDatiEset } from "./pezzi";

type Tipo = "tutti" | "incidenti" | "aperti" | "siti" | "altri";
type Soglia = "tutte" | "alta" | "media";

export function IncidentiEset() {
  const { dati, errore } = useDatiEset<{ testata: DatiTestata; righe: RigaRecente[] }>("vista=incidenti");
  const [tipo, setTipo] = useState<Tipo>("tutti");
  const [soglia, setSoglia] = useState<Soglia>("tutte");
  const [cerca, setCerca] = useState("");
  const [aperta, setAperta] = useState<number | null>(null);
  const righe = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return (dati?.righe ?? []).filter((r) => {
      if (tipo === "incidenti" && !r.incidente) return false;
      if (tipo === "aperti" && !(r.incidente && (STATI_INCIDENTE_APERTI as readonly string[]).includes(r.stato ?? ""))) return false;
      if (tipo === "siti" && r.categoria !== "DETECTION_CATEGORY_WEB_ACCESS") return false;
      if (tipo === "altri" && (r.incidente || r.categoria === "DETECTION_CATEGORY_WEB_ACCESS")) return false;
      if (soglia !== "tutte" && ORDINE_LIVELLO[livello(r.gravita)] > ORDINE_LIVELLO[soglia]) return false;
      return !q || [r.cosa, r.macchina, r.oggetto, r.utente, r.processo].some((x) => x?.toLowerCase().includes(q));
    });
  }, [dati, tipo, soglia, cerca]);
  if (!dati) return <StatoLettura errore={errore} />;
  const mostrate = righe.slice(0, 500);
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESET — Incidenti e rilevamenti</h1>
      <TestataEset t={dati.testata} titolo="ESET · Incidenti e rilevamenti" />
      <Pannello titolo="Incidenti e rilevamenti" conteggio={righe.length.toLocaleString("it-IT")}
        sottotitolo="Gli incidenti di ESET e i rilevamenti degli ultimi 90 giorni, dal più recente. Clic sulla riga per il dettaglio."
        azioni={<div className="flex items-center gap-2"><Filtro valore={cerca} onCambia={setCerca} segnaposto="Cerca nome, macchina, indirizzo, utente" /><EsportaElenco compatto titolo="Endpoint Security: incidenti e rilevamenti (ultimi 90 giorni)" nomeFile="eset-incidenti" righe={righe}
          ordinamento="Dal più recente"
          filtri={[
            tipo !== "tutti" && `Tipo: ${{ incidenti: "incidenti", aperti: "incidenti aperti", siti: "siti bloccati", altri: "altri rilevamenti" }[tipo]}`,
            soglia !== "tutte" && `Gravità: ${soglia === "alta" ? "alta e critica" : "da media in su"}`,
            cerca.trim() && `Ricerca: ${cerca.trim()}`,
          ]}
          colonne={[
            { titolo: "Quando", valore: (r) => (r.quando ? quando(r.quando) : "") },
            { titolo: "Cosa", valore: (r) => r.cosa },
            { titolo: "Tipo", valore: (r) => (r.incidente ? "Incidente" : tipoRilevamento(r.categoria)) },
            { titolo: "Macchina", valore: (r) => r.macchina },
            { titolo: "Gravità", valore: (r) => livello(r.gravita) },
            { titolo: "Stato o risposta", valore: (r) => (r.incidente ? statoIncidente(r.stato) : r.risposta) },
            { titolo: "Utente", valore: (r) => r.utente },
          ]}
          colonneCsv={[
            { titolo: "Quando", valore: (r) => (r.quando ? quando(r.quando) : "") },
            { titolo: "Cosa", valore: (r) => r.cosa },
            { titolo: "Tipo", valore: (r) => (r.incidente ? "Incidente" : tipoRilevamento(r.categoria)) },
            { titolo: "Macchina", valore: (r) => r.macchina },
            { titolo: "Gravità", valore: (r) => livello(r.gravita) },
            { titolo: "Stato o risposta", valore: (r) => (r.incidente ? statoIncidente(r.stato) : r.risposta) },
            { titolo: "Utente", valore: (r) => r.utente },
            { titolo: "Oggetto o indirizzo", valore: (r) => r.oggetto },
            { titolo: "Processo", valore: (r) => r.processo },
            { titolo: "Descrizione", valore: (r) => r.descrizione },
            { titolo: "MITRE ATT&CK", valore: (r) => r.mitre.join(" · ") },
          ]} /></div>}
        corpoClassName="p-0"
        piede={righe.length > mostrate.length ? `Mostrate le prime ${mostrate.length} di ${righe.length}: restringi coi filtri.` : undefined}>
        <div className="flex flex-wrap items-center gap-3 border-b px-3.5 py-2">
          <Scelte voci={[["tutti", "Tutti"], ["incidenti", "Incidenti"], ["aperti", "Incidenti aperti"], ["siti", "Siti bloccati"], ["altri", "Altri rilevamenti"]]} valore={tipo} onCambia={setTipo} />
          <Scelte voci={[["tutte", "Ogni gravità"], ["alta", "Alta e critica"], ["media", "Da media in su"]]} valore={soglia} onCambia={setSoglia} />
        </div>
        {mostrate.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Niente con questi filtri.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Cosa</TableHead><TableHead>Tipo</TableHead><TableHead>Macchina</TableHead><TableHead>Gravità</TableHead><TableHead>Stato o risposta</TableHead></TableRow></TableHeader>
            <TableBody>
              {mostrate.map((r, k) => (
                <Fragment key={k}>
                  <TableRow className="cursor-pointer" onClick={() => setAperta(aperta === k ? null : k)}>
                    <TableCell className="whitespace-nowrap">{quando(r.quando)}</TableCell>
                    <TableCell className="max-w-[420px] truncate" title={r.cosa}>{aperta === k ? "▾ " : "▸ "}{r.cosa}</TableCell>
                    <TableCell>{r.incidente ? <b>Incidente</b> : tipoRilevamento(r.categoria)}</TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}><NomeMacchina nome={r.macchina} hostId={r.host_id} /></TableCell>
                    <TableCell><Gravita g={r.gravita} /></TableCell>
                    <TableCell className="max-w-[220px] truncate">{r.incidente ? statoIncidente(r.stato) : (r.risposta ?? "—")}</TableCell>
                  </TableRow>
                  {aperta === k && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={6}>
                        <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-1 text-[13px]">
                          {r.descrizione && <><dt className="text-muted-foreground">{r.incidente ? "Descrizione" : "Tipo"}</dt><dd className="whitespace-pre-wrap">{r.descrizione}</dd></>}
                          {r.oggetto && <><dt className="text-muted-foreground">Oggetto o indirizzo</dt><dd className="break-all font-mono">{r.oggetto}</dd></>}
                          {r.processo && <><dt className="text-muted-foreground">Processo</dt><dd className="break-all font-mono">{r.processo}</dd></>}
                          {r.utente && <><dt className="text-muted-foreground">Utente</dt><dd>{r.utente}</dd></>}
                          {r.mitre.length > 0 && <><dt className="text-muted-foreground">MITRE ATT&amp;CK</dt><dd className="font-mono">{r.mitre.join(" · ")}</dd></>}
                          <dt className="text-muted-foreground">Dove guardare</dt><dd>Il dettaglio completo sta nella console ESET.</dd>
                        </dl>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
