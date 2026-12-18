/**
 * Agganciare le macchine ESET agli host di DA-IPAM (17/11/2026; piano DA-Link
 * `2026-11-16-eset-verso-da-ipam.md`, Task 3).
 *
 * Dal 16/12/2026 la regola è quella comune degli agenti (`lib/agenti/aggancio.ts`): nome, seriale, e la scheda di rete solo
 * fra macchine virtuali. Una macchina che non si aggancia resta nell'elenco «da abbinare» e non crea host. L'aggancio
 * fatto a mano vince e il giro non lo tocca.
 */
import type Database from "better-sqlite3";
import { assicuraRigheAd } from "@/lib/ad/collegamenti";
import { aggancia, indiceComputer, leggiRigheComputer } from "@/lib/agenti/aggancio";

export { nomeCorto, serialeUtile } from "@/lib/agenti/aggancio";

export interface ContiAbbinamento { agganciate: number; da_abbinare: number; a_mano: number; per: Record<string, number> }

/** Ricalcola gli agganci non fatti a mano. Si chiama dopo ogni copia e dopo un aggancio a mano. */
export function riabbinaEset(db: Database.Database, ora: Date = new Date()): ContiAbbinamento {
  assicuraRigheAd(db);
  const hosts = leggiRigheComputer(db);
  const indice = indiceComputer(hosts);
  const esistenti = new Set(hosts.map((h) => h.id));
  const aMano = new Map((db.prepare("SELECT macchina_uuid, host_id FROM eset_abbinamento WHERE a_mano = 1").all() as Array<{ macchina_uuid: string; host_id: number | null }>).map((r) => [r.macchina_uuid, r.host_id]));
  // Le macchine ferme (dalla versione 2 del contratto, 02/12/2026) non si agganciano da nuove. Un aggancio di quando erano vive
  // però si ricontrolla: se no resta per sempre sul PC che ne ha preso il dock (16/12/2026).
  const macchine = db.prepare(
    `SELECT uuid, nome, hostname, mac, seriale, ip_locale AS ip, ultimo_contatto AS sentito, COALESCE(ferma, 0) AS ferma FROM eset_macchina WHERE COALESCE(ferma, 0) = 0
       OR uuid IN (SELECT macchina_uuid FROM eset_abbinamento WHERE a_mano = 0 AND host_id IS NOT NULL)`,
  ).all() as Array<{ uuid: string; nome: string; hostname: string | null; mac: string; seriale: string | null; ip: string | null; sentito: string | null; ferma: number }>;
  const sgancia = db.prepare("DELETE FROM eset_abbinamento WHERE macchina_uuid = ? AND a_mano = 0");
  const conti: ContiAbbinamento = { agganciate: 0, da_abbinare: 0, a_mano: 0, per: {} };
  const quando = ora.toISOString();
  const scrivi = db.prepare(
    `INSERT INTO eset_abbinamento (macchina_uuid, host_id, per, a_mano, quando) VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(macchina_uuid) DO UPDATE SET host_id = excluded.host_id, per = excluded.per, quando = excluded.quando
     WHERE eset_abbinamento.a_mano = 0`,
  );
  db.transaction(() => {
    for (const m of macchine) {
      if (aMano.has(m.uuid)) {
        const h = aMano.get(m.uuid) ?? null;
        // Aggancio a mano verso un host che non c'è più: torna all'automatico.
        if (h === null || esistenti.has(h)) {
          conti.a_mano++;
          if (h === null) conti.da_abbinare++;
          else conti.agganciate++;
          continue;
        }
        db.prepare("UPDATE eset_abbinamento SET a_mano = 0 WHERE macchina_uuid = ?").run(m.uuid);
      }
      let mac: string[] = [];
      try {
        const v: unknown = JSON.parse(m.mac);
        if (Array.isArray(v)) mac = v.filter((x): x is string => typeof x === "string");
      } catch {
        mac = [];
      }
      const a = aggancia({ nomi: [m.nome, m.hostname], mac, seriale: m.seriale, ip: m.ip, sentito: m.sentito }, indice);
      if (m.ferma && a.host_id === null) sgancia.run(m.uuid);
      else scrivi.run(m.uuid, a.host_id, a.per, quando);
      if (m.ferma) continue;
      conti.per[a.per] = (conti.per[a.per] ?? 0) + 1;
      if (a.host_id === null) conti.da_abbinare++;
      else conti.agganciate++;
    }
  })();
  return conti;
}

/** Aggancio deciso da una persona: `hostId` null = «questa macchina non è fra gli host». */
export function abbinaAMano(db: Database.Database, uuid: string, hostId: number | null, ora: Date = new Date()): boolean {
  if (!db.prepare("SELECT 1 FROM eset_macchina WHERE uuid = ?").get(uuid)) return false;
  if (hostId !== null && !db.prepare("SELECT 1 FROM hosts WHERE id = ?").get(hostId)) return false;
  db.prepare(
    `INSERT INTO eset_abbinamento (macchina_uuid, host_id, per, a_mano, quando) VALUES (?, ?, 'mano', 1, ?)
     ON CONFLICT(macchina_uuid) DO UPDATE SET host_id = excluded.host_id, per = 'mano', a_mano = 1, quando = excluded.quando`,
  ).run(uuid, hostId, ora.toISOString());
  return true;
}

/** Toglie l'aggancio a mano: la macchina torna all'automatico al prossimo ricalcolo. */
export function togliAbbinamentoAMano(db: Database.Database, uuid: string): void {
  db.prepare("UPDATE eset_abbinamento SET a_mano = 0 WHERE macchina_uuid = ?").run(uuid);
  riabbinaEset(db);
}
