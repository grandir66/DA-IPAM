/** Regole del voto per le porte pubblicate verso una macchina interna (01/12/2026). Modulo puro. */
import type { Voto } from "./tipi";

/** Servizi che non vanno mai pubblicati su internet così come sono. */
const PERICOLOSE: Record<number, string> = {
  21: "FTP manda le credenziali in chiaro",
  23: "telnet manda tutto in chiaro",
  135: "RPC di Windows",
  139: "condivisioni Windows (NetBIOS)",
  445: "condivisioni Windows (SMB)",
  1433: "database SQL Server",
  1521: "database Oracle",
  3306: "database MySQL",
  3389: "desktop remoto di Windows (RDP)",
  5432: "database PostgreSQL",
  5900: "VNC",
  5985: "gestione remota di Windows (WinRM)",
  5986: "gestione remota di Windows (WinRM)",
  6379: "Redis",
  8291: "Winbox (gestione MikroTik)",
  8728: "API MikroTik",
  9200: "Elasticsearch",
  27017: "database MongoDB",
  161: "SNMP",
};

/** Porte di VPN: pubblicarle è il loro mestiere. */
const VPN: Record<number, string> = {
  500: "IPsec", 4500: "IPsec", 1194: "OpenVPN", 51820: "WireGuard", 13231: "WireGuard", 1701: "L2TP",
};

/** Intervallo di porte da «443», «29810-29816», «443/tcp». */
export function intervallo(porta: string): [number, number] | null {
  const m = /^(\d+)(?:-(\d+))?/.exec(porta.trim());
  if (!m) return null;
  const a = Number(m[1]);
  return [a, m[2] ? Number(m[2]) : a];
}

/** Voto e motivo di una porta pubblicata verso una macchina interna. */
/** `nomi`: i nomi degli oggetti porta (Stormshield), che dicono di una VPN su una porta non di fabbrica. */
export function votoInoltro(porte: string[], nomi: string[] = []): { voto: Voto; motivo: string } {
  for (const p of porte) {
    const r = intervallo(p);
    if (!r) continue;
    if (r[1] - r[0] > 100) return { voto: "pericolo", motivo: `intervallo largo di porte (${r[0]}-${r[1]})` };
    for (const [n, perche] of Object.entries(PERICOLOSE)) {
      if (Number(n) >= r[0] && Number(n) <= r[1]) return { voto: "pericolo", motivo: `pubblica ${perche}` };
    }
  }
  const r0 = porte.map(intervallo).filter((x): x is [number, number] => x !== null);
  if (r0.length && r0.every(([a, b]) => a === b && VPN[a])) return { voto: "ok", motivo: `porta di VPN (${VPN[r0[0][0]]})` };
  if (nomi.length && nomi.every((n) => /wireguard|openvpn|ipsec|ike|vpn/i.test(n))) return { voto: "ok", motivo: "porta di VPN (dal nome del servizio)" };
  if (r0.length && r0.every(([a, b]) => a === b && a === 22)) return { voto: "attenzione", motivo: "SSH pubblicato: servono chiavi o password robuste e un blocco dei tentativi" };
  return { voto: "attenzione", motivo: "servizio pubblicato su internet: va tenuto aggiornato" };
}
