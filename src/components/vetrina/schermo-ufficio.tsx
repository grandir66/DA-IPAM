import type { CSSProperties, ReactNode } from "react";
import { CANDIDATI_NUMERI, type NumeroGrande, type RiservaVetrina, type SchermoVetrina } from "@/lib/vetrina/schermo";
import { OraAggiornamento, PiedeVetrina } from "./piede-vetrina";

/**
 * Lo schermo in ufficio della dashboard senza accesso (tavola del 05/12/2026, nove oggetti). Pensato per 1920×1080:
 * fondo navy, numeri da 84 px, nessun collegamento e nessun pulsante. Riceve solo numeri (`costruisciSchermo`):
 * ogni parola è scritta qui. Riccardo è daltonico: ogni colore ha anche un segno (✓ ▲ ✕ ▼ ●), un tratteggio o
 * una riga a righe, e azzurro e arancio (Okabe-Ito) hanno luminanze diverse.
 */

const C = {
  navy: "#0D2537",
  riquadro: "#16344A",
  griglia: "#1F4560",
  tenue: "#A9BECC",
  azzurro: "#56B4E9",
  arancio: "#E69F00",
  ok: "#5ED3A0",
  male: "#E8625A",
  giallo: "#FFD400",
  chiaro: "#E8EEF2",
  grigio: "#7F93A3",
} as const;

/** Righe oblique: l'arancio si riconosce anche senza vederne il colore. */
const RIGHE_ARANCIO = `repeating-linear-gradient(135deg, ${C.arancio} 0 5px, ${C.navy} 5px 8px)`;

const cifra = (v: number | null | undefined): string => (v == null ? "—" : Math.round(v).toLocaleString("it-IT"));
const due = (n: number) => String(n).padStart(2, "0");

/** `anteprima`: in «Componi», a misura fissa 1920×1080 (poi rimpicciolita) e senza ricaricarsi da sola. */
/** Un posto della griglia: un riquadro della tavola o uno di riserva. */
type Posto = { tipo: "accesi24h" | "accessi" | "mail" | "endpoint" | "problemi" | "tipi" } | RiservaVetrina;

/**
 * Riccardo, 05/12: «però se una sezione manca dovremmo riempirla con un altra». Ogni posto senza dati prende il
 * primo riquadro di riserva con dati (`s.riserva`, già in ordine); finite le riserve, il posto sparisce e gli altri
 * si allargano.
 */
function posti(s: SchermoVetrina): { principale: Posto | null; sopra: Posto[]; sotto: Posto[] } {
  const coda = [...s.riserva];
  const o = (c: boolean, p: Posto): Posto | null => (c ? p : (coda.shift() ?? null));
  const principale = o(!!s.accesi24h && s.accesi24h.accesi.some((v) => v != null), { tipo: "accesi24h" });
  const sopra = [o(!!s.accessi, { tipo: "accessi" }), o(!!s.mail, { tipo: "mail" }), o(!!s.endpoint, { tipo: "endpoint" })];
  const tipi = o(!!s.tipi, { tipo: "tipi" });
  return {
    principale,
    sopra: sopra.filter((p): p is Posto => p != null),
    sotto: [{ tipo: "problemi" } as Posto, ...(tipi ? [tipi] : [])],
  };
}

