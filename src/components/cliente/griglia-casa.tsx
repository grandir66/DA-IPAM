"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, EyeOff, GripVertical, Minus, MoveHorizontal, MoveVertical, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pannello } from "@/components/shared/console";
import {
  ACCENSIONE_MODULI, ALTEZZA_MAX, ALTEZZA_MIN, GRUPPI_RIQUADRI, LARGHEZZE, RIGA_PX, allarga, alza, disposizionePredefinita, sposta, spostaPrima,
  type RiquadroCasa, type VoceDisposizione,
} from "@/lib/cliente/casa";

export interface ContenutoRiquadro {
  id: string;
  titolo: string;
  azioni: ReactNode;
  /** null = oggi per questo cliente non c'è niente da mostrare. */
  contenuto: ReactNode | null;
  /** Senza cornice né titolo fuori dalla modifica: per le fasce alte una riga (i numeri e la sicurezza). */
  nudo?: boolean;
}

/**
 * La griglia dei riquadri della casa, sul modello della home di Entra: 12 colonne, righe di altezza
 * fissa, ogni riquadro largo e alto un certo numero di celle e pieno fino ai bordi.
 *
 * Con `modifica` (solo amministratore) ogni riquadro si trascina sopra un altro per cambiargli posto,
 * si allarga e si alza a scatti, si nasconde; i nascosti stanno nel cassetto in fondo e si rimettono
 * da lì. La griglia dispone da sola i riquadri nell'ordine dato e riempie i buchi: due riquadri non
 * si sovrappongono mai, quindi non c'è un «lì non c'è posto».
 */
