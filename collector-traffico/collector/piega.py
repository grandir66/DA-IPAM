"""Da righe di conteggio (una per flusso e direzione) a coppie client-server.

Funzioni pure: niente file, niente rete. Le usa `__main__` e le provano i test.
"""
from __future__ import annotations

import ipaddress
import json

RETI_INTERNE_DI_SERIE = [
    "10.0.0.0/8",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "169.254.0.0/16",
    # IPv6 locale: senza queste ogni vicino IPv6 della LAN risulterebbe «esterno».
    "fc00::/7",
    "fe80::/10",
]

PORTA_ALTA = 32768
ESTERNO = "esterno"
# Multicast e broadcast non sono un host: non vanno contati come uscita verso internet.
DIFFUSIONE = "diffusione"

_PROTO = {"icmp": 1, "igmp": 2, "tcp": 6, "udp": 17, "gre": 47, "esp": 50, "ipv6-icmp": 58, "icmpv6": 58}
_CON_PORTA = {6, 17, 132}


def numero_proto(valore: object) -> int:
    """pmacct scrive il protocollo per nome («tcp») o per numero: qui sempre numero."""
    if isinstance(valore, int):
        return valore
    testo = str(valore).strip().lower()
    if testo.isdigit():
        return int(testo)
    return _PROTO.get(testo, 0)


def da_pmacct(testo) -> list[dict]:
    """Il file del plugin `print` di pmacct (un oggetto JSON per riga) nelle righe di `piega`.
    Una riga che non si legge si salta: un file troncato non deve fermare il giro.
    `testo`: una stringa, oppure il file aperto. Col file si legge una riga alla volta (10/12: sulla sonda che riceve
    i flussi di tre apparati ogni file pesava 25-42 MB; tenerlo intero in memoria, e poi diviso in righe, costava tre
    volte il file, e il tetto messo per non morire di memoria li scartava tutti)."""
    righe: list[dict] = []
    # Gli stessi indirizzi tornano in migliaia di righe: una copia sola di ogni stringa.
    visti: dict[str, str] = {}
    uno = visti.setdefault
    for linea in (testo.splitlines() if isinstance(testo, str) else testo):
        linea = linea.strip()
        if not linea.startswith("{"):
            continue
        try:
            o = json.loads(linea)
        except ValueError:
            continue
        if not isinstance(o, dict) or "ip_src" not in o or "ip_dst" not in o:
            continue
        try:
            src, dst = str(o["ip_src"]), str(o["ip_dst"])
            r = {
                "src": uno(src, src),
                "dst": uno(dst, dst),
                "proto": numero_proto(o.get("ip_proto", 0)),
                "sport": int(o.get("port_src", 0) or 0),
                "dport": int(o.get("port_dst", 0) or 0),
                "byte": int(o.get("bytes", 0) or 0),
                "pacchetti": int(o.get("packets", 0) or 0),
            }
            # Solo nei flussi esportati dagli apparati (nfacctd, sfacctd): chi l'ha mandato e da dove a dove.
            if "peer_ip_src" in o:
                app = str(o["peer_ip_src"])
                r["apparato"] = uno(app, app)
                r["if_in"] = int(o.get("iface_in", 0) or 0)
                r["if_out"] = int(o.get("iface_out", 0) or 0)
                r["versione"] = int(o.get("export_proto_version", 0) or 0)
                r["campionamento"] = int(o.get("sampling_rate", 0) or 0)
                # Indirizzi e porte dopo il NAT, se l'apparato li manda (firewall): vuoti o assenti = non tradotto.
                if "post_nat_ip_src" in o or "post_nat_ip_dst" in o:
                    ns, nd = str(o.get("post_nat_ip_src") or ""), str(o.get("post_nat_ip_dst") or "")
                    r["nat_src"] = uno(ns, ns)
                    r["nat_dst"] = uno(nd, nd)
                    r["nat_sport"] = int(o.get("post_nat_port_src", 0) or 0)
                    r["nat_dport"] = int(o.get("post_nat_port_dst", 0) or 0)
            righe.append(r)
        except (TypeError, ValueError):
            continue
    return righe


