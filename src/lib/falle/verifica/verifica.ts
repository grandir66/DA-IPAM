/**
 * «Verifica adesso» della pagina Falle (Riccardo 14/12/2026: «sapere se il sistema è realmente affetto o già
 * compromesso, senza penetration test né forzare i sistemi»). Una lettura sola via WinRM con l'accesso già provato
 * dell'apparato collegato all'host; nessuna credenziale nuova, nessuna prova di porta, nessuna scrittura sul server.
 * Per ora la regola scritta è NemesIIS; le altre falle restano «? non si sa» finché non c'è la loro regola.
 */
import { getCurrentTenantCode, getTenantDb, getNetworkDeviceByHostId } from "@/lib/db-tenant";
import { createWinrmClient } from "@/lib/devices/winrm-client";
import { verdettoNemesiis, type Esito, type LetturaWindows, type Verdetto } from "./regola-nemesiis";
import { COMANDO_LINUX, SCRIPT_VERIFICA } from "./lettura.ps1";
import { peggiore, verdettoFortiManager, verdettoIis2Bleed, verdettoIisPercorso, verdettoJava, verdettoOwa, verdettoPhp } from "./regole";
import { leggiAgenti, verdettoAgenti, cveDiFalla } from "./agenti";
import { FALLE_SEGUITE, RIMEDIO_FALLA } from "../falle-del-momento";
import { sshExec } from "@/lib/devices/ssh-helper";
import { opzioniSshDiApparato } from "@/lib/devices/router-client";
import { frasiTracce, gravitaTracce, processiSospetti, RIMEDIO_TRACCE, type Gravita, type Tracce , separaRilevamenti, type Finestra, type Rilevamento } from "./tracce";

export interface Verifica {
  hostId: number;
  verificataIl: string;
  esito: Esito;
  motivo: string | null;
  rimedio: string | null;
  tracce: Tracce | null;
  gravita: Gravita | null;
  frasi: string[];
}

type Db = ReturnType<typeof getTenantDb>;
function tabella(db: Db, nome: string): boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome);
}
function dbCliente(): Db {
  const c = getCurrentTenantCode();
  if (!c) throw new Error("falle: fuori dal contesto del cliente");
  return getTenantDb(c);
}

interface Grezzo {
  build?: string; sistema?: string; iis?: boolean; riavvio?: boolean; ubr?: number; kb?: string[] | string; exchange?: boolean; php?: string; java?: string;
  systemWeb?: { p?: string; v?: string }[] | { p?: string; v?: string };
  fileNuovi?: { p?: string; q?: string }[] | { p?: string; q?: string };
  figli?: string[] | string; defender?: (string | { n?: string; q?: string })[] | string | { n?: string; q?: string }; richieste?: number;
}
const lista = <T,>(x: T[] | T | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);

/** Dal JSON di PowerShell alla lettura e alle tracce. Esportata per le prove. */
export function interpreta(testo: string): { lettura: LetturaWindows; tracce: Tracce; ubr: number | null; kb: string[]; exchange: boolean; php: string | null; java: string | null; rilevamentiConOra: Rilevamento[] } {
  const inizio = testo.indexOf("{");
  if (inizio < 0) throw new Error("risposta del server non leggibile");
  const g = JSON.parse(testo.slice(inizio)) as Grezzo;
  return {
    rilevamentiConOra: lista(g.defender).filter(Boolean).map((d) => (typeof d === "string" ? { nome: d, quando: null } : { nome: String(d.n ?? ""), quando: d.q ?? null })),
    ubr: typeof g.ubr === "number" ? g.ubr : null,
    kb: lista(g.kb).map(String),
    exchange: g.exchange === true,
    php: g.php?.trim() || null,
    java: g.java?.trim() || null,
    lettura: {
      build: g.build ? String(g.build) : null,
      sistema: g.sistema ?? null,
      iis: g.iis === true,
      systemWeb: lista(g.systemWeb).filter((s) => s?.v).map((s) => ({ percorso: s.p ?? "", versione: String(s.v) })),
      riavvioInSospeso: g.riavvio === true,
    },
    tracce: {
      fileNuovi: lista(g.fileNuovi).filter((f) => f?.p).map((f) => ({ percorso: String(f.p), quando: f.q ?? "" })),
      processiDaW3wp: processiSospetti(lista(g.figli).map(String)),
      rilevamenti: lista(g.defender).filter(Boolean).map((d) => (typeof d === "string" ? d : String(d.n ?? ""))),
      richiesteSospette: Number(g.richieste) || 0,
    },
  };
}

