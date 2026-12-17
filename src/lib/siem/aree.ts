/**
 * Le aree del SIEM (Riccardo, 05/12/2026: «cerca di generarla abbastanza generica sulla base dei moduli presenti…
 * agenti, cve, security, login, vpn, file server, applicativi, firewall, network»; poi «posta e backup e microsoft365
 * che ha sia exchange che sharepoint»). Tavola: `docs/proposte/2026-12-05-tavola-siem-wazuh.html`.
 *
 * Un'area è un elenco di gruppi di regole Wazuh (`rule.groups`): la pagina è la stessa per ogni cliente e un'area si
 * accende da sola quando i suoi eventi arrivano. Aggiungere un'area o un sistema è una riga qui, non una pagina.
 * I gruppi sono quelli misurati il 05/12 sugli indexer di Domarc (70791) e DTS (71734), più i nomi comuni dei decoder
 * di serie per i sistemi che oggi non mandano niente (meglio un'area vuota che una che non esiste).
 *
 * Due aree non vengono dall'indexer: «Agenti» (tabella `wazuh_agent`) e «Vulnerabilità» (tabella `wazuh_vuln`). «Attività dei
 * computer» viene dall'indexer ma da un altro indice, quello di Sysmon (`sysmon.ts`).
 */

import { FAMIGLIE_STORMSHIELD, filtroFamiglia, filtroNotevoliStormshield, type TonoFamiglia } from "./stormshield";
import { FAMIGLIE_PALOALTO, GRUPPI_PALOALTO, filtroFamigliaPaloAlto, filtroNotevoliPaloAlto } from "./paloalto";

/**
 * I gruppi degli eventi Stormshield. Nella panoramica non entrano fra i «notevoli»: hanno un conto a parte
 * (09/12/2026, Riccardo: «Sì, con il conto a parte»), perché da soli fanno quasi tutti i notevoli di Domarc.
 */
export const GRUPPI_STORMSHIELD: readonly string[] = ["stormshield", "firewallstormshield"];

export type FonteArea = "eventi" | "agenti" | "cve" | "sysmon";

export interface VoceArea {
  id: string;
  nome: string;
  gruppi: readonly string[];
  /** Gruppi che tolgono l'evento dalla voce: «Altre VPN» non riconta IPsec, che porta anche il gruppo «vpn» (06/12). */
  escludi?: readonly string[];
  /** Clausola in più, in AND con i gruppi: le famiglie Stormshield si scelgono dal messaggio (09/12). */
  filtro?: unknown;
  /** Tessera della famiglia nella pagina dell'area (09/12): riga sotto il numero e tono (colore + forma). */
  tessera?: { nota: string; tono: TonoFamiglia; marca: string };
}

export interface AreaSiem {
  id: string;
  nome: string;
  /** Una riga: cosa si trova nell'area. */
  descrizione: string;
  fonte: FonteArea;
  /** Gruppi di regole che fanno entrare un evento nell'area (unione delle voci, più eventuali gruppi «ombrello»). */
  gruppi: readonly string[];
  /** Le righe della tessera e i filtri della pagina dell'area. */
  voci: readonly VoceArea[];
  /** Eventi di rumore nascosti di serie (panoramica e pagina); la pagina li rimostra con una casella. */
  nascosti?: { nome: string; operazioni: readonly string[] };
  /** Livello da cui un evento è un «rilievo importante» nella pagina dell'area (di serie LIVELLO_NOTEVOLE). */
  soglia?: number;
  /** Gruppi che tolgono l'evento dall'area intera: in VPN, gli eventi Windows che Wazuh marca «ipsec» (06/12). */
  escludi?: readonly string[];
  /** Rilievi importanti scelti per significato invece che per livello (Firewall, 09/12); vince su `soglia`. */
  importanti?: { filtro: unknown; testo: string };
}

function area(id: string, nome: string, descrizione: string, voci: VoceArea[], ombrello: string[] = [], nascosti?: AreaSiem["nascosti"], escludi?: readonly string[]): AreaSiem {
  const gruppi = [...new Set([...ombrello, ...voci.flatMap((v) => v.gruppi)])];
  return { id, nome, descrizione, fonte: "eventi", gruppi, voci, ...(nascosti ? { nascosti } : {}), ...(escludi?.length ? { escludi } : {}) };
}

