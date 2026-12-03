/**
 * Le due viste della pagina «Porte degli switch» (Riccardo, 01/12/2026: «mi aspetterei un sistema che mi mostra gli
 * apparati e la porta dello switch a cui sono collegati, o gli switch e che device sono collegati»). Tavola:
 * `docs/superpowers/plans/2026-12-01-porte-switch-tavola.html`. Legge solo le tabelle `mappa_porte_*` già calcolate;
 * va chiamata dentro `withTenant`.
 */
import type Database from "better-sqlite3";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";
import { getLinkStaleDays } from "@/lib/topology/settings";
import { FRASE_GRUPPO, motivoSenzaPorta, type GruppoMotivo } from "@/lib/mappa-porte/motivo";
import type { TipoPorta } from "@/lib/mappa-porte/tipi";

function dbTenant(): Database.Database {
  const code = getCurrentTenantCode();
  if (!code) throw new Error("Nessun contesto tenant");
  return getTenantDb(code);
}
const esiste = (d: Database.Database, tabella: string): boolean =>
  !!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabella);

/** Uno switch (o un altro apparato con porte) nell'elenco di sinistra. */
export interface VoceSwitch {
  id: number;
  nome: string;
  /** `device_type` dell'apparato: switch, access_point, router, firewall, hypervisor… */
  tipo: string | null;
  porte: number;
  /** Porte con almeno un apparato in rete adesso, o che vanno a un altro switch. */
  occupate: number;
  /** Apparati in rete adesso attaccati alle sue porte. */
  attaccati: number;
  /** Nessun MAC e nessun apparato su nessuna porta: non letto, oppure davvero vuoto. */
  senzaDati: boolean;
  /**
   * L'ultima volta che un MAC è stato visto su una sua porta (dal giro sugli switch, dal controller o dal parser), in UTC come
   * la scrive il database; `null` = mai. Riccardo, 01/12/2026: «ci sono dati vecchi, la scansione degli switch non ha
   * girato probabilmente»: la pagina deve dirlo apparato per apparato.
   */
  ultimaLettura: string | null;
  /** La tabella c'è ma è più vecchia della soglia «non visto»: quello che si legge sulle sue porte è di allora. */
  letturaVecchia: boolean;
  /**
   * Non letto da più di `GIORNI_NON_PIU_LETTO`: di solito un apparato tolto dalla rete e non ancora cancellato dall'archivio
   * (Riccardo, 01/12/2026: «i due switch non sono più nella configurazione»). Sta in un gruppo a parte e fuori dai conti.
   */
  nonPiuLetto: boolean;
}
/** Oltre questi giorni senza una lettura un apparato è «non più letto»; prima è solo «con dati vecchi» (uno spento per poco). */
export const GIORNI_NON_PIU_LETTO = 7;

export interface RiepilogoPorte {
  switch: VoceSwitch[];
  /** In rete adesso (visti entro la soglia) con una porta precisa, e senza. */
  conPorta: number;
  senzaPorta: number;
  /** Non più visti entro la soglia: fuori dai due numeri sopra. */
  nonPiuInRete: number;
  /** Il motivo più frequente fra quelli senza porta, già in parole. */
  motivoPrincipale: { quanti: number; frase: string } | null;
}

