"use client";

/**
 * Panoramica dello switch (artboard Switch): striscia dei numeri, pannello frontale con il dettaglio della porta
 * scelta, «Porte da guardare» con i filtri a chip e sotto le VLAN in breve (8), vicini, hardware se noto, fonti. Deve stare in
 * 1440×900 senza scorrere la pagina: la tabella scorre dentro il suo riquadro.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "@/components/link";
import { cn } from "@/lib/utils";
import type { SwitchPort } from "@/types";
import { accesoDa } from "@/lib/scheda/panoramica";
import { casellePanoramicaSwitch, numeroPorta, porteDaGuardare, vlanDistinte, motiviPorta } from "@/lib/scheda/porte-da-guardare";
import { Campo, parseUtcDate } from "../../blocchi";
import { Riquadro } from "../../riquadro";
import { RigaFontiScheda, type Fonte } from "../../riga-fonti";
import { StrisciaNumeri } from "../../striscia-numeri";
import type { ContestoScheda } from "../../contesto";
import { vlanDaMatrice } from "@/lib/scheda/vlan-switch";
import { PannelloFrontale } from "./pannello-frontale";
import { disponiPannello } from "@/lib/catalogo-porte/disponi";
import { fetchJson } from "@/lib/fetch-json";
import type { RispostaModelloPorte } from "@/app/api/devices/[id]/modello-porte/route";
import { AttaccatoCella, PoePorta, StatoPorta, Velocita, colonneConDato } from "./celle";
import { attaccatoA, porteDi, viciniDi } from "./dati-porte";
import { useVlanSwitch } from "./vlan";

type Filtro = "guardare" | "trunk" | "poe" | "tutte";

/** Righe del riquadro VLAN: le altre si vedono dalla tab («tutte (N) ›»). */
const VLAN_IN_PANORAMICA = 8;

const breve = (iso: string): string =>
  parseUtcDate(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Uptime: dalla scansione dell'apparato, altrimenti da LibreNMS (secondi → giorni). */
function accesoDaSwitch(ctx: ContestoScheda): string | null {
  const dalla = accesoDa(ctx.device?.device_info ?? null);
  if (dalla) return dalla;
  const s = ctx.librenms?.device?.uptime_seconds;
  return s ? `${Math.floor(s / 86400)} g` : null;
}

function DettaglioPorta({ p, motivi }: { p: SwitchPort | undefined; motivi: string[] }) {
  if (!p) return <p className="text-sm text-muted-foreground">Clic su una porta del pannello per vederne il dettaglio.</p>;
  const a = attaccatoA(p);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      <dt className="text-[13px] text-muted-foreground">Porta</dt>
      <dd className="font-semibold"><span className="font-mono">{p.port_name}</span> · <StatoPorta p={p} /></dd>
      <dt className="text-[13px] text-muted-foreground">Attaccato</dt>
      <dd>{a.hostId ? <Link href={`/objects/${a.hostId}`} className="font-medium text-[#006C96] hover:underline dark:text-sky-300">{a.testo}</Link> : a.testo}{a.dettaglio ? <span className="text-muted-foreground"> · {a.dettaglio}</span> : null}</dd>
      {(p.speed || p.duplex) && (<><dt className="text-[13px] text-muted-foreground">Velocità</dt><dd><Velocita p={p} /></dd></>)}
      {p.vlan != null && (<><dt className="text-[13px] text-muted-foreground">VLAN</dt><dd className="font-mono">{p.vlan}</dd></>)}
      {p.poe_status && (<><dt className="text-[13px] text-muted-foreground">PoE</dt><dd><PoePorta p={p} /></dd></>)}
      <dt className="text-[13px] text-muted-foreground">MAC visti</dt>
      <dd className="font-mono">{p.mac_count}</dd>
      {p.stp_state && (<><dt className="text-[13px] text-muted-foreground">STP</dt><dd className="capitalize">{p.stp_state}</dd></>)}
      {motivi.length > 0 && (<><dt className="text-[13px] text-muted-foreground">Da guardare</dt><dd className="font-semibold">▲ {motivi.join("; ")}</dd></>)}
    </dl>
  );
}

