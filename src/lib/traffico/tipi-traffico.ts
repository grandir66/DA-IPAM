/**
 * Tipi di traffico (01/12/2026): che cosa è passato, non solo quanto. Modulo puro, usato da server e pagina.
 * Riccardo: «È utile anche indicare le tipologie di flussi per protocollo […] non solo della quantità di dati da una
 * rete all'altra, ma anche separate per tipologia, usando eventualmente colori».
 *
 * Il tipo si ricava da protocollo e porta del servizio: è una stima (un servizio su una porta insolita finisce in
 * «Altro e non riconosciuto», che resta sempre visibile). Vale per ogni fonte: copia del traffico e flussi degli apparati.
 *
 * Colori: quattro tinte scelte per luminanza (Riccardo è daltonico) per tre trame. Mai il solo colore: a schermo
 * accanto al tassello c'è sempre il nome.
 */

export type ColoreTipo = "navy" | "azzurro" | "arancio" | "grigio" | "nessuno";
export type TramaTipo = "piena" | "righe" | "punti";

export interface TipoTraffico {
  id: string;
  nome: string;
  colore: ColoreTipo;
  trama: TramaTipo;
  /** Porte del servizio (TCP o UDP); un intervallo è `[da, a]`. */
  porte: (number | [number, number])[];
  /** Protocolli IP senza porta che sono di questo tipo (ESP, GRE, ICMP…). */
  protocolli?: number[];
}

export const TIPO_ALTRO = "altro";

/** L'ordine è quello della legenda. Una porta sta in un tipo solo: vale il primo che la nomina. */
export const TIPI_TRAFFICO: readonly TipoTraffico[] = [
  { id: "file", nome: "File e condivisioni", colore: "navy", trama: "righe", porte: [445, 139, 2049, 111, 20, 21, 69, 548] },
  { id: "backup", nome: "Backup e copie", colore: "grigio", trama: "righe", porte: [873, 3260, 8007, [6160, 6165], 9392, 9393, [9102, 9103], 10000] },
  { id: "web", nome: "Web", colore: "azzurro", trama: "piena", porte: [80, 443, 8080, 8443, 8000, 8888, 3128] },
  { id: "accesso", nome: "Accesso e directory", colore: "arancio", trama: "piena", porte: [88, 389, 636, 3268, 3269, 135, 464, 1812, 1813, 49] },
  { id: "remoto", nome: "Controllo remoto", colore: "navy", trama: "piena", porte: [22, 23, 3389, [5900, 5903], 5985, 5986, 5938, 8291] },
  { id: "database", nome: "Database", colore: "arancio", trama: "righe", porte: [1433, 1434, 3306, 5432, 1521, 27017, 6379, 9200, 5984] },
  // Telecamere (03/12/2026): sull'IPAM di Domarc RTSP (554) era la metà di «Altro»; nessuna combinazione di colore e
  // trama libera per un tipo a sé, quindi stanno con voce e video. RTSP, RTSPS, UniFi Protect, Dahua, Xiongmai.
  { id: "voce", nome: "Voce, video e telecamere", colore: "azzurro", trama: "punti", porte: [5060, 5061, 5090, [3478, 3481], 1720, 5004, 5005, 554, 8554, 322, 7441, 7447, 37777, 34567] },
  { id: "posta", nome: "Posta", colore: "navy", trama: "punti", porte: [25, 465, 587, 110, 995, 143, 993] },
  { id: "nomi", nome: "Nomi e rete (DNS, DHCP, NTP)", colore: "azzurro", trama: "righe", porte: [53, 67, 68, 123, 137, 138, 5353, 5355, 1900], protocolli: [1, 2, 58] },
  { id: "impianti", nome: "Impianti", colore: "arancio", trama: "punti", porte: [502, 102, 47808, 4840, 1883, 8883, 44818, 2222, 20000, 1911, 9600] },
  { id: "gestione", nome: "Gestione e monitoraggio", colore: "grigio", trama: "piena", porte: [161, 162, 514, 6514, 10050, 10051, 1514, 1515, 55000, 2055, 6343, 4739, 8006] },
  { id: "vpn", nome: "VPN e tunnel", colore: "grigio", trama: "punti", porte: [500, 4500, 1194, 51820, 1701, 1723], protocolli: [47, 50, 51] },
  { id: TIPO_ALTRO, nome: "Altro e non riconosciuto", colore: "nessuno", trama: "piena", porte: [] },
];

const PER_ID = new Map(TIPI_TRAFFICO.map((t) => [t.id, t]));
const PER_PORTA = new Map<number, string>();
const PER_PROTOCOLLO = new Map<number, string>();
for (const t of TIPI_TRAFFICO) {
  for (const p of t.porte) {
    const [da, a] = typeof p === "number" ? [p, p] : p;
    for (let n = da; n <= a; n++) if (!PER_PORTA.has(n)) PER_PORTA.set(n, t.id);
  }
  for (const p of t.protocolli ?? []) if (!PER_PROTOCOLLO.has(p)) PER_PROTOCOLLO.set(p, t.id);
}

/** Il tipo di una coppia: dalla porta del servizio se c'è (TCP, UDP, SCTP), altrimenti dal protocollo. */
export function tipoDi(proto: number, porta: number): string {
  if (porta > 0 && (proto === 6 || proto === 17 || proto === 132)) return PER_PORTA.get(porta) ?? TIPO_ALTRO;
  return PER_PROTOCOLLO.get(proto) ?? TIPO_ALTRO;
}

export const tipoTraffico = (id: string): TipoTraffico => PER_ID.get(id) ?? PER_ID.get(TIPO_ALTRO)!;
export const eTipo = (id: string): boolean => PER_ID.has(id);

export interface QuotaTipo { tipo: string; byte: number }

/**
 * Una rete di videosorveglianza, dal nome che le è stato dato in IPAM (03/12/2026, Riccardo: «Sì, dalla rete»). Le
 * telecamere mandano il video in RTP su porte casuali: dalla porta non si riconosce, e sull'IPAM di Domarc era un terzo
 * di «Altro». Una coppia «Altro» con un capo in una di queste reti diventa telecamere; il resto (web, gestione) no.
 */
const NOME_RETE_VIDEO = /videosorv|telecamer|tvcc|cctv|\bnvr\b|\bcamera/i;
export const eReteVideo = (nome: string): boolean => NOME_RETE_VIDEO.test(nome);
export const TIPO_TELECAMERE = "voce";

/** Il tipo di una coppia sapendo anche se un capo sta in una rete di videosorveglianza. */
export function tipoCoppia(proto: number, porta: number, inReteVideo: boolean): string {
  const t = tipoDi(proto, porta);
  return t === TIPO_ALTRO && inReteVideo ? TIPO_TELECAMERE : t;
}

/** Somma per tipo, dal più grosso. `voci`: qualunque cosa abbia protocollo, porta e byte (e il tipo, se già calcolato). */
export function sommaPerTipo(voci: Iterable<{ proto: number; porta: number; byte: number; tipo?: string }>): QuotaTipo[] {
  const m = new Map<string, number>();
  for (const v of voci) {
    const t = v.tipo ?? tipoDi(v.proto, v.porta);
    m.set(t, (m.get(t) ?? 0) + v.byte);
  }
  return [...m.entries()].map(([tipo, byte]) => ({ tipo, byte })).filter((q) => q.byte > 0).sort((x, y) => y.byte - x.byte);
}
