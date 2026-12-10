/**
 * Migrazione delle credenziali dei device verso DA-Link (piano da-vault 2026-10-23, passo 6; vault semplice, condizioni
 * del passo 7, revisione del 29/10). Prima andava verso OpenBao, tolto il 02/11/2026: ora solo DA-Link.
 *
 * - **Prova a vuoto di default**: si contano le voci e si calcolano i percorsi; niente si scrive, né in DA-Link né nel
 *   database. Il rapporto non contiene mai valori.
 * - **`applica`**: per ogni cliente, ogni voce senza `credential_ref` va in DA-Link
 *   (`clienti/<codcli>/da-ipam/<nome>-<id>`, campi `username`, `password`, `private_key`, `key_passphrase`,
 *   `auth_key`, `priv_key`), si rilegge e si confronta; solo se tutte tornano uguali si scrivono i riferimenti, in una
 *   transazione per cliente. Un errore a metà lascia il cliente senza riferimenti nuovi (i segreti già scritti restano
 *   in DA-Link e si riscrivono uguali al giro dopo). Una voce che non si legge si salta e si dice.
 * - **A cosa serve oggi**: con DA-Link acceso una credenziale cambiata dalla pagina perde il riferimento e torna sulla
 *   colonna (`togliRiferimentoSeCambianoSegreti`): questa migrazione la riporta in DA-Link, sopra la voce vecchia.
 * - `verificaMigrazione`: confronta DA-Link e colonne voce per voce ed elenca i percorsi ORFANI (sotto la cartella del
 *   cliente, senza voce che li usi: revisione del 23/10, rilievo 7).
 * - **Lo store** (`storeDellaMigrazione`): DA-Link con la configurazione dell'app, anche a interruttore spento (si migra,
 *   poi si accende); `DA_VAULT_OPENBAO=1` rimasto nel file = rifiuto col motivo.
 */
import type Database from "better-sqlite3";
import { schemaVaultPresente } from "@/lib/db-tenant";
import { campiVoceDb, COLONNA_DEL_CAMPO, type CampoSegreto } from "@/lib/credentials/segreti";
import { campiRichiesti, METODI_PER_TIPO, normalizzaTipo, type MetodoAccesso } from "@/lib/credentials/tipi";
import { configurazioneDalink, sceltaBackendRemoto } from "./avvio";
import { DaLinkStore } from "./dalink";
import { ErroreVault, type OpzioniGet, type SecretStore, type StatoStore, type ValoreSegreto } from "./tipi";

/** Il nome del backend nei testi della migrazione. */
export function nomeBackend(store: SecretStore): string {
  if (store.backend === "dalink") return "DA-Link";
  return "il vault";
}

/**
 * DA-Link per la migrazione: un giro dell'ambito (`aggiorna()`) prima di ogni `list` e di ogni `put`, così l'elenco è
 * quello di adesso e il `put` manda la versione che DA-Link ha (una voce già presente col valore vecchio si sostituisce,
 * non dà 409: senza giro la cache è vuota e la versione attesa sarebbe 0). Dopo un `put` (o un `delete`) la `get`
 * successiva legge la voce DA-Link dal vivo (`leggiDalVivo`, `GET /voce`), non dalla cache: la cache ha già la voce
 * scritta (anche se il giro dopo il `put` la dà malformata la cache tiene quella del `put`) e il riferimento non si
 * rimette senza la conferma di DA-Link. Le `get` dopo una `list` (la verifica) vengono dal giro appena fatto.
 */
class DaLinkPerMigrazione implements SecretStore {
  readonly backend = "dalink" as const;
  /** La cache è quella di un giro appena fatto (dopo `list`) e non è stata toccata da una scrittura? */
  private cacheDaGiro = false;
  constructor(private readonly s: DaLinkStore) {}

  async get(percorso: string, opzioni?: OpzioniGet): Promise<ValoreSegreto> {
    if (this.cacheDaGiro || opzioni?.perConto !== undefined) return this.s.get(percorso, opzioni);
    return this.s.leggiDalVivo(percorso);
  }

  async put(percorso: string, valore: ValoreSegreto): Promise<void> {
    await this.s.aggiorna();
    this.cacheDaGiro = false;
    await this.s.put(percorso, valore);
  }

  async list(prefisso: string): Promise<string[]> {
    await this.s.aggiorna();
    this.cacheDaGiro = true;
    return this.s.list(prefisso);
  }

  async delete(percorso: string): Promise<void> {
    await this.s.aggiorna();
    this.cacheDaGiro = false;
    await this.s.delete(percorso);
  }

  stato(): StatoStore {
    return this.s.stato();
  }
}

/**
 * Lo store della migrazione: DA-Link con la configurazione dell'app (`configurazioneDalink`), anche con l'interruttore
 * spento (si migra, poi si accende). `DA_VAULT_OPENBAO=1` rimasto nel file = rifiuto. Nel motivo solo nomi di
 * variabili, mai valori.
 */
