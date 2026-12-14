/**
 * «Falle del momento» (Riccardo, 13/12/2026, tavola approvata): quali server dei clienti sono esposti alle
 * vulnerabilità sfruttate in queste settimane. Si legge solo ciò che l'inventario sa già: i servizi visti dalle sonde
 * (`servizi_rete`: prodotto, versione, intestazioni HTTP) e il sistema operativo dell'host. Niente prove nuove verso
 * la rete. Le patch installate da fuori non si vedono: lo stato resta «da verificare», salvo i Windows 2012 e 2012 R2,
 * che una patch non ce l'hanno proprio.
 */
import { getCurrentTenantCode, getTenantDb } from "@/lib/db-tenant";

/** Le vulnerabilità seguite: l'oggetto 7 della tavola. Si aggiunge una voce quando ne esce una nuova. */
export const FALLE_SEGUITE = [
  { id: "nemesiis", nome: "NemesIIS", cve: "CVE-2026-142748", colpisce: "IIS con ASP.NET (.NET Framework), Windows 2012-2025", dal: "09/12/2026", esca: "Sito IIS con ASP.NET" },
  { id: "iis2bleed", nome: "IIS2Bleed", cve: "CVE-2026-145705", colpisce: "HTTP.sys con HTTP/2 o HTTP/3: legge web.config", dal: "12/2026", esca: "Sito IIS con ASP.NET" },
  { id: "iis-percorso", nome: "IIS percorso equivalente", cve: "CVE-2026-105519", colpisce: "IIS, accessi aggirati", dal: "10/12/2026", esca: "Sito IIS con ASP.NET" },
  { id: "owa", nome: "Exchange OWA", cve: "CVE-2026-145693", colpisce: "Outlook Web Access di Exchange", dal: "07/12/2026", esca: "Sito IIS con ASP.NET" },
  { id: "php2shell", nome: "PHP2Shell", cve: "CVE-2026-109618/109619", colpisce: "PHP non aggiornato, qualunque applicazione", dal: "10/2026", esca: "Sito PHP" },
  { id: "java4shell", nome: "Java4Shell", cve: "CVE-2026-114938", colpisce: "Java (OpenJDK, Tomcat, Spring Boot) con Base64 da fuori", dal: "11/2026", esca: "Sito Java (Tomcat)" },
  { id: "fortimanager", nome: "FortiManager", cve: "CVE-2026-147577", colpisce: "FortiManager, accesso senza login", dal: "12/2026", esca: "FortiManager" },
  { id: "routeros-ssh", nome: "MikroTik SSH", cve: "CVE-2026-67279/67276/86060", colpisce: "RouterOS con SSH raggiungibile: comandi senza login", dal: "09/2026", esca: "—" },
] as const;
export type IdFalla = (typeof FALLE_SEGUITE)[number]["id"];

/** Rimedio in breve di ogni falla seguita (dagli avvisi ufficiali, vedi `verifica/regole.ts`): sostituisce il testo generico di CISA. */
export const RIMEDIO_FALLA: Record<IdFalla, string> = {
  nemesiis: "Installare l'aggiornamento di dicembre di .NET Framework (KB per versione di Windows), riavviare, cambiare le machineKey di ASP.NET. «Verifica adesso» dice il KB giusto per ogni server.",
  iis2bleed: "Installare l'aggiornamento di Windows dell'8/12 (o quello del 10/12, che lo contiene) e riavviare; cambiare le machineKey.",
  "iis-percorso": "Installare l'aggiornamento fuori ciclo del 10/12 per la propria versione di Windows e riavviare.",
  owa: "Nessuna correzione ancora: applicare la mitigazione di Microsoft o togliere OWA da internet.",
  php2shell: "Aggiornare PHP a 8.2.35, 8.3.36, 8.4.27 o 8.5.12; per 7.4-8.1 solo il pacchetto corretto della distribuzione.",
  java4shell: "Aggiornare Java a 17.0.21.1, 21.0.13.1, 25.0.5.1 o 27.0.1.1; in attesa avviare con -XX:-UseBASE64Intrinsics.",
  "routeros-ssh": "Aggiornare RouterOS a 7.24.2 o successivo (7.23.4 long-term, 6.49.21 per la 6) e limitare SSH agli indirizzi di gestione.",
  fortimanager: "Aggiornare FortiManager a 8.0.3 o 7.6.9; non tornare a versioni precedenti.",
};

/** La falla seguita a cui appartiene una CVE (anche «CVE-2026-109618/109619»). */
export function fallaDiCve(cve: string): (typeof FALLE_SEGUITE)[number] | null {
  const c = cve.toUpperCase();
  return FALLE_SEGUITE.find((f) => {
    const [base, ...altre] = f.cve.split("/");
    if (base === c) return true;
    const anno = base.split("-").slice(0, 2).join("-");
    return altre.some((n) => `${anno}-${n}` === c);
  }) ?? null;
}

export type Stato = "senza_patch" | "da_verificare";

export interface ServizioVisto {
  host_id: number;
  porta: number;
  prodotto: string | null;
  versione: string | null;
  banner: string | null;
  http_json: string | null;
  ultimo_visto: string;
}

