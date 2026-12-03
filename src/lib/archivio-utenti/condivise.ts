/**
 * Gestione delle cassette dell'archivio degli utenti (piano §14, scelte di Riccardo del 30/11/2026):
 *
 * - chiunque abbia l'archivio aperto crea una cassetta condivisa e ne diventa responsabile;
 * - il responsabile aggiunge e toglie i membri, con «lettura» o «lettura e scrittura», e può nominare altri responsabili;
 * - chi ha il codice dell'amministratore dell'archivio interviene su tutte, Comune compresa;
 * - la cassetta personale non ha membri: per condividere una voce la si sposta in una cassetta condivisa;
 * - togliere un membro rifà la chiave della cassetta.
 *
 * Mai un segreto in uscita: nomi, livelli, chi è responsabile.
 */
import { COMUNE, ID_AMMINISTRATORE, chiaveDi, creaCassetta, eliminaFileCassetta, leggiBuste, leggiCassette, leggiChiaviPubbliche, mettiBuste, rifaiChiave, scriviCassette, togliBuste, type Cassetta, type Genere, type Livello } from "./cassette";
import { faiCopia } from "./copia";
import { scriviRegistroArchivio } from "./deposito";
import { chiaveAperta } from "./sessioni";
import type { Esito, Persona } from "./motore";

const no = (stato: number, errore: string): { ok: false; stato: number; errore: string } => ({ ok: false, stato, errore });

export interface MembroCassetta {
  utenteId: number;
  utente: string;
  livello: Livello;
  responsabile: boolean;
}

export interface CassettaVisibile {
  id: string;
  nome: string;
  genere: Genere;
  /** Il livello di chi guarda. */
  livello: Livello;
  /** Chi guarda può decidere i membri. */
  responsabile: boolean;
  /** Le persone con la busta (il codice dell'amministratore non compare: c'è sempre). */
  membri: MembroCassetta[];
}

/** Le cassette di cui questa persona è membro, coi loro membri. La personale prima, poi la Comune, poi le altre. */
export function cassetteVisibili(chi: Persona): CassettaVisibile[] {
  const buste = leggiBuste();
  const nomi = new Map(leggiChiaviPubbliche().map((c) => [c.utenteId, c.utente]));
  const ordine: Record<Genere, number> = { personale: 0, comune: 1, condivisa: 2 };
  return leggiCassette()
    .map((c): CassettaVisibile | null => {
      const mia = buste.find((b) => b.cassetta === c.id && b.utenteId === chi.id);
      if (!mia) return null;
      const membri = buste.filter((b) => b.cassetta === c.id && b.utenteId !== ID_AMMINISTRATORE).map((b) => ({ utenteId: b.utenteId, utente: nomi.get(b.utenteId) ?? `utente ${b.utenteId}`, livello: b.livello, responsabile: c.responsabili.includes(b.utenteId) }));
      return { id: c.id, nome: c.nome, genere: c.genere, livello: mia.livello, responsabile: c.genere === "condivisa" && c.responsabili.includes(chi.id), membri: membri.sort((a, b) => a.utente.localeCompare(b.utente)) };
    })
    .filter((c): c is CassettaVisibile => c !== null)
    .sort((a, b) => ordine[a.genere] - ordine[b.genere] || a.nome.localeCompare(b.nome));
}

function privataDi(chi: Persona): string | null {
  const a = chiaveAperta(chi.id);
  return a ? new TextDecoder().decode(a.chiave) : null;
}

/**
 * La chiave di una cassetta per chi vuole cambiarne i membri: il responsabile la prende dalla sua busta, chi ha il
 * codice dell'amministratore dalla busta del codice (`privataAmministratore`, già verificata da chi chiama).
 */
