/**
 * Agenti Wazuh ↔ computer: regola in `lib/agenti/aggancio.ts`. Si ricalcola tutto a ogni giro sui dati già letti, quindi un
 * aggancio sbagliato si scioglie da solo; dove l'agente non c'è più si toglie anche ciò che aveva scritto lui.
 */
import type Database from "better-sqlite3";
import { assicuraRigheAd } from "@/lib/ad/collegamenti";
import { recomputeAttributionForDb } from "@/lib/attribution/recompute";
import { aggancia, indiceComputer, leggiRigheComputer, serialeUtile, stessoComputer, utili, type Aggancio, type RigaComputer } from "@/lib/agenti/aggancio";

interface Riga { agent_id: string; host_id: number | null; name: string | null; uname: string | null; mac: string | null; seriale: string | null; modello: string | null; marca: string | null; sistema: string | null; status: string | null; sentito: string | null; ip: string | null }

/** «Linux |nome |versione…»: il nome che il sistema dà di sé. Le macchine Windows qui hanno solo il nome del sistema. */
export function nomeDaUname(u: string | null | undefined): string | null {
  const parti = (u ?? "").split("|");
  return parti.length > 2 ? parti[1].trim() || null : null;
}

/** Sola lettura: dove va ogni agente. */
export function abbinaAgentiWazuh(db: Database.Database, righe: RigaComputer[] = leggiRigheComputer(db)): Array<Riga & { nuovo: Aggancio }> {
  const agenti = db.prepare(
    `SELECT a.agent_id, a.host_id, a.name, a.hostname AS uname, a.mac, w.board_serial AS seriale, w.board_product AS modello, w.board_vendor AS marca, a.os_name AS sistema, a.status, a.last_keep_alive AS sentito, a.ip
     FROM wazuh_agent a LEFT JOIN wazuh_hw w ON w.agent_id = a.agent_id`,
  ).all() as Riga[];
  const i = indiceComputer(righe);
  const out = agenti.map((a) => ({ ...a, nuovo: aggancia({ nomi: [a.name, nomeDaUname(a.uname)], seriale: a.seriale, mac: [a.mac], ip: a.ip, sentito: a.sentito }, i) }));
  // Un computer, un agente: le registrazioni di prima (macchina rinominata o reinstallata) non stanno accanto a quella viva.
  const tiene = new Map<number, string>();
  for (const a of [...out].sort((x, y) => Number(y.status === "active") - Number(x.status === "active") || (y.sentito ?? "").localeCompare(x.sentito ?? ""))) {
    if (a.nuovo.host_id !== null && !tiene.has(a.nuovo.host_id)) tiene.set(a.nuovo.host_id, a.agent_id);
  }
  return out.map((a) => (a.nuovo.host_id !== null && tiene.get(a.nuovo.host_id) !== a.agent_id ? { ...a, nuovo: { host_id: null, per: "nessuno" as const } } : a));
}

export function ricollegaAgentiWazuh(db: Database.Database): { agganciati: number; cambiati: number } {
  assicuraRigheAd(db);
  const righe = new Map(leggiRigheComputer(db).map((r) => [r.id, r]));
  const abbinati = abbinaAgentiWazuh(db, [...righe.values()]);
  const cambiati = abbinati.filter((a) => a.host_id !== a.nuovo.host_id);
  const conAgente = new Set(abbinati.map((a) => a.nuovo.host_id));
  const lasciati = cambiati.filter((a): a is typeof a & { host_id: number } => a.host_id !== null);
  db.transaction(() => {
    const scrivi = db.prepare("UPDATE wazuh_agent SET host_id = ? WHERE agent_id = ?");
    for (const a of cambiati) scrivi.run(a.nuovo.host_id, a.agent_id);
    const ora = new Date().toISOString();
    const ritira = db.prepare("UPDATE attribution_evidence SET expires_at = ? WHERE host_id = ? AND source = 'wazuh' AND superseded_by IS NULL AND (expires_at IS NULL OR expires_at > ?)");
    // `enrichHostFromWazuh` riempie solo campi vuoti: il valore dell'agente sbagliato resterebbe per sempre.
    const pulisci = db.prepare(
      `UPDATE hosts SET os_info = CASE WHEN @sistema <> '' AND os_info LIKE @sistema || '%' THEN NULL ELSE os_info END,
         serial_number = CASE WHEN serial_number = @seriale THEN NULL ELSE serial_number END,
         model = CASE WHEN model = @modello THEN NULL ELSE model END,
         device_manufacturer = CASE WHEN device_manufacturer = @marca THEN NULL ELSE device_manufacturer END,
         updated_at = datetime('now') WHERE id = @host`,
    );
    // Lo stesso computer su un'altra riga: stesso oggetto, o stesso seriale dove la riga lasciata non porta un altro nome.
    const stessa = (da: number, verso: number): boolean => {
      const [x, y] = [righe.get(da), righe.get(verso)];
      if (!x || !y) return false;
      return stessoComputer([x, y]) || (utili(x.nomi).length === 0 && serialeUtile(x.seriale) !== null && serialeUtile(x.seriale) === serialeUtile(y.seriale));
    };
    for (const a of lasciati) {
      // Lo stesso computer che passa dal cavo al Wi-Fi, o un altro agente della stessa macchina: niente da togliere.
      if (conAgente.has(a.host_id) || (a.nuovo.host_id !== null && stessa(a.host_id, a.nuovo.host_id))) continue;
      ritira.run(ora, a.host_id, ora);
      pulisci.run({ host: a.host_id, sistema: a.sistema ?? "", seriale: a.seriale, modello: a.modello, marca: a.marca });
    }
  })();
  for (const h of new Set(cambiati.flatMap((a) => [a.host_id, a.nuovo.host_id]))) if (h !== null) recomputeAttributionForDb(db, h, "scan");
  if (cambiati.length > 0) console.info(`[wazuh] agganci cambiati: ${cambiati.length}`);
  return { agganciati: abbinati.filter((a) => a.nuovo.host_id !== null).length, cambiati: cambiati.length };
}
