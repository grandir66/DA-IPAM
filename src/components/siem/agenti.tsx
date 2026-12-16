"use client";

/** «SIEM → Agenti» (05/12/2026, tavola oggetto 7): ogni agente col suo host di IPAM, stato, versione, allarmi e CVE. */
import { useMemo, useState } from "react";
import Link from "@/components/link";
import { IntestazionePagina, Pannello, Vuoto } from "@/components/shared/console";
import { EsportaElenco, dataOraReport } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AgenteSiem, RiepilogoAgenti } from "@/lib/siem/dati";
import { Cerca, Scelte, Stato, StatoLettura, daQuanto, num, useDatiSiem } from "./pezzi";

type Filtro = "tutti" | "scollegati" | "senza-host" | "vecchi" | "mai";

function StatoAgente({ stato }: { stato: string }) {
  if (stato === "active") return <Stato tono="ok" testo="attivo" />;
  if (stato === "disconnected") return <Stato tono="guasto" testo="scollegato" />;
  return <Stato tono="grigio" testo={stato === "pending" ? "in attesa" : "mai collegato"} />;
}

export function AgentiSiem() {
  const { dati, errore } = useDatiSiem<{ agenti: AgenteSiem[]; riepilogo: RiepilogoAgenti }>("vista=agenti");
  const [filtro, setFiltro] = useState<Filtro>("tutti");
  const [cerca, setCerca] = useState("");
  const righe = useMemo(() => {
    const t = cerca.toLowerCase();
    return (dati?.agenti ?? []).filter((a) => {
      if (filtro === "scollegati" && a.stato !== "disconnected") return false;
      if (filtro === "senza-host" && a.hostId !== null) return false;
      if (filtro === "vecchi" && !a.vecchia) return false;
      if (filtro === "mai" && (a.stato === "active" || a.stato === "disconnected")) return false;
      return !t || [a.nome, a.ip, a.hostNome, a.sistema, a.id].some((x) => (x ?? "").toLowerCase().includes(t));
    });
  }, [dati, filtro, cerca]);
  if (!dati) return <div className="space-y-4"><IntestazionePagina titolo="SIEM · Agenti" /><StatoLettura errore={errore} /></div>;
  const r = dati.riepilogo;
  return (
    <div className="space-y-4">
      <IntestazionePagina titolo="SIEM · Agenti" sottotitolo={`Gli agenti Wazuh e l'host di IPAM a cui sono legati (per nome, poi seriale; mai per IP). Versione più recente: ${r.recente?.replace(/^Wazuh /, "") ?? "—"}.`} />
      <div className="flex flex-wrap items-center gap-3">
        <Scelte<Filtro> voci={[["tutti", `Tutti ${num(r.totale)}`], ["scollegati", `Scollegati ${num(r.scollegati)}`], ["senza-host", `Senza host ${num(r.senzaHost)}`], ["vecchi", `Versione vecchia ${num(r.vecchi)}`], ["mai", `Mai collegati ${num(r.maiCollegati)}`]]} valore={filtro} onCambia={setFiltro} />
        <span className="ml-auto"><Cerca valore={cerca} onCerca={setCerca} segnaposto="nome, IP, host, sistema…" /></span>
      </div>
      <Pannello titolo="Agenti" conteggio={num(righe.length)} corpoClassName="p-0 max-h-[72vh] overflow-auto"
        azioni={<EsportaElenco<AgenteSiem> compatto titolo="SIEM: agenti Wazuh" nomeFile="siem-agenti" righe={righe}
          filtri={[
            filtro !== "tutti" && `Filtro: ${{ scollegati: "scollegati", "senza-host": "senza host", vecchi: "versione vecchia", mai: "mai collegati" }[filtro]}`,
            cerca.trim() && `Ricerca: ${cerca.trim()}`,
          ]}
          colonne={[
            { titolo: "Stato", valore: (a) => (a.stato === "active" ? "attivo" : a.stato === "disconnected" ? "scollegato" : a.stato === "pending" ? "in attesa" : "mai collegato") },
            { titolo: "Agente", valore: (a) => a.nome, mono: true },
            { titolo: "Numero", valore: (a) => a.id, mono: true },
            { titolo: "IP dell'agente", valore: (a) => a.ip, mono: true },
            { titolo: "Host in IPAM", valore: (a) => (a.hostId !== null ? a.hostNome : "nessun host") },
            { titolo: "Sistema", valore: (a) => a.sistema },
            { titolo: "Versione", valore: (a) => (a.versione ? a.versione.replace(/^Wazuh /, "") + (a.vecchia ? " (vecchia)" : "") : null) },
            { titolo: "Ultimo contatto", valore: (a) => dataOraReport(a.ultimoContatto) },
            { titolo: "Allarmi aperti", valore: (a) => a.allarmiAperti, allinea: "dx" },
            { titolo: "CVE critiche", valore: (a) => a.cveCritiche, allinea: "dx" },
            { titolo: "CVE alte", valore: (a) => a.cveAlte, allinea: "dx" },
          ]} />}>
        {righe.length === 0 ? <div className="p-3"><Vuoto titolo="Nessun agente" testo={r.totale === 0 ? "Wazuh non ha agenti per questo cliente, o la lettura degli agenti non è ancora girata." : "Nessun agente con questi filtri."} /></div> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stato</TableHead><TableHead>Agente</TableHead><TableHead>Host in IPAM</TableHead><TableHead>Sistema</TableHead>
                <TableHead>Versione</TableHead><TableHead>Ultimo contatto</TableHead><TableHead className="text-right">Allarmi aperti</TableHead><TableHead className="text-right">CVE critiche · alte</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {righe.map((a) => (
                <TableRow key={a.id}>
                  <TableCell><StatoAgente stato={a.stato} /></TableCell>
                  <TableCell className="font-mono text-[13px]">{a.nome ?? "—"} <span className="text-muted-foreground">#{a.id}</span></TableCell>
                  <TableCell className="text-[13.5px]">
                    {a.hostId !== null ? <><Link href={`/hosts/${a.hostId}`} className="text-cian-testo underline underline-offset-2">{a.hostNome}</Link> <span className="font-mono text-[13px] text-muted-foreground">{a.hostIp}</span></> : <Stato tono="da_verificare" testo="nessun host" />}
                  </TableCell>
                  <TableCell className="text-[13.5px]">{a.sistema ?? "—"}</TableCell>
                  <TableCell>{a.vecchia ? <Stato tono="attenzione" testo={a.versione?.replace(/^Wazuh /, "") ?? ""} /> : <span className="font-mono text-[13px]">{a.versione?.replace(/^Wazuh /, "") ?? "—"}</span>}</TableCell>
                  <TableCell className="whitespace-nowrap text-[13px]">{a.stato === "active" ? "adesso" : daQuanto(a.ultimoContatto)}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">{a.allarmiAperti ? <Link href="/security-alerts" className="underline underline-offset-2">{num(a.allarmiAperti)}</Link> : "0"}</TableCell>
                  <TableCell className="text-right font-mono text-[13px]">
                    {a.cveCritiche + a.cveAlte > 0 ? <Link href={`/siem/vulnerabilita?agente=${a.id}`} className="underline underline-offset-2">{num(a.cveCritiche)} · {num(a.cveAlte)}</Link> : "0 · 0"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