export function PanoramicaSwitch({ ctx }: { ctx: ContestoScheda }) {
  const { device, librenms, apriTab } = ctx;
  const porte = porteDi(ctx);
  const vicini = viciniDi(ctx);
  const [filtro, setFiltro] = useState<Filtro>("guardare");
  const [scelta, setScelta] = useState<number | null>(null);
  // Con la lettura delle VLAN via SNMP la Panoramica conta come la tab (stessa matrice); senza, i PVID di switch_ports.
  const { stato: statoVlan } = useVlanSwitch((device?.switch_vlan_n ?? 0) > 0 ? device?.id : undefined);
  const vlanLette = statoVlan.fase === "ok" && statoVlan.dati.matrice.qualita !== "solo_pvid" ? vlanDaMatrice(statoVlan.dati.matrice) : null;

  // Modello nel catalogo delle porte: finché non arriva (o se la richiesta fallisce) il pannello è quello generico.
  const [modelloPorte, setModelloPorte] = useState<RispostaModelloPorte["trovato"]>(null);
  const idApparato = device?.id;
  useEffect(() => {
    if (!idApparato) return;
    let vivo = true;
    fetchJson<RispostaModelloPorte>(`/api/devices/${idApparato}/modello-porte`)
      .then((r) => { if (vivo) setModelloPorte(r.ok ? r.data.trovato : null); })
      .catch(() => { if (vivo) setModelloPorte(null); });
    return () => { vivo = false; };
  }, [idApparato]);

  const guarda = useMemo(() => porteDaGuardare(porte), [porte]);
  const motiviPer = useMemo(() => new Map(guarda.map((g) => [g.porta.id, g.motivi])), [guarda]);

  // Le prese del pannello (stessa disposizione che disegna PannelloFrontale): «Porte su» conta quelle, non aggregati e VLAN.
  const prese = useMemo(() => {
    const c = disponiPannello(porte, modelloPorte?.modello ?? null).gruppi.flatMap((g) => g.caselle);
    return { lette: c.flatMap((x) => (x.porta ? [x.porta] : [])), totale: c.length };
  }, [porte, modelloPorte]);

  const caselle = casellePanoramicaSwitch({
    porte,
    ...(prese.totale > 0 ? { pannello: prese } : {}),
    vicini: vicini.length,
    protocolliVicini: [...new Set(vicini.map((v) => v.protocollo).filter(Boolean))],
    acceso: accesoDaSwitch(ctx),
    ...(vlanLette ? { vlan: vlanLette } : {}),
  });

  const conteggi = {
    guardare: guarda.length,
    trunk: porte.filter((p) => p.is_trunk).length,
    poe: porte.filter((p) => p.poe_status === "delivering").length,
    tutte: porte.length,
  };
  const elenco = porte.filter((p) =>
    filtro === "guardare" ? motiviPer.has(p.id) : filtro === "trunk" ? !!p.is_trunk : filtro === "poe" ? p.poe_status === "delivering" : true,
  );
  const col = colonneConDato(porte);
  const selezionata = porte.find((p) => p.id === scelta);
  const vlan = vlanLette ?? vlanDistinte(porte);

  const di = device?.device_info ?? null;
  const haHardware = !!(di && (di.cpu_model || di.ram_total_gb || di.ram_total_mb));

  const fonti: Fonte[] = [];
  if (device) {
    fonti.push(di?.scanned_at
      ? { nome: "Scansione apparato", esito: "ok", quando: breve(di.scanned_at) }
      : porte.length > 0 && porte[0]?.timestamp
        ? { nome: "Scansione porte", esito: "ok", quando: breve(porte[0].timestamp) }
        : { nome: "Scansione apparato", esito: "assente", nota: "mai eseguita" });
  }
  if (librenms?.configured) {
    fonti.push(librenms.mapped
      ? { nome: "LibreNMS", esito: "ok", ...(librenms.lastSyncedAt ? { quando: breve(librenms.lastSyncedAt) } : {}) }
      : { nome: "LibreNMS", esito: "non_abbinato" });
  }

  const chip = (id: Filtro, etichetta: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setFiltro(id)}
      aria-pressed={filtro === id}
      className={cn("h-7 rounded-full border px-3 text-[13px] font-semibold", filtro === id ? "border-[#0D2537] bg-[#0D2537] text-white dark:border-slate-200 dark:bg-slate-200 dark:text-[#0D2537]" : "bg-card hover:bg-muted")}
    >
      {etichetta} {conteggi[id]}
    </button>
  );

  return (
    <div className="space-y-4">
      <StrisciaNumeri caselle={caselle} onApriTab={apriTab} />

      <Riquadro titolo="Pannello frontale" vuoto={porte.length === 0}>
        <PannelloFrontale porte={porte} scelta={scelta} onScegli={setScelta} modello={modelloPorte} />
      </Riquadro>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Riquadro
            titolo="Porte da guardare"
            vuoto={porte.length === 0}
            azione={<div className="flex flex-wrap items-center gap-1.5">{chip("guardare", "Da guardare")}{chip("trunk", "Trunk")}{conteggi.poe > 0 && chip("poe", "PoE")}{chip("tutte", "Tutte")}
              <button type="button" onClick={() => apriTab("porte")} className="ml-1 text-[13px] font-semibold text-[#006C96] hover:underline dark:text-sky-300">tabella completa ›</button></div>}
          >
            {elenco.length === 0 ? (
              <p className="text-sm text-muted-foreground">{filtro === "guardare" ? "✓ Nessuna porta da guardare: niente half duplex, né porte non trunk con molti MAC." : "Nessuna porta."}</p>
            ) : (
              <div className="-m-4 max-h-[230px] overflow-auto">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 border-b-2 bg-muted">
                    <tr>
                      {["Porta", "Stato", col.velocita && "Velocità", col.vlan && "VLAN", col.poe && "PoE", col.stp && "STP", "Cosa c'è attaccato", "Perché"].filter(Boolean).map((h) => (
                        <th key={String(h)} className="whitespace-nowrap px-3 py-1.5 text-left font-semibold text-muted-foreground">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {elenco.map((p) => (
                      <tr key={p.id} onClick={() => setScelta(p.id)} className={cn("cursor-pointer border-b hover:bg-muted/40", scelta === p.id && "bg-[#FFF6C2] dark:bg-[#4A3F00]")}>
                        <td className="px-3 py-1.5 font-mono font-semibold">{numeroPorta(p)}</td>
                        <td className="whitespace-nowrap px-3 py-1.5">{motiviPer.has(p.id) && <span aria-hidden>▲ </span>}<StatoPorta p={p} /></td>
                        {col.velocita && <td className="whitespace-nowrap px-3 py-1.5"><Velocita p={p} /></td>}
                        {col.vlan && <td className="px-3 py-1.5 font-mono">{p.vlan ?? "—"}</td>}
                        {col.poe && <td className="whitespace-nowrap px-3 py-1.5"><PoePorta p={p} /></td>}
                        {col.stp && <td className="px-3 py-1.5 capitalize">{p.stp_state ?? "—"}</td>}
                        <td className="px-3 py-1.5"><AttaccatoCella p={p} /></td>
                        <td className="px-3 py-1.5">{(motiviPer.get(p.id) ?? []).join("; ") || (p.is_trunk ? "uplink" : "—")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Riquadro>

          <Riquadro titolo={`VLAN (${vlan.length})`} vuoto={vlan.length === 0}
            azione={<button type="button" onClick={() => apriTab("vlan")} className="text-[13px] font-semibold text-[#006C96] hover:underline dark:text-sky-300">tutte ({vlan.length}) ›</button>}>
            {/* Al più 8 VLAN, su due colonne da 4 sotto le porte: in colonna a destra la pagina scorreva a 1440×900. */}
            <ul className="grid grid-flow-col grid-cols-2 grid-rows-4 gap-x-6 gap-y-1 text-[13px]">
              {vlan.slice(0, VLAN_IN_PANORAMICA).map((v) => (
                <li key={v.vlan} className="flex gap-2"><span className="w-12 shrink-0 font-mono font-semibold">{v.vlan}</span><span>{v.porte} {v.porte === 1 ? "porta" : "porte"}{v.trunk > 0 ? ` (${v.trunk} trunk)` : ""}</span></li>
              ))}
            </ul>
          </Riquadro>
        </div>

        <div className="min-w-0 space-y-4">
          <Riquadro titolo={selezionata ? `Porta ${numeroPorta(selezionata)}` : "Dettaglio porta"} vuoto={porte.length === 0}>
            <DettaglioPorta p={selezionata} motivi={selezionata ? motiviPorta(selezionata) : []} />
          </Riquadro>

          <Riquadro titolo={`Vicini (${vicini.length})`} vuoto={vicini.length === 0}
            azione={<button type="button" onClick={() => apriTab("vicini")} className="text-[13px] font-semibold text-[#006C96] hover:underline dark:text-sky-300">tutti ({vicini.length}) ›</button>}>
            <ul className="space-y-1 text-[13px]">
              {vicini.slice(0, 4).map((v) => (
                <li key={v.chiave} className="flex gap-2"><span className="w-14 shrink-0 font-mono font-semibold">{v.portaLocale.replace(/^\D+/, "") || v.portaLocale}</span><span className="min-w-0 truncate">{v.nome}{v.portaRemota ? ` · porta ${v.portaRemota}` : ""} <span className="text-muted-foreground">· {v.protocollo.toUpperCase()}</span></span></li>
              ))}
            </ul>
          </Riquadro>

          <Riquadro titolo="Hardware" vuoto={!haHardware}>
            <dl className="grid grid-cols-2 gap-3">
              <Campo label="CPU" value={di?.cpu_model} />
              <Campo label="RAM" value={di?.ram_total_gb != null ? `${di.ram_total_gb} GB` : di?.ram_total_mb ? `${di.ram_total_mb} MB` : null} />
            </dl>
          </Riquadro>
        </div>
      </div>

      <RigaFontiScheda ctx={ctx} fonti={fonti} />
    </div>
  );
}
