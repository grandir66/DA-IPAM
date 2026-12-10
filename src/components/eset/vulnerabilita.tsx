"use client";

/**
 * «ESET → Vulnerabilità» (02/12/2026, Task E4): le vulnerabilità viste dall'agente, per programma e versione, con la
 * patch che le chiude e da quanto sono aperte. Al clic, CVE per CVE con le macchine. Findings tiene la fonte ESET come
 * prima, accanto a Edge e Wazuh.
 */
import { Fragment, useMemo, useState } from "react";
import { Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { livello, ORDINE_LIVELLO } from "@/lib/integrations/eset-parole";
import type { DettaglioVuln, GruppoVuln, TestataEset as DatiTestata } from "@/lib/integrations/eset-pannello";
import { Filtro, Gravita, NomeMacchina, Scelte, StatoLettura, TestataEset, giorniDa, quando, useDatiEset } from "./pezzi";

type Vista = "tutte" | "alte" | "kev" | "senza_patch";

export function VulnerabilitaEset() {
  const { dati, errore } = useDatiEset<{ testata: DatiTestata; gruppi: GruppoVuln[] }>("vista=vulnerabilita");
  const [vista, setVista] = useState<Vista>("tutte");
  const [cerca, setCerca] = useState("");
  const [aperto, setAperto] = useState<string | null>(null);
  const gruppi = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return (dati?.gruppi ?? []).filter((g) => {
      if (vista === "alte" && ORDINE_LIVELLO[livello(g.gravita)] > ORDINE_LIVELLO.alta) return false;
      if (vista === "kev" && g.kev === 0) return false;
      if (vista === "senza_patch" && g.patch) return false;
      return !q || g.oggetto.toLowerCase().includes(q) || g.cve.some((c) => c.toLowerCase().includes(q));
    });
  }, [dati, vista, cerca]);
  if (!dati) return <StatoLettura errore={errore} />;
  const intestazione = <TestataEset t={dati.testata} titolo="ESET · Vulnerabilità" />;
  if (dati.testata.vpm === false) {
    return <div className="space-y-4"><h1 className="sr-only">ESET — Vulnerabilità</h1>{intestazione}
      <Vuoto titolo="Il patch management di ESET non è attivo su questo cliente" testo="Le vulnerabilità delle postazioni le trova quel modulo di ESET: senza, non si sanno (non sono zero)." /></div>;
  }
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESET — Vulnerabilità</h1>
      {intestazione}
      <Pannello titolo="Vulnerabilità per programma" conteggio={gruppi.length.toLocaleString("it-IT")}
        sottotitolo="Dalle più diffuse. Clic sul programma per le CVE e le macchine."
        azioni={<div className="flex items-center gap-2"><Filtro valore={cerca} onCambia={setCerca} segnaposto="Cerca programma o CVE" /><EsportaElenco compatto titolo="Endpoint Security: vulnerabilità per programma" nomeFile="eset-vulnerabilita" righe={gruppi}
          filtri={[vista !== "tutte" && `Vista: ${{ alte: "alte e critiche", kev: "sfruttate (KEV)", senza_patch: "senza patch" }[vista]}`, cerca.trim() && `Ricerca: ${cerca.trim()}`]}
          colonne={[
            { titolo: "Programma", valore: (g) => g.oggetto },
            { titolo: "Versione", valore: (g) => g.versione },
            { titolo: "Editore", valore: (g) => g.editore },
            { titolo: "Gravità", valore: (g) => livello(g.gravita) },
            { titolo: "CVE", valore: (g) => (g.cve.length <= 3 ? g.cve.join(", ") : `${g.cve.slice(0, 3).join(", ")} e altre ${g.cve.length - 3}`) },
            { titolo: "Sfruttate (KEV)", valore: (g) => g.kev, allinea: "dx" },
            { titolo: "Con exploit", valore: (g) => g.exploit, allinea: "dx" },
            { titolo: "Macchine", valore: (g) => g.macchine, allinea: "dx" },
            { titolo: "Patch", valore: (g) => (g.patch ? `sì${g.porta_a ? `, porta a ${g.porta_a}` : ""}${g.riavvio === true ? ", con riavvio" : ""}` : "nessuna") },
            { titolo: "Aperta da (giorni)", valore: (g) => (g.aperta_dal ? giorniDa(g.aperta_dal) : null), allinea: "dx" },
          ]}
          colonneCsv={[
            { titolo: "Programma", valore: (g) => g.oggetto },
            { titolo: "Versione", valore: (g) => g.versione },
            { titolo: "Editore", valore: (g) => g.editore },
            { titolo: "Gravità", valore: (g) => livello(g.gravita) },
            { titolo: "Numero di CVE", valore: (g) => g.cve.length },
            { titolo: "CVE", valore: (g) => g.cve.join(", ") },
            { titolo: "Sfruttate (KEV)", valore: (g) => g.kev },
            { titolo: "Con exploit", valore: (g) => g.exploit },
            { titolo: "Macchine", valore: (g) => g.macchine },
            { titolo: "Patch disponibile", valore: (g) => (g.patch ? "Sì" : "No") },
            { titolo: "Porta a", valore: (g) => g.porta_a },
            { titolo: "Riavvio", valore: (g) => (g.riavvio === true ? "Sì" : g.riavvio === false ? "No" : "") },
            { titolo: "Aperta dal", valore: (g) => g.aperta_dal },
          ]} /></div>} corpoClassName="p-0">
        <div className="border-b px-3.5 py-2">
          <Scelte voci={[["tutte", "Tutte"], ["alte", "Alte e critiche"], ["kev", "Sfruttate (KEV)"], ["senza_patch", "Senza patch"]]} valore={vista} onCambia={setVista} />
        </div>
        {gruppi.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Niente con questi filtri.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Programma</TableHead><TableHead>Gravità</TableHead><TableHead>CVE</TableHead><TableHead>Macchine</TableHead><TableHead>Patch</TableHead><TableHead>Aperta da</TableHead></TableRow></TableHeader>
            <TableBody>
              {gruppi.map((g) => {
                const k = `${g.oggetto}\u0000${g.versione}`;
                return (
                  <Fragment key={k}>
                    <TableRow className="cursor-pointer" onClick={() => setAperto(aperto === k ? null : k)}>
                      <TableCell className="max-w-[420px] truncate" title={`${g.oggetto} ${g.versione}`}>{aperto === k ? "▾ " : "▸ "}{g.oggetto} <span className="text-muted-foreground">{g.versione}</span>{g.editore && <span className="text-muted-foreground"> · {g.editore}</span>}</TableCell>
                      <TableCell><Gravita g={g.gravita} /></TableCell>
                      <TableCell className="whitespace-nowrap">{g.cve.length === 1 ? <span className="font-mono text-[13px]">{g.cve[0]}</span> : `${g.cve.length} CVE`}{g.kev > 0 && <> · <b>{g.kev} KEV</b></>}{g.exploit > 0 && <span className="text-muted-foreground"> · {g.exploit} con exploit</span>}</TableCell>
                      <TableCell className="tabular-nums">{g.macchine}</TableCell>
                      <TableCell className="whitespace-nowrap">{g.patch ? <>✓ {g.porta_a ?? "disponibile"}{g.riavvio === true ? ", con riavvio" : g.riavvio === false ? ", senza riavvio" : ""}</> : <span className="text-muted-foreground">nessuna patch</span>}</TableCell>
                      <TableCell className="whitespace-nowrap">{g.aperta_dal ? `${giorniDa(g.aperta_dal)} giorni` : "—"}</TableCell>
                    </TableRow>
                    {aperto === k && <TableRow className="bg-muted/30 hover:bg-muted/30"><TableCell colSpan={6}><DettaglioProgramma oggetto={g.oggetto} versione={g.versione} /></TableCell></TableRow>}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}

function DettaglioProgramma({ oggetto, versione }: { oggetto: string; versione: string }) {
  const { dati, errore } = useDatiEset<{ cve: DettaglioVuln[] }>(`vista=vulnerabilita&oggetto=${encodeURIComponent(oggetto)}&versione=${encodeURIComponent(versione)}`);
  if (!dati) return <p className="text-[13px] text-muted-foreground">{errore ?? "Lettura in corso…"}</p>;
  return (
    <ul className="space-y-1.5 text-[13px]">
      {dati.cve.map((c) => (
        <li key={c.cve} className="flex flex-wrap items-baseline gap-x-2">
          <a href={`https://nvd.nist.gov/vuln/detail/${c.cve}`} target="_blank" rel="noreferrer" className="font-mono text-cian-testo hover:underline">{c.cve}</a>
          <Gravita g={c.gravita} />
          {c.cvss != null && <span>CVSS {c.cvss.toFixed(1)}</span>}
          {c.kev && <b>KEV</b>}
          {c.exploit && <span>exploit pubblico</span>}
          <span className="text-muted-foreground">su</span>
          {c.macchine.map((m, k) => (
            <span key={k}><NomeMacchina nome={m.nome} hostId={m.host_id} />{m.prima_vista && <span className="text-muted-foreground"> (dal {quando(m.prima_vista, false)})</span>}{k < c.macchine.length - 1 ? "," : ""}</span>
          ))}
        </li>
      ))}
    </ul>
  );
}
