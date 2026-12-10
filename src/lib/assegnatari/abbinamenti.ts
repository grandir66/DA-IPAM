/**
 * La pagina «Abbinamenti» (piano 2026-10-23-abbinamenti; tavola 4, ⑲-㉕): per ogni host con accessi, chi lo usa e cosa
 * manca per abbinarlo (l'asset, l'assegnatario, l'assegnazione). Una lettura sola di accessi e persone per tutti gli
 * host; la conferma ricalcola ogni voce dentro la transazione e scrive solo quelle che valgono ancora.
 *
 * Dal 23/11/2026 entrano anche gli host senza accessi sufficienti ma con l'ultimo utente scritto in AD nella descrizione del
 * computer (`descrizione-ad.ts`): dove gli accessi danno «pochi dati» o niente, la proposta viene da lì (`fonte: "ad"`).
 * Gli accessi frequenti vincono; esclusioni e «condiviso» degli accessi restano.
 *
 * Gruppi: `proposto` (persona prevalente, asset senza assegnatario o da creare) · `da_rivedere` (asset assegnato a un
 * altro: mai spuntato di serie) · `abbinato` (già assegnato a chi lo usa) · `pochi_dati` · `escluso` (server,
 * apparati, PC condivisi o segnati come tali).
 */
import type Database from "better-sqlite3";
import { mapHostClassificationToInventoryCategoria } from "@/lib/db-tenant";
import type { InventoryAssetCategoria } from "@/types";
import { personeAd, soglieDelCliente } from "./db";
import { ultimiAccessiAd, type UltimoAccessoAd } from "./descrizione-ad";
import { leggiClusterDiscovery } from "@/lib/devices/cluster-discovery";
import { assegnatarioDaUtente, utenteAdPerAccount } from "./importa";
import { CATEGORIE_SENZA_PROPOSTA, calcolaProposta, motivoFuori, type AccessoAggregato, type Proposta } from "./proposta";

export type GruppoAbbinamento = "proposto" | "da_rivedere" | "abbinato" | "pochi_dati" | "escluso";
export const GRUPPI: readonly GruppoAbbinamento[] = ["proposto", "da_rivedere", "abbinato", "pochi_dati", "escluso"];

/** Le categorie che si possono scegliere per un asset nuovo quando la classificazione non basta. */
export const CATEGORIE_NUOVO_ASSET: readonly InventoryAssetCategoria[] = ["Desktop", "Laptop", "VM", "Other"];

export interface VoceAbbinamento {
  hostId: number;
  pc: string;
  ip: string;
  classificazione: string | null;
  asset: { id: number; categoria: string | null } | null;
  /** Senza asset: la categoria che avrà; null = da scegliere nella riga. */
  categoriaProposta: InventoryAssetCategoria | null;
  /**
   * Senza asset: gli asset d'inventario con lo stesso nome del PC (prima parte del nome, senza maiuscole), legati ad
   * altro. Se ce n'è almeno uno la riga chiede «Collega» o «Crea nuovo» (doppione NB-AGUZZOLI n. 31/36, 23/10). Il
   * controllo è sul nome del PC, non sulla persona: più asset per persona è normale.
   */
  omonimi: Array<{ id: number; nome: string; ip: string | null; categoria: string | null }>;
  gruppo: GruppoAbbinamento;
  /** L'esito del calcolo, prima dei gruppi (serve all'utente abituale in Apparati). */
  esito: Proposta["esito"];
  /** Perché è escluso o ha pochi dati, a parole. */
  motivo: string | null;
  persona: { account: string; nome: string; reparto: string | null; ruolo: string | null } | null;
  /** L'assegnatario già legato alla persona (per guid), o null: si importerà da AD. */
  assegnatarioPersona: number | null;
  assegnato: { id: number; nome: string; origine: string | null } | null;
  accessi: number;
  totale: number;
  base: Proposta["base"];
  ultimo: string | null;
  /** Da dove viene la persona: `accessi` (la più frequente) o `ad` (l'ultimo utente nella descrizione del computer). */
  fonte: "accessi" | "ad" | null;
  /** Con `fonte: "ad"`: il computer di AD che l'ha scritta. */
  computerAd: string | null;
}

