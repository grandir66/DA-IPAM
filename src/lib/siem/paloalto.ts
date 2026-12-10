/**
 * Gli eventi Palo Alto per significato (10/12/2026, Riccardo: «il firewall del cliente è Palo Alto e ci sono alert non
 * comprensibili»). Sul primo cliente con Panorama erano 785 eventi in 7 giorni, tutti «Palo Alto SYSTEM: critical
 * event.» (descrizione della regola di serie) e tutti nella voce «Altri firewall». Stesso schema di Stormshield: la
 * famiglia la decide il tipo di log del firewall (`data.type` del decoder di serie: SYSTEM, CONFIG, GLOBALPROTECT,
 * THREAT, TRAFFIC) e i gruppi delle regole, non il livello di Wazuh.
 *
 * Le VPN GlobalProtect possono arrivare anche da un raccoglitore a parte (JSON, senza `data.type`): le riconosce il
 * gruppo `globalprotect` delle regole.
 */
import type { TonoFamiglia } from "./stormshield";

export const GRUPPI_PALOALTO: readonly string[] = ["paloalto"];

export interface FamigliaPaloAlto {
  id: string;
  nome: string;
  nota: string;
  tono: TonoFamiglia;
  notevole: boolean;
}

const TIPO = "data.type";
const GRUPPI = "rule.groups";
const GRUPPI_ACCESSO = ["authentication_success", "authentication_failed", "authentication_failures", "amministrazione", "amministratori", "admin_access"];

export const FAMIGLIE_PALOALTO: readonly FamigliaPaloAlto[] = [
  { id: "pa-minacce", nome: "Minacce", nota: "attacchi e virus fermati o visti dal firewall", tono: "rosso", notevole: true },
  { id: "pa-amministratori", nome: "Accessi amministratori", nota: "chi entra nei firewall e in Panorama", tono: "ambra", notevole: true },
  { id: "pa-configurazione", nome: "Configurazione", nota: "commit e modifiche alle regole", tono: "ambra", notevole: true },
  { id: "pa-vpn", nome: "VPN GlobalProtect", nota: "utenti collegati da fuori", tono: "blu", notevole: false },
  // 10/12: sul primo cliente tutti i 785 «critical event.» erano tunnel SD-WAN delle sedi che cadono e tornano su in
  // pochi secondi (Palo Alto dà «critical» anche al ritorno). La cosa da guardare è il tunnel che resta giù.
  { id: "pa-tunnel", nome: "Tunnel tra sedi", nota: "SD-WAN e VPN fra sedi: cadute e ritorni", tono: "blu", notevole: false },
  { id: "pa-sistema", nome: "Sistema", nota: "salute degli apparati, liste esterne, tunnel", tono: "grigio", notevole: false },
  { id: "pa-traffico", nome: "Traffico", nota: "connessioni registrate dalle regole", tono: "grigio", notevole: false },
];

const vpn = () => ({ bool: { should: [{ term: { [GRUPPI]: "globalprotect" } }, { term: { [TIPO]: "GLOBALPROTECT" } }], minimum_should_match: 1 } });
const configurazione = () => ({ bool: { should: [{ term: { [TIPO]: "CONFIG" } }, { term: { [GRUPPI]: "config_changed" } }], minimum_should_match: 1 } });
/** Prefisso degli eventid dei tunnel SD-WAN: `sdwan-tunnel-status-down` / `-up`. */
export const PREFISSO_TUNNEL_SDWAN = "sdwan-tunnel-status-";
const tunnel = () => ({ bool: { filter: [{ term: { [TIPO]: "SYSTEM" } }], should: [{ prefix: { "data.event_id": PREFISSO_TUNNEL_SDWAN } }, { term: { "data.content_threat_type": "vpn" } }], minimum_should_match: 1 } });
const minacce = () => ({ term: { [TIPO]: "THREAT" } });
const traffico = () => ({ term: { [TIPO]: "TRAFFIC" } });
const amministratori = () => ({ bool: { filter: [{ terms: { [GRUPPI]: GRUPPI_ACCESSO } }], must_not: [vpn(), tunnel(), configurazione(), minacce(), traffico()] } });