async function chiavePerGestire(chi: Persona, c: Cassetta, privataAmministratore?: string): Promise<Esito<{ chiave: Uint8Array }>> {
  if (c.genere === "personale") return no(400, "La cassetta personale non ha membri: per condividere una voce spostala in una cassetta condivisa");
  if (privataAmministratore) {
    const k = await chiaveDi(ID_AMMINISTRATORE, privataAmministratore, c.id);
    return k ? { ok: true, chiave: k.chiave } : no(409, "Il codice dell'amministratore non ha la busta di questa cassetta");
  }
  if (c.genere !== "condivisa" || !c.responsabili.includes(chi.id)) return no(403, c.genere === "comune" ? "I membri della Comune li decide chi ha il codice dell'amministratore" : "I membri li decide chi è responsabile della cassetta");
  const privata = privataDi(chi);
  if (!privata) return no(423, "L'archivio è chiuso: aprilo con la tua password principale e il codice");
  const k = await chiaveDi(chi.id, privata, c.id);
  return k ? { ok: true, chiave: k.chiave } : no(403, "Non sei fra i membri di questa cassetta");
}

const trova = (id: string): Cassetta | undefined => leggiCassette().find((c) => c.id === id);
const pulisciNome = (nome: string): string => nome.replace(/\s+/g, " ").trim().slice(0, 60);

export async function creaCondivisa(chi: Persona, op: { nome: string; indirizzo?: string | null; ora?: number }): Promise<Esito<{ id: string }>> {
  if (!privataDi(chi)) return no(423, "L'archivio è chiuso: aprilo con la tua password principale e il codice");
  const nome = pulisciNome(op.nome);
  if (!nome) return no(400, "Manca il nome della cassetta");
  if (leggiCassette().some((c) => c.genere === "condivisa" && c.nome.toLowerCase() === nome.toLowerCase())) return no(409, "C'è già una cassetta con questo nome");
  const ora = op.ora ?? Date.now();
  const id = await creaCassetta({ nome, genere: "condivisa", responsabili: [chi.id], membri: [{ utenteId: chi.id, livello: "scrittura" }], adesso: new Date(ora) });
  scriviRegistroArchivio({ azione: "cassetta_creata", utente: chi.nome, utenteId: chi.id, da: op.indirizzo ?? null, su: id, dettaglio: nome }, new Date(ora));
  await faiCopia({ adesso: new Date(ora), chi, indirizzo: op.indirizzo });
  return { ok: true, id };
}

/** Aggiunge un membro o ne cambia il livello (e se è responsabile). */
export async function impostaMembro(chi: Persona, op: { cassetta: string; a: number; livello: Livello; responsabile?: boolean; privataAmministratore?: string; indirizzo?: string | null; ora?: number }): Promise<Esito> {
  const c = trova(op.cassetta);
  if (!c) return no(404, "Cassetta non trovata");
  if (!Number.isInteger(op.a) || op.a <= 0) return no(400, "Persona non valida");
  const persona = leggiChiaviPubbliche().find((x) => x.utenteId === op.a);
  if (!persona) return no(409, "Questa persona non ha ancora aperto l'archivio una volta: non ha una chiave a cui dare la busta");
  const k = await chiavePerGestire(chi, c, op.privataAmministratore);
  if (!k.ok) return k;
  try {
    await mettiBuste(c.id, k.chiave, [{ utenteId: op.a, livello: op.livello }]);
  } finally {
    k.chiave.fill(0);
  }
  if (op.responsabile !== undefined && c.genere === "condivisa") {
    const resp = new Set(c.responsabili);
    if (op.responsabile) resp.add(op.a);
    else resp.delete(op.a);
    scriviCassette(leggiCassette().map((x) => (x.id === c.id ? { ...x, responsabili: [...resp] } : x)));
  }
  const ora = op.ora ?? Date.now();
  scriviRegistroArchivio({ azione: "membro_impostato", utente: chi.nome, utenteId: chi.id, da: op.indirizzo ?? null, su: c.id, dettaglio: `${persona.utente} · ${op.livello}${op.responsabile ? " · responsabile" : ""}${op.privataAmministratore ? " · col codice dell'amministratore" : ""}` }, new Date(ora));
  await faiCopia({ adesso: new Date(ora), chi, indirizzo: op.indirizzo });
  return { ok: true };
}