export interface Abbinamenti {
  contatori: Record<GruppoAbbinamento, number>;
  voci: VoceAbbinamento[];
  totale: number;
  pagina: number;
  perPagina: number;
  /** Per ogni proposto (tutte le pagine): cosa creerebbe la conferma. Serve al riepilogo ㉔ della selezione. */
  proposti: Record<number, { account: string; creaAsset: boolean; importaAssegnatario: boolean; categoriaDaScegliere: boolean; omonimi: boolean }>;
  giorni: number;
}

interface RigaHost {
  id: number;
  pc: string;
  ip: string;
  classification: string | null;
  asset_id: number | null;
  categoria: string | null;
  proposta_off: number | null;
  assegnato_id: number | null;
  assegnato_nome: string | null;
  assegnato_origine: string | null;
}

/** La condizione che lega un asset `a` (con `nd` = il suo apparato) all'host `h`, direttamente o tramite l'apparato. */
export function legameAssetHost(db: Database.Database): string {
  // `network_devices.host_id` lo aggiunge un ALTER all'apertura del tenant: nei DB di prova può mancare.
  const conHostApparato = (db.prepare("PRAGMA table_info(network_devices)").all() as Array<{ name: string }>).some((c) => c.name === "host_id");
  return conHostApparato ? "(a.host_id = h.id OR nd.host_id = h.id)" : "a.host_id = h.id";
}

/**
 * Le righe d'host che diventano voci: una per apparato (23/11/2026, Riccardo: «se lo stesso pc cambia ip… senza avere
 * una moltiplicazione di oggetti»). `capi` sono le righe principali dei gruppi (`leggiClusterDiscovery`, la stessa
 * nozione della pagina Apparati); l'asset si cerca sulla principale e, se manca, sulle altre righe dello stesso PC.
 */
function righeDelleVoci(db: Database.Database, capi: readonly number[], membriDi: (capo: number) => readonly number[]): RigaHost[] {
  if (capi.length === 0) return [];
  const legame = legameAssetHost(db);
  const tutti = [...new Set(capi.flatMap((c) => membriDi(c)))];
  const assetDi = new Map<number, number>();
  for (const r of db.prepare(
    `SELECT h.id, (SELECT a.id FROM inventory_assets a LEFT JOIN network_devices nd ON nd.id = a.network_device_id
                   WHERE ${legame} ORDER BY (a.host_id IS NULL), a.id LIMIT 1) AS asset_id
     FROM hosts h WHERE h.id IN (SELECT value FROM json_each(?))`,
  ).all(JSON.stringify(tutti)) as Array<{ id: number; asset_id: number | null }>) {
    if (r.asset_id !== null) assetDi.set(r.id, r.asset_id);
  }
  const base = db.prepare(
    `SELECT h.id, COALESCE(NULLIF(h.custom_name, ''), NULLIF(h.hostname, ''), h.ip) AS pc, h.ip, h.classification
     FROM hosts h WHERE h.id IN (SELECT value FROM json_each(?)) ORDER BY lower(pc)`,
  ).all(JSON.stringify(capi)) as Array<{ id: number; pc: string; ip: string; classification: string | null }>;
  const dettaglio = db.prepare(
    `SELECT x.categoria, x.proposta_assegnatario_off AS proposta_off, aa.id AS assegnato_id, aa.name AS assegnato_nome,
            aa.origine AS assegnato_origine
     FROM inventory_assets x LEFT JOIN asset_assignees aa ON aa.id = x.asset_assignee_id WHERE x.id = ?`,
  );
  return base.map((h) => {
    const assetId = assetDi.get(h.id) ?? [...membriDi(h.id)].sort((a, b) => a - b).map((m) => assetDi.get(m)).find((a) => a !== undefined) ?? null;
    const d = assetId !== null
      ? dettaglio.get(assetId) as { categoria: string | null; proposta_off: number | null; assegnato_id: number | null; assegnato_nome: string | null; assegnato_origine: string | null }
      : { categoria: null, proposta_off: null, assegnato_id: null, assegnato_nome: null, assegnato_origine: null };
    return { ...h, asset_id: assetId, ...d };
  });
}

