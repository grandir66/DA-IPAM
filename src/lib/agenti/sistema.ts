/**
 * Il sistema operativo di un computer in «Agenti»: quale fonte vince e come si scrive. Riccardo, 16/12/2026: «i sistemi
 * operativi spesso sono incoerenti». Sull'hub un Ubuntu risultava Windows Server e un Windows 11 macOS, perché il campo
 * della scansione (`hosts.os_info`) resta vecchio quando l'indirizzo passa a un'altra macchina.
 */
export type Famiglia = "windows" | "linux" | "macos";

export function famigliaDi(testo: string | null): Famiglia | null {
  const t = (testo ?? "").toLowerCase();
  if (/macos|mac os|darwin|os x/.test(t)) return "macos";
  if (/windows/.test(t)) return "windows";
  if (/linux|ubuntu|debian|centos|red hat|rhel|rocky|alma|fedora|suse|proxmox/.test(t)) return "linux";
  return null;
}

/** Samba si presenta come versione 6.1: «Windows 7 / Server 2008 R2» letto dalla rete non dice che è un Windows. */
export const RISPOSTA_DI_SAMBA = /^windows 7 \/ server 2008 r2$/i;

/** Un solo modo di scrivere lo stesso sistema: senza build, architettura, nomi in codice e «Microsoft». */
export function nomeSistema(testo: string | null): string | null {
  const t = (testo ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^hardware:/i.test(t) || RISPOSTA_DI_SAMBA.test(t)) return null;
  if (/^linux\/unix/i.test(t)) return "Linux";
  const n = t
    .replace(/^linux \(([^)]+)\)$/i, "$1")
    .replace(/\([^)]*\)/g, " ")
    .replace(/^microsoft /i, "")
    .replace(/ - \S+$/, "")
    .replace(/\b(10|6)\.\d\.\d{4,5}(\.\d+)?\b/g, " ")
    .replace(/GNU\/Linux/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return n || null;
}

/** Un nome con la versione è stato letto da qualcuno; «Debian», «Linux» o «X / Y» sono deduzioni dalla rete. */
const preciso = (n: string): boolean => /\d/.test(n) && !n.includes(" / ");

export interface SistemaAgente { testo: string | null; recente: boolean }
export interface SistemaHost { info: string | null; attribuito: string | null; certezza: number | null; nomi: readonly (string | null)[] }
export interface Sistema { nome: string | null; famiglia: Famiglia | null; dedotto: boolean; fonte: string | null }

/** Il nome di fabbrica dice il sistema: «DESKTOP-» più sette caratteri è Windows, «MacBook…» e «Mac-mini» sono Mac. */
function dalNome(nomi: readonly (string | null)[]): Sistema | null {
  for (const x of nomi) {
    const n = (x ?? "").split(".")[0];
    if (/^(desktop|laptop)-[a-z0-9]{7,8}$/i.test(n)) return { nome: "Windows", famiglia: "windows", dedotto: true, fonte: "dal nome" };
    if (/^(mac|macbook|imac|mac-mini|macmini)([- ].*)?$/i.test(n)) return { nome: "macOS", famiglia: "macos", dedotto: true, fonte: "dal nome" };
  }
  return null;
}

/**
 * Nell'ordine: un agente sentito di recente; ciò che IPAM ha accertato incrociando le fonti (Active Directory, WinRM,
 * SSH); un agente fermo da tempo; la scansione, se ha letto una versione; il nome di fabbrica; la deduzione di rete.
 */
export function sistemaDi(agenti: readonly SistemaAgente[], host: readonly SistemaHost[]): Sistema {
  const letto = (testo: string | null, fonte: string): Sistema | null => {
    const nome = nomeSistema(testo);
    const famiglia = famigliaDi(testo);
    return nome && famiglia ? { nome, famiglia, dedotto: false, fonte } : null;
  };
  const daAgenti = (recente: boolean): Sistema | null => {
    const v = agenti.filter((a) => a.recente === recente).map((a) => letto(a.testo, recente ? "dall'agente" : "da un agente fermo")).filter((x): x is Sistema => x !== null);
    // ESET scrive «Ubuntu», Wazuh «Ubuntu 24.04»: a parità di famiglia vince chi dice la versione.
    return v.find((x) => x.famiglia === v[0].famiglia && preciso(x.nome!)) ?? v[0] ?? null;
  };
  const accertati = host.filter((h) => (h.certezza ?? 0) >= 90).map((h) => letto(h.attribuito, "accertato da IPAM")).find((x) => x && preciso(x.nome!));
  const scansione = host.flatMap((h) => [h.info, h.attribuito]).map((t) => letto(t, "dalla scansione")).filter((x): x is Sistema => x !== null);
  const fabbrica = dalNome(host.flatMap((h) => h.nomi));
  // Un «DESKTOP-…» che per la scansione è macOS: la scansione parla della macchina che aveva prima quell'indirizzo.
  const scelto = daAgenti(true) ?? accertati ?? daAgenti(false) ?? scansione.find((x) => preciso(x.nome!) && (!fabbrica || x.famiglia === fabbrica.famiglia)) ?? fabbrica;
  if (scelto) return scelto;
  const rete = scansione.find((x) => x.nome !== "Linux") ?? scansione[0];
  if (rete) return { ...rete, dedotto: true, fonte: "dedotto dalla rete" };
  // Un sistema che non è fra i tre (FreeBSD, il firmware di un firewall) si scrive com'è.
  const altro = host.map((h) => nomeSistema(h.info)).find((x) => x);
  return { nome: altro ?? null, famiglia: null, dedotto: false, fonte: altro ? "dalla scansione" : null };
}

/** Ciò che le API mandano accanto a `os_info`, e che l'interfaccia mostra al suo posto. */
export interface SistemaScelto { nome: string | null; dedotto: boolean; fonte: string | null }

/** Il testo da mostrare: «Windows 11 Pro», «≈ Linux» se dedotto. Dove la scelta non è arrivata, ciò che ha scritto la scansione. */
export function testoSistema(h: { os_info: string | null; sistema?: SistemaScelto }): string | null {
  if (!h.sistema) return h.os_info;
  return h.sistema.nome && `${h.sistema.dedotto ? "≈ " : ""}${h.sistema.nome}`;
}

/** La spiegazione che compare fermandosi col mouse: da dove viene e cosa aveva letto la scansione. */
export function notaSistema(h: { os_info: string | null; sistema?: SistemaScelto }): string {
  const s = h.sistema;
  if (!s) return h.os_info ?? "";
  return [s.nome && s.fonte ? `${s.nome}, ${s.fonte}` : s.nome, h.os_info && h.os_info !== s.nome ? `la scansione ha scritto: ${h.os_info}` : null].filter(Boolean).join(" · ");
}
