"use client";

/**
 * «ESET → Patch» (02/12/2026, Task E4): le patch mancanti per programma e versione d'arrivo, con le macchine; sotto, le
 * patch applicate da ESET che sono fallite negli ultimi 30 giorni. Sola lettura: le patch si applicano dalla console ESET.
 */
import { Fragment, useMemo, useState } from "react";
import { Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { categoriaPatch, livello } from "@/lib/integrations/eset-parole";
import type { PatchEset as DatiPatch, TestataEset as DatiTestata } from "@/lib/integrations/eset-pannello";
import { Filtro, Gravita, NomeMacchina, Scelte, StatoLettura, TestataEset, quando, useDatiEset } from "./pezzi";

type Vista = "tutte" | "sicurezza" | "riavvio";

export function PatchEsetPagina() {
  const { dati, errore } = useDatiEset<DatiPatch & { testata: DatiTestata }>("vista=patch");
  const [vista, setVista] = useState<Vista>("tutte");
  const [cerca, setCerca] = useState("");
  const [aperta, setAperta] = useState<string | null>(null);
  const mancanti = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return (dati?.mancanti ?? []).filter((p) => {
      if (vista === "sicurezza" && p.categoria !== "PATCH_CATEGORY_SECURITY_UPDATE") return false;
      if (vista === "riavvio" && !p.riavvio) return false;
      return !q || p.oggetto.toLowerCase().includes(q) || p.macchine.some((m) => m.toLowerCase().includes(q));
    });
  }, [dati, vista, cerca]);
  if (!dati) return <StatoLettura errore={errore} />;
  const intestazione = <TestataEset t={dati.testata} titolo="ESET · Patch" />;
  if (dati.vpm === false) {
    return <div className="space-y-4"><h1 className="sr-only">ESET — Patch</h1>{intestazione}
      <Vuoto titolo="Il patch management di ESET non è attivo su questo cliente" testo="Le patch mancanti le trova quel modulo di ESET: senza, non si sanno (non sono zero)." /></div>;
  }
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESET — Patch</h1>
      {intestazione}
      <Pannello titolo="Patch mancanti" conteggio={mancanti.length.toLocaleString("it-IT")}
        sottotitolo="Prima quelle di sicurezza, poi le più diffuse. Clic sulla riga per le macchine. Si applicano dalla console ESET."
        azioni={<div className="flex items-center gap-2"><Filtro valore={cerca} onCambia={setCerca} segnaposto="Cerca programma o macchina" /><EsportaElenco compatto titolo="Endpoint Security: patch mancanti" nomeFile="eset-patch-mancanti" righe={mancanti}
          filtri={[vista !== "tutte" && `Vista: ${vista === "sicurezza" ? "di sicurezza" : "chiedono il riavvio"}`, cerca.trim() && `Ricerca: ${cerca.trim()}`]}
          colonne={[
            { titolo: "Programma", valore: (p) => p.oggetto },
            { titolo: "Editore", valore: (p) => p.editore },
            { titolo: "Porta a", valore: (p) => p.porta_a },
            { titolo: "Categoria", valore: (p) => (p.categoria === "PATCH_CATEGORY_SECURITY_UPDATE" ? "sicurezza" : categoriaPatch(p.categoria)) },
            { titolo: "Gravità", valore: (p) => livello(p.gravita) },
            { titolo: "CVE chiuse", valore: (p) => p.cve, allinea: "dx" },
            { titolo: "Riavvio", valore: (p) => (p.riavvio ? "Sì" : "No") },
            { titolo: "Macchine", valore: (p) => p.macchine.length, allinea: "dx" },
            { titolo: "Uscita il", valore: (p) => (p.uscita_il ? quando(p.uscita_il, false) : "") },
          ]}
          colonneCsv={[
            { titolo: "Programma", valore: (p) => p.oggetto },
            { titolo: "Editore", valore: (p) => p.editore },
            { titolo: "Porta a", valore: (p) => p.porta_a },
            { titolo: "Categoria", valore: (p) => (p.categoria === "PATCH_CATEGORY_SECURITY_UPDATE" ? "sicurezza" : categoriaPatch(p.categoria)) },
            { titolo: "Gravità", valore: (p) => livello(p.gravita) },
            { titolo: "CVE chiuse", valore: (p) => p.cve },
            { titolo: "Riavvio", valore: (p) => (p.riavvio ? "Sì" : "No") },
            { titolo: "Numero di macchine", valore: (p) => p.macchine.length },
            { titolo: "Macchine", valore: (p) => p.macchine.join(", ") },
            { titolo: "Uscita il", valore: (p) => (p.uscita_il ? quando(p.uscita_il, false) : "") },
          ]} /></div>} corpoClassName="p-0">
        <div className="border-b px-3.5 py-2">
          <Scelte voci={[["tutte", "Tutte"], ["sicurezza", "Di sicurezza"], ["riavvio", "Chiedono il riavvio"]]} valore={vista} onCambia={setVista} />
        </div>
        {mancanti.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Nessuna patch mancante con questi filtri.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Programma</TableHead><TableHead>Porta a</TableHead><TableHead>Categoria</TableHead><TableHead>Gravità</TableHead><TableHead>CVE chiuse</TableHead><TableHead>Riavvio</TableHead><TableHead>Macchine</TableHead><TableHead>Uscita il</TableHead></TableRow></TableHeader>
            <TableBody>
              {mancanti.map((p) => {
                const k = `${p.oggetto}\u0000${p.editore ?? ""}\u0000${p.porta_a ?? ""}`;
                return (
                  <Fragment key={k}>
                    <TableRow className="cursor-pointer" onClick={() => setAperta(aperta === k ? null : k)}>
                      <TableCell className="max-w-[380px] truncate" title={p.oggetto}>{aperta === k ? "▾ " : "▸ "}{p.oggetto}{p.editore && !p.oggetto.endsWith(p.editore) && <span className="text-muted-foreground"> · {p.editore}</span>}</TableCell>
                      <TableCell className="whitespace-nowrap">{p.porta_a ?? "—"}</TableCell>
                      <TableCell>{p.categoria === "PATCH_CATEGORY_SECURITY_UPDATE" ? <b>sicurezza</b> : categoriaPatch(p.categoria)}</TableCell>
                      <TableCell><Gravita g={p.gravita} /></TableCell>
                      <TableCell className="tabular-nums">{p.cve || "—"}</TableCell>
                      <TableCell>{p.riavvio ? "sì" : "no"}</TableCell>
                      <TableCell className="tabular-nums">{p.macchine.length}</TableCell>
                      <TableCell className="whitespace-nowrap">{quando(p.uscita_il, false)}</TableCell>
                    </TableRow>
                    {aperta === k && <TableRow className="bg-muted/30 hover:bg-muted/30"><TableCell colSpan={8} className="text-[13px]">{p.macchine.join(", ")}</TableCell></TableRow>}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Pannello>
      <Pannello titolo="Applicate e fallite" conteggio={dati.fallite.length}
        azioni={<EsportaElenco compatto titolo="Endpoint Security: patch fallite negli ultimi 30 giorni" nomeFile="eset-patch-fallite" righe={dati.fallite}
          colonne={[
            { titolo: "Quando", valore: (f) => (f.iniziata ? quando(f.iniziata) : "") },
            { titolo: "Macchina", valore: (f) => f.macchina },
            { titolo: "Programma", valore: (f) => f.oggetto },
            { titolo: "Da", valore: (f) => f.da_versione },
            { titolo: "A", valore: (f) => f.a_versione },
            { titolo: "Esito", valore: (f) => f.esito },
          ]} />}
        sottotitolo="Patch che ESET ha provato ad applicare negli ultimi 30 giorni senza riuscirci." corpoClassName="p-0">
        {dati.fallite.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Nessuna patch fallita negli ultimi 30 giorni.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Macchina</TableHead><TableHead>Programma</TableHead><TableHead>Da</TableHead><TableHead>A</TableHead><TableHead>Esito</TableHead></TableRow></TableHeader>
            <TableBody>
              {dati.fallite.map((f, k) => (
                <TableRow key={k}>
                  <TableCell className="whitespace-nowrap">{quando(f.iniziata)}</TableCell>
                  <TableCell><NomeMacchina nome={f.macchina} hostId={f.host_id} /></TableCell>
                  <TableCell className="max-w-[320px] truncate">{f.oggetto}</TableCell>
                  <TableCell>{f.da_versione ?? "—"}</TableCell>
                  <TableCell>{f.a_versione ?? "—"}</TableCell>
                  <TableCell>{f.esito ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