/** Righe dello stesso apparato: host → principale, principale → tutte le sue righe (lei compresa). */
export function gruppiApparato(db: Database.Database): { capo: (id: number) => number; membri: (capo: number) => readonly number[] } {
  const cl = leggiClusterDiscovery(db);
  const perCapo = new Map<number, number[]>();
  for (const [id, info] of cl) (perCapo.get(info.principale_host_id) ?? perCapo.set(info.principale_host_id, []).get(info.principale_host_id)!).push(id);
  return {
    capo: (id) => cl.get(id)?.principale_host_id ?? id,
    membri: (c) => perCapo.get(c) ?? [c],
  };
}

const nomeBreve = (pc: string, ip: string): string => (pc === ip ? pc : pc.split(".")[0] || pc);

/** Tutte le voci, calcolate. `soloHost`: una voce sola (la conferma). */
export function calcolaVoci(db: Database.Database, soloHost?: number): { voci: VoceAbbinamento[]; giorni: number } {
  const soglie = soglieDelCliente(db);
  const { capo, membri } = gruppiApparato(db);
  // L'ultimo utente di AD di ogni PC, sulla riga principale: fra le righe dello stesso PC vince la data più recente.
  const daAd = new Map<number, UltimoAccessoAd>();
  for (const [hostId, u] of ultimiAccessiAd(db, soglie.giorni)) {
    const c = capo(hostId);
    const prima = daAd.get(c);
    if (!prima || u.giorno > prima.giorno) daAd.set(c, u);
  }
  const conAccessi = (db.prepare("SELECT DISTINCT host_id FROM host_accessi_utente WHERE giorno >= date('now', ?)").all(`-${soglie.giorni} days`) as Array<{ host_id: number }>).map((r) => capo(r.host_id));
  let capi = [...new Set([...conAccessi, ...daAd.keys()])];
  if (soloHost !== undefined) capi = capi.filter((c) => c === capo(soloHost));
  const host = righeDelleVoci(db, capi, membri);
  if (host.length === 0) return { voci: [], giorni: soglie.giorni };
  // Gli accessi di tutte le righe dello stesso PC, sotto la principale (`calcolaProposta` somma per account).
  const ids = [...new Set(host.flatMap((h) => membri(h.id)))];
  const accessi = new Map<number, AccessoAggregato[]>();
  for (let i = 0; i < ids.length; i += 500) {
    const parte = ids.slice(i, i + 500);
    const righe = db.prepare(
      `SELECT host_id, account, fonte, SUM(conteggio) AS conteggio, MAX(ultimo) AS ultimo FROM host_accessi_utente
       WHERE giorno >= date('now', ?) AND host_id IN (${parte.map(() => "?").join(",")}) GROUP BY host_id, account, fonte`,
    ).all(`-${soglie.giorni} days`, ...parte) as Array<AccessoAggregato & { host_id: number }>;
    for (const r of righe) {
      const c = capo(r.host_id);
      (accessi.get(c) ?? accessi.set(c, []).get(c)!).push(r);
    }
  }
  const persone = personeAd(db, [...new Set([...[...accessi.values()].flat().map((a) => a.account), ...[...daAd.values()].map((u) => u.account)])]);
  // Asset per nome (prima parte, minuscolo): una lettura sola, per gli omonimi dei PC senza asset.
  const assetPerNome = new Map<string, VoceAbbinamento["omonimi"]>();
  for (const r of db.prepare("SELECT id, hostname, ip_address, categoria FROM inventory_assets WHERE hostname IS NOT NULL AND hostname <> ''").all() as Array<{ id: number; hostname: string; ip_address: string | null; categoria: string | null }>) {
    const k = r.hostname.trim().toLowerCase().split(".")[0];
    (assetPerNome.get(k) ?? assetPerNome.set(k, []).get(k)!).push({ id: r.id, nome: r.hostname, ip: r.ip_address, categoria: r.categoria });
  }
  const perGuid = new Map<string, number>();
  for (const r of db.prepare("SELECT id, ad_integration_id, ad_object_guid FROM asset_assignees WHERE ad_object_guid IS NOT NULL").all() as Array<{ id: number; ad_integration_id: number; ad_object_guid: string }>) {
    perGuid.set(`${r.ad_integration_id}:${r.ad_object_guid}`, r.id);
  }

  const voci = host.map((h): VoceAbbinamento => {
    const daClassificazione = mapHostClassificationToInventoryCategoria(h.classification);
    // Senza asset vale la classificazione dell'host: un server resta escluso anche se non è in inventario.
    const categoria = h.asset_id !== null ? h.categoria : daClassificazione;
    const p = calcolaProposta({
      accessi: accessi.get(h.id) ?? [],
      persone,
      categoria,
      propostaOff: h.proposta_off === 1,
      soglie,
    });
    // Gli accessi non decidono (pochi o nessuno): vale l'ultimo utente scritto in AD, se è una persona che conta.
    const ad = daAd.get(h.id);
    const personaAd = ad && (p.esito === "pochi_dati" || p.esito === "nessuna_fonte") ? persone.get(ad.account) ?? null : null;
    const usaAd = personaAd !== null && motivoFuori(ad!.account, personaAd) === null;
    const esito: Proposta["esito"] = usaAd ? "proposta" : p.esito;
    const pers = usaAd ? personaAd : p.persona;
    const assegnatarioPersona = pers ? perGuid.get(`${pers.integrationId}:${pers.guid}`) ?? null : null;
    let gruppo: GruppoAbbinamento;
    let motivo: string | null = null;
    if (esito === "esclusa") {
      gruppo = "escluso";
      motivo = p.perche === "segnato_condiviso"
        ? "segnato come PC condiviso"
        : h.asset_id !== null ? `categoria ${h.categoria} nell'inventario` : `${h.classification ?? "classificazione"} (classificazione dell'host)`;
    } else if (esito === "condiviso") {
      gruppo = "escluso";
      motivo = "condiviso: nessuno sopra la soglia";
    } else if (esito === "pochi_dati" || esito === "nessuna_fonte") {
      gruppo = "pochi_dati";
      motivo = `meno di ${soglie.minimo} accessi di persone`;
    } else if (h.assegnato_id === null) {
      gruppo = "proposto";
    } else if (assegnatarioPersona !== null && h.assegnato_id === assegnatarioPersona) {
      gruppo = "abbinato";
    } else {
      gruppo = "da_rivedere";
    }
    const nome = pers ? ([pers.nome, pers.cognome].filter(Boolean).join(" ") || pers.nomeVisualizzato || pers.account) : null;
    return {
      hostId: h.id,
      pc: nomeBreve(h.pc, h.ip),
      ip: h.ip,
      classificazione: h.classification,
      asset: h.asset_id !== null ? { id: h.asset_id, categoria: h.categoria } : null,
      omonimi: h.asset_id === null && h.pc !== h.ip ? assetPerNome.get(h.pc.trim().toLowerCase().split(".")[0]) ?? [] : [],
      categoriaProposta: h.asset_id === null && daClassificazione && !CATEGORIE_SENZA_PROPOSTA.has(daClassificazione)
        && daClassificazione !== "Other" && daClassificazione !== "VM" ? daClassificazione : null,
      gruppo,
      esito,
      motivo,
      persona: pers && nome ? { account: pers.account, nome, reparto: pers.reparto, ruolo: pers.ruolo } : null,
      assegnatarioPersona,
      assegnato: h.assegnato_id !== null ? { id: h.assegnato_id, nome: h.assegnato_nome ?? "", origine: h.assegnato_origine } : null,
      accessi: usaAd ? 0 : p.accessiPersona,
      totale: usaAd ? 0 : p.totale,
      base: usaAd ? null : p.base,
      ultimo: usaAd ? `${ad!.giorno} 00:00:00` : p.ultimoPersona,
      fonte: usaAd ? "ad" : (esito === "proposta" || (esito === "esclusa" && pers)) ? "accessi" : null,
      computerAd: usaAd ? ad!.computer : null,
    };
  });
  return { voci, giorni: soglie.giorni };
}

