/** Gli honeypot nel database del cliente: DA-IPAM è la fonte, la sonda esegue. Anche quelli spenti e quelli di una sonda muta restano qui. */
import { dbTraffico } from "@/lib/traffico/lettura";
import { ESCHE_SONDA, type ScelteSonda } from "@/lib/protezione/esche-sonde-forma";
import { eProfilo, soloIp, type DatiHoneypot, type Honeypot, type ServizioFinto } from "./forma";

interface Riga { id: number; collector_id: number; nome: string; vlan: number | null; indirizzo: string; profilo: string; servizi: string; acceso: number; creato_il: string; creato_da: string }
const CAMPI = "id, collector_id, nome, vlan, indirizzo, profilo, servizi, acceso, creato_il, creato_da";
const daRiga = (r: Riga): Honeypot => ({
  ...r, profilo: eProfilo(r.profilo) ? r.profilo : "su_misura", acceso: r.acceso === 1,
  servizi: r.servizi.split(",").filter((s): s is ServizioFinto => (ESCHE_SONDA as readonly string[]).includes(s)),
});

/** Al più 32 per sonda (limite della sonda): l'elenco è corto per costruzione. */
export function elencoHoneypot(collectorId?: number): Honeypot[] {
  const d = dbTraffico();
  const righe = collectorId === undefined
    ? d.prepare(`SELECT ${CAMPI} FROM honeypot_distribuiti ORDER BY vlan, nome LIMIT 1000`).all()
    : d.prepare(`SELECT ${CAMPI} FROM honeypot_distribuiti WHERE collector_id = ? ORDER BY vlan, nome LIMIT 1000`).all(collectorId);
  return (righe as Riga[]).map(daRiga);
}
export function honeypotDaId(id: number): Honeypot | null {
  const r = dbTraffico().prepare(`SELECT ${CAMPI} FROM honeypot_distribuiti WHERE id = ?`).get(id) as Riga | undefined;
  return r ? daRiga(r) : null;
}
export function creaRiga(collectorId: number, d: DatiHoneypot, utente: string): number {
  return Number(dbTraffico().prepare(`INSERT INTO honeypot_distribuiti (collector_id, nome, vlan, ip, indirizzo, profilo, servizi, acceso, creato_il, creato_da)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`).run(collectorId, d.nome, d.vlan, soloIp(d.indirizzo), d.indirizzo, d.profilo, d.servizi.join(","), new Date().toISOString(), utente.slice(0, 80)).lastInsertRowid);
}
export function cambiaRiga(id: number, d: DatiHoneypot & { acceso: boolean }): void {
  dbTraffico().prepare("UPDATE honeypot_distribuiti SET nome = ?, vlan = ?, ip = ?, indirizzo = ?, profilo = ?, servizi = ?, acceso = ? WHERE id = ?")
    .run(d.nome, d.vlan, soloIp(d.indirizzo), d.indirizzo, d.profilo, d.servizi.join(","), d.acceso ? 1 : 0, id);
}
export function togliRiga(id: number): void {
  dbTraffico().prepare("DELETE FROM honeypot_distribuiti WHERE id = ?").run(id);
}

/** Le righe di una sonda com'erano, per rimetterle se la sonda rifiuta il cambio: in elenco non resta ciò che non è vero. */
export function fotografa(collectorId: number): () => void {
  const d = dbTraffico();
  const prima = d.prepare("SELECT * FROM honeypot_distribuiti WHERE collector_id = ?").all(collectorId) as Record<string, string | number | null>[];
  return () => d.transaction(() => {
    d.prepare("DELETE FROM honeypot_distribuiti WHERE collector_id = ?").run(collectorId);
    for (const r of prima) {
      const nomi = Object.keys(r);
      d.prepare(`INSERT INTO honeypot_distribuiti (${nomi.join(", ")}) VALUES (${nomi.map(() => "?").join(", ")})`).run(...Object.values(r));
    }
  })();
}

/** Cosa mandare alla sonda: solo gli accesi; `esche` è l'unione, perché il servizio ascolta una volta sola per porta. */
export function scelteDi(collectorId: number): ScelteSonda {
  const accesi = elencoHoneypot(collectorId).filter((h) => h.acceso);
  const usati = new Set(accesi.flatMap((h) => h.servizi));
  return {
    esche: ESCHE_SONDA.filter((s) => usati.has(s)),
    indirizzi: accesi.map((h) => ({ vlan: h.vlan, indirizzo: h.indirizzo, nome: h.nome, servizi: h.servizi })),
  };
}

/** Indirizzo dell'honeypot → nome: per dire «SRV-ARCHIVIO» dove il registro dei tentativi ha solo l'indirizzo toccato. */
export function nomiHoneypot(): Map<string, string> {
  return new Map(elencoHoneypot().map((h) => [soloIp(h.indirizzo), h.nome]));
}
/** «PX01 · 192.0.2.50» → «SRV-ARCHIVIO · 192.0.2.50» se quell'indirizzo è un honeypot in elenco. */
export function doveColNome(dove: string, nomi: ReadonlyMap<string, string>): string {
  const ip = dove.split(" · ").at(-1) ?? "";
  const nome = nomi.get(ip);
  return nome ? `${nome} · ${ip}` : dove;
}
