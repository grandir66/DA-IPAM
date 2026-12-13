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
] as const;
export type IdFalla = (typeof FALLE_SEGUITE)[number]["id"];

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
export function serverEsposti(servizi: readonly ServizioVisto[], hosts: readonly HostVisto[]): ServerEsposto[] {
  const perHost = new Map<number, ServerEsposto>();
  const host = new Map(hosts.map((h) => [h.id, h]));
  for (const s of servizi) {
    const f = falleDelServizio(s);
    const h = host.get(s.host_id);
    if (!f || !h) continue;
    const r = perHost.get(h.id) ?? { hostId: h.id, ip: h.ip, nome: h.nome, sistema: h.os_info, espone: [], falle: [], stato: "da_verificare" as Stato, iis: false, vecchio: eWindows2012(h.os_info), ultimoVisto: s.ultimo_visto };
    if (!r.espone.includes(f.espone)) r.espone.push(f.espone);
    for (const id of f.falle) if (!r.falle.includes(id)) r.falle.push(id);
    if (f.falle.includes("nemesiis")) r.iis = true;
    if (s.ultimo_visto > r.ultimoVisto) r.ultimoVisto = s.ultimo_visto;
    perHost.set(h.id, r);
  }
  // I Windows 2012 compaiono anche senza un servizio web visto: sono esposti a tutto ciò che esce da qui in avanti.
  for (const h of hosts) {
    if (!eWindows2012(h.os_info) || perHost.has(h.id)) continue;
    perHost.set(h.id, { hostId: h.id, ip: h.ip, nome: h.nome, sistema: h.os_info, espone: [], falle: [], stato: "senza_patch", iis: false, vecchio: true, ultimoVisto: "" });
  }
  const righe = [...perHost.values()].map((r) => ({ ...r, stato: (r.vecchio ? "senza_patch" : "da_verificare") as Stato }));
  const peso = (r: ServerEsposto) => (r.stato === "senza_patch" ? 0 : r.iis ? 1 : 2);
  return righe.sort((a, b) => peso(a) - peso(b) || (a.nome ?? a.ip).localeCompare(b.nome ?? b.ip, "it"));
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
    .prepare(`SELECT id, ip, COALESCE(NULLIF(custom_name, ''), NULLIF(hostname, '')) AS nome, os_info FROM hosts
      WHERE id IN (SELECT DISTINCT host_id FROM servizi_rete) OR (os_info LIKE '%Windows%' AND os_info LIKE '%2012%')`)
    .all() as HostVisto[];
  return serverEsposti(servizi, hosts);
}