export function elencoAbbinamenti(db: Database.Database, f: { gruppo: GruppoAbbinamento | "tutti"; soloSenzaAsset: boolean; cerca: string | null; pagina: number; perPagina: number }): Abbinamenti {
  const { voci, giorni } = calcolaVoci(db);
  const contatori = { proposto: 0, da_rivedere: 0, abbinato: 0, pochi_dati: 0, escluso: 0 };
  for (const v of voci) contatori[v.gruppo]++;
  const q = f.cerca?.trim().toLowerCase() ?? "";
  const filtrate = voci.filter((v) =>
    (f.gruppo === "tutti" || v.gruppo === f.gruppo)
    && (!f.soloSenzaAsset || v.asset === null)
    && (!q || v.pc.toLowerCase().includes(q) || v.ip.includes(q) || (v.persona?.nome.toLowerCase().includes(q) ?? false)));
  const da = (f.pagina - 1) * f.perPagina;
  const proposti: Abbinamenti["proposti"] = {};
  for (const v of voci) {
    if (v.gruppo !== "proposto" || !v.persona) continue;
    proposti[v.hostId] = {
      account: v.persona.account,
      creaAsset: v.asset === null,
      importaAssegnatario: v.assegnatarioPersona === null,
      categoriaDaScegliere: v.asset === null && v.categoriaProposta === null,
      omonimi: v.omonimi.length > 0,
    };
  }
  return { contatori, voci: filtrate.slice(da, da + f.perPagina), totale: filtrate.length, pagina: f.pagina, perPagina: f.perPagina, proposti, giorni };
}

