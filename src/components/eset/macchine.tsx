"use client";

/**
 * «ESET → Macchine» (02/12/2026, Task E4): le macchine viste da ESET, con l'host di IPAM a cui sono agganciate, lo stato
 * dell'agente e i conti di vulnerabilità, patch e incidenti; sotto, gli host che IPAM vede senza ESET (riquadro
 * «Copertura»). Le macchine da abbinare a mano restano in Findings, dove c'erano già.
 */
import { Fragment, useMemo, useState } from "react";
import Link from "@/components/link";
import { Pannello } from "@/components/shared/console";
import { EsportaElenco } from "@/components/shared/esporta-elenco";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { statoMacchina } from "@/lib/integrations/eset-parole";
import type { MacchineEset as DatiMacchine, TestataEset as DatiTestata } from "@/lib/integrations/eset-pannello";
import { Filtro, NomeMacchina, Scelte, StatoLettura, TestataEset, daQuanto, quando, useDatiEset } from "./pezzi";

type Vista = "tutte" | "problemi" | "mute" | "non_agganciate" | "ferme";
const ETICHETTE_VISTA: Record<Vista, string> = { tutte: "attive", problemi: "con problemi", mute: "non si sentono da 7 giorni", non_agganciate: "senza host", ferme: "ferme o uscite" };

