/**
 * «Account fermi» (Riccardo, 14/12/2026, tavola approvata, oggetti 1-7): utenti e computer di Active Directory che non
 * entrano da più di N giorni (60 di serie), da proporre per la pulizia. Solo lettura: la pulizia si fa in AD.
 * Il modulo puro (`scegliFermi`) è separato dalla lettura del database per poterlo provare.
 */
import { AD_RIGHE } from "@/lib/ad/computer-righe";
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";

export type TipoAccount = "utente" | "computer";

export interface AccountAd {
  tipo: TipoAccount;
  nome: string;
  descrizione: string | null;
  ou: string | null;
  ultimoAccesso: string | null;
  attivo: boolean;
  /** Solo per i computer abbinati a un host: quando ha risposto in rete l'ultima volta. */
  inRete: string | null;
  hostId: number | null;
  /** Indirizzo del computer: quello dell'host abbinato, altrimenti quello letto da AD. */
  ip: string | null;
}

export const SOGLIE = [30, 60, 90, 180] as const;
export const SOGLIA_PREDEFINITA = 60;

function ms(data: string | null): number | null {
  if (!data) return null;
  const t = Date.parse(data.includes("T") ? data : `${data.replace(" ", "T")}Z`);
  return Number.isNaN(t) ? null : t;
}

/** Giorni dall'ultimo accesso; null = mai entrato. */
export function giorniFermo(a: AccountAd, adesso: number): number | null {
  const t = ms(a.ultimoAccesso);
  return t == null ? null : Math.floor((adesso - t) / 86_400_000);
}

/** Risponde ancora in rete nelle ultime 24 ore: da non cancellare a occhi chiusi. */
export function vivoInRete(a: AccountAd, adesso: number): boolean {
  const t = ms(a.inRete);
  return t != null && adesso - t <= 86_400_000;
}

/** I fermi oltre la soglia (i «mai entrati» compresi), i più vecchi in cima. */
export function scegliFermi(tutti: readonly AccountAd[], soglia: number, adesso: number): AccountAd[] {
  const fermo = (a: AccountAd) => { const g = giorniFermo(a, adesso); return g == null || g > soglia; };
  const peso = (a: AccountAd) => giorniFermo(a, adesso) ?? Number.MAX_SAFE_INTEGER;
  return tutti.filter(fermo).sort((a, b) => peso(b) - peso(a) || a.nome.localeCompare(b.nome, "it"));
}

/** Dal database del cliente. Dentro `withTenant`. */
export function leggiAccountAd(): AccountAd[] {
  const codice = getCurrentTenantCode();
  if (!codice) throw new Error("account fermi: fuori dal contesto del cliente");
  const db = getTenantDb(codice);
  const utenti = db.prepare(`SELECT 'utente' AS tipo, sam_account_name AS nome, NULLIF(display_name, '') AS descrizione, ou,
      last_logon_at AS ultimoAccesso, enabled AS attivo, NULL AS inRete, NULL AS hostId, NULL AS ip FROM ad_users`).all() as (Omit<AccountAd, "attivo"> & { attivo: number })[];
  const computer = db.prepare(`SELECT 'computer' AS tipo, c.sam_account_name AS nome, NULLIF(c.operating_system, '') AS descrizione, c.ou,
      c.last_logon_at AS ultimoAccesso, c.enabled AS attivo, (SELECT MAX(v.last_seen) FROM ${AD_RIGHE} r JOIN hosts v ON v.id = r.host_id WHERE r.ad_id = c.id) AS inRete, c.host_id AS hostId, COALESCE(h.ip, NULLIF(c.ip_address, '')) AS ip
    FROM ad_computers c LEFT JOIN hosts h ON h.id = c.host_id`).all() as (Omit<AccountAd, "attivo"> & { attivo: number })[];
  return [...utenti, ...computer].map((r) => ({ ...r, attivo: r.attivo === 1 }));
}