export interface HostVisto {
  id: number;
  ip: string;
  nome: string | null;
  os_info: string | null;
  /** Sistema letto dall'interno (agente, WMI, SSH) e quanto è sicuro: vince sull'impronta da fuori se ≥ 80. */
  attr_os_name?: string | null;
  attr_confidence_os?: number | null;
  /** Ultima volta che l'host ha risposto (ping/ARP). */
  last_seen?: string | null;
}

/** Le vulnerabilità che l'antivirus (ESET) e lo scanner hanno trovato su quel server. */
export interface CveServer {
  totale: number;
  critiche: number;
  sfruttate: number;
  massimo: number | null;
}

/**
 * Il sistema da mostrare. Il 14/12/2026 un server Debian (3CX) compariva come «Windows Server 2012 R2»: l'impronta
 * da fuori era rimasta quella vecchia, mentre la lettura dall'interno diceva Debian con certezza 100.
 */
export function sistemaDi(h: HostVisto): string | null {
  if (h.attr_os_name && (h.attr_confidence_os ?? 0) >= 80) return h.attr_os_name;
  return h.os_info;
}

export interface ServerEsposto {
  hostId: number;
  ip: string;
  nome: string | null;
  sistema: string | null;
  espone: string[];
  falle: IdFalla[];
  stato: Stato;
  iis: boolean;
  vecchio: boolean;
  ultimoVisto: string;
  /** Quando l'host ha risposto l'ultima volta: dice se è acceso, non quando si è visto il servizio. */
  vistoHost?: string | null;
  cve?: CveServer | null;
}

/** Windows Server 2012 o 2012 R2, senza più aggiornamenti dall'ottobre 2026. */
export function eWindows2012(os: string | null): boolean {
  return Boolean(os && /windows/i.test(os) && /\b2012\b/.test(os));
}

/** Cosa dice un servizio di sé, in una riga: prodotto, versione e intestazioni HTTP che contano. */
function testoServizio(s: ServizioVisto): string {
  return [s.prodotto, s.versione, s.banner, s.http_json].filter(Boolean).join(" ");
}

/** Le falle che un servizio fa pensare, dalla forma di ciò che risponde. */
export function falleDelServizio(s: ServizioVisto): { espone: string; falle: IdFalla[] } | null {
  const t = testoServizio(s);
  if (/Microsoft-IIS/i.test(t)) {
    const versione = /Microsoft-IIS\/?\s*([\d.]+)/i.exec(t)?.[1] ?? s.versione ?? "";
    const owa = /X-OWA-Version|\/owa\/|Outlook Web App/i.test(t);
    const aspnet = /ASP\.NET|X-AspNet-Version/i.test(t);
    return { espone: `IIS ${versione}`.trim() + (aspnet ? " · ASP.NET" : "") + (owa ? " · OWA" : "") + ` · porta ${s.porta}`, falle: ["nemesiis", "iis2bleed", "iis-percorso", ...(owa ? (["owa"] as const) : [])] };
  }
  const php = /PHP\/([\d.]+)/i.exec(t);
  if (php) return { espone: `PHP ${php[1]} · porta ${s.porta}`, falle: ["php2shell"] };
  if (/Apache-Coyote|Tomcat|Jetty|Spring Boot/i.test(t)) return { espone: `${/Jetty/i.test(t) ? "Jetty" : "Tomcat"} · porta ${s.porta}`, falle: ["java4shell"] };
  if (/FortiManager/i.test(t)) return { espone: `FortiManager · porta ${s.porta}`, falle: ["fortimanager"] };
  return null;
}

/** Mette insieme servizi e host: un server per riga, i più gravi in cima (senza patch, poi IIS, poi gli altri). */
export function serverEsposti(servizi: readonly ServizioVisto[], hosts: readonly HostVisto[], cve?: ReadonlyMap<number, CveServer>): ServerEsposto[] {
  const perHost = new Map<number, ServerEsposto>();
  const host = new Map(hosts.map((h) => [h.id, h]));
  for (const s of servizi) {
    const f = falleDelServizio(s);
    const h = host.get(s.host_id);
    if (!f || !h) continue;
    const r = perHost.get(h.id) ?? { hostId: h.id, ip: h.ip, nome: h.nome, sistema: sistemaDi(h), espone: [], falle: [], stato: "da_verificare" as Stato, iis: false, vecchio: eWindows2012(sistemaDi(h)), ultimoVisto: s.ultimo_visto, vistoHost: h.last_seen ?? null };
    if (!r.espone.includes(f.espone)) r.espone.push(f.espone);
    for (const id of f.falle) if (!r.falle.includes(id)) r.falle.push(id);
    if (f.falle.includes("nemesiis")) r.iis = true;
    if (s.ultimo_visto > r.ultimoVisto) r.ultimoVisto = s.ultimo_visto;
    perHost.set(h.id, r);
  }
  // I Windows 2012 compaiono anche senza un servizio web visto: sono esposti a tutto ciò che esce da qui in avanti.
  for (const h of hosts) {
    if (!eWindows2012(sistemaDi(h)) || perHost.has(h.id)) continue;
    perHost.set(h.id, { hostId: h.id, ip: h.ip, nome: h.nome, sistema: sistemaDi(h), espone: [], falle: [], stato: "senza_patch", iis: false, vecchio: true, ultimoVisto: "", vistoHost: h.last_seen ?? null });
  }
  const righe = [...perHost.values()].map((r) => ({ ...r, stato: (r.vecchio ? "senza_patch" : "da_verificare") as Stato, cve: cve?.get(r.hostId) ?? null }));
  const peso = (r: ServerEsposto) => (r.stato === "senza_patch" ? 0 : r.iis ? 1 : 2);
  const gravi = (r: ServerEsposto) => (r.cve?.sfruttate ?? 0) * 1000 + (r.cve?.critiche ?? 0);
  return righe.sort((a, b) => peso(a) - peso(b) || gravi(b) - gravi(a) || (a.nome ?? a.ip).localeCompare(b.nome ?? b.ip, "it"));
}

