/**
 * Memoria breve per i conti pesanti delle pagine (05/12/2026, Dashboard dell'hub 533 a 7-8 s: «da sistemare»
 * 3 s, dati della dashboard 2 s). L'IPAM gira su un solo processo e le letture di better-sqlite3 lo tengono
 * fermo: rifare quei conti a ogni apertura faceva aspettare tutti.
 *
 * Regola: dentro `durataMs` si risponde col risultato tenuto. Scaduto, si risponde ancora con quello e lo si
 * ricalcola subito dopo, a pagina già mandata; un secondo ricalcolo non parte se uno è già in corso. Il
 * primo calcolo, senza niente in memoria, si fa subito. Un errore del ricalcolo lascia il valore vecchio e
 * si scrive nel registro (non si nasconde).
 */
type Voce<T> = { valore: T; scade: number; inCorso: boolean };

// Sul `globalThis`: Next impacchetta le rotte in pezzi separati, e il preriscaldamento (rotta interna) deve
// riempire la stessa memoria che legge la pagina.
const CHIAVE_GLOBALE = Symbol.for("da-ipam.memoria-breve");
const globale = globalThis as unknown as Record<symbol, Map<string, Voce<unknown>> | undefined>;
const voci: Map<string, Voce<unknown>> = (globale[CHIAVE_GLOBALE] ??= new Map());

export async function memoriaBreve<T>(chiave: string, durataMs: number, calcola: () => T | Promise<T>): Promise<T> {
  const voce = voci.get(chiave) as Voce<T> | undefined;
  const ora = Date.now();
  if (voce) {
    if (voce.scade <= ora && !voce.inCorso) {
      voce.inCorso = true;
      setTimeout(async () => {
        try {
          voce.valore = await calcola();
          voce.scade = Date.now() + durataMs;
        } catch (e) {
          console.error(`[memoria-breve] ricalcolo di ${chiave} fallito:`, e instanceof Error ? e.message : String(e));
        } finally {
          voce.inCorso = false;
        }
      }, 0);
    }
    return voce.valore;
  }
  const valore = await calcola();
  voci.set(chiave, { valore, scade: Date.now() + durataMs, inCorso: false });
  return valore;
}

/**
 * Calcola e mette in memoria (preriscaldamento: chi apre la pagina trova il valore pronto), ma solo se il valore
 * manca o è scaduto. Dal 07/12/2026: prima rifaceva il conto a ogni giro, e i conti pesanti (da 2 a 3 s l'uno)
 * fermavano il server per 7-10 s ogni 3 minuti, a chiunque stesse aprendo una pagina.
 */
export async function rinfresca<T>(chiave: string, durataMs: number, calcola: () => T | Promise<T>): Promise<void> {
  const fresca = voci.get(chiave);
  if (fresca && (fresca.scade > Date.now() || fresca.inCorso)) return;
  const valore = await calcola();
  const voce = voci.get(chiave) as Voce<T> | undefined;
  if (voce) {
    voce.valore = valore;
    voce.scade = Date.now() + durataMs;
  } else {
    voci.set(chiave, { valore, scade: Date.now() + durataMs, inCorso: false });
  }
}

/** Il valore tenuto, anche scaduto, senza calcolare niente: `undefined` se non c'è ancora. */
export function giaInMemoria<T>(chiave: string): T | undefined {
  return (voci.get(chiave) as Voce<T> | undefined)?.valore;
}

/** Per le prove e dopo una scrittura che cambia i dati: si dimentica la chiave (o tutto). */
export function dimenticaMemoriaBreve(chiave?: string): void {
  if (chiave) voci.delete(chiave);
  else voci.clear();
}

/**
 * Gli elenchi delle pagine (Subnet, Apparati, Traffico; Riccardo, 08/12/2026: «Sì, un minuto»): qui il valore non si
 * serve mai scaduto. Dentro `durataMs` si risponde col tenuto, dopo si ricalcola prima di rispondere. Le chiavi
 * cominciano con `elenco:` e `dimenticaElenchi()` le butta tutte: lo chiama `server.ts` a ogni richiesta che scrive,
 * così chi ha appena modificato qualcosa rivede subito l'elenco vero.
 */
const PREFISSO_ELENCHI = "elenco:";

export function memoriaElenco<T>(nome: string, durataMs: number, calcola: () => T): T {
  const chiave = PREFISSO_ELENCHI + nome;
  const voce = voci.get(chiave) as Voce<T> | undefined;
  if (voce && voce.scade > Date.now()) return voce.valore;
  const valore = calcola();
  voci.set(chiave, { valore, scade: Date.now() + durataMs, inCorso: false });
  return valore;
}

export function dimenticaElenchi(): void {
  for (const chiave of voci.keys()) if (chiave.startsWith(PREFISSO_ELENCHI)) voci.delete(chiave);
}

/** Il valore tenuto, anche scaduto, senza calcolare niente; `undefined` se non c'è (09/12/2026: il menu del SIEM). */
export function inMemoria<T>(chiave: string): T | undefined {
  return voci.get(chiave)?.valore as T | undefined;
}