/** Toglie un membro: la sua busta sparisce e la cassetta cambia chiave, così la busta vecchia non apre più niente. */
export async function togliMembro(chi: Persona, op: { cassetta: string; a: number; privataAmministratore?: string; indirizzo?: string | null; ora?: number }): Promise<Esito> {
  const c = trova(op.cassetta);
  if (!c) return no(404, "Cassetta non trovata");
  const buste = leggiBuste().filter((b) => b.cassetta === c.id && b.utenteId !== ID_AMMINISTRATORE);
  if (!buste.some((b) => b.utenteId === op.a)) return no(404, "Questa persona non è fra i membri");
  if (buste.length === 1 && c.genere === "condivisa") return no(400, "È l'ultimo membro: elimina la cassetta invece");
  const k = await chiavePerGestire(chi, c, op.privataAmministratore);
  if (!k.ok) return k;
  try {
    togliBuste((b) => b.cassetta === c.id && b.utenteId === op.a);
    await rifaiChiave(c.id, k.chiave);
  } finally {
    k.chiave.fill(0);
  }
  if (c.responsabili.includes(op.a)) scriviCassette(leggiCassette().map((x) => (x.id === c.id ? { ...x, responsabili: x.responsabili.filter((r) => r !== op.a) } : x)));
  const ora = op.ora ?? Date.now();
  const nome = leggiChiaviPubbliche().find((x) => x.utenteId === op.a)?.utente ?? `utente ${op.a}`;
  scriviRegistroArchivio({ azione: "membro_tolto", utente: chi.nome, utenteId: chi.id, da: op.indirizzo ?? null, su: c.id, dettaglio: `${nome} · chiave della cassetta rifatta` }, new Date(ora));
  await faiCopia({ adesso: new Date(ora), chi, indirizzo: op.indirizzo });
  return { ok: true };
}

export async function rinominaCassetta(chi: Persona, op: { cassetta: string; nome: string; indirizzo?: string | null; ora?: number }): Promise<Esito> {
  const c = trova(op.cassetta);
  if (!c) return no(404, "Cassetta non trovata");
  if (c.genere !== "condivisa" || !c.responsabili.includes(chi.id)) return no(403, "La rinomina chi è responsabile di una cassetta condivisa");
  const nome = pulisciNome(op.nome);
  if (!nome) return no(400, "Manca il nome della cassetta");
  scriviCassette(leggiCassette().map((x) => (x.id === c.id ? { ...x, nome } : x)));
  scriviRegistroArchivio({ azione: "cassetta_rinominata", utente: chi.nome, utenteId: chi.id, da: op.indirizzo ?? null, su: c.id, dettaglio: `${c.nome} → ${nome}` }, new Date(op.ora ?? Date.now()));
  return { ok: true };
}

/** Elimina una cassetta condivisa: solo vuota (cestino compreso), solo il responsabile. */
export async function eliminaCondivisa(chi: Persona, op: { cassetta: string; voci: number; indirizzo?: string | null; ora?: number }): Promise<Esito> {
  const c = trova(op.cassetta);
  if (!c) return no(404, "Cassetta non trovata");
  if (c.id === COMUNE || c.genere !== "condivisa") return no(400, "Si eliminano solo le cassette condivise");
  if (!c.responsabili.includes(chi.id)) return no(403, "La elimina chi ne è responsabile");
  if (op.voci > 0) return no(409, "La cassetta non è vuota: sposta o cancella prima le voci (cestino compreso)");
  eliminaFileCassetta(c.id);
  const ora = op.ora ?? Date.now();
  scriviRegistroArchivio({ azione: "cassetta_eliminata", utente: chi.nome, utenteId: chi.id, da: op.indirizzo ?? null, su: c.id, dettaglio: c.nome }, new Date(ora));
  await faiCopia({ adesso: new Date(ora), chi, indirizzo: op.indirizzo });
  return { ok: true };
}