type Db = ReturnType<typeof getTenantDb>;

/**
 * Le vulnerabilità trovate sui server della pagina: ESET (abbinato all'host) e lo scanner. «Critiche» = CVSS ≥ 9,
 * «sfruttate» = nell'elenco KEV o con un exploit noto. Riccardo, 14/12/2026: la pagina non le mostrava pur essendoci.
 */
export function leggiCve(db: Db, hostIds: readonly number[]): Map<number, CveServer> {
  const out = new Map<number, CveServer>();
  if (hostIds.length === 0) return out;
  const segnaposti = hostIds.map(() => "?").join(",");
  const somma = (id: number, c: CveServer) => {
    const v = out.get(id) ?? { totale: 0, critiche: 0, sfruttate: 0, massimo: null };
    v.totale += c.totale; v.critiche += c.critiche; v.sfruttate += c.sfruttate;
    if (c.massimo != null && (v.massimo == null || c.massimo > v.massimo)) v.massimo = c.massimo;
    out.set(id, v);
  };
  // ESET, Wazuh e scanner insieme, CVE contate una volta sola anche se più fonti le vedono (14/12/2026).
  const righe = db.prepare(`SELECT id, COUNT(DISTINCT cve) AS totale, COUNT(DISTINCT CASE WHEN cvss >= 9 THEN cve END) AS critiche,
      COUNT(DISTINCT CASE WHEN sfr = 1 THEN cve END) AS sfruttate, MAX(cvss) AS massimo FROM (
      SELECT a.host_id AS id, v.cve AS cve, v.cvss AS cvss, (v.kev = 1 OR v.exploit = 1) AS sfr
        FROM eset_vuln v JOIN eset_abbinamento a ON a.macchina_uuid = v.macchina_uuid WHERE a.host_id IN (${segnaposti})
      UNION ALL
      SELECT g.host_id, w.cve, COALESCE(w.cvss3_score, w.cvss2_score), 0
        FROM wazuh_vuln w JOIN wazuh_agent g ON g.agent_id = w.agent_id
        WHERE g.host_id IN (${segnaposti}) AND COALESCE(w.status, 'VALID') NOT IN ('SOLVED', 'OBSOLETE')
      UNION ALL
      SELECT host_id, cve_id, cvss_score, 0 FROM vuln_findings_attuali WHERE host_id IN (${segnaposti}) AND cve_id IS NOT NULL AND cve_id <> ''
    ) GROUP BY id`).all(...hostIds, ...hostIds, ...hostIds) as (CveServer & { id: number })[];
  for (const r of righe) somma(r.id, r);
  return out;
}

/** Dal database del cliente. Dentro `withTenant`. */
export function leggiServerEsposti(): ServerEsposto[] {
  const codice = getCurrentTenantCode();
  if (!codice) throw new Error("falle: fuori dal contesto del cliente");
  const db = getTenantDb(codice);
  const servizi = db
    .prepare(`SELECT host_id, porta, prodotto, versione, banner, http_json, ultimo_visto FROM servizi_rete
      WHERE prodotto LIKE '%IIS%' OR banner LIKE '%Microsoft-IIS%' OR http_json LIKE '%Microsoft-IIS%'
         OR http_json LIKE '%PHP/%' OR banner LIKE '%PHP/%' OR http_json LIKE '%Coyote%' OR http_json LIKE '%Tomcat%'
         OR http_json LIKE '%Jetty%' OR prodotto LIKE '%FortiManager%' OR http_json LIKE '%FortiManager%'`)
    .all() as ServizioVisto[];
  const hosts = db
    .prepare(`SELECT id, ip, COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, '')) AS nome, os_info, attr_os_name,
        attr_confidence_os, last_seen FROM hosts
      WHERE id IN (SELECT DISTINCT host_id FROM servizi_rete)
         OR (os_info LIKE '%Windows%' AND os_info LIKE '%2012%') OR (attr_os_name LIKE '%Windows%' AND attr_os_name LIKE '%2012%')`)
    .all() as HostVisto[];
  const ids = serverEsposti(servizi, hosts).map((r) => r.hostId);
  return serverEsposti(servizi, hosts, leggiCve(db, ids));
}
