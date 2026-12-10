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
  { id: "pa-sistema", nome: "Sistema", nota: "salute degli apparati, liste esterne, tunnel", tono: "grigio", notevole: false },
  { id: "pa-traffico", nome: "Traffico", nota: "connessioni registrate dalle regole", tono: "grigio", notevole: false },
];

const vpn = () => ({ bool: { should: [{ term: { [GRUPPI]: "globalprotect" } }, { term: { [TIPO]: "GLOBALPROTECT" } }], minimum_should_match: 1 } });
const configurazione = () => ({ bool: { should: [{ term: { [TIPO]: "CONFIG" } }, { term: { [GRUPPI]: "config_changed" } }], minimum_should_match: 1 } });
const minacce = () => ({ term: { [TIPO]: "THREAT" } });
const traffico = () => ({ term: { [TIPO]: "TRAFFIC" } });
const amministratori = () => ({ bool: { filter: [{ terms: { [GRUPPI]: GRUPPI_ACCESSO } }], must_not: [vpn(), configurazione(), minacce(), traffico()] } });

/** La clausola (in AND col gruppo `paloalto`) che sceglie gli eventi di una famiglia. */
export function filtroFamigliaPaloAlto(id: string): unknown {
  if (id === "pa-vpn") return vpn();
  if (id === "pa-configurazione") return configurazione();
  if (id === "pa-minacce") return minacce();
  if (id === "pa-traffico") return traffico();
  if (id === "pa-amministratori") return amministratori();
  // Sistema: tutto il resto, così un evento Palo Alto sta sempre in una famiglia sola.
  if (id === "pa-sistema") return { bool: { must_not: [vpn(), configurazione(), minacce(), traffico(), amministratori()] } };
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