/** `anteprima`: in «Componi», a misura fissa 1920×1080 (poi rimpicciolita) e senza ricaricarsi da sola. */
export function SchermoUfficio({ s, anteprima = false }: { s: SchermoVetrina; anteprima?: boolean }) {
  const { principale, sopra, sotto } = posti(s);
  return (
    <div
      className={`grid ${anteprima ? "h-[1080px] w-[1920px]" : "h-screen min-h-[760px] w-full"} gap-[22px] overflow-hidden px-9 py-7 font-sans text-white`}
      style={{ background: C.navy, gridTemplateRows: `150px ${s.numeri.length > 0 ? "190px " : ""}minmax(0,1fr) 44px` }}
    >
      <Fascia s={s} />
      {s.numeri.length > 0 && (
        <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${s.numeri.length}, minmax(0, 1fr))` }}>
          {s.numeri.map((n) => (
            <Tessera key={n.id} n={n} />
          ))}
        </div>
      )}
      <div className="grid min-h-0 gap-5" style={{ gridTemplateColumns: principale ? "minmax(0, 0.3fr) minmax(0, 0.7fr)" : "minmax(0, 1fr)" }}>
        {principale && <RiquadroDi p={principale} s={s} />}
        <div className="grid min-h-0 gap-5" style={{ gridTemplateRows: sopra.length > 0 ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)" }}>
          {sopra.length > 0 && (
            <div className="grid min-h-0 gap-5" style={{ gridTemplateColumns: `repeat(${sopra.length}, minmax(0, 1fr))` }}>
              {sopra.map((p) => (
                <RiquadroDi key={p.tipo} p={p} s={s} />
              ))}
            </div>
          )}
          <div className="grid min-h-0 gap-5" style={{ gridTemplateColumns: sotto.length > 1 ? "minmax(0, 2fr) minmax(0, 1fr)" : "minmax(0, 1fr)" }}>
            {sotto.map((p) => (
              <RiquadroDi key={p.tipo} p={p} s={s} />
            ))}
          </div>
        </div>
      </div>
      <PiedeVetrina ferma={anteprima} />
    </div>
  );
}

function RiquadroDi({ p, s }: { p: Posto; s: SchermoVetrina }) {
  switch (p.tipo) {
    case "accesi24h":
      return <Riquadro titolo="Apparati accesi · ultime 24 ore"><Accesi24h s={s} /></Riquadro>;
    case "accessi":
      return s.accessi ? <Riquadro titolo="Accessi falliti · per ora"><Accessi a={s.accessi} /></Riquadro> : null;
    case "mail":
      return s.mail ? <Riquadro titolo="Mail Security · 14 giorni"><Mail m={s.mail} /></Riquadro> : null;
    case "endpoint":
      return s.endpoint ? <Riquadro titolo="Endpoint Security"><Endpoint e={s.endpoint} /></Riquadro> : null;
    case "problemi":
      return <Riquadro titolo="Problemi da sistemare · 8 settimane"><Problemi p={s.problemi} /></Riquadro>;
    case "tipi":
      return s.tipi ? <Riquadro titolo="Apparati per tipo"><Tipi t={s.tipi} /></Riquadro> : null;
    case "salute30":
      return <Riquadro titolo="Salute della rete · 30 giorni"><Salute30 serie={p.serie} /></Riquadro>;
    case "nuovi8":
      return (
        <Riquadro titolo="Apparati nuovi · 8 settimane">
          <Barre basso={p.serie} alto={p.serie.map(() => 0)} nota={`questa settimana: ${cifra(p.serie[p.serie.length - 1])}`} />
          <Legenda voci={[{ testo: "apparati visti la prima volta", campione: PIENO_AZZURRO }]} />
        </Riquadro>
      );
    case "gravita":
      return (
        <Riquadro titolo="Rilievi aperti per gravità">
          <Righe voci={[["critici", p.critiche], ["alti", p.alte], ["medi", p.medie], ["bassi", p.basse]]} />
        </Riquadro>
      );
    case "occupazione":
      return (
        <Riquadro titolo="Reti per indirizzi occupati">
          <Righe voci={[["sotto il 50%", p.sotto50], ["dal 50 all'80%", p.da50a80], ["dall'80 al 95%", p.da80a95], ["oltre il 95%", p.oltre95]]} />
        </Riquadro>
      );
    case "aggiornamenti":
      return (
        <Riquadro titolo="Aggiornamenti">
          <Trio voci={[["computer seguiti", p.computer], ["senza accesso", p.senzaAccesso], ["fallite in 7 giorni", p.fallite7g]]} />
        </Riquadro>
      );
    case "remoto":
      return (
        <Riquadro titolo="Controllo remoto">
          <div className="flex min-h-0 flex-1 items-center gap-5">
            <Anello pct={p.installati ? ((p.collegati ?? 0) / p.installati) * 100 : null} />
            <p className="text-[26px] font-semibold leading-tight">
              {cifra(p.collegati)} agenti collegati
              <span className="block text-[22px] font-normal" style={{ color: C.tenue }}>su {cifra(p.installati)} installati</span>
            </p>
          </div>
        </Riquadro>
      );
  }
}

// ───────────────────────────── 1 fascia di stato ─────────────────────────────

function Fascia({ s }: { s: SchermoVetrina }) {
  const { segno, gravi, occhio, fermi } = s.stato;
  const quante = (gravi ?? 0) + (occhio ?? 0);
  const tono = segno === "ok" ? { fondo: C.ok, segno: "✓", frase: "Tutto regolare" } : segno === "attenzione"
    ? { fondo: C.giallo, segno: "▲", frase: quante === 1 ? "1 cosa da guardare" : `${cifra(quante)} cose da guardare` }
    : { fondo: C.male, segno: "✕", frase: fermi === 1 ? "1 apparato fermo" : `${cifra(fermi)} apparati fermi` };
  // Un pezzo che non si sa (modulo spento) non si scrive.
  const parti = [gravi != null && `${cifra(gravi)} ${gravi === 1 ? "grave" : "gravi"}`, occhio != null && `${cifra(occhio)} da tenere d'occhio`].filter(
    (x): x is string => typeof x === "string",
  );
  if (parti.length === 0) parti.push("problemi: non si sa");
  const coda = (fermi ?? 0) > 0 ? (fermi === 1 ? "1 apparato fermo" : `${cifra(fermi)} apparati fermi`) : fermi == null ? "apparati fermi: non si sa" : "nessun apparato fermo";
  return (
    <section className="flex min-w-0 items-center gap-7 rounded-[18px] px-9" style={{ background: tono.fondo, color: C.navy }} data-stato={segno}>
      <span aria-hidden className="text-[96px] font-bold leading-none">{tono.segno}</span>
      <div className="min-w-0">
        <p className="truncate text-[64px] font-bold uppercase leading-tight tracking-tight">{tono.frase}</p>
        <p className="truncate text-[28px]">{parti.join(" · ")} — {coda}</p>
      </div>
      <OraAggiornamento calcolatoIl={s.calcolatoIl} />
    </section>
  );
}

// ───────────────────────────── 2 numeri grandi ─────────────────────────────

function Tessera({ n }: { n: NumeroGrande }) {
  const d = n.differenza;
  const meglio = d == null || d === 0 ? null : n.cattivo ? d < 0 : d > 0;
  const confronto = d == null
    ? { segno: "●", testo: "confronto da domani", colore: C.tenue }
    : d === 0
      ? { segno: "●", testo: "come ieri", colore: C.tenue }
      : { segno: d > 0 ? "▲" : "▼", testo: `${d > 0 ? "+" : "−"}${cifra(Math.abs(d))} su ieri`, colore: meglio ? C.ok : C.male };
  return (
    <section className="flex min-w-0 flex-col justify-between rounded-[18px] px-6 py-[18px]" style={{ background: C.riquadro }}>
      <p className="truncate text-[24px]" style={{ color: C.tenue }}>{CANDIDATI_NUMERI[n.id].etichetta}</p>
      <p className="truncate text-[84px] font-bold leading-[1.05] tabular-nums">
        {cifra(n.valore)}
        {n.percento && <small className="text-[36px] font-normal" style={{ color: C.tenue }}>%</small>}
        {n.su != null && <small className="text-[36px] font-normal" style={{ color: C.tenue }}> / {cifra(n.su)}</small>}
      </p>
      <p className="truncate text-[24px] font-semibold" style={{ color: confronto.colore }}>
        <span aria-hidden>{confronto.segno}</span> {confronto.testo}
      </p>
    </section>
  );
}

// ───────────────────────────── riquadri ─────────────────────────────

function Riquadro({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <section className="flex min-h-0 min-w-0 flex-col rounded-[18px] px-6 py-5" style={{ background: C.riquadro }}>
      <h2 className="mb-2 truncate text-[24px] font-semibold uppercase tracking-[0.03em]" style={{ color: C.tenue }}>{titolo}</h2>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

function Legenda({ voci }: { voci: Array<{ testo: string; campione: CSSProperties }> }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[20px]" style={{ color: C.chiaro }}>
      {voci.map((v) => (
        <span key={v.testo} className="inline-flex items-center gap-2">
          <span aria-hidden className="inline-block h-[14px] w-[26px] rounded-sm" style={v.campione} />
          {v.testo}
        </span>
      ))}
    </div>
  );
}

const PIENO_AZZURRO: CSSProperties = { background: C.azzurro };
const A_RIGHE: CSSProperties = { background: RIGHE_ARANCIO };
const TRATTEGGIO: CSSProperties = { borderTop: `4px dashed ${C.arancio}`, height: 0, alignSelf: "center" };

function Vuoto({ testo }: { testo: string }) {
  return <p className="m-auto text-center text-[22px]" style={{ color: C.tenue }}>{testo}</p>;
}

/** Il massimo «tondo» (1, 1,5, 2, 2,5, 3, 4, 5, 6, 8 × 10ⁿ) sopra il valore più alto: il grafico riempie il riquadro. */
function tetto(valori: ReadonlyArray<number | null>): number {
  const m = Math.max(0, ...valori.map((v) => v ?? 0));
  if (m <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * p >= m) ?? 10) * p;
}

/** Linea e area fra punti consecutivi con un valore (un'ora senza misure lascia un buco). */
function tratti(valori: ReadonlyArray<number | null>, max: number, W: number, H: number): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  let corrente: Array<[number, number]> = [];
  valori.forEach((v, i) => {
    if (v == null) {
      if (corrente.length) out.push(corrente);
      corrente = [];
      return;
    }
    corrente.push([valori.length === 1 ? W / 2 : (i / (valori.length - 1)) * W, H - (v / max) * H]);
  });
  if (corrente.length) out.push(corrente);
  return out;
}

