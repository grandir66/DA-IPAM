/**
 * Registro di chi cambia le scansioni VA (Riccardo, 03/12/2026: «non si possono perdere scansioni così a caso»,
 * «un attaccante potrebbe usare il sistema per nascondere le vulnerabilità»). Una riga ogni volta che la
 * pianificazione di una rete nasce, cambia, si spegne o si toglie, e ogni volta che una rete viene sbloccata:
 * quando, chi, com'era, com'è. È nato da un impianto dove tutte le cadenze erano diventate mensili in un
 * pomeriggio e nessuna pagina diceva chi era stato.
 *
 * Lo scrive il deposito delle pianificazioni (`edge-schedule-store.ts`), non le rotte: chiunque salvi passa di lì.
 * Sta nel database del cliente. Nessun segreto: solo nomi di reti e orari.
 */
import type Database from "better-sqlite3";
import { autoreCorrente } from "@/lib/autore-richiesta";
import { describeCron, describeFinestra, type Frequency } from "./cron-builder";

export type AzionePiano = "creata" | "cambiata" | "sospesa" | "riaccesa" | "tolta" | "sbloccata";

export interface RigaRegistroPiani {
  id: number;
  at: string;
  network_id: number | null;
  rete: string;
  azione: AzionePiano;
  chi: string;
  prima: string | null;
  dopo: string | null;
}

const DDL = `CREATE TABLE IF NOT EXISTS va_registro_piani (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  network_id INTEGER,
  rete TEXT NOT NULL,
  azione TEXT NOT NULL,
  chi TEXT NOT NULL,
  prima TEXT,
  dopo TEXT
)`;

type Riga = Record<string, unknown> | undefined;

/** La pianificazione di una rete in una frase, com'è scritta nella riga; `null` = non c'è niente di acceso. Pura. */
export function descriviPiano(r: Riga): string | null {
  if (!r) return null;
  if (r.modo === "finestra") {
    if (!r.fascia_attiva || !r.fascia_dalle || !r.fascia_alle) return null;
    try {
      return `A finestra: ${describeFinestra({
        giorni: String(r.fascia_giorni ?? "").match(/\d/g)?.map(Number) ?? [],
        dalle: String(r.fascia_dalle), alle: String(r.fascia_alle), ripeti: r.ripeti === "settimana" ? "settimana" : "mese",
      })}`;
    } catch {
      return `A finestra: ${String(r.fascia_dalle)}-${String(r.fascia_alle)}`;
    }
  }
  if (!r.enabled) return null;
  const profilo = r.profile ? `, profilo ${String(r.profile)}` : "";
  if (!r.frequency || !r.at_time) return `A orario: cron ${String(r.cron_expr ?? "?")}${profilo}`;
  try {
    return `A orario: ${describeCron({
      frequency: r.frequency as Frequency, at: String(r.at_time),
      daysOfWeek: String(r.days_of_week ?? "").match(/\d/g)?.map(Number), dayOfMonth: (r.day_of_month as number | null) ?? undefined,
    })}${profilo}`;
  } catch {
    return `A orario: cron ${String(r.cron_expr ?? "?")}${profilo}`;
  }
}

/** Che cosa è successo fra prima e dopo; `null` = niente da scrivere. Pura. */
export function azioneDelCambio(prima: string | null, dopo: string | null, cera: boolean): AzionePiano | null {
  if (prima === dopo) return null;
  if (dopo === null) return cera ? "sospesa" : "tolta";
  if (prima === null) return cera ? "riaccesa" : "creata";
  return "cambiata";
}

function nomeRete(d: Database.Database, networkId: number): string {
  const n = d.prepare("SELECT name, cidr FROM networks WHERE id = ?").get(networkId) as { name: string | null; cidr: string } | undefined;
  return n ? (n.name ? `${n.name} (${n.cidr})` : n.cidr) : `rete ${networkId}`;
}

export function scriviRegistroPiani(d: Database.Database, riga: { network_id: number; azione: AzionePiano; prima: string | null; dopo: string | null; chi?: string }): void {
  d.exec(DDL);
  d.prepare("INSERT INTO va_registro_piani (network_id, rete, azione, chi, prima, dopo) VALUES (?, ?, ?, ?, ?, ?)")
    .run(riga.network_id, nomeRete(d, riga.network_id), riga.azione, riga.chi ?? autoreCorrente(), riga.prima, riga.dopo);
}

/**
 * Esegue una scrittura sulla pianificazione di una rete e ne lascia la riga nel registro, nella stessa transazione:
 * un cambio non passa senza traccia, e una traccia non resta senza cambio.
 */
export function conRegistro(d: Database.Database, networkId: number, scrivi: () => void): void {
  const leggi = () => d.prepare("SELECT * FROM edge_scan_schedules WHERE network_id = ?").get(networkId) as Riga;
  d.transaction(() => {
    const rigaPrima = leggi();
    const prima = descriviPiano(rigaPrima);
    scrivi();
    const rigaDopo = leggi();
    const dopo = descriviPiano(rigaDopo);
    // «tolta» se la riga non c'è più; «sospesa» se resta ma spenta. Alla nascita: c'era già una riga spenta = «riaccesa».
    const azione = azioneDelCambio(prima, dopo, dopo === null ? !!rigaDopo : !!rigaPrima);
    if (azione) scriviRegistroPiani(d, { network_id: networkId, azione, prima, dopo });
  })();
}

export function leggiRegistroPiani(d: Database.Database, limite = 100): RigaRegistroPiani[] {
  d.exec(DDL);
  return d.prepare("SELECT id, at, network_id, rete, azione, chi, prima, dopo FROM va_registro_piani ORDER BY id DESC LIMIT ?").all(limite) as RigaRegistroPiani[];
}
