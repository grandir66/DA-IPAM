/**
 * Le credenziali provate sulle esche di OpenCanary (Riccardo, 09/12/2026: «i tentativi di accesso alle relative
 * password devono essere memorizzati nel sistema per vedere chi prova a entrare e con che sistema, utente e
 * password»). Ritratta «mai una password» (ADR 0041, punto 7), solo per le esche e solo se acceso dalla pagina.
 *
 * Fra le password provate può esserci quella vera di una persona che ha sbagliato macchina. Quindi: la password sta
 * CIFRATA con la chiave dell'installazione (`crypto.ts`), in un registro a parte (`audit/credenziali-esche-*.jsonl`,
 * 0600); la legge in chiaro solo un amministratore che preme «Mostra» (la rotta lo scrive nel registro della
 * protezione); i file più vecchi dei giorni scelti si cancellano. Mai dal login vero di DA-IPAM né dall'SSH vero.
 */
import fs from "node:fs";
import { encrypt, safeDecrypt } from "../crypto";
import { resolveDataDir } from "../data-dir";
import { unisci } from "../percorsi";

export interface CredenzialeEsca {
  il: string;
  indirizzo: string | null;
  esca: string;
  porta?: number;
  /** L'indirizzo dell'honeypot toccato, se l'esca sta su una sonda (28/12/2026); assente = questa appliance. */
  dove?: string;
  utente?: string;
  cliente?: string;
  /** Quanto è lunga la password, in byte; `null` se l'esca non l'ha vista. */
  lunga: number | null;
  /** La password cifrata; assente se non c'era o se non si è potuta leggere. */
  segreto?: string;
}

const dir = (): string => unisci(resolveDataDir(), "audit");
const NOME = /^credenziali-esche-(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** Cifra la password in chiaro di una riga. Non lancia: senza chiave la riga resta senza password. */
export function conPasswordCifrata(riga: Omit<CredenzialeEsca, "segreto">, password: string | null): CredenzialeEsca {
  if (!password) return riga;
  try {
    return { ...riga, segreto: encrypt(password) };
  } catch (e) {
    console.error("[password-esche] password non cifrata, resta solo il nome:", e instanceof Error ? e.message : e);
    return riga;
  }
}

export function scriviCredenziali(righe: readonly CredenzialeEsca[]): void {
  if (righe.length === 0) return;
  try {
    fs.mkdirSync(dir(), { recursive: true });
    const perGiorno = new Map<string, string[]>();
    for (const r of righe) perGiorno.set(r.il.slice(0, 10), [...(perGiorno.get(r.il.slice(0, 10)) ?? []), JSON.stringify(r)]);
    for (const [giorno, testo] of perGiorno) {
      const percorso = unisci(dir(), `credenziali-esche-${giorno}.jsonl`);
      fs.appendFileSync(percorso, `${testo.join("\n")}\n`, { mode: 0o600 });
      fs.chmodSync(percorso, 0o600);
    }
  } catch (e) {
    console.error("[password-esche] registro non scritto:", e);
  }
}

/** Le ultime `tetto` credenziali degli ultimi `giorni`, la più recente in cima. La password resta cifrata. */
export function leggiCredenziali(giorni: number, adesso = new Date(), tetto = 300): CredenzialeEsca[] {
  const soglia = new Date(adesso.getTime() - giorni * 86_400_000).toISOString().slice(0, 10);
  let file: string[];
  try {
    file = fs.readdirSync(dir()).filter((f) => { const m = NOME.exec(f); return m !== null && m[1] >= soglia; }).sort().reverse();
  } catch {
    return [];
  }
  const righe: CredenzialeEsca[] = [];
  for (const f of file) {
    if (righe.length >= tetto) break;
    const delGiorno: CredenzialeEsca[] = [];
    for (const r of fs.readFileSync(unisci(dir(), f), "utf8").split("\n")) {
      if (!r) continue;
      try {
        const c = JSON.parse(r) as CredenzialeEsca;
        if (typeof c.il === "string" && typeof c.esca === "string") delGiorno.push(c);
      } catch {
        // una riga rotta non ferma le altre
      }
    }
    righe.push(...delGiorno.reverse());
  }
  return righe.slice(0, tetto);
}

/** La password in chiaro di una riga; `null` se non c'è o non si decifra (chiave cambiata). */
export function passwordInChiaro(c: CredenzialeEsca): string | null {
  return c.segreto ? safeDecrypt(c.segreto) : null;
}

/** Toglie i file più vecchi di `giorni`; con `giorni` = 0 li toglie tutti (conservazione spenta e cancellata). */
export function pulisciCredenziali(giorni: number, adesso = new Date()): number {
  let tolti = 0;
  try {
    const soglia = new Date(adesso.getTime() - giorni * 86_400_000).toISOString().slice(0, 10);
    for (const f of fs.readdirSync(dir())) {
      const m = NOME.exec(f);
      if (m && (giorni === 0 || m[1] < soglia)) {
        fs.rmSync(unisci(dir(), f), { force: true });
        tolti += 1;
      }
    }
  } catch {
    // la cartella può non esserci ancora
  }
  return tolti;
}
