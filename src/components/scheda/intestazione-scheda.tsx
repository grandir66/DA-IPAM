"use client";

/**
 * Intestazione della scheda apparato, in una riga (artboard Main ①): indietro, nome, IP, tipo (pieno navy),
 * ruoli (bordo navy su bianco), stato con ms, «marca · modello · firmware» (o «VM n su <nodo>»), UN badge di
 * credenziale, e a destra le azioni. Il dato che manca non si rende (niente «—»).
 */
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BadgeSenzaProva } from "@/components/devices/credenziali-assegnate";
import { STILE_STATO } from "@/components/shared/stile-stato-modulo";
import { ETICHETTE_RUOLI, type RuoloServer } from "@/lib/classification/canonico";
import { senzaCredenzialeProvata } from "@/lib/devices/credenziali-assegnate";
import { marcaRilevata } from "@/lib/devices/marca-rilevata";
import type { TipoScheda } from "@/lib/scheda/tipo-scheda";
import { FUSO_UTENTI, parseDbDate } from "@/lib/db-date";
import { cn } from "@/lib/utils";
import { BottoneCopia } from "@/components/shared/copia";
import type { HostDetail } from "@/types";
import type { DeviceFull } from "./dati";
import { PersonaScheda } from "./persona-scheda";

export const ETICHETTA_TIPO: Record<TipoScheda, string> = {
  switch: "Switch",
  router: "Router",
  firewall: "Firewall",
  storage: "Storage",
  hypervisor: "Hypervisor",
  server_windows: "Server Windows",
  server_linux: "Server Linux",
  stampante: "Stampante",
  ups: "UPS",
  generico: "Apparato",
  host: "Host",
};

const PASTIGLIA = "inline-flex min-h-[26px] items-center gap-1.5 whitespace-nowrap rounded-md border-2 px-2.5 py-0.5 text-[13px] font-semibold leading-tight";

/** Il job di scansione automatica che legge questo apparato (J4); `altri` = gli altri job che lo contengono. */
export interface ScansioneAutomatica {
  jobId: number;
  frequenza: string;
  attivo: boolean;
  /** L'esito di QUESTO apparato nell'ultimo giro del job (non il `last_run` del job); null = mai letto. */
  esito: { stato: "ok" | "parziale" | "errore" | "escluso" | "saltato"; giro_il: string } | null;
  prossima: string | null;
  altri: number;
}

