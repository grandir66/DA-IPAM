"use client";

/**
 * Vista di Sicurezza › Esposizione (01/12/2026). In alto gli apparati letti, poi le voci raggruppate: una riga per ogni
 * cosa aperta, con gli apparati che la hanno. Il voto si distingue per forma e chiarezza oltre che per colore (Riccardo è
 * daltonico): ▲ pieno scuro, ● giallo, ✓ chiaro col bordo.
 */
import Link from "@/components/link";
import { useMemo, useState } from "react";
import { Pannello } from "@/components/shared/console";
import { cn } from "@/lib/utils";
import { parseDbDate } from "@/lib/db-date";
import type { QuadroEsposizione } from "@/lib/esposizione/raccogli";
import type { TipoVoce, Voto } from "@/lib/esposizione/tipi";

const VOTO: Record<Voto, { segno: string; parola: string; classe: string }> = {
  pericolo: { segno: "▲", parola: "pericolo", classe: "bg-[#501313] text-white" },
  attenzione: { segno: "●", parola: "attenzione", classe: "bg-[#FAC775] text-[#412402]" },
  ok: { segno: "✓", parola: "ok", classe: "border text-muted-foreground" },
};

const FILTRI: Array<{ id: string; nome: string; tipi: TipoVoce[] | null }> = [
  { id: "tutte", nome: "Tutte", tipi: null },
  { id: "inoltro", nome: "Pubblicazioni", tipi: ["inoltro"] },
  { id: "gestione", nome: "Gestione", tipi: ["gestione"] },
  { id: "vpn", nome: "VPN", tipi: ["vpn"] },
  { id: "altro", nome: "Altro", tipi: ["upnp", "dns", "proxy"] },
];

const SU_INTERNET = { si: "sì", no: "no", non_so: "non si sa" } as const;

function Bollino({ voto, quanti }: { voto: Voto; quanti?: number }) {
  const v = VOTO[voto];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-[11px] font-semibold", v.classe)}>
      {v.segno} {quanti !== undefined ? `${quanti} ` : ""}{v.parola}
    </span>
  );
}

const quando = (s: string) => parseDbDate(s).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function NomeApparato({ nome, hostId }: { nome: string; hostId: number | null }) {
  return hostId ? <Link href={`/objects/${hostId}`} className="font-semibold text-[#0D2537] underline-offset-2 hover:underline dark:text-foreground">{nome}</Link> : <span className="font-semibold">{nome}</span>;
}