export function storeDellaMigrazione(
  env: Record<string, string | undefined>,
): { ok: true; store: SecretStore; nome: string } | { ok: false; motivo: string } {
  const scelta = sceltaBackendRemoto(env);
  if (scelta.backend === "rifiutato") return { ok: false, motivo: scelta.motivo };
  const c = configurazioneDalink(env);
  if (!c.ok) return { ok: false, motivo: `DA-Link non configurato: ${c.motivo}` };
  const store = new DaLinkPerMigrazione(new DaLinkStore(c.config));
  return { ok: true, store, nome: nomeBackend(store) };
}

export interface TenantDaMigrare {
  codice: string;
  dbh: Database.Database;
}

function slug(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** La cartella di un cliente in DA-Link: `clienti/<codcli>/da-ipam`. */
export function prefissoCliente(codiceCliente: string): string {
  return `clienti/${slug(codiceCliente) || "cliente"}/da-ipam`;
}

/** Il percorso di una voce in DA-Link: `clienti/<codcli>/da-ipam/<nome>-<id>`, minuscolo con trattini. */
export function percorsoCredenziale(codiceCliente: string, credentialId: number, nome: string): string {
  return `clienti/${slug(codiceCliente) || "cliente"}/da-ipam/${slug(nome) || "credenziale"}-${credentialId}`;
}

function uguali(a: ValoreSegreto, b: ValoreSegreto): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

function messaggio(e: unknown): string {
  return e instanceof ErroreVault || e instanceof Error ? e.message : "errore";
}

export interface EsitoTenant {
  codice: string;
  daMigrare: number;
  giaMigrate: number;
  migrate: number;
  percorsi: string[];
  illeggibili: Array<{ id: number; nome: string; motivo: string }>;
  errore: string | null;
}

export async function migraVersoDalink(op: {
  store: SecretStore;
  tenants: TenantDaMigrare[];
  applica?: boolean;
}): Promise<{ applicata: boolean; perTenant: EsitoTenant[] }> {
  const applica = op.applica === true;
  const perTenant: EsitoTenant[] = [];
  for (const t of op.tenants) {
    const esito: EsitoTenant = { codice: t.codice, daMigrare: 0, giaMigrate: 0, migrate: 0, percorsi: [], illeggibili: [], errore: null };
    perTenant.push(esito);
    if (!schemaVaultPresente(t.dbh)) {
      esito.errore = "Lo schema del vault di questo cliente non è aggiornato (credential_ref manca)";
      continue;
    }
    const righe = t.dbh.prepare("SELECT id, name, credential_ref FROM credentials ORDER BY id").all() as Array<{ id: number; name: string; credential_ref: string | null }>;
    const daFare = righe.filter((r) => !r.credential_ref?.trim());
    esito.giaMigrate = righe.length - daFare.length;
    esito.daMigrare = daFare.length;
    esito.percorsi = daFare.map((r) => percorsoCredenziale(t.codice, r.id, r.name));
    if (!applica || daFare.length === 0) continue;

    const scritte: Array<{ id: number; percorso: string }> = [];
    try {
      for (const r of daFare) {
        const c = campiVoceDb(t.dbh, r.id, { ignoraRiferimento: true });
        if (!c.ok) {
          esito.illeggibili.push({ id: r.id, nome: r.name, motivo: c.motivo });
          continue;
        }
        const percorso = percorsoCredenziale(t.codice, r.id, r.name);
        const valore: ValoreSegreto = { ...c.campi };
        await op.store.put(percorso, valore);
        const riletto = await op.store.get(percorso);
        if (!uguali(riletto, valore)) {
          throw new Error(`La voce #${r.id} «${r.name}» non torna uguale da ${nomeBackend(op.store)}: riferimenti di questo cliente non scritti`);
        }
        scritte.push({ id: r.id, percorso });
      }
      const scrivi = t.dbh.prepare("UPDATE credentials SET credential_ref = ? WHERE id = ? AND credential_ref IS NULL");
      t.dbh.transaction(() => {
        for (const s of scritte) scrivi.run(s.percorso, s.id);
      })();
      esito.migrate = scritte.length;
    } catch (e) {
      esito.errore = messaggio(e);
    }
  }
  return { applicata: applica, perTenant };
}

export interface EsitoVerificaTenant {
  codice: string;
  controllate: number;
  diverse: Array<{ id: number; nome: string; percorso: string; motivo: string }>;
  /**
   * Percorsi in DA-Link sotto la cartella del cliente che nessuna voce usa più (voce cancellata con DA-Link che non
   * rispondeva, segreto cambiato dalla pagina, cancellazione in massa). Mai i valori.
   */
  orfani: string[];
  /** Se l'elenco di DA-Link non si è potuto leggere: gli orfani NON sono stati verificati. */
  orfaniErrore: string | null;
}

function colonneSegreteVuote(riga: Record<string, unknown>): boolean {
  return Object.values(COLONNA_DEL_CAMPO).every((col) => riga[col] == null || riga[col] === "");
}

/** I campi richiesti dal tipo e dal metodo della voce che il segreto non ha (o ha vuoti). Tipo sconosciuto: basta un campo pieno. */
function campiMancanti(riga: Record<string, unknown>, v: ValoreSegreto): string[] {
  const pieno = (campo: string): boolean => typeof v[campo] === "string" && v[campo].trim() !== "";
  const tipo = normalizzaTipo(typeof riga.credential_type === "string" ? riga.credential_type : "");
  if (!tipo) return Object.keys(v).some(pieno) ? [] : ["ogni campo"];
  const metodo = (typeof riga.auth_method === "string" && riga.auth_method ? riga.auth_method : METODI_PER_TIPO[tipo][0]) as MetodoAccesso;
  let richiesti: string[];
  try {
    richiesti = campiRichiesti(tipo, metodo, typeof riga.security_level === "string" ? riga.security_level : null);
  } catch {
    return Object.keys(v).some(pieno) ? [] : ["ogni campo"];
  }
  return richiesti.filter((c) => (c as CampoSegreto) in COLONNA_DEL_CAMPO && !pieno(c));
}

export async function verificaMigrazione(op: {
  store: SecretStore;
  tenants: TenantDaMigrare[];
}): Promise<{ perTenant: EsitoVerificaTenant[] }> {
  const perTenant: EsitoVerificaTenant[] = [];
  // I riferimenti in uso, di tutti i clienti: un percorso è orfano solo se nessuna voce di nessun cliente lo usa.
  const inUso = new Set<string>();
  for (const t of op.tenants) {
    if (!schemaVaultPresente(t.dbh)) continue;
    for (const r of t.dbh.prepare("SELECT credential_ref FROM credentials WHERE credential_ref IS NOT NULL AND trim(credential_ref) != ''").all() as Array<{ credential_ref: string }>) {
      inUso.add(r.credential_ref.trim());
    }
  }
  for (const t of op.tenants) {
    const diverse: Array<{ id: number; nome: string; percorso: string; motivo: string }> = [];
    let controllate = 0;
    if (schemaVaultPresente(t.dbh)) {
      const righe = t.dbh
        .prepare("SELECT id, name, credential_ref FROM credentials WHERE credential_ref IS NOT NULL AND trim(credential_ref) != '' ORDER BY id")
        .all() as Array<{ id: number; name: string; credential_ref: string }>;
      for (const r of righe) {
        controllate += 1;
        // Voce svuotata (09/12/2026: con il riferimento le colonne cifrate si vuotano, il kdbx è la sola copia): niente
        // da confrontare, si controlla che DA-Link abbia i campi che il tipo richiede. Prima dava «valori diversi» per
        // tutte, e la verifica non serviva più come controllo.
        const riga = t.dbh.prepare("SELECT * FROM credentials WHERE id = ?").get(r.id) as Record<string, unknown>;
        if (colonneSegreteVuote(riga)) {
          try {
            const v = await op.store.get(r.credential_ref);
            const mancano = campiMancanti(riga, v);
            if (mancano.length > 0) {
              diverse.push({ id: r.id, nome: r.name, percorso: r.credential_ref, motivo: `colonne svuotate e in ${nomeBackend(op.store)} manca: ${mancano.join(", ")}` });
            }
          } catch (e) {
            diverse.push({ id: r.id, nome: r.name, percorso: r.credential_ref, motivo: `colonne svuotate e ${messaggio(e)}` });
          }
          continue;
        }
        const c = campiVoceDb(t.dbh, r.id, { ignoraRiferimento: true });
        if (!c.ok) {
          diverse.push({ id: r.id, nome: r.name, percorso: r.credential_ref, motivo: "la colonna non si legge" });
          continue;
        }
        try {
          const v = await op.store.get(r.credential_ref);
          if (!uguali(v, { ...c.campi })) diverse.push({ id: r.id, nome: r.name, percorso: r.credential_ref, motivo: `valori diversi fra ${nomeBackend(op.store)} e la colonna` });
        } catch (e) {
          diverse.push({ id: r.id, nome: r.name, percorso: r.credential_ref, motivo: messaggio(e) });
        }
      }
    }
    let orfani: string[] = [];
    let orfaniErrore: string | null = null;
    try {
      orfani = (await op.store.list(prefissoCliente(t.codice))).filter((p) => !inUso.has(p));
    } catch (e) {
      orfaniErrore = messaggio(e);
    }
    perTenant.push({ codice: t.codice, controllate, diverse, orfani, orfaniErrore });
  }
  return { perTenant };
}