export interface RichiestaAbbinamento {
  hostId: number;
  account: string;
  /** Solo per gli asset da creare senza categoria proposta. */
  categoria?: InventoryAssetCategoria;
  /** Con omonimi: «nuovo» crea comunque, un numero collega quell'asset (deve essere fra gli omonimi). */
  asset?: "nuovo" | number;
}

export interface EsitoConferma {
  assegnati: number;
  assetCreati: number;
  assetCollegati: number;
  assegnatariCreati: number;
  saltati: Array<{ hostId: number; motivo: string }>;
}

/**
 * Conferma in UNA transazione. Ogni voce si ricalcola: si scrive solo se è ancora `proposto` o `da_rivedere` con la
 * stessa persona; altrimenti si salta col motivo (la pagina lo dice). Crea l'assegnatario da AD e l'asset se mancano.
 */
export function confermaAbbinamenti(db: Database.Database, richieste: readonly RichiestaAbbinamento[], utente: number | null): EsitoConferma {
  const esito: EsitoConferma = { assegnati: 0, assetCreati: 0, assetCollegati: 0, assegnatariCreati: 0, saltati: [] };
  const audit = db.prepare("INSERT INTO inventory_audit_log (asset_id, user_id, action, field_name, old_value, new_value) VALUES (?, ?, ?, ?, ?, ?)");
  const gruppi = gruppiApparato(db);
  const conModo = (db.prepare("PRAGMA table_info(hosts)").all() as Array<{ name: string }>).some((c) => c.name === "utente_abituale_modo");
  const togliModo = conModo
    ? db.prepare("UPDATE hosts SET utente_abituale_modo = NULL, utente_abituale_integrazione = NULL, utente_abituale_guid = NULL WHERE id = ?")
    : null;
  db.transaction(() => {
    for (const r of richieste) {
      const v = calcolaVoci(db, r.hostId).voci[0];
      const salta = (motivo: string) => esito.saltati.push({ hostId: r.hostId, motivo });
      if (!v) { salta("nessun accesso nel periodo"); continue; }
      if (v.gruppo !== "proposto" && v.gruppo !== "da_rivedere") { salta(v.gruppo === "abbinato" ? "già abbinato" : `non più proposto (${v.motivo ?? v.gruppo})`); continue; }
      if (!v.persona || v.persona.account !== r.account.toLowerCase()) { salta("la persona proposta è cambiata"); continue; }
      const collega = !v.asset && typeof r.asset === "number" ? v.omonimi.find((o) => o.id === r.asset) ?? null : null;
      if (!v.asset && v.omonimi.length > 0 && r.asset === undefined) { salta("esiste già un asset con lo stesso nome: scegli «Collega» o «Crea nuovo»"); continue; }
      if (typeof r.asset === "number" && !collega) { salta("l'asset da collegare non ha più lo stesso nome"); continue; }
      const categoria = v.asset || collega ? null : v.categoriaProposta ?? r.categoria ?? null;
      if (!v.asset && !collega && !categoria) { salta("categoria dell'asset da scegliere"); continue; }
      const u = utenteAdPerAccount(db, r.account);
      if (!u) { salta("utente non trovato in AD"); continue; }

      const { id: assegnatarioId, creato } = assegnatarioDaUtente(db, u);
      if (creato) esito.assegnatariCreati++;
      let assetId = v.asset?.id ?? null;
      if (assetId === null && collega) {
        // «Collega»: l'asset esistente passa su questo host (IP compreso) e lascia il legame vecchio con l'apparato, che
        // era quello sbagliato (NB-AGUZZOLI n. 31 puntava all'IP passato a un iPhone). Ogni campo cambiato nel diario.
        const prima = db.prepare("SELECT host_id, network_device_id, ip_address FROM inventory_assets WHERE id = ?").get(collega.id) as
          { host_id: number | null; network_device_id: number | null; ip_address: string | null };
        db.prepare("UPDATE inventory_assets SET host_id = ?, network_device_id = NULL, ip_address = ?, updated_at = datetime('now') WHERE id = ?")
          .run(r.hostId, v.ip, collega.id);
        const s = (x: number | null) => (x === null ? null : String(x));
        audit.run(collega.id, utente, "update", "host_id", s(prima.host_id), String(r.hostId));
        if (prima.network_device_id !== null) audit.run(collega.id, utente, "update", "network_device_id", s(prima.network_device_id), null);
        if (prima.ip_address !== v.ip) audit.run(collega.id, utente, "update", "ip_address", prima.ip_address, v.ip);
        assetId = collega.id;
        esito.assetCollegati++;
      }
      if (assetId === null) {
        const h = db.prepare("SELECT id, ip, hostname, custom_name, vendor, model, serial_number, mac, os_info FROM hosts WHERE id = ?").get(r.hostId) as
          { id: number; ip: string; hostname: string | null; custom_name: string | null; vendor: string | null; model: string | null; serial_number: string | null; mac: string | null; os_info: string | null };
        const nome = h.custom_name || h.hostname || h.ip;
        assetId = Number(db.prepare(
          `INSERT INTO inventory_assets (host_id, hostname, nome_prodotto, categoria, marca, modello, serial_number, ip_address, mac_address, sistema_operativo, stato)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Attivo')`,
        ).run(h.id, nome, h.model || nome, categoria, h.vendor, h.model, h.serial_number, h.ip, h.mac, h.os_info).lastInsertRowid);
        audit.run(assetId, utente, "create", null, null, "da Abbinamenti");
        esito.assetCreati++;
      }
      db.prepare("UPDATE inventory_assets SET asset_assignee_id = ?, updated_at = datetime('now') WHERE id = ?").run(assegnatarioId, assetId);
      audit.run(assetId, utente, "update", "asset_assignee_id", v.assegnato ? String(v.assegnato.id) : null, String(assegnatarioId));
      // Una scelta sola (08/12/2026): una scelta a mano vecchia sull'host vincerebbe sull'asset appena assegnato.
      if (togliModo) for (const m of gruppi.membri(gruppi.capo(r.hostId))) togliModo.run(m);
      esito.assegnati++;
    }
  })();
  return esito;
}

