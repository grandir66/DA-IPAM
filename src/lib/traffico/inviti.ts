/**
 * Inviti per installare una sonda (Riccardo, 10/12/2026): IPAM genera un codice a uso singolo che vale un'ora; con
 * quel codice il nodo scarica lo script e il collector, e la sonda si registra da sola. ADR 0047.
 *
 * Regole da non rompere:
 * - il codice esce solo da `creaInvito`; nel database c'è il suo SHA-256 e il confronto avviene sugli hash;
 * - un invito si chiude una volta sola (`chiudiInvito`, dentro la transazione che crea il collector);
 * - i dati dell'invito finiscono in uno script di shell: qui dentro si accettano solo caratteri innocui;
 * - le date le scrive e le confronta questo modulo (ISO, UTC), mai `datetime('now')` di SQLite.
 */
import { createHash, randomInt } from "node:crypto";
import type Database from "better-sqlite3";
import { dbTraffico } from "./lettura";

export const ALFABETO_CODICE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const MINUTI_INVITO = 60;
export const PORTA_SONDA = 8477;
/** I cinque passi dell'installazione, nell'ordine in cui avvengono. Il passo N ha indice N-1. */
export const PASSI_INVITO = [
  "Codice usato dal nodo",
  "VM creata, copia attiva",
  "Installa collector, Zeek e Suricata",
  "La sonda si registra da sola",
  "IPAM la richiama e manda le regole",
] as const;
const ERRORE_MAX = 300;

export interface DatiInvito {
  tipo: "proxmox" | "debian";
  nome: string;
  /** IPv4 con maschera, es. `192.0.2.10/24`. */
  indirizzo: string;
  gateway: string;
  vlan_fuori: number[];
  esportatori: string[];
  /** La sonda ospita anche honeypot (28/12/2026): una scheda di rete in più. */
  esche?: boolean;
}
export interface Invito extends Omit<DatiInvito, "tipo"> {
  id: number;
  /** «esche» = prepara a ospitare honeypot una sonda che c'è già (`creaPreparazione`): non registra niente. */
  tipo: DatiInvito["tipo"] | "esche";
  creato: string;
  scade: string;
  creato_da: string;
  stato: "aperto" | "usato" | "annullato" | "scaduto";
  /** Ultimo passo fatto (0 = nessuno). */
  passo: number;
  errore: string | null;
  /** Il passo durante il quale è nato l'errore. */
  errore_passo: number | null;
  aggiornato: string;
  collector_id: number | null;
}
export type SituazioneInvito = "in_attesa" | "in_corso" | "ferma" | "finita" | "non_finita" | "scaduta" | "annullata";

export class InvitoNonValido extends Error {
  constructor(readonly campo: keyof DatiInvito, messaggio: string) {
    super(messaggio);
    this.name = "InvitoNonValido";
  }
}

interface RigaInvito {
  id: number; tipo: string; nome: string; indirizzo: string; gateway: string; vlan_fuori: string; esportatori: string;
  creato: string; scade: string; creato_da: string; stato: string; passo: number; errore: string | null;
  errore_passo: number | null; aggiornato: string; collector_id: number | null; esche: number;
}
const CAMPI = "id, tipo, nome, indirizzo, gateway, vlan_fuori, esportatori, esche, creato, scade, creato_da, stato, passo, errore, errore_passo, aggiornato, collector_id";

function daRiga(r: RigaInvito, adesso: Date): Invito {
  const scaduto = r.stato === "aperto" && r.scade <= adesso.toISOString();
  return {
    id: r.id, tipo: r.tipo === "debian" || r.tipo === "esche" ? r.tipo : "proxmox", nome: r.nome, indirizzo: r.indirizzo, gateway: r.gateway,
    vlan_fuori: r.vlan_fuori.split(" ").filter(Boolean).map(Number),
    esportatori: r.esportatori.split(",").filter(Boolean),
    esche: r.esche === 1,
    creato: r.creato, scade: r.scade, creato_da: r.creato_da,
    stato: scaduto ? "scaduto" : (r.stato as Invito["stato"]),
    passo: r.passo, errore: r.errore, errore_passo: r.errore_passo, aggiornato: r.aggiornato, collector_id: r.collector_id,
  };
}