/** `uso`: per ogni scritta di porte di una pubblicazione, le connessioni da fuori viste in 7 giorni; null = nessun firewall lo racconta. */
export function QuadroEsposizioneVista({ quadro, uso = null }: { quadro: QuadroEsposizione; uso?: Record<string, number> | null }) {
  const [filtro, setFiltro] = useState("tutte");
  const [soloProblemi, setSoloProblemi] = useState(true);
  const [apparato, setApparato] = useState<number | null>(null);

  const righe = useMemo(() => {
    const tipi = FILTRI.find((f) => f.id === filtro)?.tipi ?? null;
    return quadro.righe.filter((r) => (!tipi || tipi.includes(r.voce.tipo)) && (!soloProblemi || r.voce.voto !== "ok") && (apparato === null || r.apparati.some((a) => a.id === apparato)));
  }, [quadro, filtro, soloProblemi, apparato]);

  const conCopia = quadro.apparati.filter((a) => a.copiaDel);
  const senzaCopia = quadro.apparati.filter((a) => !a.copiaDel);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-xl font-bold">Esposizione verso internet</h1>
        <span className="text-[13px] text-muted-foreground">cosa router e firewall aprono verso l&apos;esterno, letto dalle loro copie della configurazione</span>
        <span className="ml-auto flex items-center gap-2">
          <Bollino voto="pericolo" quanti={quadro.totali.pericolo} />
          <Bollino voto="attenzione" quanti={quadro.totali.attenzione} />
          <Bollino voto="ok" quanti={quadro.totali.ok} />
        </span>
      </div>

      <Pannello numero={1} titolo="Apparati letti" conteggio={conCopia.length} sottotitolo="Router e firewall MikroTik e Stormshield con almeno una copia della configurazione. Un clic filtra le voci.">
        {quadro.apparati.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun router o firewall MikroTik o Stormshield censito.</p>
        ) : (
          <table className="w-full table-fixed border-collapse text-[12.5px]">
            <colgroup><col className="w-[220px]" /><col className="w-[110px]" /><col className="w-[120px]" /><col className="w-[300px]" /><col /></colgroup>
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-1.5 pr-2 font-semibold">Apparato</th><th className="py-1.5 pr-2 font-semibold">Copia del</th><th className="py-1.5 pr-2 font-semibold">Su internet</th><th className="py-1.5 pr-2 font-semibold">Voci</th><th className="py-1.5 font-semibold">Perché su internet</th>
              </tr>
            </thead>
            <tbody>
              {conCopia.map((a) => (
                <tr key={a.id} onClick={() => setApparato(apparato === a.id ? null : a.id)} className={cn("cursor-pointer border-b align-top last:border-0 hover:bg-muted/50", apparato === a.id && "bg-muted")}>
                  <td className="py-1.5 pr-2"><NomeApparato nome={a.nome} hostId={a.hostId} /> <span className="text-muted-foreground">· {a.marca === "mikrotik" ? "MikroTik" : "Stormshield"}</span></td>
                  <td className="py-1.5 pr-2">{quando(a.copiaDel!)}</td>
                  <td className="py-1.5 pr-2 font-semibold">{a.suInternet ? SU_INTERNET[a.suInternet] : "—"}</td>
                  <td className="py-1.5 pr-2">
                    {a.conteggi && <span className="flex flex-wrap gap-1.5"><Bollino voto="pericolo" quanti={a.conteggi.pericolo} /><Bollino voto="attenzione" quanti={a.conteggi.attenzione} /><Bollino voto="ok" quanti={a.conteggi.ok} /></span>}
                    {a.spente > 0 && <div className="mt-0.5 text-[11.5px] text-muted-foreground">{a.spente} {a.spente === 1 ? "regola spenta" : "regole spente"} non {a.spente === 1 ? "contata" : "contate"}</div>}
                  </td>
                  <td className="py-1.5 text-muted-foreground">{a.perche}{a.avvertenze.map((x) => <div key={x} className="text-[11.5px]">{x}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {senzaCopia.length > 0 && (
          <p className="mt-2 text-[12px] text-muted-foreground">
            Senza copia della configurazione ({senzaCopia.length}): {senzaCopia.map((a, i) => <span key={a.id}>{i > 0 && ", "}<NomeApparato nome={a.nome} hostId={a.hostId} /></span>)}. Nella loro scheda, tab Configurazione, «Leggi adesso» o le copie automatiche.
          </p>
        )}
      </Pannello>

      <Pannello numero={2} titolo="Cosa è aperto" conteggio={righe.length} sottotitolo="Una riga per ogni cosa aperta; se più apparati hanno la stessa voce, la riga li elenca tutti.">
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12px]">
          {FILTRI.map((f) => (
            <button key={f.id} type="button" onClick={() => setFiltro(f.id)}
              className={cn("rounded border px-2.5 py-0.5", filtro === f.id ? "border-[#0D2537] bg-[#0D2537] font-semibold text-white" : "text-muted-foreground hover:bg-muted")}>
              {f.nome}
            </button>
          ))}
          <label className="ml-3 flex items-center gap-1.5 text-muted-foreground">
            <input type="checkbox" checked={soloProblemi} onChange={(x) => setSoloProblemi(x.target.checked)} />
            solo pericolo e attenzione
          </label>
          {apparato !== null && (
            <button type="button" onClick={() => setApparato(null)} className="ml-3 rounded border px-2.5 py-0.5 text-muted-foreground hover:bg-muted">
              solo {quadro.apparati.find((a) => a.id === apparato)?.nome} ✕
            </button>
          )}
        </div>
        {righe.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessuna voce con questo filtro.</p>
        ) : (
          <table className="w-full table-fixed border-collapse text-[12.5px]">
            <colgroup><col className="w-[110px]" /><col className="w-[160px]" /><col className="w-[150px]" /><col className="w-[170px]" /><col className="w-[260px]" /><col /></colgroup>
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-1.5 pr-2 font-semibold">Voto</th><th className="py-1.5 pr-2 font-semibold">Cosa</th><th className="py-1.5 pr-2 font-semibold">Porta</th><th className="py-1.5 pr-2 font-semibold">Verso</th><th className="py-1.5 pr-2 font-semibold">Apparati · da dove</th><th className="py-1.5 font-semibold">Perché</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r, i) => (
                <tr key={i} className="border-b align-top last:border-0">
                  <td className="py-1.5 pr-2"><Bollino voto={r.voce.voto} /></td>
                  <td className="py-1.5 pr-2">{r.voce.cosa}</td>
                  <td className="break-words py-1.5 pr-2 font-mono text-[12px]">
                    {r.voce.porta ?? "—"}
                    {uso !== null && r.voce.tipo === "inoltro" && r.voce.porta !== null && uso[r.voce.porta] !== undefined && (
                      <div className="font-sans text-[13px]" title="Connessioni da internet arrivate a questa pubblicazione negli ultimi 7 giorni, raccontate dal firewall (Traffico › Verso internet)">
                        {uso[r.voce.porta] > 0 ? <span className="font-semibold">▶ usata: {uso[r.voce.porta].toLocaleString("it-IT")} connessioni in 7 giorni</span> : <span className="text-muted-foreground">○ mai vista in 7 giorni</span>}
                      </div>
                    )}
                  </td>
                  <td className="break-words py-1.5 pr-2">{r.voce.verso ?? "—"}</td>
                  <td className="py-1.5 pr-2">
                    {r.apparati.map((a, j) => (
                      <div key={`${a.id}-${j}`} className="break-words">
                        <NomeApparato nome={a.nome} hostId={a.hostId} />{a.ingressi.length > 0 && <span className="text-muted-foreground"> · {a.ingressi.join(", ")}</span>}
                      </div>
                    ))}
                  </td>
                  <td className="py-1.5">
                    {r.voce.motivo}
                    {[...new Set(r.apparati.flatMap((a) => a.note))].map((n) => <div key={n} className="text-[11.5px] text-muted-foreground">{n}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 rounded border border-dashed px-2.5 py-1.5 text-[12px] text-muted-foreground">
          Letto dalla configurazione, non provato da fuori: una porta pubblicata può essere chiusa da un&apos;altra regola.
        </p>
      </Pannello>
    </div>
  );
}
