"use client";

/**
 * Riquadro «Esposizione verso internet» nella tab Sicurezza (01/12/2026): cosa il router o il firewall apre verso
 * l'esterno, letto dall'ultima copia della configurazione (`/api/devices/[id]/esposizione`). Solo amministratore,
 * MikroTik e Stormshield. Il voto si distingue per forma e chiarezza oltre che per colore (Riccardo è daltonico):
 * ▲ pieno scuro, ● giallo, ✓ chiaro col bordo.
 */
import { useEffect, useMemo, useState } from "react";
import { LoadError } from "@/components/shared/load-error";
import { cn } from "@/lib/utils";
import { fetchJson } from "@/lib/fetch-json";
import { parseDbDate } from "@/lib/db-date";
import { conteggi, type TipoVoce, type Voto } from "@/lib/esposizione/tipi";
import type { RispostaEsposizione } from "@/app/api/devices/[id]/esposizione/route";
import { Riquadro } from "./riquadro";

const VOTO: Record<Voto, { segno: string; parola: string; classe: string }> = {
  pericolo: { segno: "▲", parola: "pericolo", classe: "bg-[#501313] text-white" },
  attenzione: { segno: "●", parola: "attenzione", classe: "bg-[#FAC775] text-[#412402]" },
  ok: { segno: "✓", parola: "ok", classe: "border text-muted-foreground" },
};

const FILTRI: Array<{ id: "tutte" | "inoltro" | "gestione" | "vpn" | "altro"; nome: string; tipi: TipoVoce[] | null }> = [
  { id: "tutte", nome: "Tutte", tipi: null },
  { id: "inoltro", nome: "Pubblicazioni", tipi: ["inoltro"] },
  { id: "gestione", nome: "Gestione", tipi: ["gestione"] },
  { id: "vpn", nome: "VPN", tipi: ["vpn"] },
  { id: "altro", nome: "Altro", tipi: ["upnp", "dns", "proxy"] },
];

const SU_INTERNET = { si: "sì", no: "no", non_so: "non si sa" } as const;

function Voto({ voto, quanti }: { voto: Voto; quanti?: number }) {
  const v = VOTO[voto];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-[11px] font-semibold", v.classe)}>
      {v.segno} {quanti !== undefined ? `${quanti} ` : ""}{v.parola}
    </span>
  );
}

function quando(s: string): string {
  return parseDbDate(s).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function EsposizioneInternet({ deviceId }: { deviceId: number }) {
  const [dati, setDati] = useState<RispostaEsposizione | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<(typeof FILTRI)[number]["id"]>("tutte");
  const [soloProblemi, setSoloProblemi] = useState(false);
  const [tentativo, setTentativo] = useState(0);

  useEffect(() => {
    let vivo = true;
    void fetchJson<RispostaEsposizione>(`/api/devices/${deviceId}/esposizione`).then((r) => {
      if (!vivo) return;
      if (r.ok) { setDati(r.data); setErrore(null); } else setErrore(r.message);
    });
    return () => { vivo = false; };
  }, [deviceId, tentativo]);

  const e = dati?.esposizione ?? null;
  const voci = useMemo(() => {
    const tipi = FILTRI.find((f) => f.id === filtro)?.tipi ?? null;
    return (e?.voci ?? []).filter((v) => (!tipi || tipi.includes(v.tipo)) && (!soloProblemi || v.voto !== "ok"));
  }, [e, filtro, soloProblemi]);

  if (errore && !dati) return <LoadError what="l'esposizione verso internet" message={errore} onRetry={() => setTentativo((t) => t + 1)} />;
  if (!dati) return <Riquadro titolo="Esposizione verso internet"><p className="text-sm text-muted-foreground">Caricamento…</p></Riquadro>;
  if (!dati.marca) return null;
  if (!e || !dati.copia) {
    return (
      <Riquadro titolo="Esposizione verso internet">
        <p className="text-sm text-muted-foreground">
          Serve una copia della configurazione: nella tab Configurazione premi «Leggi adesso», o accendi le copie automatiche.
        </p>
      </Riquadro>
    );
  }
  const c = conteggi(e);

  return (
    <Riquadro
      titolo="Esposizione verso internet"
      azione={<span className="text-[12px] text-muted-foreground">dalla copia della configurazione del {quando(dati.copia.letta_il)}</span>}
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
        <Voto voto="pericolo" quanti={c.pericolo} />
        <Voto voto="attenzione" quanti={c.attenzione} />
        <Voto voto="ok" quanti={c.ok} />
        {e.spente > 0 && <span className="text-muted-foreground">· {e.spente} {e.spente === 1 ? "regola spenta" : "regole spente"} non {e.spente === 1 ? "contata" : "contate"}</span>}
        <span className="ml-auto text-muted-foreground" title={e.perche}>
          su internet: <span className="font-semibold text-foreground">{SU_INTERNET[e.suInternet]}</span> · {e.perche}
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12px]">
        {FILTRI.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFiltro(f.id)}
            className={cn("rounded border px-2.5 py-0.5", filtro === f.id ? "border-[#0D2537] bg-[#0D2537] font-semibold text-white" : "text-muted-foreground hover:bg-muted")}
          >
            {f.nome}
          </button>
        ))}
        <label className="ml-3 flex items-center gap-1.5 text-muted-foreground">
          <input type="checkbox" checked={soloProblemi} onChange={(x) => setSoloProblemi(x.target.checked)} />
          solo pericolo e attenzione
        </label>
      </div>

      {voci.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nessuna voce con questo filtro.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-[12.5px]">
            <colgroup>
              <col className="w-[110px]" /><col className="w-[170px]" /><col className="w-[150px]" /><col className="w-[170px]" /><col className="w-[180px]" /><col />
            </colgroup>
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-1.5 pr-2 font-semibold">Voto</th>
                <th className="py-1.5 pr-2 font-semibold">Cosa</th>
                <th className="py-1.5 pr-2 font-semibold">Porta</th>
                <th className="py-1.5 pr-2 font-semibold">Verso</th>
                <th className="py-1.5 pr-2 font-semibold">Da dove</th>
                <th className="py-1.5 font-semibold">Perché</th>
              </tr>
            </thead>
            <tbody>
              {voci.map((v, i) => (
                <tr key={i} className="border-b align-top last:border-0">
                  <td className="py-1.5 pr-2"><Voto voto={v.voto} /></td>
                  <td className="py-1.5 pr-2">{v.cosa}</td>
                  <td className="break-words py-1.5 pr-2 font-mono text-[12px]">{v.porta ?? "—"}</td>
                  <td className="break-words py-1.5 pr-2">{v.verso ?? "—"}</td>
                  <td className="break-words py-1.5 pr-2">{v.ingresso ?? "—"}</td>
                  <td className="py-1.5">
                    {v.motivo}
                    {v.nota && <div className="text-[11.5px] text-muted-foreground">{v.nota}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {e.avvertenze.length > 0 && (
        <ul className="mt-3 list-disc pl-5 text-[12px] text-muted-foreground">
          {e.avvertenze.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
      <p className="mt-3 rounded border border-dashed px-2.5 py-1.5 text-[12px] text-muted-foreground">
        Letto dalla configurazione, non provato da fuori: una porta pubblicata può essere chiusa da un&apos;altra regola.
      </p>
    </Riquadro>
  );
}
