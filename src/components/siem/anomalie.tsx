"use client";

/**
 * «SIEM → Panoramica», sezione Anomalie (06/12/2026, Riccardo: «nella console siem dovremmo vedere più che altro
 * informazioni significative, le anomalie»). Una tessera per misura: le ultime 24 ore, il solito (mediana dei 14 giorni
 * prima, alla stessa ora) e 15 barre, una per giorno. Le anomale vanno in testa. Accanto, chi ha sbagliato l'accesso
 * per la prima volta nelle ultime 24 ore.
 */
import Link from "@/components/link";
import { Pannello, Vuoto } from "@/components/shared/console";
import type { Anomalia, RisultatoAnomalie } from "@/lib/siem/anomalie";
import { cn } from "@/lib/utils";
import { Stato, num, quando } from "./pezzi";

const volte = (v: number) => v.toLocaleString("it-IT", { maximumFractionDigits: 1 });

/** 15 barre: 14 giorni chiari, le ultime 24 ore scure; la riga tratteggiata è il solito. */
function Barre({ giorni, solito, anomala }: { giorni: number[]; solito: number; anomala: boolean }) {
  const max = Math.max(...giorni, solito, 1);
  const L = 15, W = 180, H = 40;
  const y = (n: number) => H - (n / max) * (H - 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden className="shrink-0">
      {giorni.map((n, i) => {
        const ultima = i === giorni.length - 1;
        return <rect key={i} x={i * (W / L) + 1} y={y(n)} width={W / L - 3} height={Math.max(H - y(n), n > 0 ? 1.5 : 0)} rx={1.5} className={ultima ? (anomala ? "fill-[#8E1B20] dark:fill-[#E8625A]" : "fill-[#0D2537] dark:fill-slate-100") : "fill-slate-300 dark:fill-slate-600"} />;
      })}
      <line x1={0} x2={W} y1={y(solito)} y2={y(solito)} strokeDasharray="4 3" strokeWidth={1.4} className="stroke-slate-600 dark:stroke-slate-300" />
    </svg>
  );
}

function Tessera({ a }: { a: Anomalia }) {
  const vuota = a.giorni.every((n) => n === 0);
  const stato = vuota
    ? { tono: "grigio" as const, testo: "nessun dato" }
    : a.anomala
      ? { tono: "guasto" as const, testo: a.volte ? `${volte(a.volte)}× il solito` : "mai visto prima" }
      : { tono: "ok" as const, testo: "nella norma" };
  return (
    <Link href={a.href} className={cn("flex flex-col rounded-xl border bg-card p-3 transition-colors hover:border-primary", a.anomala && "border-2 border-[#8E1B20] dark:border-[#E8625A]", vuota && "border-dashed border-slate-400 bg-muted/40")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14.5px] font-bold">{a.nome}</span>
        <Stato tono={stato.tono} testo={stato.testo} />
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div>
          <div className={cn("font-mono text-2xl font-bold tabular-nums", vuota && "text-muted-foreground")}>{num(a.ora)}</div>
          <div className="text-[13px] text-muted-foreground">di solito {num(a.solito)}</div>
        </div>
        <Barre giorni={a.giorni} solito={a.solito} anomala={a.anomala} />
      </div>
      <p className="mt-1.5 truncate text-[13px] text-muted-foreground" title={a.dove.map((d) => `${d.nome} ${num(d.n)}`).join(", ")}>
        {vuota ? a.spiega : a.dove.length ? `da ${a.dove.map((d) => `${d.nome} (${num(d.n)})`).join(", ")}` : a.spiega}
      </p>
    </Link>
  );
}

export function AnomalieSiem({ anomalie, errore }: { anomalie: RisultatoAnomalie | null | undefined; errore?: string }) {
  if (!anomalie) return errore ? <Vuoto titolo="Anomalie non calcolate" testo={errore} /> : null;
  const misure = [...anomalie.misure].sort((x, y) => Number(y.anomala) - Number(x.anomala));
  const quante = misure.filter((m) => m.anomala).length;
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-[16px] font-bold">Anomalie</h2>
        <span className="text-[13.5px] text-muted-foreground">
          ultime 24 ore contro i 14 giorni prima, alla stessa ora · {quante ? `${quante} fuori dal solito` : "tutto nella norma"} · anomala = almeno il triplo del solito
        </span>
      </div>
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 lg:col-span-8">
          {misure.map((a) => <Tessera key={a.id} a={a} />)}
        </div>
        <div className="lg:col-span-4">
          <Pannello titolo="Accessi sbagliati da sorgenti nuove" conteggio={num(anomalie.sorgentiNuove.length)} sottotitolo="IP e account con logon falliti nelle ultime 24 ore, mai visti nei 14 giorni prima." corpoClassName="p-0 max-h-[300px] overflow-auto">
            {anomalie.sorgentiNuove.length === 0 ? (
              <p className="p-3 text-[13.5px] text-muted-foreground">Nessuna: chi ha sbagliato oggi aveva già sbagliato nei giorni scorsi.</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <thead className="text-left text-[13px] text-muted-foreground">
                  <tr><th className="px-3 py-1.5 font-medium">Chi</th><th className="px-2 py-1.5 text-right font-medium">Errori</th><th className="px-2 py-1.5 font-medium">Primo</th><th className="px-3 py-1.5 font-medium">Visto da</th></tr>
                </thead>
                <tbody>
                  {anomalie.sorgentiNuove.map((s) => (
                    <tr key={`${s.tipo}|${s.valore}`} className="border-t">
                      <td className="max-w-[200px] truncate px-3 py-1.5 font-mono text-[13px]" title={s.valore}><span className="mr-1.5 font-sans text-muted-foreground">{s.tipo === "ip" ? "IP" : "account"}</span>{s.valore}</td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">{num(s.eventi)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[13px]">{quando(s.primo)}</td>
                      <td className="max-w-[140px] truncate px-3 py-1.5" title={s.agenti.join(", ")}>{s.agenti.join(", ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Pannello>
        </div>
      </div>
    </section>
  );
}