export function MacchineEsetPagina() {
  const { dati, errore } = useDatiEset<DatiMacchine & { testata: DatiTestata }>("vista=macchine");
  const [vista, setVista] = useState<Vista>("tutte");
  const [cerca, setCerca] = useState("");
  const [aperta, setAperta] = useState<string | null>(null);
  const macchine = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    return (dati?.macchine ?? []).filter((m) => {
      if (vista === "problemi" && (m.ferma || !m.stato_eset || m.stato_eset === "DEVICE_FUNCTIONALITY_STATUS_OK")) return false;
      if (vista === "mute" && !m.muta) return false;
      if (vista === "non_agganciate" && (m.host_id != null || m.ferma)) return false;
      if (vista === "ferme" && !m.ferma) return false;
      if (vista === "tutte" && m.ferma) return false;
      return !q || [m.nome, m.hostname, m.ip_locale, m.sistema, m.host_nome].some((x) => x?.toLowerCase().includes(q));
    });
  }, [dati, vista, cerca]);
  if (!dati) return <StatoLettura errore={errore} />;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">ESET — Macchine</h1>
      <TestataEset t={dati.testata} titolo="ESET · Macchine" />
      <Pannello titolo="Macchine viste da ESET" conteggio={macchine.length.toLocaleString("it-IT")}
        sottotitolo="Clic sulla riga per modello e componenti ESET. Quelle da abbinare a mano a un host si sistemano in Findings."
        azioni={<div className="flex items-center gap-2"><Filtro valore={cerca} onCambia={setCerca} segnaposto="Cerca nome, indirizzo, sistema" /><EsportaElenco compatto titolo="Endpoint Security: macchine viste da ESET" nomeFile="eset-macchine" righe={macchine}
          filtri={[`Vista: ${ETICHETTE_VISTA[vista]}`, cerca.trim() && `Ricerca: ${cerca.trim()}`]}
          colonne={[
            { titolo: "Macchina", valore: (m) => m.nome },
            { titolo: "Host di IPAM", valore: (m) => (m.host_id ? m.host_nome ?? `host ${m.host_id}` : "non agganciata") },
            { titolo: "Indirizzo", valore: (m) => m.ip_locale, mono: true },
            { titolo: "Sistema", valore: (m) => m.sistema },
            { titolo: "Stato ESET", valore: (m) => (m.ferma ? "ferma" : statoMacchina(m.stato_eset)) + (m.isolata ? ", isolata" : "") },
            { titolo: "Ultimo contatto", valore: (m) => (m.ultimo_contatto ? quando(m.ultimo_contatto) : "") },
            { titolo: "Vulnerabilità", valore: (m) => m.vuln, allinea: "dx" },
            { titolo: "Di cui alte", valore: (m) => m.vuln_alte, allinea: "dx" },
            { titolo: "Patch mancanti", valore: (m) => m.patch, allinea: "dx" },
            { titolo: "Incidenti aperti", valore: (m) => m.incidenti_aperti, allinea: "dx" },
          ]}
          colonneCsv={[
            { titolo: "Macchina", valore: (m) => m.nome },
            { titolo: "Host di IPAM", valore: (m) => (m.host_id ? m.host_nome ?? `host ${m.host_id}` : "non agganciata") },
            { titolo: "Nome in rete", valore: (m) => m.hostname },
            { titolo: "Indirizzo", valore: (m) => m.ip_locale },
            { titolo: "Sistema", valore: (m) => m.sistema },
            { titolo: "Tipo", valore: (m) => m.tipo },
            { titolo: "Produttore", valore: (m) => m.produttore },
            { titolo: "Modello", valore: (m) => m.modello },
            { titolo: "Stato ESET", valore: (m) => (m.ferma ? "ferma" : statoMacchina(m.stato_eset)) },
            { titolo: "Isolata", valore: (m) => (m.isolata ? "Sì" : "No") },
            { titolo: "Console", valore: (m) => m.console },
            { titolo: "Protezione", valore: (m) => m.protezione },
            { titolo: "Componenti ESET", valore: (m) => m.componenti.map((c) => `${c.nome} ${c.versione}`).join(" · ") },
            { titolo: "Ultimo contatto", valore: (m) => (m.ultimo_contatto ? quando(m.ultimo_contatto) : "") },
            { titolo: "Ultima scansione", valore: (m) => (m.ultima_scansione ? quando(m.ultima_scansione) : "") },
            { titolo: "Vulnerabilità", valore: (m) => m.vuln },
            { titolo: "Di cui alte", valore: (m) => m.vuln_alte },
            { titolo: "Patch mancanti", valore: (m) => m.patch },
            { titolo: "Incidenti aperti", valore: (m) => m.incidenti_aperti },
          ]} /></div>} corpoClassName="p-0">
        <div className="border-b px-3.5 py-2">
          <Scelte voci={[["tutte", "Attive"], ["problemi", "Con problemi"], ["mute", "Non si sentono da 7 giorni"], ["non_agganciate", "Senza host"], ["ferme", "Ferme o uscite"]]} valore={vista} onCambia={setVista} />
        </div>
        {macchine.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Nessuna macchina con questi filtri.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Macchina</TableHead><TableHead>Host di IPAM</TableHead><TableHead>Sistema</TableHead><TableHead>Stato ESET</TableHead><TableHead>Ultimo contatto</TableHead><TableHead>Vulnerabilità</TableHead><TableHead>Patch</TableHead><TableHead>Incidenti</TableHead></TableRow></TableHeader>
            <TableBody>
              {macchine.map((m) => (
                <Fragment key={m.uuid}>
                  <TableRow className="cursor-pointer" onClick={() => setAperta(aperta === m.uuid ? null : m.uuid)}>
                    <TableCell className="max-w-[240px] truncate" title={m.nome}>{aperta === m.uuid ? "▾ " : "▸ "}{m.nome}{m.isolata && <b> · isolata</b>}</TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>{m.host_id ? <NomeMacchina nome={m.host_nome ?? `host ${m.host_id}`} hostId={m.host_id} /> : <span className="text-muted-foreground">non agganciata</span>}</TableCell>
                    <TableCell className="max-w-[240px] truncate" title={m.sistema ?? ""}>{m.sistema ?? "—"}</TableCell>
                    <TableCell>{m.ferma ? "ferma" : statoMacchina(m.stato_eset) === "ok" ? "ok" : <b>▲ {statoMacchina(m.stato_eset)}</b>}</TableCell>
                    <TableCell className="whitespace-nowrap" title={quando(m.ultimo_contatto)}>{daQuanto(m.ultimo_contatto)}</TableCell>
                    <TableCell className="tabular-nums">{m.vuln}{m.vuln_alte > 0 && <b> · {m.vuln_alte} alte</b>}</TableCell>
                    <TableCell className="tabular-nums">{m.patch}</TableCell>
                    <TableCell className="tabular-nums">{m.incidenti_aperti > 0 ? <b>{m.incidenti_aperti} aperti</b> : "0"}</TableCell>
                  </TableRow>
                  {aperta === m.uuid && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={8}>
                        <dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-1 text-[13px]">
                          <dt className="text-muted-foreground">Nome in rete, indirizzo</dt><dd className="font-mono">{m.hostname ?? "—"} · {m.ip_locale ?? "—"}</dd>
                          <dt className="text-muted-foreground">Tipo, modello</dt><dd>{[m.tipo, m.produttore, m.modello].filter(Boolean).join(" · ") || "—"}</dd>
                          <dt className="text-muted-foreground">Console, protezione</dt><dd>{(m.console ?? "—").toUpperCase()} · {m.protezione ?? "—"}</dd>
                          <dt className="text-muted-foreground">Ultima scansione</dt><dd>{quando(m.ultima_scansione)}</dd>
                          <dt className="text-muted-foreground">Componenti ESET</dt><dd>{m.componenti.length ? m.componenti.map((c) => `${c.nome} ${c.versione}`).join(" · ") : "—"}</dd>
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
      <Pannello titolo="Host senza ESET" conteggio={dati.hostSenzaEset.length}
        azioni={<EsportaElenco compatto titolo="Endpoint Security: host senza ESET" nomeFile="host-senza-eset" righe={dati.hostSenzaEset}
          colonne={[
            { titolo: "Indirizzo", valore: (h) => h.ip, mono: true },
            { titolo: "Nome", valore: (h) => h.nome },
            { titolo: "Tipo", valore: (h) => h.classificazione },
            { titolo: "Stato", valore: (h) => h.stato },
          ]} />}
        sottotitolo="Postazioni, portatili, server e macchine virtuali che IPAM vede in rete e a cui non è agganciata nessuna macchina ESET." corpoClassName="p-0"
        piede={<>Se una di queste ha ESET, va abbinata a mano in <Link href="/vulnerabilities" className="text-cian-testo hover:underline">Findings</Link>.</>}>
        {dati.hostSenzaEset.length === 0 ? <p className="p-3.5 text-[13px] text-muted-foreground">Tutti gli host di quei tipi hanno ESET.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Indirizzo</TableHead><TableHead>Nome</TableHead><TableHead>Tipo</TableHead><TableHead>Stato</TableHead></TableRow></TableHeader>
            <TableBody>
              {dati.hostSenzaEset.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="font-mono"><Link href={`/hosts/${h.id}`} className="text-cian-testo hover:underline">{h.ip}</Link></TableCell>
                  <TableCell>{h.nome ?? "—"}</TableCell>
                  <TableCell>{h.classificazione ?? "—"}</TableCell>
                  <TableCell>{h.stato ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Pannello>
    </div>
  );
}
