/**
 * Gli eventi Stormshield per significato (09/12/2026, tavola `docs/proposte/2026-12-09-tavola-stormshield-tipi.html`,
 * Riccardo: «bisognerebbe distinguere gli eventi di Storm Shield, a prescindere che arrivino con gravità più o meno
 * elevata»; approvata con «Sì, scrivila»). La famiglia la decide il messaggio del firewall (`data.stormshield.msg`) o,
 * per i log che non sono allarmi, il loro `logtype`; il livello di Wazuh non c'entra.
 *
 * Un allarme con un messaggio mai visto va in «Da guardare» finché non lo si assegna qui: meglio un falso allarme che
 * un attacco nascosto nel rumore. Sono notevoli sempre, a qualunque livello, «Da guardare» e «Accessi al firewall».
 */
export type TonoFamiglia = "rosso" | "ambra" | "blu" | "grigio";

export interface FamigliaStormshield {
  id: string;
  nome: string;
  /** Una riga sotto il numero della tessera. */
  nota: string;
  tono: TonoFamiglia;
  notevole: boolean;
}

const MSG = "data.stormshield.msg";
const LOGTYPE = "data.stormshield.logtype";

/** Inizi dei messaggi di allarme, per famiglia. Dati veri di Domarc, 7 giorni al 09/12: 45 tipi. */
const PREFISSI: Record<string, readonly string[]> = {
  "indirizzi-falsi": ["IP address spoofing", "DNS query mismatch", "DNS id spoofing", "Targeted DNS spoofing"],
  protocolli: [
    "SSL version mismatch", "SSL : ALPN", "SSL : SSLv2", "SSL : SSLv3", "TLSv1.3 downgrade", "TLS: TLSv1.0", "TLS1.3 : 0-RTT",
    "Invalid SSL Record Layer", "Invalid SSL packet", "Unauthorized cipher level", "SSL : invalid", "TLS: TLSv1.1", "Blacklisted SSL/TLS extension",
    "Early ChangeCipherSpec",
  ],
  posta: ["SMTP bad line ending", "Invalid SMTP protocol", "Invalid char in SMTP header", "SMTP Subject header"],
  rumore: [
    "NTP :", "ICMP 'timestamp'", "Invalid ICMP message", "Protocol on IP got no linked entry", "Misplaced TCP option", "Unknown TCP option",
    "Multipath TCP", "TCP data queue overflow", "Interactive connection detected", "Firewall policy detection", "Connection lost",
    "ICMP redirect", "ICMP reply without request", "ICMP ECHO payload modified", "Unknown ICMP type", "Unanalyzed IP protocol", "TCP RST with data",
    "TCP handshake with data", "Broadcast address with TCP", "Port 0 used as service", "Desynchronisation state", "Invalid TCP protocol",
    "TCP : Early FIN", "Wrong UDP checksum", "Additional data at end of reply",
  ],
  // Allarmi che dicono come sta il firewall, non chi attacca (sommati ai log di statistica e di sistema).
  salute: ["IPSec peer", "LDAP unreachable"],
};

/**
 * Gli accessi al firewall. L'accesso SSH riuscito arriva come log di «system», non di «auth» (misurato il 09/12:
 * 3.272 contro 3): si riconosce dal messaggio. Le righe che ripetono la stessa sessione non si contano.
 */
const ACCESSI = ["Authentication", "Connection terminated for"];
const ACCESSI_DOPPI = ["SSH session closed", "SSH authentication success"];
const LOG_SALUTE = ["routerstat", "system", "vpn", "filterstat", "ipsecstat", "server", "authstat"];

export const FAMIGLIE_STORMSHIELD: readonly FamigliaStormshield[] = [
  { id: "da-guardare", nome: "Da guardare", nota: "attacchi riconosciuti dal firewall e tipi nuovi", tono: "rosso", notevole: true },
  { id: "accessi", nome: "Accessi al firewall", nota: "chi entra nel firewall (SSH, interfaccia)", tono: "ambra", notevole: true },
  { id: "indirizzi-falsi", nome: "Indirizzi falsi", nota: "spoofing e risposte DNS che non tornano", tono: "ambra", notevole: false },
  { id: "protocolli", nome: "Protocolli vecchi", nota: "SSL/TLS vecchi, ALPN non ammessi: igiene, non attacco", tono: "blu", notevole: false },
  { id: "posta", nome: "Posta", nota: "SMTP scritto male da server di posta esterni", tono: "blu", notevole: false },
  { id: "rumore", nome: "Rumore degli apparati", nota: "NTP, ICMP, opzioni TCP: citofoni, router, telefoni", tono: "grigio", notevole: false },
  { id: "salute", nome: "Salute del firewall", nota: "statistiche, VPN, sistema", tono: "grigio", notevole: false },
];