def _reti(reti_interne: list[str]) -> list[ipaddress._BaseNetwork]:
    fatte = []
    for r in reti_interne:
        try:
            fatte.append(ipaddress.ip_network(r.strip(), strict=False))
        except ValueError:
            continue
    return fatte


def lato(ip: str, reti: list, memo: dict[str, str]) -> str:
    """L'indirizzo com'è se è interno, altrimenti «esterno» o «diffusione»."""
    gia = memo.get(ip)
    if gia is not None:
        return gia
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        memo[ip] = ESTERNO
        return ESTERNO
    if a.is_multicast or ip == "255.255.255.255":
        esito = DIFFUSIONE
    elif any(a.version == r.version and a in r for r in reti):
        esito = ip
    else:
        esito = ESTERNO
    memo[ip] = esito
    return esito


_lato = lato  # il nome di prima: lo usano ascolto e le prove


def sonde_note(testo: str) -> frozenset[str]:
    """`SONDE_NOTE` (indirizzi separati da virgola) → le macchine che scandiscono per mestiere; ciò che non è un indirizzo si salta."""
    buone = set()
    for pezzo in testo.split(","):
        try:
            buone.add(str(ipaddress.ip_address(pezzo.strip())))
        except ValueError:
            continue
    return frozenset(buone)


def rumore_di_sonda(client: str, server: str, proto: int, porta: int, sonde: frozenset[str]) -> bool:
    """La stessa regola di IPAM (`sonde.ts`): ciò che la sonda apre, e le risposte alle sue prove (porta 0 o ICMP).
    Resta chi apre un servizio della sonda."""
    return client in sonde or (server in sonde and (porta == 0 or proto == 1))


def _estremi(r: dict) -> tuple[str, str, int, int, int]:
    """Di una riga pmacct: (client, server, porta del client, protocollo, porta del servizio)."""
    proto = int(r["proto"])
    src, dst = str(r["src"]), str(r["dst"])
    sport, dport = int(r.get("sport", 0) or 0), int(r.get("dport", 0) or 0)
    if proto not in _CON_PORTA:
        sport = dport = 0
    porta = min(sport, dport) if proto in _CON_PORTA else 0
    if porta >= PORTA_ALTA:
        porta = 0
    if porta != 0 and sport == porta and dport != porta:
        return dst, src, dport, proto, porta
    # porta 0, oppure il servizio è sul destinatario (anche con le due porte uguali)
    return src, dst, sport, proto, porta


ESTERNI_PER_HOST = 50
ALTRI = "altri"