/**
 * «Conferma le proposte» dalla barra di selezione di Apparati (08/12/2026, tavola «Abbinamento da Apparati», punto 2):
 * delle righe scelte si confermano solo le proposte chiare (persona proposta, asset già c'è o si crea senza dubbi). Le
 * altre (omonimi, categoria da scegliere, da rivedere) restano per la pagina Abbinamenti, e si contano.
 */
export function confermaDaApparati(db: Database.Database, hostIds: readonly number[], utente: number | null): EsitoConferma & { daVedere: number } {
  const { capo } = gruppiApparato(db);
  const scelti = new Set(hostIds.map(capo));
  const voci = calcolaVoci(db).voci.filter((v) => scelti.has(capo(v.hostId)));
  const chiare = voci.filter((v) => v.gruppo === "proposto" && v.persona && (v.asset || (v.omonimi.length === 0 && v.categoriaProposta)));
  const daVedere = voci.filter((v) => (v.gruppo === "proposto" || v.gruppo === "da_rivedere") && !chiare.includes(v)).length;
  if (chiare.length === 0) return { assegnati: 0, assetCreati: 0, assetCollegati: 0, assegnatariCreati: 0, saltati: [], daVedere };
  const esito = confermaAbbinamenti(db, chiare.map((v) => ({ hostId: v.hostId, account: v.persona!.account })), utente);
  return { ...esito, daVedere };
}
