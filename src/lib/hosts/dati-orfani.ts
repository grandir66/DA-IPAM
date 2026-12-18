/**
 * Dati d'agente rimasti sulla riga sbagliata (Riccardo, 18/12/2026: «gli oggetti dentro la pagina agenti hanno dati spesso
 * obsoleti, le scansioni non aggiornano bene gli oggetti»: DA-DMARC-INT, una VM Linux, risultava «Windows 11 Pro»).
 *
 * Un aggancio sbagliato di prima delle regole del 16/12 aveva scritto su un host il seriale, il modello e il sistema di un
 * altro PC. `enrichHostFromWazuh` riempie solo i campi vuoti, e la scansione rilegge `os_info` come prova «nmap_os» a ogni
 * giro: il dato non scadeva più. Qui si toglie, quando:
 *  - il seriale è quello di un agente (Wazuh, ESET) agganciato a un ALTRO host;
 *  - i due host non sono lo stesso computer (gruppo, apparato, AD) e hanno nomi propri diversi.
 * Un host senza nome proprio non si tocca: non si sa di chi sia. Gira nel giro della mezz'ora (`asset-unico.ts`).
 */
import type Database from "better-sqlite3";
import { leggiRigheComputer, seCe, serialeUtile, stessoComputer, type RigaComputer } from "@/lib/agenti/aggancio";
import { nomiPropri } from "./identita-computer";

export interface Orfano { host: number; nome: string; padrone: number; padroneNome: string; seriale: string; sistema: string | null }

/** Funzione pura: le righe con il seriale di un agente che sta su un altro computer. */
export function trovaOrfani(righe: RigaComputer[], agenti: Array<{ host: number; seriale: string | null; sistema: string | null }>): Orfano[] {
  const perId = new Map(righe.map((r) => [r.id, r]));
  const padroni = new Map<string, { host: number; sistema: string | null }>();
  for (const a of agenti) {
    const s = serialeUtile(a.seriale);
    if (s && perId.has(a.host) && !padroni.has(s)) padroni.set(s, { host: a.host, sistema: a.sistema });
  }
  const fuori: Orfano[] = [];
  for (const r of righe) {
    const s = serialeUtile(r.seriale);
    const p = s ? padroni.get(s) : undefined;
    if (!s || !p || p.host === r.id) continue;
    const o = perId.get(p.host)!;
    if (stessoComputer([r, o])) continue;
    const [mio, suo] = [nomiPropri(r.nomi), nomiPropri(o.nomi)];
    if (mio.length === 0 || suo.length === 0 || mio.some((n) => suo.includes(n))) continue;
    fuori.push({ host: r.id, nome: mio[0], padrone: o.id, padroneNome: suo[0], seriale: r.seriale!, sistema: p.sistema });
  }
  return fuori;
}

export function leggiAgentiConSeriale(db: Database.Database): Array<{ host: number; seriale: string | null; sistema: string | null }> {
  return [
    ...seCe<{ host: number; seriale: string | null; sistema: string | null }>(db,
      "SELECT a.host_id AS host, w.board_serial AS seriale, a.os_name AS sistema FROM wazuh_agent a JOIN wazuh_hw w ON w.agent_id = a.agent_id WHERE a.host_id IS NOT NULL"),
    ...seCe<{ host: number; seriale: string | null; sistema: string | null }>(db,
      "SELECT b.host_id AS host, m.seriale, m.sistema FROM eset_macchina m JOIN eset_abbinamento b ON b.macchina_uuid = m.uuid WHERE b.host_id IS NOT NULL"),
  ];
}

/**
 * Toglie seriale, modello e marca, e il sistema se è quello del padrone (lo rimette la prossima scansione o un agente vero).
 * Ritira anche le prove che ripetevano quel sistema.
 */
export function pulisciDatiOrfani(db: Database.Database): Orfano[] {
  const orfani = trovaOrfani(leggiRigheComputer(db), leggiAgentiConSeriale(db));
  if (orfani.length === 0) return orfani;
  const ora = new Date().toISOString();
  const padrone = db.prepare("SELECT os_info, model, device_manufacturer FROM hosts WHERE id = ?");
  const pulisci = db.prepare(`UPDATE hosts SET serial_number = NULL,
      model = CASE WHEN model = @modello THEN NULL ELSE model END,
      device_manufacturer = CASE WHEN device_manufacturer = @marca THEN NULL ELSE device_manufacturer END,
      os_info = CASE WHEN @via = 1 THEN NULL ELSE os_info END, os_info_fonte = CASE WHEN @via = 1 THEN NULL ELSE os_info_fonte END,
      attr_os_name = CASE WHEN @via = 1 THEN NULL ELSE attr_os_name END,
      updated_at = datetime('now') WHERE id = @host`);
  const ritira = db.prepare("UPDATE attribution_evidence SET expires_at = ? WHERE host_id = ? AND source IN ('nmap_os', 'wazuh', 'inv_agent') AND dimension = 'os' AND superseded_by IS NULL AND (expires_at IS NULL OR expires_at > ?)");
  const os = db.prepare("SELECT os_info FROM hosts WHERE id = ?").pluck();
  db.transaction(() => {
    for (const o of orfani) {
      const p = padrone.get(o.padrone) as { os_info: string | null; model: string | null; device_manufacturer: string | null } | undefined;
      const mio = (os.get(o.host) as string | null) ?? "";
      // Il sistema è copiato se comincia come quello dell'agente o del padrone (versioni diverse dello stesso Windows).
      const radice = (s: string | null | undefined): string => (s ?? "").toLowerCase().replace(/^microsoft\s+/, "").slice(0, 14);
      const via = mio !== "" && [o.sistema, p?.os_info].some((x) => x && radice(x) === radice(mio)) ? 1 : 0;
      pulisci.run({ host: o.host, modello: p?.model ?? null, marca: p?.device_manufacturer ?? null, via });
      if (via) ritira.run(ora, o.host, ora);
    }
  })();
  return orfani;
}