const prefissi = (lista: readonly string[]) => lista.map((p) => ({ prefix: { [MSG]: p } }));
const TUTTI_I_PREFISSI = [...Object.values(PREFISSI).flat(), ...ACCESSI];
const clausolaAccessi = () => ({ bool: { should: [{ term: { [LOGTYPE]: "auth" } }, ...prefissi(ACCESSI)], minimum_should_match: 1, must_not: prefissi(ACCESSI_DOPPI) } });

/** La clausola (da mettere in AND con i gruppi Stormshield) che sceglie gli eventi di una famiglia. */
export function filtroFamiglia(id: string): unknown {
  if (id === "da-guardare") return { bool: { filter: [{ term: { [LOGTYPE]: "alarm" } }], must_not: prefissi(TUTTI_I_PREFISSI) } };
  if (id === "accessi") return clausolaAccessi();
  if (id === "salute") return { bool: { should: [{ terms: { [LOGTYPE]: LOG_SALUTE } }, ...prefissi(PREFISSI.salute)], minimum_should_match: 1, must_not: [clausolaAccessi(), ...prefissi(ACCESSI_DOPPI)] } };
  const p = PREFISSI[id];
  if (!p) throw new Error(`famiglia Stormshield sconosciuta: ${id}`);
  return { bool: { filter: [{ term: { [LOGTYPE]: "alarm" } }], should: prefissi(p), minimum_should_match: 1 } };
}

/** Gli eventi Stormshield notevoli: le famiglie marcate `notevole`, a qualunque livello. */
export function filtroNotevoliStormshield(): unknown {
  return { bool: { should: FAMIGLIE_STORMSHIELD.filter((f) => f.notevole).map((f) => filtroFamiglia(f.id)), minimum_should_match: 1 } };
}

/** Cosa vuol dire un tipo, in una riga, per i tipi più frequenti; gli altri mostrano solo il messaggio. */
export const SIGNIFICATO_TIPI: Readonly<Record<string, string>> = {
  "timthumb.php wordpress plugin remote code execution": "tentativo di far eseguire codice a un sito WordPress",
  "Filter alarm": "una regola del firewall ha fermato e segnalato una connessione",
  "Invalid HTTP protocol (null char in request)": "richiesta web costruita per ingannare il server",
  "Tunnelling using CONNECT method": "traffico nascosto dentro una richiesta web",
  "The URL contains some non ASCII characters (8bit in request)": "indirizzo web con caratteri anomali",
  "Land style attack": "pacchetti con mittente uguale al destinatario",
  "Possible buffer overflow in HTTP request/reply (reply body)": "risposta web troppo lunga, può essere un attacco",
  "Possible attack on capacity (icmp)": "raffica di ping per saturare",
  "Authentication success on the firewall via SSH": "accesso SSH riuscito al firewall",
  "IP address spoofing (type=2)": "pacchetti con un mittente che non può arrivare da quella porta",
  "DNS query mismatch": "risposta DNS che non corrisponde alla domanda",
  "NTP : version denied (NTPv1)": "richiesta dell'ora con un protocollo vecchio (tipico dei citofoni)",
  "NTP : invalid value (origin timestamp)": "richiesta dell'ora scritta male",
  "ICMP 'timestamp' request": "richiesta dell'ora via ICMP (scansioni di rete, anche le nostre)",
  "Invalid ICMP message (replay)": "messaggio ICMP ripetuto, di solito generato da un router",
  "Protocol on IP got no linked entry (TCP/UDP)": "messaggio ICMP su una connessione che il firewall non conosce",
  "SSL version mismatch (Unknown)": "connessione cifrata con una versione che il firewall non riconosce",
  "SSL version mismatch (Unknown client SSL version)": "programma che usa una versione di SSL non riconosciuta",
};