const W = 1000;
const H = 300;

// ───────────────────────────── 3 apparati accesi 24 h ─────────────────────────────

function Accesi24h({ s }: { s: SchermoVetrina }) {
  const a = s.accesi24h;
  if (!a || a.accesi.every((v) => v == null)) return <Vuoto testo="Nessuna misura nelle ultime 24 ore" />;
  const max = tetto(a.accesi);
  const pezzi = tratti(a.accesi, max, W, H);
  const n = a.ore.length;
  const tacche = [0, 6, 12, 18].filter((i) => i < n - 2);
  return (
    <>
      <div className="relative min-h-0 flex-1 pb-8 pl-14">
        <div className="absolute inset-y-0 left-0 bottom-8 flex flex-col justify-between text-right text-[18px] tabular-nums" style={{ color: C.tenue, width: 48 }}>
          <span>{cifra(max)}</span>
          <span>{cifra(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="relative h-full w-full">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
            {[0, 0.5, 1].map((k) => (
              <line key={k} x1={0} x2={W} y1={H * k} y2={H * k} stroke={C.griglia} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {pezzi.map((p, i) => (
              <g key={i}>
                <polygon points={`${p[0][0]},${H} ${p.map((q) => q.join(",")).join(" ")} ${p[p.length - 1][0]},${H}`} fill={C.azzurro} fillOpacity={0.35} />
                <polyline points={p.map((q) => q.join(",")).join(" ")} fill="none" stroke={C.azzurro} strokeWidth={4} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
          <div className="absolute inset-x-0 -bottom-8 h-7 text-[18px] tabular-nums" style={{ color: C.tenue }}>
            {tacche.map((i) => (
              <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / Math.max(1, n - 1)) * 100}%` }}>
                {due(a.ore[i])}:00
              </span>
            ))}
            <span className="absolute right-0">ora</span>
          </div>
        </div>
      </div>
      <Legenda voci={[{ testo: "apparati accesi", campione: PIENO_AZZURRO }]} />
    </>
  );
}

// ───────────────────────────── barre impilate (4 e 5) ─────────────────────────────

function Barre({ basso, alto, nota }: { basso: ReadonlyArray<number | null>; alto: ReadonlyArray<number | null>; nota?: ReactNode }) {
  const tot = basso.map((b, i) => (b == null && alto[i] == null ? null : (b ?? 0) + (alto[i] ?? 0)));
  const max = tetto(tot);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {nota && <p className="text-center text-[18px] font-semibold tabular-nums">{nota}</p>}
      <div className="flex min-h-0 flex-1 items-end gap-[3px] border-b" style={{ borderColor: C.griglia }}>
        {basso.map((b, i) => (
          <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            {(alto[i] ?? 0) > 0 && <div style={{ height: `${((alto[i] ?? 0) / max) * 100}%`, background: RIGHE_ARANCIO }} />}
            {(b ?? 0) > 0 && <div style={{ height: `${((b ?? 0) / max) * 100}%`, background: C.azzurro }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────────── 4 accessi falliti ─────────────────────────────

function Accessi({ a }: { a: NonNullable<SchermoVetrina["accessi"]> }) {
  // Le barre: falliti senza i bloccati sotto, bloccati sopra a righe.
  const falliti = a.falliti;
  const bloccati = a.ore.map((_, i) => a.bloccati[i] ?? null);
  let picco = -1;
  falliti.forEach((v, i) => {
    if (v != null && (picco < 0 || v > (falliti[picco] ?? 0))) picco = i;
  });
  const nota = picco >= 0 && (falliti[picco] ?? 0) > 0 ? `picco alle ${due(a.ore[picco] ?? 0)}: ${cifra(falliti[picco])} tentativi` : "nessun tentativo fallito";
  return (
    <>
      <Barre basso={falliti} alto={bloccati} nota={nota} />
      <Legenda voci={[{ testo: "falliti", campione: PIENO_AZZURRO }, { testo: "account bloccati", campione: A_RIGHE }]} />
    </>
  );
}

// ───────────────────────────── 5 mail security ─────────────────────────────

function Mail({ m }: { m: NonNullable<SchermoVetrina["mail"]> }) {
  const spam = m.fermate.map((f, i) => (f == null ? null : Math.max(0, f - (m.pericolose[i] ?? 0))));
  return (
    <>
      <Barre basso={spam} alto={m.pericolose} nota={`in quarantena adesso: ${cifra(m.quarantena)}`} />
      <Legenda voci={[{ testo: "spam fermato", campione: PIENO_AZZURRO }, { testo: "pericolose fermate", campione: A_RIGHE }]} />
    </>
  );
}

// ───────────────────────────── 6 endpoint security ─────────────────────────────

function Anello({ pct }: { pct: number | null }) {
  const p = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 100 100" className="h-[120px] w-[120px] shrink-0" aria-hidden>
      <circle cx={50} cy={50} r={40} fill="none" stroke={C.griglia} strokeWidth={12} />
      <circle cx={50} cy={50} r={40} fill="none" stroke={C.ok} strokeWidth={12} pathLength={100} strokeDasharray={`${p} 100`} transform="rotate(-90 50 50)" />
      <text x={50} y={57} textAnchor="middle" fontSize={20} fontWeight={700} fill="#FFFFFF">{pct == null ? "—" : `${Math.round(p)}%`}</text>
    </svg>
  );
}

function Endpoint({ e }: { e: NonNullable<SchermoVetrina["endpoint"]> }) {
  const pct = e.macchine && e.protette != null ? (e.protette / e.macchine) * 100 : null;
  const aperti = e.incidenti ?? 0;
  return (
    <div className="flex min-h-0 flex-1 items-center gap-5">
      <Anello pct={pct} />
      <div className="min-w-0 space-y-2 text-[24px] leading-tight">
        <p className="font-semibold">✓ {cifra(e.protette)} computer protetti su {cifra(e.macchine)}</p>
        {aperti > 0 ? (
          <p>
            <span className="mr-2 inline-flex items-center gap-1 rounded-md px-2 font-bold" style={{ background: C.giallo, color: C.navy }}>▲ {cifra(aperti)}</span>
            {aperti === 1 ? "incidente aperto" : "incidenti aperti"}
          </p>
        ) : (
          <p style={{ color: C.ok }}>✓ nessun incidente aperto</p>
        )}
        <p style={{ color: C.tenue }}>30 giorni: al massimo {cifra(e.massimo30)} aperti</p>
      </div>
    </div>
  );
}

// ───────────────────────────── 7 problemi per settimana ─────────────────────────────

function Problemi({ p }: { p: SchermoVetrina["problemi"] }) {
  const max = tetto([...p.gravi, ...p.alti]);
  const alti = tratti(p.alti, max, W, H);
  const gravi = tratti(p.gravi, max, W, H);
  const t = p.tendenza;
  return (
    <>
      <div className="relative min-h-0 flex-1">
        {p.inRaccolta ? (
          <p className="absolute inset-x-0 top-0 text-center text-[20px] font-semibold" style={{ color: C.tenue }}>
            ● storico in raccolta: dal 05/12 si registra un valore al giorno
          </p>
        ) : t != null ? (
          <p className="absolute inset-x-0 top-0 text-center text-[20px] font-semibold" style={{ color: t <= 0 ? C.ok : C.male }}>
            {t < 0 ? "▼" : t > 0 ? "▲" : "●"} {t > 0 ? "+" : t < 0 ? "−" : ""}{cifra(Math.abs(t))}% in 8 settimane
          </p>
        ) : null}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 top-9 h-[calc(100%-36px)] w-full" aria-hidden>
          {[0, 0.5, 1].map((k) => (
            <line key={k} x1={0} x2={W} y1={H * k} y2={H * k} stroke={C.griglia} strokeWidth={1} strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
          ))}
          {alti.map((q, i) => (
            <polyline key={`a${i}`} points={q.map((x) => x.join(",")).join(" ")} fill="none" stroke={C.azzurro} strokeWidth={4} vectorEffect="non-scaling-stroke" />
          ))}
          {gravi.map((q, i) => (
            <polyline key={`g${i}`} points={q.map((x) => x.join(",")).join(" ")} fill="none" stroke={C.arancio} strokeWidth={4} strokeDasharray="12 8" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <Legenda voci={[{ testo: "alti", campione: PIENO_AZZURRO }, { testo: "gravi", campione: TRATTEGGIO }]} />
    </>
  );
}

// ───────────────────────────── 8 apparati per tipo ─────────────────────────────

function Tipi({ t }: { t: NonNullable<SchermoVetrina["tipi"]> }) {
  const voci = [
    { testo: "Computer", valore: t.computer, colore: C.azzurro, campione: PIENO_AZZURRO },
    { testo: "Server", valore: t.server, colore: "url(#vetrina-righe)", campione: A_RIGHE },
    { testo: "Rete", valore: t.rete, colore: C.chiaro, campione: { background: C.chiaro } },
    { testo: "Altro", valore: t.altro, colore: C.grigio, campione: { background: C.grigio } },
  ];
  const tot = voci.reduce((n, v) => n + (v.valore ?? 0), 0);
  let dove = 0;
  return (
    <div className="flex min-h-0 flex-1 items-center gap-6">
      <svg viewBox="0 0 100 100" className="h-[150px] w-[150px] shrink-0" aria-hidden>
        <defs>
          <pattern id="vetrina-righe" width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={4} height={4} fill={C.arancio} />
            <rect width={1.4} height={4} fill={C.navy} />
          </pattern>
        </defs>
        <circle cx={50} cy={50} r={36} fill="none" stroke={C.griglia} strokeWidth={18} />
        {tot > 0 &&
          voci.map((v) => {
            const quota = ((v.valore ?? 0) / tot) * 100;
            const el = quota > 0 ? (
              <circle key={v.testo} cx={50} cy={50} r={36} fill="none" stroke={v.colore} strokeWidth={18} pathLength={100} strokeDasharray={`${quota} ${100 - quota}`} strokeDashoffset={-dove} transform="rotate(-90 50 50)" />
            ) : null;
            dove += quota;
            return el;
          })}
      </svg>
      <ul className="min-w-0 space-y-1 text-[26px] font-semibold">
        {voci.map((v) => (
          <li key={v.testo} className="flex items-center gap-3">
            <span aria-hidden className="inline-block h-[18px] w-[18px] rounded-sm" style={v.campione} />
            {v.testo} <span className="tabular-nums">{cifra(v.valore)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────────── riquadri di riserva ─────────────────────────────

function Salute30({ serie }: { serie: (number | null)[] }) {
  const pezzi = tratti(serie, 100, W, H);
  const ultimo = [...serie].reverse().find((v) => v != null) ?? null;
  return (
    <>
      <p className="text-center text-[18px] font-semibold tabular-nums">oggi: {cifra(ultimo)}%</p>
      <div className="relative min-h-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
          {[0, 0.5, 1].map((k) => (
            <line key={k} x1={0} x2={W} y1={H * k} y2={H * k} stroke={C.griglia} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {pezzi.map((q, i) => (
            <polyline key={i} points={q.map((x) => x.join(",")).join(" ")} fill="none" stroke={C.azzurro} strokeWidth={4} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <Legenda voci={[{ testo: "salute in %, un punto al giorno", campione: PIENO_AZZURRO }]} />
    </>
  );
}

/** Righe con etichetta fissa, numero e barra lunga in proporzione al più grande. */
function Righe({ voci }: { voci: Array<[string, number | null]> }) {
  const max = Math.max(1, ...voci.map(([, v]) => v ?? 0));
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-3">
      {voci.map(([testo, v]) => (
        <div key={testo} className="grid items-center gap-4 text-[22px]" style={{ gridTemplateColumns: "minmax(0, 11rem) 4.5rem minmax(0, 1fr)" }}>
          <span className="truncate" style={{ color: C.chiaro }}>{testo}</span>
          <span className="text-right font-bold tabular-nums">{cifra(v)}</span>
          <span className="h-4 rounded-sm" style={{ width: `${((v ?? 0) / max) * 100}%`, minWidth: (v ?? 0) > 0 ? 4 : 0, background: C.azzurro }} />
        </div>
      ))}
    </div>
  );
}

function Trio({ voci }: { voci: Array<[string, number | null]> }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-around gap-4">
      {voci.map(([testo, v]) => (
        <div key={testo} className="min-w-0 text-center">
          <p className="text-[56px] font-bold leading-none tabular-nums">{cifra(v)}</p>
          <p className="mt-2 text-[20px]" style={{ color: C.tenue }}>{testo}</p>
        </div>
      ))}
    </div>
  );
}