function salva(db: Db, hostId: number, esito: Esito, motivo: string | null, rimedio: string | null, tracce: Tracce | null, chi: string | null) {
  db.prepare(`INSERT INTO falle_verifiche (host_id, verificata_il, esito, motivo, rimedio, tracce_json, verificata_da)
    VALUES (?, datetime('now'), ?, ?, ?, ?, ?) ON CONFLICT(host_id) DO UPDATE SET verificata_il = excluded.verificata_il,
    esito = excluded.esito, motivo = excluded.motivo, rimedio = excluded.rimedio, tracce_json = excluded.tracce_json, verificata_da = excluded.verificata_da`)
    .run(hostId, esito, motivo, rimedio, tracce ? JSON.stringify(tracce) : null, chi);
}

/** Verifica un server. Dentro `withTenant`. Non lancia: un errore diventa «? non si sa» con il motivo. */
export async function verificaServer(hostId: number, chi: string | null): Promise<Verifica> {
  const db = dbCliente();
  const device = getNetworkDeviceByHostId(hostId);
  const voci: { nome: string; v: Verdetto }[] = [];
  let tracce: Tracce | null = null;
  // FortiManager: la versione è quella che l'IPAM ha già letto dall'apparato, nessun accesso in più.
  if (device?.vendor === "fortinet" && /fortimanager|fmg/i.test(`${device.name} ${device.model ?? ""}`)) voci.push({ nome: "FortiManager", v: verdettoFortiManager(device.firmware) });
  const provato = (p: string) => !!device && !!db.prepare("SELECT 1 FROM device_credential_bindings WHERE device_id = ? AND protocol_type = ? AND test_status = 'success' LIMIT 1").get(device.id, p);
  // Riccardo 14/12/2026: «continuiamo a vedere Nessun accesso quando l'accesso c'è». Un accesso registrato ma mai provato
  // si prova qui UNA volta (un solo logon, chiesto da un amministratore col pulsante) e l'esito resta sul legame: i giri
  // automatici continuano a non provare credenziali nuove.
  const daProvare = (p: string) => device ? db.prepare("SELECT id FROM device_credential_bindings WHERE device_id = ? AND protocol_type = ? AND COALESCE(test_status, 'untested') = 'untested' ORDER BY sort_order LIMIT 1").get(device.id, p) as { id: number } | undefined : undefined;
  const segna = (id: number, ok: boolean, msg: string) => db.prepare("UPDATE device_credential_bindings SET test_status = ?, test_message = ?, tested_at = datetime('now') WHERE id = ?").run(ok ? "success" : "failed", msg.slice(0, 200), id);
  let winrm = provato("winrm");
  let ssh = provato("ssh");
  const legameWinrm = !winrm ? daProvare("winrm") : undefined;
  if (device && legameWinrm) {
    try {
      winrm = await (await createWinrmClient(device)).testConnection();
      segna(legameWinrm.id, winrm, winrm ? "provato dalla verifica delle falle" : "accesso rifiutato (verifica delle falle)");
    } catch (e) { segna(legameWinrm.id, false, e instanceof Error ? e.message : "errore"); }
  }
  const legameSsh = !winrm && !ssh ? daProvare("ssh") : undefined;
  if (device && legameSsh) {
    const opts = opzioniSshDiApparato(device);
    try {
      ssh = !!opts && (await sshExec({ ...opts, timeout: 20_000 }, "true")).code === 0;
      segna(legameSsh.id, ssh, ssh ? "provato dalla verifica delle falle" : "accesso rifiutato (verifica delle falle)");
    } catch (e) { segna(legameSsh.id, false, e instanceof Error ? e.message : "errore"); }
  }
  try {
    if (device && winrm) {
      const client = await createWinrmClient(device);
      const x = interpreta(await client.runCommand(SCRIPT_VERIFICA, true));
      const lk = { build: x.lettura.build, ubr: x.ubr, iis: x.lettura.iis, kb: x.kb };
      voci.push({ nome: "NemesIIS", v: verdettoNemesiis(x.lettura) }, { nome: "IIS 10/12", v: verdettoIisPercorso(lk) }, { nome: "IIS2Bleed", v: verdettoIis2Bleed(lk) },
        { nome: "Exchange OWA", v: verdettoOwa(x.exchange) }, { nome: "PHP2Shell", v: verdettoPhp(x.php) }, { nome: "Java4Shell", v: verdettoJava(x.java) });
      // I rilevamenti caduti dentro una nostra scansione VA autenticata non sono un attacco: si contano a parte.
      const scansioni = tabella(db, "vuln_scan_runs")
        ? db.prepare("SELECT started_at AS da, COALESCE(finished_at, datetime('now')) AS a FROM vuln_scan_runs WHERE started_at >= datetime('now', '-30 days')").all() as Finestra[]
        : [];
      const { altri, nostri } = separaRilevamenti(x.rilevamentiConOra, scansioni);
      tracce = { ...x.tracce, rilevamenti: altri, rilevamentiNostri: nostri };
    } else if (device && ssh) {
      const opts = opzioniSshDiApparato(device);
      if (!opts) throw new Error("credenziali SSH non lette");
      const out = (await sshExec({ ...opts, timeout: 30_000 }, COMANDO_LINUX)).stdout;
      const riga = (k: string) => out.split("\n").find((l) => l.startsWith(`${k}=`))?.slice(k.length + 1).trim() || null;
      voci.push({ nome: "PHP2Shell", v: verdettoPhp(riga("PHP")) }, { nome: "Java4Shell", v: verdettoJava(riga("JAVA")) });
    }
  } catch (e) {
    voci.push({ nome: "Lettura", v: { esito: "non_si_sa", motivo: `non riuscita: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`, rimedio: null } });
  }
  // ESET e Wazuh: dove la lettura diretta non dice niente (o non c'è), parlano gli agenti.
  for (const f of FALLE_SEGUITE) {
    const diretta = voci.find((x) => x.nome.replace(/ .*/, "") === f.nome.replace(/ .*/, "") && x.v.esito !== "non_si_sa");
    if (diretta) continue;
    const v = verdettoAgenti(leggiAgenti(db, hostId, cveDiFalla(f.cve)), RIMEDIO_FALLA[f.id]);
    if (v) voci.push({ nome: f.nome, v });
  }
  if (voci.length === 0) {
    salva(db, hostId, "non_si_sa", legameWinrm || legameSsh ? "L'accesso registrato è stato provato ed è stato rifiutato: correggere la credenziale in Credenziali" : "Nessun accesso Windows o SSH registrato, e ESET e Wazuh non ne dicono niente: aggiungere l'accesso in Credenziali", null, null, chi);
    return leggiVerifica(hostId)!;
  }
  const contano = voci.filter((x) => x.v.esito !== "non_riguarda");
  const peg = peggiore(voci.map((x) => x.v));
  const motivo = contano.length ? contano.map((x) => `${x.nome}: ${x.v.motivo}`).join("\n") : peg.motivo;
  const rimedi = contano.filter((x) => x.v.rimedio).map((x) => `${x.nome}: ${x.v.rimedio}`);
  if (tracce && gravitaTracce(tracce) === "grave") rimedi.unshift(RIMEDIO_TRACCE);
  salva(db, hostId, peg.esito, motivo, rimedi.length ? rimedi.join("\n") : null, tracce, chi);
  return leggiVerifica(hostId)!;
}

interface Riga { host_id: number; verificata_il: string; esito: Esito; motivo: string | null; rimedio: string | null; tracce_json: string | null }
function daRiga(r: Riga): Verifica {
  const tracce = r.tracce_json ? (JSON.parse(r.tracce_json) as Tracce) : null;
  return { hostId: r.host_id, verificataIl: r.verificata_il, esito: r.esito, motivo: r.motivo, rimedio: r.rimedio, tracce,
    gravita: tracce ? gravitaTracce(tracce) : null, frasi: tracce ? frasiTracce(tracce) : [] };
}

export function leggiVerifica(hostId: number): Verifica | null {
  const r = dbCliente().prepare("SELECT * FROM falle_verifiche WHERE host_id = ?").get(hostId) as Riga | undefined;
  return r ? daRiga(r) : null;
}

export function leggiVerifiche(): Map<number, Verifica> {
  const righe = dbCliente().prepare("SELECT * FROM falle_verifiche").all() as Riga[];
  return new Map(righe.map((r) => [r.host_id, daRiga(r)]));
}