export const AREE_SIEM: readonly AreaSiem[] = [
  { id: "agenti", nome: "Agenti", descrizione: "Gli agenti Wazuh, il loro stato e l'host di IPAM a cui sono legati.", fonte: "agenti", gruppi: [], voci: [] },
  { id: "vulnerabilita", nome: "Vulnerabilità", descrizione: "Le CVE viste dagli agenti, per programma o per CVE.", fonte: "cve", gruppi: [], voci: [] },
  { id: "attivita", nome: "Attività dei computer", descrizione: "Programmi avviati, connessioni, nomi cercati e avvio automatico dei Windows con Sysmon.", fonte: "sysmon", gruppi: [], voci: [] },
  area("sicurezza", "Sicurezza", "Integrità dei file, controllo della configurazione, ransomware, attacchi.", [
    { id: "integrita", nome: "Integrità dei file", gruppi: ["syscheck"] },
    { id: "configurazione", nome: "Configurazione CIS", gruppi: ["sca"] },
    { id: "ransomware", nome: "Ransomware", gruppi: ["ransomware_detection"] },
    { id: "rootcheck", nome: "Rootkit e anomalie", gruppi: ["rootcheck"] },
    { id: "malware", nome: "Malware", gruppi: ["virustotal", "yara", "malware"] },
  ]),
  // Riccardo, 07/12: «le info del NDR LECS o altro devono avere una voce, sono dati importanti». Il gruppo «ids» non si usa:
  // a Domarc lo porta anche ogni allarme Stormshield (541.000 eventi in 7 giorni contro 89 di LECS).
  // Riccardo, 07/12: «per ndr contano i rilievi importanti»: da 7 entrano reputazione, casi medi LECS ed ESET medi.
  { ...area("ndr", "NDR ed EDR", "Le sonde di rete LECS e l'antivirus ESET: rilevamenti, casi, anomalie, reti OT, stato delle sonde.", [
    { id: "rilevamenti", nome: "Rilevamenti LECS", gruppi: ["lecs_rilevamento"] },
    { id: "casi", nome: "Casi LECS", gruppi: ["lecs_caso"] },
    { id: "anomalie", nome: "Anomalie LECS", gruppi: ["lecs_anomalia"] },
    { id: "ot", nome: "Reti OT (LECS)", gruppi: ["lecs_antlia"] },
    { id: "sonde", nome: "Stato delle sonde", gruppi: ["lecs_stato"] },
    { id: "eset", nome: "ESET", gruppi: ["eset"] },
    { id: "altri", nome: "Altri NDR (Suricata, Zeek)", gruppi: ["suricata", "zeek"] },
  ], ["lecs", "ndr"]), soglia: 7 },
  area("accessi", "Accessi", "Chi entra, chi sbaglia, chi entra fuori orario.", [
    { id: "riusciti", nome: "Riusciti", gruppi: ["authentication_success", "m365_accesso_ok"] },
    { id: "falliti", nome: "Falliti", gruppi: ["authentication_failed", "authentication_failures", "win_authentication_failed", "invalid_login", "m365_accesso_fallito"] },
    { id: "fuori-orario", nome: "Fuori orario", gruppi: ["after_hours"] },
    { id: "fine-settimana", nome: "Fine settimana", gruppi: ["weekend_access"] },
    { id: "amministratori", nome: "Amministratori", gruppi: ["admin_access"] },
  ]),
  area("vpn", "VPN", "Collegamenti da fuori: NetBird, IPsec, WireGuard, OpenVPN.", [
    { id: "netbird", nome: "NetBird", gruppi: ["netbird"] },
    { id: "ipsec", nome: "IPsec", gruppi: ["ipsec"] },
    { id: "wireguard", nome: "WireGuard", gruppi: ["wireguard"] },
    { id: "openvpn", nome: "OpenVPN", gruppi: ["openvpn"] },
    { id: "altre", nome: "Altre VPN", gruppi: ["vpn"], escludi: ["ipsec", "wireguard", "openvpn"] },
  ], [],
  // Riccardo, 06/12: «sapere quante volte viene instaurato un tunnel ipsec è insignificante». A Domarc in 7 giorni erano
  // ~1100 eventi di routine dello Stormshield su 1156: restano visibili le cadute («Remote seems to be dead») e i fallimenti.
  { nome: "rinegoziazioni di routine dei tunnel", operazioni: ["VPN tunnel ESTABLISHED", "IPSEC SA deleted", "Closing IPSEC SA", "DELETE for IPSEC SA", "DELETE for IKE SA", "IKE SA rekeyed", "INITIAL-CONTACT received"] },
  // 1098 eventi su 2254 erano di Windows (dispositivo esterno, oggetto di directory, attività pianificata) col gruppo «ipsec».
  ["windows"]),
  area("file-server", "File server", "Letture, scritture e cancellazioni sulle cartelle condivise.", [
    { id: "letture", nome: "Letture", gruppi: ["file_read"] },
    { id: "scritture", nome: "Scritture", gruppi: ["file_write", "data_modification"] },
    { id: "cancellazioni", nome: "Cancellazioni", gruppi: ["file_delete", "data_loss"] },
    { id: "esfiltrazione", nome: "Possibile esfiltrazione", gruppi: ["data_exfiltration"] },
  ], ["fileserver", "fileserverqnap", "synology_winfile", "smb_access", "smb2", "smb3"]),
  area("microsoft365", "Microsoft 365", "Exchange Online, SharePoint e OneDrive, Teams, accessi al cloud.", [
    { id: "exchange", nome: "Exchange", gruppi: ["Exchange", "ExchangeItem", "ExchangeItemAggregated", "ExchangeItemGroup", "ExchangeAdmin"] },
    { id: "sharepoint", nome: "SharePoint e OneDrive", gruppi: ["SharePoint", "SharePointFileOperation", "SharePointSharingOperation", "OneDrive"] },
    { id: "teams", nome: "Teams", gruppi: ["MicrosoftTeams"] },
    { id: "accessi", nome: "Accessi", gruppi: ["AzureActiveDirectoryStsLogon", "AzureActiveDirectory", "m365_accesso_ok", "m365_accesso_fallito"] },
  ], ["office365", "m365"],
  // Riccardo, 05/12: a Domarc 101.402 eventi su 120.221 erano letture di caselle (MailItemsAccessed): di serie si nascondono.
  { nome: "letture delle caselle (MailItemsAccessed)", operazioni: ["MailItemsAccessed"] }),
  area("posta", "Posta", "Gateway e server di posta fuori da Microsoft 365.", [
    { id: "gateway", nome: "Gateway antispam", gruppi: ["barracuda", "esva", "spamd", "mail_gateway"] },
    { id: "server", nome: "Server di posta", gruppi: ["postfix", "sendmail", "exim", "dovecot", "imapd", "ms-exchange", "mail"] },
  ]),
  area("backup", "Backup", "Lavori di backup e accessi ai sistemi di backup.", [
    { id: "lavori", nome: "Lavori", gruppi: ["pbs_lavoro", "veeam", "bacula"] },
    { id: "accessi", nome: "Accessi", gruppi: ["pbs_accesso"] },
  ], ["backup", "pbs"]),
  area("applicativi", "Applicativi", "Web, container, Proxmox, database, installazioni di pacchetti.", [
    { id: "web", nome: "Web", gruppi: ["apache", "nginx", "web", "iis"] },
    { id: "container", nome: "Container", gruppi: ["docker", "docker-error"] },
    { id: "proxmox", nome: "Proxmox", gruppi: ["proxmox", "proxmox-ve"] },
    { id: "database", nome: "Database", gruppi: ["mssql", "mysql", "postgresql", "mongodb"] },
    { id: "pacchetti", nome: "Pacchetti installati", gruppi: ["dpkg", "yum", "msi"] },
  ]),
  // Stormshield per significato (09/12, tavola approvata): una voce per famiglia, al posto della voce unica.
  // Palo Alto per significato (10/12): stesso schema, famiglie dal tipo di log; esce da «Altri firewall».
  { ...area("firewall", "Firewall", "Gli eventi dei firewall per quello che vogliono dire: Stormshield e Palo Alto divisi in famiglie, non per livello.", [
    ...FAMIGLIE_STORMSHIELD.map((f) => ({ id: f.id, nome: f.nome, gruppi: [...GRUPPI_STORMSHIELD], filtro: filtroFamiglia(f.id), tessera: { nota: f.nota, tono: f.tono, marca: "Stormshield" } })),
    ...FAMIGLIE_PALOALTO.map((f) => ({ id: f.id, nome: `Palo Alto · ${f.nome}`, gruppi: [...GRUPPI_PALOALTO], filtro: filtroFamigliaPaloAlto(f.id), tessera: { nota: f.nota, tono: f.tono, marca: "Palo Alto" } })),
    { id: "fortigate", nome: "FortiGate", gruppi: ["fortigate"] },
    { id: "pfsense", nome: "pfSense e OPNsense", gruppi: ["pfsense", "opnsense"] },
    { id: "altri", nome: "Altri firewall", gruppi: ["sonicwall", "checkpoint", "cisco_asa", "firewall"], escludi: [...GRUPPI_PALOALTO] },
  ]), importanti: {
    filtro: { bool: { should: [filtroNotevoliStormshield(), filtroNotevoliPaloAlto()], minimum_should_match: 1 } },
    testo: "Stormshield «Da guardare» e accessi al firewall; Palo Alto minacce, accessi amministratori e configurazione. A qualunque livello",
  } },
  area("rete", "Rete", "Router, switch, Wi-Fi e DHCP.", [
    { id: "mikrotik", nome: "MikroTik", gruppi: ["mikrotik", "mikrotikmikrotik"] },
    { id: "unifi", nome: "UniFi", gruppi: ["unifi", "unifi_wifi", "unifi_wired"] },
    { id: "dhcp", nome: "DHCP", gruppi: ["dhcp"] },
    { id: "problemi", nome: "Problemi di rete", gruppi: ["network_issue", "network_loop"] },
  ], ["router", "switch"]),
];

