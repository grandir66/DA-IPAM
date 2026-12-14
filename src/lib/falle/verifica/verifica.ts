/**
 * «Verifica adesso» della pagina Falle (Riccardo 14/12/2026: «sapere se il sistema è realmente affetto o già
 * compromesso, senza penetration test né forzare i sistemi»). Una lettura sola via WinRM con l'accesso già provato
 * dell'apparato collegato all'host; nessuna credenziale nuova, nessuna prova di porta, nessuna scrittura sul server.
 * Per ora la regola scritta è NemesIIS; le altre falle restano «? non si sa» finché non c'è la loro regola.
 */
import { getCurrentTenantCode, getTenantDb, getNetworkDeviceByHostId } from "@/lib/db-tenant";
import { createWinrmClient } from "@/lib/devices/winrm-client";
import { verdettoNemesiis, type Esito, type LetturaWindows } from "./regola-nemesiis";
import { SCRIPT_VERIFICA } from "./lettura.ps1";
import { frasiTracce, gravitaTracce, processiSospetti, RIMEDIO_TRACCE, type Gravita, type Tracce } from "./tracce";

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
function dbCliente(): Db {
  const c = getCurrentTenantCode();
  if (!c) throw new Error("falle: fuori dal contesto del cliente");
  return getTenantDb(c);
}

interface Grezzo {
  build?: string; sistema?: string; iis?: boolean; riavvio?: boolean;
  systemWeb?: { p?: string; v?: string }[] | { p?: string; v?: string };
  fileNuovi?: { p?: string; q?: string }[] | { p?: string; q?: string };
  figli?: string[] | string; defender?: string[] | string; richieste?: number;
}
const lista = <T,>(x: T[] | T | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);

/** Dal JSON di PowerShell alla lettura e alle tracce. Esportata per le prove. */
export function interpreta(testo: string): { lettura: LetturaWindows; tracce: Tracce } {
  const inizio = testo.indexOf("{");
  if (inizio < 0) throw new Error("risposta del server non leggibile");
  const g = JSON.parse(testo.slice(inizio)) as Grezzo;
  return {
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
      rilevamenti: lista(g.defender).filter(Boolean).map(String),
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
  const provato = device
    ? db.prepare("SELECT 1 FROM device_credential_bindings WHERE device_id = ? AND protocol_type = 'winrm' AND test_status = 'success' LIMIT 1").get(device.id)
    : undefined;
  if (!device || !provato) {
    salva(db, hostId, "non_si_sa", "Nessun accesso Windows già provato per questo server: aggiungerlo in Credenziali", null, null, chi);
    return leggiVerifica(hostId)!;
  }
  try {
    const client = await createWinrmClient(device);
    const { lettura, tracce } = interpreta(await client.runCommand(SCRIPT_VERIFICA, true));
    const v = verdettoNemesiis(lettura);
    const grave = gravitaTracce(tracce) === "grave";
    const rimedio = grave ? `${RIMEDIO_TRACCE}${v.rimedio ? `; poi: ${v.rimedio}` : ""}` : v.rimedio;
    salva(db, hostId, v.esito, v.motivo, rimedio, tracce, chi);
  } catch (e) {
    salva(db, hostId, "non_si_sa", `Lettura non riuscita: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`, null, null, chi);
  }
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