/** Giorno e ora in ora italiana («22/10, 10:00»): `giro_il` è UTC come lo scrive il DB, `prossima` è ISO. */
const giornoOra = (d: Date): string =>
  new Intl.DateTimeFormat("it-IT", { timeZone: FUSO_UTENTI, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);

const ESITO_APPARATO: Record<NonNullable<ScansioneAutomatica["esito"]>["stato"], string> = {
  ok: "✓ letto", parziale: "▲ parziale", errore: "✕ errore", escluso: "● escluso", saltato: "● saltato",
};

/** «VM 105 su DA-PX-01» quando l'abbinamento con Proxmox c'è (lo fornisce la scheda dell'hypervisor, T6). */
export interface VmSu { vmid: number; nodo: string; href?: string }

/** Nomi brevi dei ruoli per l'intestazione (artboard: «DC · DNS · DHCP»): lasciano posto al nome dell'apparato. L'intero sta nel title. */
const RUOLO_BREVE: Partial<Record<RuoloServer, string>> = { dc: "DC" };

const maiuscolaIniziale = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function IntestazioneScheda({
  host,
  device,
  tipo,
  ruoli,
  azioni,
  vmSu,
  apparatoCluster,
  scansioneAutomatica,
  isAdmin = false,
}: {
  host: HostDetail;
  device: DeviceFull | null;
  tipo: TipoScheda;
  ruoli: string[];
  azioni: ReactNode;
  vmSu?: VmSu | null;
  /** Host aperto = un altro IP dello stesso apparato: la scheda è quella dell'apparato, l'IP in testa è quello aperto. */
  apparatoCluster?: HostDetail["apparato_cluster"];
  /** J4: pastiglia «↻ in scansione automatica · ogni 4 ore» che apre il job; null = l'apparato non è in nessun job. */
  scansioneAutomatica?: ScansioneAutomatica | null;
  /** Chi può cambiare la persona dalla pastiglia (08/12/2026). */
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const nome = host.custom_name || host.hostname || host.dns_reverse || host.ip;
  const stato = host.status === "online" ? STILE_STATO.ok : host.status === "offline" ? STILE_STATO.guasto : STILE_STATO.da_verificare;
  const testoStato = host.status === "online" ? "online" : host.status === "offline" ? "offline" : "stato sconosciuto";

  const marca = (device?.vendor === "other" ? marcaRilevata(host) : null) ?? device?.device_info?.manufacturer ?? host.device_manufacturer ?? (device?.vendor && device.vendor !== "other" ? maiuscolaIniziale(device.vendor) : null) ?? host.vendor;
  const identita = vmSu
    ? null
    : [marca, device?.model ?? host.model, device?.firmware ?? host.firmware].filter((v): v is string => !!v && v.trim() !== "").join(" · ");

  // Con la pastiglia J4 la riga è piena: marca e modello cedono il posto sotto 2xl, il nome dell'apparato no.
  const enScansione = !!scansioneAutomatica;
  const provate = (host.host_credentials ?? []).filter((hc) => hc.validated === 1).length;
  const ruoliNoti = ruoli.filter((r): r is RuoloServer => r in ETICHETTE_RUOLI);

  return (
    <div className="sticky top-0 z-20 -mx-4 border-b bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
      {/* Una riga da lg in su: nome e marca/modello si accorciano, pastiglie e azioni no. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 lg:flex-nowrap">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="shrink-0" aria-label="Indietro" title="Indietro">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="min-w-0 shrink truncate text-xl font-bold tracking-tight" title={nome}>{nome}</h1>
        <BottoneCopia valore={host.ip} className="shrink-0"><span className="font-mono text-sm text-muted-foreground">{host.ip}</span></BottoneCopia>
        <span className={cn(PASTIGLIA, "shrink-0 border-[#0D2537] bg-[#0D2537] text-white dark:border-[#E6EEF4] dark:bg-[#E6EEF4] dark:text-[#0D2537]")}>{ETICHETTA_TIPO[tipo]}</span>
        {ruoliNoti.map((r) => (
          <span key={r} title={ETICHETTE_RUOLI[r]} className={cn(PASTIGLIA, "shrink-0 border-[#0D2537] bg-white text-[#0D2537] dark:border-[#E6EEF4] dark:bg-transparent dark:text-[#E6EEF4]")}>{RUOLO_BREVE[r] ?? ETICHETTE_RUOLI[r]}</span>
        ))}
        <span className={cn(PASTIGLIA, "shrink-0", stato.classi)}>
          {stato.segno} {testoStato}
          {host.last_response_time_ms != null && host.status === "online" ? ` · ${host.last_response_time_ms} ms` : ""}
        </span>
        {/* Persona (08/12/2026): chi usa l'apparato; un clic la cambia, e cambia anche sull'asset. */}
        <PersonaScheda hostId={host.id} etichetta={nome} isAdmin={isAdmin} classe={cn(PASTIGLIA, "shrink-0 border-[#0D2537] bg-white text-[#0D2537] dark:border-[#E6EEF4] dark:bg-transparent dark:text-[#E6EEF4]")} />
        {vmSu ? (
          // Il testo secondario si accorcia per primo: il nome dell'apparato resta leggibile a 1440.
          <span className={cn("min-w-0 flex-1 truncate whitespace-nowrap text-sm text-muted-foreground", enScansione && "hidden 2xl:block")} title={`VM ${vmSu.vmid} su ${vmSu.nodo}`}>
            {vmSu.href ? <Link href={vmSu.href} className="underline underline-offset-2">VM {vmSu.vmid} su {vmSu.nodo}</Link> : `VM ${vmSu.vmid} su ${vmSu.nodo}`}
          </span>
        ) : identita ? (
          <span className={cn("min-w-0 flex-1 truncate text-sm text-muted-foreground", enScansione && "hidden 2xl:block")} title={identita}>{identita}</span>
        ) : null}
        {device && (senzaCredenzialeProvata(provate)
          ? <span className="shrink-0"><BadgeSenzaProva /></span>
          : <span className={cn(PASTIGLIA, "shrink-0", STILE_STATO.ok.classi)}>{STILE_STATO.ok.segno} credenziale provata</span>)}
        {/* Neutra con bordo scuro, come «offline» della tavola: fondo bianco, testo scuro. */}
        {scansioneAutomatica && (
            <Link
              href={`/settings/schedulazioni#job.${scansioneAutomatica.jobId}`}
              title="Apri il job di scansione automatica"
              className={cn(PASTIGLIA, "shrink-0 border-[#0D2537] bg-white text-[#0D2537] hover:underline dark:border-[#E6EEF4] dark:bg-transparent dark:text-[#E6EEF4]")}
            >
              ↻ {scansioneAutomatica.attivo ? `in scansione automatica · ${scansioneAutomatica.frequenza}` : "scansione automatica sospesa"}
              {scansioneAutomatica.altri > 0 ? ` +${scansioneAutomatica.altri}` : ""}
            </Link>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">{azioni}</div>
      </div>
      {scansioneAutomatica && (scansioneAutomatica.esito || scansioneAutomatica.prossima) && (
        // In una riga a sé: sulla riga della testata non c'è posto senza accorciare il nome dell'apparato (max-w-7xl).
        <p className="mt-1.5 pl-1 text-[13px] text-muted-foreground">
          {scansioneAutomatica.esito
            ? <>ultima lettura {giornoOra(parseDbDate(scansioneAutomatica.esito.giro_il))} · <span className="font-semibold text-foreground">{ESITO_APPARATO[scansioneAutomatica.esito.stato]}</span></>
            : "mai letto"}
          {scansioneAutomatica.prossima ? ` · prossima ${giornoOra(new Date(scansioneAutomatica.prossima))}` : ""}
        </p>
      )}
      {apparatoCluster && (
        <p className="mt-1.5 pl-1 text-sm text-muted-foreground">
          stesso apparato di{" "}
          <Link href={`/objects/${apparatoCluster.host_id}`} className="font-semibold text-[#006C96] underline underline-offset-2 dark:text-sky-300">{apparatoCluster.nome}</Link>
          {" "}· {apparatoCluster.n_indirizzi} indirizzi
        </p>
      )}
    </div>
  );
}