def esterni(righe: list[dict], reti_interne: list[str], tetto: int = ESTERNI_PER_HOST, estremi=None) -> list[dict]:
    """Con chi fuori parla ogni host interno, in una finestra (23/11/2026).
    Per ogni host si tengono i `tetto` indirizzi esterni più pesanti; gli altri finiscono in una riga
    sola con ip = "altri", che porta i loro byte e in `flussi` QUANTI indirizzi sono stati lasciati fuori:
    chi legge sa che il tetto è scattato. `verso`: "fuori" se è l'host interno ad aprire, "dentro" se è l'esterno.
    `estremi`: come leggere (client, server, porta del client, proto, porta) da una riga; di serie dalle porte
    (pmacct non sa chi ha aperto), la sonda avanzata passa il verso vero preso da Zeek.
    Ritorna: interno, ip, verso, proto, porta, byte, pacchetti, flussi."""
    reti = _reti(reti_interne)
    memo: dict[str, str] = {}
    voci: dict[tuple, dict] = {}
    estremi = estremi or _estremi
    for r in righe:
        client_ip, server_ip, cport, proto, porta = estremi(r)
        client, server = _lato(client_ip, reti, memo), _lato(server_ip, reti, memo)
        if client == ESTERNO and server not in (ESTERNO, DIFFUSIONE):
            chiave = (server, client_ip, "dentro", proto, porta)
        elif server == ESTERNO and client not in (ESTERNO, DIFFUSIONE):
            chiave = (client, server_ip, "fuori", proto, porta)
        else:
            continue
        v = voci.get(chiave)
        if v is None:
            v = voci[chiave] = {"byte": 0, "pacchetti": 0, "_flussi": set(), "_contati": 0}
        v["byte"] += int(r.get("byte", 0) or 0)
        v["pacchetti"] += int(r.get("pacchetti", 0) or 0)
        if "flussi" in r:
            # riga già raccolta per connessione (sonda avanzata): porta il numero di connessioni, non serve l'insieme
            v["_contati"] += int(r["flussi"] or 0)
        else:
            v["_flussi"].add((client_ip, cport, server_ip))
    per_host: dict[str, dict[str, int]] = {}
    for (interno, ip, _verso, _proto, _porta), v in voci.items():
        pesi = per_host.setdefault(interno, {})
        pesi[ip] = pesi.get(ip, 0) + v["byte"]
    uscite: list[dict] = []
    resto: dict[str, dict] = {}
    tenuti = {
        interno: set(sorted(pesi, key=lambda ip: (-pesi[ip], ip))[:max(0, tetto)])
        for interno, pesi in per_host.items()
    }
    for (interno, ip, verso, proto, porta), v in voci.items():
        if ip in tenuti[interno]:
            uscite.append({"interno": interno, "ip": ip, "verso": verso, "proto": proto, "porta": porta,
                           "byte": v["byte"], "pacchetti": v["pacchetti"], "flussi": len(v["_flussi"]) + v["_contati"]})
        else:
            a = resto.setdefault(interno, {"byte": 0, "pacchetti": 0, "_ip": set()})
            a["byte"] += v["byte"]
            a["pacchetti"] += v["pacchetti"]
            a["_ip"].add(ip)
    for interno, a in resto.items():
        uscite.append({"interno": interno, "ip": ALTRI, "verso": "fuori", "proto": 0, "porta": 0,
                       "byte": a["byte"], "pacchetti": a["pacchetti"], "flussi": len(a["_ip"])})
    return uscite


def piega(righe: list[dict], reti_interne: list[str]) -> list[dict]:
    """Da righe pmacct (src, dst, proto, sport, dport, byte, pacchetti) a coppie.
    porta = min(sport, dport) se < 32768, altrimenti 0 («porte alte»).
    server = il lato che ha quella porta; client = l'altro. Con porta 0: server = dst.
    Le due direzioni dello stesso scambio finiscono nella stessa coppia (byte sommati).
    Un lato fuori da reti_interne diventa "esterno" e la riga porta esterni = numero di
    indirizzi esterni diversi. ICMP e protocolli senza porta: porta 0.
    Ritorna: client, server, proto, porta, byte, pacchetti, flussi, esterni."""
    reti = _reti(reti_interne)
    memo: dict[str, str] = {}
    coppie: dict[tuple, dict] = {}
    for r in righe:
        client_ip, server_ip, cport, proto, porta = _estremi(r)
        client, server = _lato(client_ip, reti, memo), _lato(server_ip, reti, memo)
        chiave = (client, server, proto, porta)
        c = coppie.get(chiave)
        if c is None:
            c = coppie[chiave] = {"byte": 0, "pacchetti": 0, "_flussi": set(), "_esterni": set()}
        c["byte"] += int(r.get("byte", 0) or 0)
        c["pacchetti"] += int(r.get("pacchetti", 0) or 0)
        # un flusso = una connessione: le sue due direzioni hanno gli stessi estremi
        c["_flussi"].add((client_ip, cport, server_ip))
        if client == ESTERNO:
            c["_esterni"].add(client_ip)
        if server == ESTERNO:
            c["_esterni"].add(server_ip)
    return [
        {
            "client": k[0], "server": k[1], "proto": k[2], "porta": k[3],
            "byte": c["byte"], "pacchetti": c["pacchetti"],
            "flussi": len(c["_flussi"]), "esterni": len(c["_esterni"]),
        }
        for k, c in coppie.items()
    ]


def dimezza(coppie: list[dict]) -> list[dict]:
    """Mirror che copia entrata e uscita (`MIRROR_DOPPIO=1`): ogni pacchetto è visto due volte."""
    return [{**c, "byte": c["byte"] // 2, "pacchetti": (c["pacchetti"] + 1) // 2} for c in coppie]
