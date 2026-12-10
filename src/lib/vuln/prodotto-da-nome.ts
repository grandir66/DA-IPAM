/**
 * Il prodotto a cui si riferisce un rilievo del VA, ricavato dal nome del test di Greenbone (Riccardo, 07/12/2026:
 * «poter aggregare il prodotto, quindi il programma che ha le vulnerabilità»). Edge non dice il programma: dice il
 * nome del test («Oracle Java SE <= 8u461-b50 Security Update (Oct 2025) - Windows»). Qui si taglia il nome dove
 * comincia la descrizione del difetto; quando non si riconosce niente resta il nome intero, mai un prodotto inventato.
 */
const TAGLI: readonly RegExp[] = [
  /:\s/, // «Debian: Security Advisory (DSA-…)»
  /\s[<>]=?\s/, // «… <= 8u461»
  /\s(?:Security (?:Advisory|Updates?|Bypass)|Multiple\b|End of Life|EOL\b|Unquoted Path|Vulnerabilit|Detection\b|Remote Code|RCE\b|Denial of Service|DoS\b|XSS\b|Cross[- ]Site|SQL Injection|Privilege Escalation|Information Disclosure|Buffer Overflow|Authentication Bypass|Default (?:Credentials|Password)|Weak\b|Deprecated\b|Missing\b|Insecure\b|Unsupported\b|Out[- ]of[- ]Bounds|Use[- ]After[- ]Free|Memory Corruption|Directory Traversal|Path Traversal|Code Execution|Command Injection)/i,
  /\s(?:v?\d+(?:\.\d+)+\S*)(?:\s|$)/, // un numero di versione
];

export const PRODOTTO_NON_NOTO = "Prodotto non indicato";

export function prodottoDaNome(nome: string | null | undefined): string {
  let t = (nome ?? "").trim();
  if (!t) return PRODOTTO_NON_NOTO;
  // Le code che non dicono il prodotto: « - Windows», e le parentesi finali («(Oct 2025)», «(WinRM/SMB Login)»).
  t = t.replace(/\s+-\s+(?:Windows|Linux|Mac OS X|macOS)\s*$/i, "");
  let prima = t;
  while (/\s*\([^()]*\)\s*$/.test(prima) && prima.replace(/\s*\([^()]*\)\s*$/, "").trim()) prima = prima.replace(/\s*\([^()]*\)\s*$/, "");
  let fine = prima.length;
  for (const r of TAGLI) {
    const m = r.exec(prima);
    if (m && m.index > 0 && m.index < fine) fine = m.index;
  }
  const p = prima.slice(0, fine).trim().replace(/[\s,;:-]+$/, "");
  return p || t;
}

/**
 * I pacchetti che un avviso di Greenbone («Ubuntu: Security Advisory (USN-…)») dice vulnerabili. Il nome dell'avviso
 * non li porta: stanno nel testo del rilievo, una riga «Vulnerable package:   nome» per pacchetto.
 */
export function pacchettiDaAvviso(testo: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (testo ?? "").matchAll(/^\s*Vulnerable package:\s*(\S+)/gim)) {
    const nome = m[1]!;
    if (!out.includes(nome)) out.push(nome);
  }
  return out;
}

/** Il prodotto di un rilievo: i pacchetti dell'avviso se ci sono, altrimenti quello ricavato dal nome. */
export function prodottoDiRilievo(r: { package_label: string | null; pacchetti?: string[] }): string {
  return r.pacchetti?.[0] ?? prodottoDaNome(r.package_label);
}

/**
 * A quale programma appartiene ogni pacchetto (Riccardo, 07/12/2026: «Sì, uniscili»): ImageMagick usciva come
 * `imagemagick`, `imagemagick-6.q16` e `libmagickcore-…`. Niente regole sui nomi: un avviso elenca i pacchetti dello
 * stesso programma, quindi due avvisi con un pacchetto in comune parlano dello stesso programma. Il nome del gruppo è
 * il pacchetto più corto che non sia una libreria (`lib…`); se sono tutte librerie, la più corta.
 */
export function programmiDeiPacchetti(avvisi: ReadonlyArray<readonly string[]>): Map<string, string> {
  const capo = new Map<string, string>();
  const trova = (x: string): string => {
    let r = x;
    while (capo.get(r) !== r) r = capo.get(r)!;
    capo.set(x, r);
    return r;
  };
  for (const pacchetti of avvisi) {
    for (const p of pacchetti) if (!capo.has(p)) capo.set(p, p);
    for (let i = 1; i < pacchetti.length; i++) capo.set(trova(pacchetti[i]!), trova(pacchetti[0]!));
  }
  const membri = new Map<string, string[]>();
  for (const p of capo.keys()) {
    const r = trova(p);
    membri.set(r, [...(membri.get(r) ?? []), p]);
  }
  const libreria = (n: string) => (n.startsWith("lib") ? 1 : 0);
  const out = new Map<string, string>();
  for (const gruppo of membri.values()) {
    const nome = [...gruppo].sort((a, b) => libreria(a) - libreria(b) || a.length - b.length || a.localeCompare(b))[0]!;
    for (const p of gruppo) out.set(p, nome);
  }
  return out;
}