export function GrigliaCasa({
  iniziale,
  riquadri,
  libreria,
  spenti = [],
  predefinita,
  modifica,
  endpoint = "/api/vista-cliente/casa",
  uscita = "/cliente",
  perChi = "per tutti",
}: {
  /** Per chi è la pagina che si compone: lo dice la fascia azzurra («per tutti», «per chi la apre senza accesso»). */
  perChi?: string;
  iniziale: VoceDisposizione[];
  riquadri: ContenutoRiquadro[];
  libreria: readonly RiquadroCasa[];
  /** I riquadri col modulo spento (02/12/2026): non si rendono; nella libreria stanno in grigio col rimando. */
  spenti?: readonly string[];
  /** «Torna a quella predefinita»: di serie tutta la libreria; la dashboard senza accesso riparte vuota. */
  predefinita?: VoceDisposizione[];
  modifica: boolean;
  /** Dove si salva la disposizione (13/11/2026: anche DATIA MONITORING è componibile). */
  endpoint?: string;
  /** Dove si torna dopo «Salva» o «Annulla». */
  uscita?: string;
}) {
  const router = useRouter();
  const [voci, setVoci] = useState<VoceDisposizione[]>(iniziale);
  const [trascinato, setTrascinato] = useState<string | null>(null);
  const [sopra, setSopra] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const perId = new Map(riquadri.map((r) => [r.id, r]));
  const nomeDi = (id: string) => libreria.find((r) => r.id === id)?.titolo ?? id;
  // Fuori dalla modifica si vedono solo i riquadri mostrati che hanno qualcosa da dire.
  const spento = new Set(spenti);
  const inGriglia = voci.filter((v) => v.visibile && !spento.has(v.id) && (modifica || perId.get(v.id)?.contenuto != null));
  const visibili = new Set(voci.filter((v) => v.visibile).map((v) => v.id));
  // Da aggiungere: i nascosti e quelli della libreria che la disposizione non ha ancora (la vetrina nasce vuota).
  const nascosti = libreria.filter((r) => !spento.has(r.id) && !visibili.has(r.id));
  const visibile = visibili;
  // La libreria a gruppi (Rete · Sicurezza · Moduli); una libreria senza gruppi (il cruscotto) resta un elenco solo.
  const gruppi = libreria.some((r) => r.gruppo)
    ? GRUPPI_RIQUADRI.map((g) => ({ titolo: g.titolo, riquadri: libreria.filter((r) => r.gruppo === g.id) })).filter((g) => g.riquadri.length > 0)
    : [{ titolo: null, riquadri: [...libreria] }];

  async function salva() {
    setSalvo(true);
    setErrore(null);
    try {
      const res = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voci }),
      });
      if (!res.ok) {
        const dati = (await res.json().catch(() => null)) as { error?: string } | null;
        setErrore(dati?.error ?? "Disposizione non salvata");
        return;
      }
      router.push(uscita);
      router.refresh();
    } catch {
      setErrore("Disposizione non salvata: il server non risponde");
    } finally {
      setSalvo(false);
    }
  }

  return (
    <div className="space-y-4">
      {modifica && (
        <div className="nascosto-stampa flex flex-wrap items-center gap-2 rounded-xl border border-primary bg-selezione px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">Stai componendo questa pagina {perChi}.</span>{" "}
            Trascina un riquadro sopra un altro per cambiargli posto. Sopra ogni riquadro: le frecce lo spostano, ↔ ne cambia la larghezza, ↕ l&apos;altezza, l&apos;occhio barrato lo nasconde.
          </p>
          <Button type="button" disabled={salvo} onClick={() => void salva()}>
            {salvo ? "Salvo…" : "Salva la disposizione"}
          </Button>
          <Button type="button" variant="outline" disabled={salvo} onClick={() => setVoci(predefinita ?? disposizionePredefinita(libreria))}>
            Torna a quella predefinita
          </Button>
          <Button type="button" variant="outline" disabled={salvo} onClick={() => router.push(uscita)}>
            Annulla
          </Button>
          {errore && <p role="alert" className="w-full text-sm font-semibold">{errore}</p>}
        </div>
      )}

      <div className="grid grid-cols-12 gap-4 [grid-auto-flow:dense]" style={{ gridAutoRows: `${RIGA_PX}px` }}>
        {inGriglia.map((v, i) => {
          const r = perId.get(v.id);
          const stile = { "--l": v.l, gridRow: `span ${v.a}` } as CSSProperties;
          return (
            <div
              key={v.id}
              style={stile}
              className={`col-span-12 flex min-h-0 min-w-0 flex-col lg:[grid-column:span_var(--l)] ${modifica && sopra === v.id && trascinato !== v.id ? "rounded-xl outline outline-2 outline-offset-2 outline-[var(--vc-giallo)]" : ""} ${trascinato === v.id ? "opacity-50" : ""}`}
              draggable={modifica}
              onDragStart={modifica ? (e) => { setTrascinato(v.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", v.id); } : undefined}
              onDragEnd={modifica ? () => { setTrascinato(null); setSopra(null); } : undefined}
              onDragOver={modifica ? (e) => { e.preventDefault(); if (sopra !== v.id) setSopra(v.id); } : undefined}
              onDrop={modifica ? (e) => { e.preventDefault(); if (trascinato) setVoci((p) => spostaPrima(p, trascinato, v.id)); setTrascinato(null); setSopra(null); } : undefined}
            >
              {modifica && (
                <div className="nascosto-stampa mb-1 flex shrink-0 items-center gap-1 overflow-hidden text-[13px]">
                  <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
                  <Button type="button" variant="outline" size="icon" aria-label={`Sposta prima ${nomeDi(v.id)}`} disabled={i === 0} onClick={() => setVoci((p) => sposta(p, v.id, "prima"))}>
                    <ArrowLeft aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="icon" aria-label={`Sposta dopo ${nomeDi(v.id)}`} disabled={i === inGriglia.length - 1} onClick={() => setVoci((p) => sposta(p, v.id, "dopo"))}>
                    <ArrowRight aria-hidden />
                  </Button>
                  <MoveHorizontal className="ml-1 size-4 shrink-0 text-muted-foreground" aria-label="larghezza" />
                  <Button type="button" variant="outline" size="icon" aria-label={`Stringi ${nomeDi(v.id)}`} disabled={v.l === LARGHEZZE[0]} onClick={() => setVoci((p) => allarga(p, v.id, -1))}>
                    <Minus aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="icon" aria-label={`Allarga ${nomeDi(v.id)}`} disabled={v.l === LARGHEZZE[LARGHEZZE.length - 1]} onClick={() => setVoci((p) => allarga(p, v.id, 1))}>
                    <Plus aria-hidden />
                  </Button>
                  <MoveVertical className="ml-1 size-4 shrink-0 text-muted-foreground" aria-label="altezza" />
                  <Button type="button" variant="outline" size="icon" aria-label={`Abbassa ${nomeDi(v.id)}`} disabled={v.a === ALTEZZA_MIN} onClick={() => setVoci((p) => alza(p, v.id, -1))}>
                    <Minus aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="icon" aria-label={`Alza ${nomeDi(v.id)}`} disabled={v.a === ALTEZZA_MAX} onClick={() => setVoci((p) => alza(p, v.id, 1))}>
                    <Plus aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="icon" className="ml-auto" aria-label={`Nascondi ${nomeDi(v.id)}`} title="Nascondi" onClick={() => setVoci((p) => p.map((x) => (x.id === v.id ? { ...x, visibile: false } : x)))}>
                    <EyeOff aria-hidden />
                  </Button>
                </div>
              )}
              {r?.nudo ? (
                // In «Componi» resta com'è, senza cornice col titolo: alta una riga, la cornice la copriva tutta.
                <div className={modifica ? "pointer-events-none min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1"}>{r.contenuto}</div>
              ) : (
              <Pannello titolo={r?.titolo ?? nomeDi(v.id)} azioni={modifica ? undefined : r?.azioni} className="min-h-0 flex-1" corpoClassName="overflow-auto p-3">
                {r?.contenuto ?? <p className="text-sm text-muted-foreground">Oggi senza dati per questo cliente: fuori dalla modifica non compare.</p>}
              </Pannello>
              )}
            </div>
          );
        })}
      </div>

      {modifica && (
        <Pannello titolo="Libreria" conteggio={`${nascosti.length} da aggiungere`} sottotitolo="I riquadri di questa pagina, per gruppo: da qui si rimettono quelli nascosti." className="nascosto-stampa">
          <div className="space-y-3">
            {gruppi.map((g) => (
              <div key={g.titolo ?? "tutti"}>
                {g.titolo && <p className="mb-1 text-[13px] font-bold uppercase tracking-wider text-cian-testo">{g.titolo}</p>}
                <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  {g.riquadri.map((r) => {
                    const fermo = spento.has(r.id);
                    const dentro = !fermo && visibile.has(r.id);
                    return (
                      <li key={r.id} className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 ${fermo ? "border-dashed bg-muted/40 text-muted-foreground" : "bg-card"}`}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{r.titolo}</span>
                          {fermo ? (
                            <span className="block text-[13px]">
                              Modulo spento ·{" "}
                              <Link href={r.accensione ?? ACCENSIONE_MODULI} className="font-medium text-cian-testo underline">
                                {r.accensione ? "Accendilo nella sua pagina" : "Accendilo in Moduli"}
                              </Link>
                            </span>
                          ) : (
                            <span className="block text-[13px] text-muted-foreground">{r.cosa}</span>
                          )}
                        </span>
                        {dentro && <span className="shrink-0 text-[13px] font-semibold" title="È già nella pagina">✓ nella pagina</span>}
                        {!fermo && !dentro && (
                          <Button type="button" variant="outline" size="sm" onClick={() => setVoci((p) => (p.some((x) => x.id === r.id) ? p.map((x) => (x.id === r.id ? { ...x, visibile: true } : x)) : [...p, { id: r.id, l: r.l, a: r.a, visibile: true }]))}>
                            <Plus aria-hidden />
                            Aggiungi
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Pannello>
      )}
    </div>
  );
}