export const AREE_EVENTI: readonly AreaSiem[] = AREE_SIEM.filter((a) => a.fonte === "eventi");

export function areaPerId(id: string): AreaSiem | undefined {
  return AREE_SIEM.find((a) => a.id === id);
}

/** I gruppi di una voce dell'area, o dell'area intera se la voce non c'è. */
/** Gruppi da togliere quando si guarda una voce (nessuno per l'area intera). */
export function esclusiDi(area: AreaSiem, voce?: string | null): readonly string[] {
  const dellaVoce = (voce && area.voci.find((v) => v.id === voce)?.escludi) || [];
  return [...(area.escludi ?? []), ...dellaVoce];
}

/** La clausola in più della voce (famiglie Stormshield), o null. */
export function filtroDi(area: AreaSiem, voce?: string | null): unknown | null {
  return (voce && area.voci.find((v) => v.id === voce)?.filtro) || null;
}

export function gruppiDi(area: AreaSiem, voce?: string | null): readonly string[] {
  if (!voce) return area.gruppi;
  return area.voci.find((v) => v.id === voce)?.gruppi ?? area.gruppi;
}

/** Livello da cui un evento è «notevole» nella panoramica (stessa soglia della tavola). */
export const LIVELLO_NOTEVOLE = 10;

/**
 * Allarmi di routine che arrivano a livello 10-12 ma non sono notevoli (06/12/2026, Riccardo: «sistema anche la soglia
 * dei notevoli del firewall»). La regola 100441 di DA-Wazuh dà livello 12 a OGNI allarme Stormshield «pri=1»: a Domarc
 * in 7 giorni erano 193.627 notevoli su 562.801 eventi del firewall, quasi tutti questi. Restano fra gli eventi e
 * nell'elenco dell'area; non contano fra i notevoli né fra gli allarmi critici delle anomalie.
 * Stesso trattamento per i login di servizio sugli apparati di rete (sotto).
 */