export function riepilogoPorte(): RiepilogoPorte {
  const d = dbTenant();
  const righe = d.prepare(`
    SELECT p.device_id AS id, MIN(p.apparato) AS nome, nd.device_type AS tipo, COUNT(*) AS porte, SUM(p.n_mac) AS mac,
      SUM(CASE WHEN p.tipo = 'passaggio' AND COALESCE(p.vicino, '') <> '' THEN 1 ELSE 0 END) AS passaggi
    FROM mappa_porte_porte p LEFT JOIN network_devices nd ON nd.id = p.device_id GROUP BY p.device_id ORDER BY MIN(p.apparato) COLLATE NOCASE`)
    .all() as Array<{ id: number; nome: string; tipo: string | null; porte: number; mac: number; passaggi: number }>;
  const perSwitch = new Map((d.prepare(`
    SELECT device_id AS id, COUNT(*) AS attaccati, COUNT(DISTINCT porta_chiave) AS porte, SUM(vecchio) AS vecchi
    FROM mappa_porte_oggetti WHERE device_id IS NOT NULL GROUP BY device_id`)
    .all() as Array<{ id: number; attaccati: number; porte: number; vecchi: number }>).map((r) => [r.id, r]));
  const freschi = new Map((d.prepare(`
    SELECT device_id AS id, COUNT(*) AS attaccati, COUNT(DISTINCT porta_chiave) AS porte
    FROM mappa_porte_oggetti WHERE device_id IS NOT NULL AND vecchio = 0 GROUP BY device_id`)
    .all() as Array<{ id: number; attaccati: number; porte: number }>).map((r) => [r.id, r]));
  const conta = d.prepare(`SELECT SUM(CASE WHEN vecchio = 0 AND device_id IS NOT NULL THEN 1 ELSE 0 END) AS con,
    SUM(CASE WHEN vecchio = 0 AND device_id IS NULL THEN 1 ELSE 0 END) AS senza, SUM(vecchio) AS vecchi FROM mappa_porte_oggetti`)
    .get() as { con: number | null; senza: number | null; vecchi: number | null };
  // L'ultima tabella dei MAC di ogni apparato, dalle due strade per cui arriva. Le date hanno due forme («T» o spazio):
  // si confrontano dopo averle rese uguali, perché «T» è maggiore dello spazio.
  const letture = new Map<number, string>();
  const segna = (righe: Array<{ id: number; il: string | null }>) => {
    for (const r of righe) {
      const il = r.il?.slice(0, 19).replace("T", " ");
      if (il && il > (letture.get(r.id) ?? "")) letture.set(r.id, il);
    }
  };
  segna(d.prepare("SELECT device_id AS id, MAX(replace(substr(timestamp, 1, 19), 'T', ' ')) AS il FROM mac_port_entries GROUP BY device_id").all() as Array<{ id: number; il: string | null }>);
  // Anche dall'ultimo calcolo: l'ultima volta che un MAC è stato visto su una sua porta, da qualunque fonte (controller,
  // parser, LibreNMS). Non dalle acquisizioni: una lettura riuscita senza la tabella dei MAC non porta niente qui.
  if (esiste(d, "mappa_porte_avvistamenti")) {
    segna(d.prepare("SELECT device_id AS id, MAX(replace(substr(visto, 1, 19), 'T', ' ')) AS il FROM mappa_porte_avvistamenti GROUP BY device_id").all() as Array<{ id: number; il: string | null }>);
  }
  const soglia = new Date(Date.now() - getLinkStaleDays() * 24 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const sogliaTolto = new Date(Date.now() - GIORNI_NON_PIU_LETTO * 24 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  const gruppi = new Map<GruppoMotivo, number>();
  for (const r of d.prepare("SELECT ramo FROM mappa_porte_oggetti WHERE vecchio = 0 AND device_id IS NULL").all() as Array<{ ramo: string | null }>) {
    const g = motivoSenzaPorta(r.ramo).gruppo;
    gruppi.set(g, (gruppi.get(g) ?? 0) + 1);
  }
  const primo = [...gruppi].sort((a, b) => b[1] - a[1])[0];
  return {
    switch: righe.map((r) => ({
      id: r.id, nome: r.nome, tipo: r.tipo, porte: r.porte,
      occupate: Math.min(r.porte, (freschi.get(r.id)?.porte ?? 0) + r.passaggi),
      attaccati: freschi.get(r.id)?.attaccati ?? 0,
      senzaDati: r.mac === 0 && !perSwitch.has(r.id) && r.passaggi === 0,
      ultimaLettura: letture.get(r.id) ?? null,
      letturaVecchia: letture.has(r.id) && (letture.get(r.id) as string) < soglia,
      nonPiuLetto: letture.has(r.id) && (letture.get(r.id) as string) < sogliaTolto,
    })),
    conPorta: conta.con ?? 0, senzaPorta: conta.senza ?? 0, nonPiuInRete: conta.vecchi ?? 0,
    motivoPrincipale: primo ? { quanti: primo[1], frase: primo[1] === 1 ? FRASE_GRUPPO[primo[0]].uno : FRASE_GRUPPO[primo[0]].tanti } : null,
  };
}

/** Un apparato attaccato a una porta. */
export interface Attaccato {
  chiave: string; nome: string | null; tipo: string | null; ip: string | null; mac: string | null; vlan: number | null; visto: string | null;
  hostId: number | null; apparatoId: number | null;
}
export interface PortaSwitch {
  chiave: string;
  nome: string;
  membri: string[];
  stato: string | null;
  velocita: string | null;
  tipo: TipoPorta;
  /** Per una porta di passaggio: l'apparato all'altro capo, e il suo id se è uno di quelli con porte. */
  vicino: string | null;
  vicinoId: number | null;
  /** Quanti oggetti passano di qui senza starci (solo porte di passaggio). */
  passano: number;
  /** VLAN senza tag della porta; `null` se non letta. Una porta trunk porta più VLAN: lo dice `trunk`. */
  pvid: number | null;
  trunk: boolean;
  /** I primi (i più recenti) in rete adesso; `totale` dice quanti sono in tutto. */
  attaccati: Attaccato[];
  totale: number;
  /** A porta senza nessuno in rete: l'ultimo che c'era. */
  ultimo: { nome: string | null; ip: string | null; visto: string | null } | null;
  /** Niente attaccato, nessun vicino, nessun ultimo: nascosta finché non si chiedono le porte vuote. */
  vuota: boolean;
}

/** Quanti attaccati si elencano per porta: oltre, la porta dice «altri N». */
export const ATTACCATI_PER_PORTA = 8;

const membri = (s: string): string[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export function porteDelloSwitch(deviceId: number): { id: number; nome: string | null; calcolatoIl: string | null; porte: PortaSwitch[] } {
  const d = dbTenant();
  const porte = d.prepare(`SELECT chiave, apparato, nome, membri, stato, velocita, modo, pvid, tipo, vicino FROM mappa_porte_porte WHERE device_id = ? ORDER BY ordine, nome COLLATE NOCASE`)
    .all(deviceId) as Array<{ chiave: string; apparato: string; nome: string; membri: string; stato: string | null; velocita: string | null; modo: string; pvid: number | null; tipo: string; vicino: string | null }>;
  const oggetti = d.prepare(`SELECT chiave, nome, tipo, ip, mac, vlan, visto, vecchio, host_id AS hostId, apparato_id AS apparatoId, porta_chiave AS portaChiave
    FROM mappa_porte_oggetti WHERE device_id = ? ORDER BY vecchio, visto DESC, chiave`)
    .all(deviceId) as Array<Attaccato & { vecchio: number; portaChiave: string | null }>;
  const passano = new Map((esiste(d, "mappa_porte_avvistamenti")
    ? d.prepare("SELECT porta_chiave AS k, COUNT(*) AS n FROM mappa_porte_avvistamenti WHERE device_id = ? GROUP BY porta_chiave").all(deviceId) as Array<{ k: string; n: number }>
    : []).map((r) => [r.k, r.n]));
  // Il vicino è scritto per nome: se è uno degli apparati con porte, la riga ci porta.
  const idPerNome = new Map((d.prepare("SELECT DISTINCT device_id AS id, apparato AS nome FROM mappa_porte_porte").all() as Array<{ id: number; nome: string }>)
    .map((r) => [r.nome.trim().toLowerCase(), r.id]));
  const perPorta = new Map<string, Array<Attaccato & { vecchio: number }>>();
  for (const o of oggetti) {
    if (!o.portaChiave) continue;
    const l = perPorta.get(o.portaChiave) ?? [];
    l.push(o);
    perPorta.set(o.portaChiave, l);
  }
  const calcolo = d.prepare("SELECT il FROM mappa_porte_calcolo WHERE id = 1").get() as { il: string } | undefined;
  const nudo = ({ chiave, nome, tipo, ip, mac, vlan, visto, hostId, apparatoId }: Attaccato): Attaccato => ({ chiave, nome, tipo, ip, mac, vlan, visto, hostId, apparatoId });
  return {
    id: deviceId, nome: porte[0]?.apparato ?? null, calcolatoIl: calcolo?.il ?? null,
    porte: porte.map((p) => {
      const tutti = perPorta.get(p.chiave) ?? [];
      const freschi = tutti.filter((o) => o.vecchio === 0);
      const vecchio = tutti.find((o) => o.vecchio === 1);
      const vicino = p.vicino?.trim() || null;
      const tipo = p.tipo as TipoPorta;
      return {
        chiave: p.chiave, nome: p.nome, membri: membri(p.membri), stato: p.stato, velocita: p.velocita, tipo,
        vicino, vicinoId: vicino ? (idPerNome.get(vicino.toLowerCase()) ?? null) : null,
        passano: tipo === "passaggio" ? (passano.get(p.chiave) ?? 0) : 0,
        pvid: p.pvid, trunk: p.modo === "trunk",
        attaccati: freschi.slice(0, ATTACCATI_PER_PORTA).map(nudo), totale: freschi.length,
        ultimo: freschi.length === 0 && vecchio ? { nome: vecchio.nome, ip: vecchio.ip, visto: vecchio.visto } : null,
        vuota: freschi.length === 0 && !vecchio && !(tipo === "passaggio" && vicino),
      };
    }),
  };
}