/** La clausola (in AND col gruppo `paloalto`) che sceglie gli eventi di una famiglia. */
export function filtroFamigliaPaloAlto(id: string): unknown {
  if (id === "pa-vpn") return vpn();
  if (id === "pa-tunnel") return tunnel();
  if (id === "pa-configurazione") return configurazione();
  if (id === "pa-minacce") return minacce();
  if (id === "pa-traffico") return traffico();
  if (id === "pa-amministratori") return amministratori();
  // Sistema: tutto il resto, così un evento Palo Alto sta sempre in una famiglia sola.
  if (id === "pa-sistema") return { bool: { must_not: [vpn(), tunnel(), configurazione(), minacce(), traffico(), amministratori()] } };
  throw new Error(`famiglia Palo Alto sconosciuta: ${id}`);
}

/** Gli eventi Palo Alto notevoli: le famiglie marcate `notevole`, a qualunque livello, solo se sono Palo Alto. */
export function filtroNotevoliPaloAlto(): unknown {
  return {
    bool: {
      filter: [{ terms: { [GRUPPI]: [...GRUPPI_PALOALTO] } }],
      should: FAMIGLIE_PALOALTO.filter((f) => f.notevole).map((f) => filtroFamigliaPaloAlto(f.id)),
      minimum_should_match: 1,
    },
  };
}

export interface TunnelSdwan {
  tunnel: string;
  sede: string | null;
  firewall: string | null;
  /** Cadute («down») nel periodo. */
  cadute: number;
  /** Secondi fra un «down» e il «up» successivo dello stesso tunnel: media e massimo; null se nessuna coppia. */
  durataMedia: number | null;
  durataMax: number | null;
  /** Ora del «down» se l'ultimo evento del tunnel è una caduta senza ritorno; altrimenti null. */
  giuDa: string | null;
}

/** «Tunnel X is down|cluster|branch|sede» → i quattro pezzi (le virgolette del decoder si tolgono). */
export function pezziDescrizioneTunnel(d: string | null): { testo: string | null; sede: string | null } {
  if (!d) return { testo: null, sede: null };
  const p = d.replace(/^"(.*)"$/, "$1").split("|").map((x) => x.trim());
  return { testo: p[0] || null, sede: p[3] || null };
}

/** Il testo dell'evento in tabella: «Tunnel SD-WAN giù · sede (tunnel)». */
export function messaggioTunnel(eventId: string, descrizione: string | null, oggetto: string | null): string {
  const stato = eventId.endsWith("down") ? "giù" : eventId.endsWith("up") ? "di nuovo su" : eventId.slice(PREFISSO_TUNNEL_SDWAN.length);
  const { sede } = pezziDescrizioneTunnel(descrizione);
  return `Tunnel SD-WAN ${stato}${sede ? ` · ${sede}` : ""}${oggetto ? ` (${oggetto})` : ""}`;
}

type Riga = { timestamp?: unknown; data?: { event_id?: unknown; description?: unknown; device_name?: unknown } };

/** Coppie giù→su per tunnel, dalle righe (anche disordinate) di un tunnel. */
export function riassuntoTunnel(tunnel: string, righe: readonly Riga[]): TunnelSdwan {
  const ord = righe
    .map((r) => ({ t: Date.parse(String(r.timestamp ?? "")), q: String(r.timestamp ?? ""), id: String(r.data?.event_id ?? ""), d: typeof r.data?.description === "string" ? r.data.description : null, fw: typeof r.data?.device_name === "string" ? r.data.device_name : null }))
    .filter((r) => Number.isFinite(r.t))
    .sort((a, b) => a.t - b.t);
  let cadute = 0;
  let aperta: { t: number; q: string } | null = null;
  const durate: number[] = [];
  for (const r of ord) {
    if (r.id.endsWith("down")) { cadute++; aperta ??= { t: r.t, q: r.q }; }
    else if (r.id.endsWith("up") && aperta) { durate.push(Math.round((r.t - aperta.t) / 1000)); aperta = null; }
  }
  const ultima = [...ord].reverse();
  return {
    tunnel,
    sede: ultima.map((r) => pezziDescrizioneTunnel(r.d).sede).find(Boolean) ?? null,
    firewall: ultima.map((r) => r.fw).find(Boolean) ?? null,
    cadute,
    durataMedia: durate.length ? Math.round(durate.reduce((a, b) => a + b, 0) / durate.length) : null,
    durataMax: durate.length ? Math.max(...durate) : null,
    giuDa: aperta?.q ?? null,
  };
}
