/** Forma e regole delle esche delle sonde, senza database: le usa anche il browser (13/12/2026). */
/** Le esche che la sonda sa presentare (stesse di `NOMI_ESCHE` in `collector/esche.py`). */
export const ESCHE_SONDA = ["ftp", "telnet", "smb", "ssh", "mysql", "rdp", "web", "iis", "php", "java", "fortimanager"] as const;
export type EscaSonda = (typeof ESCHE_SONDA)[number];
export const MAX_INDIRIZZI = 32;

/** `nome` e `servizi` dal 28/12/2026: senza `servizi` l'indirizzo presenta tutte le `esche` (sonde prima della 0.9.0). */
export interface IndirizzoEsca { vlan: number | null; indirizzo: string; nome?: string; servizi?: EscaSonda[] }
export interface ScelteSonda { esche: EscaSonda[]; indirizzi: IndirizzoEsca[] }

const IP = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

export function validaScelteSonda(doc: unknown): string[] {
  if (!doc || typeof doc !== "object") return ["servono esche e indirizzi"];
  const d = doc as { esche?: unknown; indirizzi?: unknown };
  const errori: string[] = [];
  if (!Array.isArray(d.esche) || d.esche.some((e) => !(ESCHE_SONDA as readonly unknown[]).includes(e)) || new Set(d.esche).size !== d.esche.length) errori.push("Esche: solo quelle dell'elenco, senza doppioni.");
  if (!Array.isArray(d.indirizzi) || d.indirizzi.length > MAX_INDIRIZZI) return [...errori, `Al più ${MAX_INDIRIZZI} indirizzi.`];
  const visti = new Set<string>();
  d.indirizzi.forEach((r: unknown, i: number) => {
    const x = r as { vlan?: unknown; indirizzo?: unknown; nome?: unknown; servizi?: unknown };
    if (x.nome !== undefined && !(typeof x.nome === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(x.nome))) errori.push(`Riga ${i + 1}: nome con caratteri non ammessi.`);
    if (x.servizi !== undefined && !(Array.isArray(x.servizi) && x.servizi.length > 0 && new Set(x.servizi).size === x.servizi.length && Array.isArray(d.esche) && x.servizi.every((s) => (d.esche as unknown[]).includes(s)))) errori.push(`Riga ${i + 1}: finti servizi non validi.`);
    if (x.vlan !== null && x.vlan !== undefined && !(Number.isInteger(x.vlan) && (x.vlan as number) >= 1 && (x.vlan as number) <= 4094)) errori.push(`Riga ${i + 1}: la VLAN va da 1 a 4094.`);
    const m = typeof x.indirizzo === "string" ? IP.exec(x.indirizzo) : null;
    if (!m || m.slice(1, 5).some((n) => Number(n) > 255) || Number(m[5]) < 8 || Number(m[5]) > 30) errori.push(`Riga ${i + 1}: indirizzo nella forma 192.168.10.250/24.`);
    else if (visti.has(m.slice(1, 5).join("."))) errori.push(`Riga ${i + 1}: indirizzo ripetuto.`);
    else visti.add(m.slice(1, 5).join("."));
  });
  return errori;
}

/** «10 192.168.10.250/24» o «192.168.10.250/24», una per riga, nella forma da mandare. */
export function indirizziDaTesto(testo: string): IndirizzoEsca[] {
  return testo.split("\n").map((r) => r.trim()).filter(Boolean).map((r) => {
    const [a, b] = r.split(/\s+/);
    return b === undefined ? { vlan: null, indirizzo: a } : { vlan: /^\d+$/.test(a) ? Number(a) : NaN, indirizzo: b };
  });
}

