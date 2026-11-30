/**
 * I tipi di accesso di una voce dell'archivio (Riccardo, 30/11/2026: «servirebbe anche l'indicazione del canale di
 * collegamento, web, ssh, api, token, secretkey, nota… ssh key»). Ogni tipo dice quali campi ha, quali stanno in vista
 * e quali sono segreti. Modulo puro, senza `node:*`: lo usa anche la pagina.
 *
 * Nel file KDBX il tipo sta nel campo `tipo` e i campi hanno nomi fissi, così KeePassXC li mostra come attributi. La 2FA
 * sta nel campo `otp` come link `otpauth://…`, il formato di KeePassXC, KeeWeb e Keepass2Android.
 */

export type TipoVoce = "web" | "ssh" | "api" | "chiave-ssh" | "nota";

export interface CampoTipo {
  /** Nome nel file: `username`, `url`, `notes` sono i campi standard di KeePass, gli altri attributi. */
  nome: string;
  etichetta: string;
  segreto: boolean;
  /** Testo su più righe (chiavi, note). */
  righe?: boolean;
  segnaposto?: string;
}

export interface DescrizioneTipo {
  tipo: TipoVoce;
  nome: string;
  campi: readonly CampoTipo[];
}

const OTP: CampoTipo = { nome: "otp", etichetta: "2FA", segreto: true, segnaposto: "otpauth://… oppure il segreto in base32" };

export const TIPI: readonly DescrizioneTipo[] = [
  { tipo: "web", nome: "Web", campi: [
    { nome: "url", etichetta: "Indirizzo", segreto: false, segnaposto: "https://…" },
    { nome: "username", etichetta: "Utente", segreto: false },
    { nome: "password", etichetta: "Password", segreto: true },
    OTP,
  ] },
  { tipo: "ssh", nome: "SSH", campi: [
    { nome: "host", etichetta: "Host", segreto: false, segnaposto: "nome o indirizzo" },
    { nome: "porta", etichetta: "Porta", segreto: false, segnaposto: "22" },
    { nome: "username", etichetta: "Utente", segreto: false },
    { nome: "password", etichetta: "Password", segreto: true },
    { nome: "chiave-privata", etichetta: "Chiave privata", segreto: true, righe: true, segnaposto: "-----BEGIN OPENSSH PRIVATE KEY-----" },
    { nome: "passphrase", etichetta: "Passphrase della chiave", segreto: true },
    OTP,
  ] },
  { tipo: "api", nome: "API", campi: [
    { nome: "url", etichetta: "Indirizzo", segreto: false, segnaposto: "https://api.…" },
    { nome: "chiave-id", etichetta: "Chiave (id)", segreto: false, segnaposto: "l'identificativo pubblico, se c'è" },
    { nome: "token", etichetta: "Token", segreto: true },
    { nome: "segreto", etichetta: "Secret key", segreto: true },
  ] },
  { tipo: "chiave-ssh", nome: "Chiave SSH", campi: [
    { nome: "chiave-pubblica", etichetta: "Chiave pubblica", segreto: false, righe: true, segnaposto: "ssh-ed25519 AAAA…" },
    { nome: "chiave-privata", etichetta: "Chiave privata", segreto: true, righe: true, segnaposto: "-----BEGIN OPENSSH PRIVATE KEY-----" },
    { nome: "passphrase", etichetta: "Passphrase", segreto: true },
  ] },
  { tipo: "nota", nome: "Nota sicura", campi: [
    { nome: "testo-segreto", etichetta: "Testo", segreto: true, righe: true },
  ] },
];

export const TIPO_PREDEFINITO: TipoVoce = "web";

/** Il tipo di una voce dal suo campo `tipo`; una voce senza tipo (le vecchie, le importate) è «Web». */
export function tipoDi(valore: string | undefined): TipoVoce {
  return TIPI.some((t) => t.tipo === valore) ? (valore as TipoVoce) : TIPO_PREDEFINITO;
}

export function descrizione(tipo: TipoVoce): DescrizioneTipo {
  return TIPI.find((t) => t.tipo === tipo) ?? TIPI[0];
}

/** Campi in vista che non sono standard di KeePass: stanno nel dettaglio, non si chiedono uno per volta. */
export const IN_VISTA_TIPI: ReadonlySet<string> = new Set(["tipo", "host", "porta", "chiave-id", "chiave-pubblica"]);

/** Dove si apre il servizio: http/https nel browser, ssh nel terminale. `null` se non c'è niente di sicuro da aprire. */
export function linkDellaVoce(v: { tipo: TipoVoce; url: string; host?: string; porta?: string; utente?: string }): string | null {
  if (v.tipo === "ssh") {
    const host = (v.host ?? "").trim();
    if (!/^[A-Za-z0-9.-]{1,253}$|^\[[0-9A-Fa-f:]{2,45}\]$/.test(host)) return null;
    const porta = (v.porta ?? "").trim();
    const p = /^\d{1,5}$/.test(porta) && Number(porta) > 0 && Number(porta) < 65536 && porta !== "22" ? `:${porta}` : "";
    const utente = (v.utente ?? "").trim();
    const u = /^[A-Za-z0-9._-]{1,64}$/.test(utente) ? `${utente}@` : "";
    return `ssh://${u}${host}${p}`;
  }
  const t = v.url.trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}