/** Un IPv4 scritto per esteso come numero, o null. Niente zeri davanti, niente altro. */
function ipv4(testo: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(testo);
  if (!m) return null;
  let n = 0;
  for (const parte of m.slice(1)) {
    if (parte.length > 1 && parte.startsWith("0")) return null;
    const v = Number(parte);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

/** L'indirizzo senza maschera di `192.0.2.10/24`. */
export function soloIndirizzo(conMaschera: string): string {
  return conMaschera.split("/")[0];
}

function valida(d: DatiInvito): DatiInvito {
  if (d.tipo !== "proxmox" && d.tipo !== "debian") throw new InvitoNonValido("tipo", "Il tipo è «proxmox» o «debian»");
  const nome = typeof d.nome === "string" ? d.nome.trim() : "";
  // Il nome finisce in uno script e diventa il nome della VM: lettere, cifre, spazio, punto, trattino, trattino basso.
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$/.test(nome)) {
    throw new InvitoNonValido("nome", "Il nome ha da 1 a 80 caratteri: lettere, cifre, spazio, punto e trattino");
  }
  const m = /^([0-9.]+)\/(\d{1,2})$/.exec(typeof d.indirizzo === "string" ? d.indirizzo.trim() : "");
  const ip = m ? ipv4(m[1]) : null;
  const bit = m ? Number(m[2]) : 0;
  if (!m || ip === null || bit < 8 || bit > 30) {
    throw new InvitoNonValido("indirizzo", "L'indirizzo è un IPv4 con la maschera, da /8 a /30 (es. 192.0.2.10/24)");
  }
  const grandezza = 2 ** (32 - bit);
  const rete = ip - (ip % grandezza);
  if (ip === rete || ip === rete + grandezza - 1) {
    throw new InvitoNonValido("indirizzo", "È l'indirizzo della rete o il broadcast, non quello di una macchina");
  }
  const gw = ipv4(typeof d.gateway === "string" ? d.gateway.trim() : "");
  if (gw === null || gw === ip || gw <= rete || gw >= rete + grandezza - 1) {
    throw new InvitoNonValido("gateway", "Il gateway è un IPv4 della stessa rete della sonda, diverso dal suo indirizzo");
  }
  if (!Array.isArray(d.vlan_fuori) || d.vlan_fuori.length > 32 || d.vlan_fuori.some((v) => !Number.isInteger(v) || v < 1 || v > 4094)) {
    throw new InvitoNonValido("vlan_fuori", "Le VLAN da non copiare sono numeri da 1 a 4094");
  }
  if (!Array.isArray(d.esportatori) || d.esportatori.length > 16 || d.esportatori.some((e) => typeof e !== "string" || ipv4(e) === null)) {
    throw new InvitoNonValido("esportatori", "Gli apparati che mandano flussi sono al più 16 indirizzi IPv4 singoli");
  }
  return {
    tipo: d.tipo, nome, indirizzo: `${m[1]}/${bit}`, gateway: d.gateway.trim(),
    vlan_fuori: [...new Set(d.vlan_fuori)], esportatori: [...new Set(d.esportatori)], esche: d.esche === true,
  };
}

function normalizzaCodice(codice: string): string | null {
  if (typeof codice !== "string" || codice.length > 40) return null;
  const c = codice.toUpperCase().replace(/-/g, "");
  if (c.length !== 12) return null;
  for (const lettera of c) if (!ALFABETO_CODICE.includes(lettera)) return null;
  return c;
}
function nuovoCodice(): string {
  let grezzo = "";
  for (let i = 0; i < 12; i++) grezzo += ALFABETO_CODICE[randomInt(ALFABETO_CODICE.length)];
  return grezzo;
}
const aGruppi = (grezzo: string) => `${grezzo.slice(0, 4)}-${grezzo.slice(4, 8)}-${grezzo.slice(8)}`;
const hashCodice = (normalizzato: string) => createHash("sha256").update(normalizzato).digest("hex");

/** Crea l'invito. Il codice (`XXXX-XXXX-XXXX`) esce solo da qui: non si può rileggere. */
export function creaInvito(d: DatiInvito, utente: string, adesso: Date = new Date()): { invito: Invito; codice: string } {
  const v = valida(d);
  const db = dbTraffico();
  const ora = adesso.toISOString();
  const ip = soloIndirizzo(v.indirizzo);
  const aperto = (db.prepare("SELECT indirizzo FROM traffico_inviti WHERE stato = 'aperto' AND scade > ?").all(ora) as { indirizzo: string }[])
    .some((r) => soloIndirizzo(r.indirizzo) === ip);
  if (aperto) throw new InvitoNonValido("indirizzo", "C'è già un codice aperto per questo indirizzo: annullalo o aspetta che scada");
  if (db.prepare("SELECT 1 FROM traffico_collector WHERE url = ?").get(`https://${ip}:${PORTA_SONDA}`)) {
    throw new InvitoNonValido("indirizzo", "A questo indirizzo c'è già una sonda registrata");
  }
  const grezzo = nuovoCodice();
  const scade = new Date(adesso.getTime() + MINUTI_INVITO * 60_000).toISOString();
  const r = db
    .prepare(`INSERT INTO traffico_inviti (codice_hash, tipo, nome, indirizzo, gateway, vlan_fuori, esportatori, esche, creato, scade, creato_da, stato, passo, aggiornato)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aperto', 0, ?)`)
    .run(hashCodice(grezzo), v.tipo, v.nome, v.indirizzo, v.gateway, v.vlan_fuori.join(" "), v.esportatori.join(","), v.esche ? 1 : 0, ora, scade, utente.slice(0, 80), ora);
  const riga = db.prepare(`SELECT ${CAMPI} FROM traffico_inviti WHERE id = ?`).get(Number(r.lastInsertRowid)) as RigaInvito;
  return { invito: daRiga(riga, adesso), codice: aGruppi(grezzo) };
}

/**
 * «Prepara» (Riccardo, 28/12/2026): un codice per una sonda già registrata, che la porta alla versione di IPAM e le mette il
 * ruolo degli honeypot. Uno solo aperto per sonda: premendo di nuovo vale l'ultimo. Null se la sonda non c'è o è registrata
 * con un nome invece che con un indirizzo (lo script controlla di essere sulla macchina giusta).
 */
export function creaPreparazione(collectorId: number, utente: string, adesso: Date = new Date()): string | null {
  const db = dbTraffico();
  const c = db.prepare("SELECT nome, url FROM traffico_collector WHERE id = ?").get(collectorId) as { nome: string; url: string } | undefined;
  const ip = c ? /^https:\/\/([0-9.]+)(?::\d+)?\/?$/.exec(c.url)?.[1] ?? "" : "";
  if (!c || ipv4(ip) === null) return null;
  const grezzo = nuovoCodice();
  const ora = adesso.toISOString();
  const nome = c.nome.replace(/[^A-Za-z0-9 ._-]+/g, " ").trim().slice(0, 80) || "sonda";
  db.transaction(() => {
    db.prepare("DELETE FROM traffico_inviti WHERE tipo = 'esche' AND collector_id = ?").run(collectorId);
    db.prepare(`INSERT INTO traffico_inviti (codice_hash, tipo, nome, indirizzo, gateway, esche, creato, scade, creato_da, stato, passo, aggiornato, collector_id)
                VALUES (?, 'esche', ?, ?, '', 1, ?, ?, ?, 'aperto', 0, ?, ?)`)
      .run(hashCodice(grezzo), nome, ip, ora, new Date(adesso.getTime() + MINUTI_INVITO * 60_000).toISOString(), utente.slice(0, 80), ora, collectorId);
  })();
  return aGruppi(grezzo);
}
/** La sonda ha detto di aver finito: il codice non vale più. */
export function chiudiPreparazione(id: number, adesso: Date = new Date()): void {
  dbTraffico().prepare("UPDATE traffico_inviti SET stato = 'usato', passo = 5, errore = NULL, errore_passo = NULL, aggiornato = ? WHERE id = ? AND tipo = 'esche'")
    .run(adesso.toISOString(), id);
}
/** Per sonda, la preparazione non finita: aperta, o ferma su un errore da meno di un giorno. */
export function preparazioniEsche(adesso: Date = new Date()): Map<number, { aperta: boolean; errore: string | null; scade: string }> {
  const ieri = new Date(adesso.getTime() - 86_400_000).toISOString();
  const righe = dbTraffico().prepare("SELECT collector_id, scade, errore FROM traffico_inviti WHERE tipo = 'esche' AND stato = 'aperto' AND scade > ? ORDER BY id LIMIT 200")
    .all(ieri) as { collector_id: number; scade: string; errore: string | null }[];
  return new Map(righe.map((r) => [r.collector_id, { aperta: r.scade > adesso.toISOString(), errore: r.errore, scade: r.scade }]));
}

/** L'invito di quel codice, solo se è aperto e non scaduto. Ogni altro caso è `null`, senza dire quale. */
export function invitoDaCodice(codice: string, adesso: Date = new Date()): Invito | null {
  const c = normalizzaCodice(codice);
  if (!c) return null;
  const riga = dbTraffico()
    .prepare(`SELECT ${CAMPI} FROM traffico_inviti WHERE codice_hash = ? AND stato = 'aperto' AND scade > ?`)
    .get(hashCodice(c), adesso.toISOString()) as RigaInvito | undefined;
  return riga ? daRiga(riga, adesso) : null;
}

/** Gli inviti, dal più recente, senza codice né hash. Quelli chiusi da più di 7 giorni si tolgono qui. */
export function elencoInviti(adesso: Date = new Date()): Invito[] {
  const db = dbTraffico();
  const limite = new Date(adesso.getTime() - 7 * 86_400_000).toISOString();
  db.prepare("DELETE FROM traffico_inviti WHERE (collector_id IS NULL OR tipo = 'esche') AND scade < ?").run(limite);
  return (db.prepare(`SELECT ${CAMPI} FROM traffico_inviti WHERE tipo <> 'esche' ORDER BY id DESC LIMIT 50`).all() as RigaInvito[]).map((r) => daRiga(r, adesso));
}

/** Annulla un invito aperto. False se non c'è o non era più aperto. */
export function annullaInvito(id: number, adesso: Date = new Date()): boolean {
  return dbTraffico().prepare("UPDATE traffico_inviti SET stato = 'annullato', aggiornato = ? WHERE id = ? AND stato = 'aperto'")
    .run(adesso.toISOString(), id).changes > 0;
}

/**
 * Avanzamento. Senza `errore`: il passo `passo` è fatto (non torna mai indietro). Con `errore`: è andato storto il
 * passo `passo`, che non è fatto; l'errore resta scritto accanto a quel passo finché quel passo non riesce.
 */
export function passoInvito(id: number, passo: number, errore?: string, adesso: Date = new Date()): void {
  if (!Number.isInteger(passo) || passo < 1 || passo > PASSI_INVITO.length) return;
  const db = dbTraffico();
  const ora = adesso.toISOString();
  if (errore === undefined) {
    db.prepare(`UPDATE traffico_inviti SET
        errore = CASE WHEN errore_passo IS NOT NULL AND errore_passo <= ? THEN NULL ELSE errore END,
        errore_passo = CASE WHEN errore_passo IS NOT NULL AND errore_passo <= ? THEN NULL ELSE errore_passo END,
        passo = ?, aggiornato = ? WHERE id = ? AND passo < ?`).run(passo, passo, passo, ora, id, passo);
    return;
  }
  const testo = errore.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, ERRORE_MAX) || "errore senza testo";
  db.prepare("UPDATE traffico_inviti SET errore = ?, errore_passo = ?, passo = MAX(passo, ?), aggiornato = ? WHERE id = ? AND passo < ?")
    .run(testo, passo, passo - 1, ora, id, passo);
}