export const ALLARMI_DI_ROUTINE: readonly string[] = [
  "IP address spoofing", "DNS query mismatch", "SSL version mismatch", "ALPN custom protocol", "ALPN denied protocol", "NTP : version denied",
  // Rete (06/12, Riccardo: «Sì, anche la Rete»): il decoder MikroTik dà livello 12 a ogni login e logout. A Domarc in 7
  // giorni 21.271 notevoli, quasi tutti l'utente `domarc` dei nostri strumenti (IPAM 192.168.4.8, 192.168.30.8,
  // 192.168.5.8). Un logout non dice niente; il login di un altro utente resta notevole.
  "logged out from", "User domarc logged in from",
  // «Active attack» (07/12, Riccardo: «Sì, nell'IPAM»): la regola 100449 di DA-Wazuh scatta a 5 allarmi IPS dello
  // stesso IP in un minuto. A Domarc erano ~16.000 a testa in 7 giorni da due citofoni Fanvil (192.168.2.240 e .241)
  // che chiedono l'ora in NTPv1, bloccata dallo Stormshield. Un attacco vero porta i suoi allarmi pri=1, che restano.
  "Active attack",
];

/** Il filtro dei notevoli: livello almeno `livello`, senza gli allarmi di routine. */
export function filtroNotevoli(livello: number = LIVELLO_NOTEVOLE): unknown {
  return {
    bool: {
      filter: [{ range: { "rule.level": { gte: livello } } }],
      must_not: ALLARMI_DI_ROUTINE.map((d) => ({ wildcard: { "rule.description": { value: `*${d}*` } } })),
    },
  };
}

export const PERIODI_SIEM = [
  { id: "24h", nome: "24 ore", ore: 24, intervallo: "hour" },
  { id: "7g", nome: "7 giorni", ore: 24 * 7, intervallo: "day" },
  { id: "30g", nome: "30 giorni", ore: 24 * 30, intervallo: "day" },
] as const;

export type IdPeriodo = (typeof PERIODI_SIEM)[number]["id"];

export function periodoPerId(id: string | null | undefined): (typeof PERIODI_SIEM)[number] {
  return PERIODI_SIEM.find((p) => p.id === id) ?? PERIODI_SIEM[1];
}