/**
 * Chiude l'invito sul collector appena creato: va chiamata nella stessa transazione di `creaCollector`.
 * False se l'invito non era più aperto (già usato, annullato, scaduto): chi chiama annulla la transazione.
 */
export function chiudiInvito(db: Database.Database, id: number, collectorId: number, adesso: Date = new Date()): boolean {
  const ora = adesso.toISOString();
  return db.prepare(`UPDATE traffico_inviti SET stato = 'usato', collector_id = ?, passo = MAX(passo, 4),
      errore = NULL, errore_passo = NULL, aggiornato = ? WHERE id = ? AND stato = 'aperto' AND scade > ?`)
    .run(collectorId, ora, id, ora).changes > 0;
}

/** A che punto è, in una parola: la pagina la scrive per esteso (lo stato si legge, non si indovina dal colore). */
export function situazioneInvito(i: Invito, adesso: Date = new Date()): SituazioneInvito {
  if (i.stato === "annullato") return "annullata";
  if (i.stato === "usato") return i.passo >= PASSI_INVITO.length ? "finita" : i.errore ? "ferma" : "in_corso";
  if (i.stato === "scaduto" || i.scade <= adesso.toISOString()) return i.passo === 0 ? "scaduta" : "non_finita";
  if (i.errore) return "ferma";
  return i.passo === 0 ? "in_attesa" : "in_corso";
}
