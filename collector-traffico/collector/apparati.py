"""Flussi esportati dagli apparati (NetFlow v5/v9, IPFIX, sFlow): chi li manda e da dove a dove.

`nfacctd` e `sfacctd` scrivono per ogni riga anche l'apparato che l'ha mandata (`peer_ip_src`) e le
interfacce d'ingresso e d'uscita (`iface_in`, `iface_out`, cioè l'ifIndex SNMP). Qui:
- si tengono solo gli apparati dichiarati in `ESPORTATORI` (elenco chiuso: vuoto = nessuno);
- le coppie si piegano apparato per apparato e fra gli apparati si prende IL MASSIMO, non la somma:
  due router sulla stessa strada vedono lo stesso flusso;
- la dimensione nuova (apparato, interfaccia d'ingresso, interfaccia d'uscita) si conta a parte.

Uso da `installa.sh`:  python3 -m collector.apparati <collector.env> <esportatori.lst> <flussi.nft>
stampa le fonti da accendere (una per riga), niente se non c'è niente da accendere.
"""
from __future__ import annotations

import functools
import ipaddress
import sys

from . import piega

PORTE = {"netflow": 2055, "sflow": 6343}
MAX_ESPORTATORI = 200
# Quanti servizi (protocollo e porta) si tengono distinti per ogni coppia di interfacce in una finestra.
SERVIZI_PER_INTERFACCE = 12


def ammessi(testo: str) -> frozenset[str]:
    """Gli indirizzi di `ESPORTATORI` (virgole o spazi). Solo indirizzi singoli e validi: una rete, un nome
    o qualunque altra cosa si scarta, perché l'elenco finisce nelle regole del filtro."""
    buoni: list[str] = []
    for pezzo in testo.replace(",", " ").split():
        try:
            buoni.append(str(ipaddress.ip_address(pezzo)))
        except ValueError:
            continue
    return frozenset(buoni[:MAX_ESPORTATORI])


def fonti_accese(testo: str) -> list[str]:
    """`FLUSSI=netflow`, `sflow`, `netflow,sflow` o `no`: le fonti conosciute, nell'ordine fisso."""
    chieste = {p.strip() for p in testo.replace(",", " ").split()}
    return [f for f in ("netflow", "sflow") if f in chieste]


def solo_ammessi(righe: list[dict], elenco: frozenset[str]) -> tuple[list[dict], int]:
    """(righe degli apparati dichiarati, quante righe scartate). Il filtro vero sta prima (nftables e il
    file degli ammessi di pmacct): questo è il terzo cancello, e conta chi è passato lo stesso."""
    buone = [r for r in righe if r.get("apparato", "") in elenco]
    return buone, len(righe) - len(buone)


MAX_APPARATI_PER_COPPIA = 8
MAX_NAT = 3000
_NON_TRADOTTO = ("", "0.0.0.0", "::")


def coppie_massimo(righe: list[dict], reti: list[str]) -> list[dict]:
    """Le coppie della finestra: piegate apparato per apparato, poi per ogni coppia vince l'apparato che
    ne ha visti più byte (la riga intera è la sua: byte, pacchetti e flussi restano coerenti fra loro).
    In `apparati` restano TUTTI quelli che l'hanno vista (indirizzi separati da virgola): serve a IPAM per
    dire da dove è passata, non solo quanto."""
    per_apparato: dict[str, list[dict]] = {}
    for r in righe:
        per_apparato.setdefault(r.get("apparato", ""), []).append(r)
    migliori: dict[tuple, dict] = {}
    chi: dict[tuple, set[str]] = {}
    for apparato, gruppo in per_apparato.items():
        for c in piega.piega(gruppo, reti):
            k = (c["client"], c["server"], c["proto"], c["porta"])
            if apparato:
                chi.setdefault(k, set()).add(apparato)
            if k not in migliori or c["byte"] > migliori[k]["byte"]:
                migliori[k] = c
    return [{**c, "apparati": ",".join(sorted(chi.get(k, ()))[:MAX_APPARATI_PER_COPPIA])} for k, c in migliori.items()]


def esterni_massimo(righe: list[dict], reti: list[str], tetto: int) -> list[dict]:
    """Le destinazioni esterne dai flussi (05/12/2026, Riccardo: «fuori dalla rete non vuol dire niente se non posso
    vedere le destinazioni»): calcolate apparato per apparato, poi per ogni destinazione vince l'apparato che ne ha visti
    più byte, come per le coppie. Router e firewall sulla stessa strada non la contano due volte."""
    per_apparato: dict[str, list[dict]] = {}
    for r in righe:
        per_apparato.setdefault(r.get("apparato", ""), []).append(r)
    migliori: dict[tuple, dict] = {}
    for gruppo in per_apparato.values():
        for v in piega.esterni(gruppo, reti, tetto):
            k = (v["interno"], v["ip"], v["verso"], v["proto"], v["porta"])
            if k not in migliori or v["byte"] > migliori[k]["byte"]:
                migliori[k] = v
    return list(migliori.values())


_RETI_PRIVATE = tuple(ipaddress.ip_network(r) for r in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7"))


@functools.lru_cache(maxsize=4096)
def _privato(indirizzo: str) -> bool:
    """Indirizzo di rete privata (RFC 1918, CGNAT, ULA): quello che in una traduzione sta dal lato interno."""
    try:
        ip = ipaddress.ip_address(indirizzo)
    except ValueError:
        return False
    return any(ip.version == r.version and ip in r for r in _RETI_PRIVATE)


def nat(righe: list[dict], tetto: int = MAX_NAT) -> list[dict]:
    """Le traduzioni viste da un apparato che fa NAT (i campi «dopo il NAT» del suo modello IPFIX).
    - `uscita`: una macchina interna che esce con un indirizzo pubblico. Una riga per (interna, pubblico): le porte
      non si tengono, sono effimere.
    - `entrata`: una pubblicazione usata davvero, (indirizzo e porta pubblici) → (server e porta interni).
    Si guarda solo il verso di chi apre (il servizio sta sul destinatario, come in `piega`): le risposte portano la
    stessa traduzione al contrario e conterebbero ogni cosa due volte. Restano le `tetto` righe più grosse."""
    conti: dict[tuple, list[int]] = {}
    for r in righe:
        if "nat_src" not in r:
            continue
        client, server, _cp, proto, porta = piega._estremi(r)
        if client != r["src"]:
            continue  # risposta: il servizio sta sul mittente
        apparato = r.get("apparato", "")
        if r["nat_dst"] not in _NON_TRADOTTO and porta != 0 and (r["nat_dst"] != server or (r["nat_dport"] and r["nat_dport"] != porta)):
            # Di norma la destinazione del flusso è quella pubblica e «dopo il NAT» c'è il server interno. Visto il
            # 01/12 su uno Stormshield il contrario: destinazione = server interno, «dopo il NAT» = indirizzo pubblico.
            # Decide l'indirizzo: se dei due uno solo è privato, quello è l'interno, e la porta segue il suo indirizzo.
            interno, porta_interna, pubblico, porta_pubblica = r["nat_dst"], r["nat_dport"] or porta, server, porta
            if _privato(pubblico) and not _privato(interno):
                interno, porta_interna, pubblico, porta_pubblica = pubblico, porta_pubblica, interno, porta_interna
            chiave = (apparato, "entrata", interno, pubblico, proto, porta_pubblica, porta_interna)
        elif r["nat_src"] not in _NON_TRADOTTO and r["nat_src"] != client:
            chiave = (apparato, "uscita", client, r["nat_src"], 0, 0, 0)
        else:
            continue
        c = conti.setdefault(chiave, [0, 0, 0])
        c[0] += r["byte"]
        c[1] += r["pacchetti"]
        c[2] += 1
    ordinati = sorted(conti.items(), key=lambda v: (-v[1][0], v[0]))[:max(0, tetto)]
    return [{"apparato": k[0], "verso": k[1], "interno": k[2], "pubblico": k[3], "proto": k[4], "porta": k[5],
             "porta_interna": k[6], "byte": v[0], "pacchetti": v[1], "flussi": v[2]} for k, v in sorted(ordinati)]


def porte(righe: list[dict], tetto: int = SERVIZI_PER_INTERFACCE) -> list[dict]:
    """Per apparato, coppia di interfacce e servizio (protocollo e porta del servizio, come in `piega`): byte,
    pacchetti e righe (flussi) della finestra. La porta serve a IPAM per dire CHE traffico passa da un'interfaccia.
    Per ogni coppia di interfacce restano i `tetto` servizi più grossi; il resto si somma in una riga sola con
    protocollo e porta 0 (in IPAM: «Altro»), così il totale della coppia non cambia e le righe non esplodono
    quando qualcuno prova mille porte. `tetto` 0 = nessun dettaglio, una riga per coppia come prima."""
    conti: dict[tuple[str, int, int], dict[tuple[int, int], list[int]]] = {}
    for r in righe:
        _c, _s, _cp, proto, porta = piega._estremi(r)
        servizi = conti.setdefault((r.get("apparato", ""), int(r.get("if_in", 0)), int(r.get("if_out", 0))), {})
        c = servizi.setdefault((proto, porta), [0, 0, 0])
        c[0] += r["byte"]
        c[1] += r["pacchetti"]
        c[2] += 1
    uscite: list[dict] = []
    for k, servizi in sorted(conti.items()):
        ordinati = sorted(servizi.items(), key=lambda v: (-v[1][0], v[0]))
        tenuti = dict(ordinati[:max(0, tetto)])
        resto = ordinati[max(0, tetto):]
        if resto:
            altro = tenuti.setdefault((0, 0), [0, 0, 0])
            for _servizio, v in resto:
                altro[0] += v[0]
                altro[1] += v[1]
                altro[2] += v[2]
        for (proto, porta), v in sorted(tenuti.items()):
            uscite.append({"apparato": k[0], "if_in": k[1], "if_out": k[2], "proto": proto, "porta": porta,
                           "byte": v[0], "pacchetti": v[1], "flussi": v[2]})
    return uscite


def visti(righe: list[dict]) -> list[dict]:
    """Un apparato per riga: versione del protocollo (5, 9, 10 = IPFIX) e tasso di campionamento dichiarati."""
    per: dict[str, dict] = {}
    for r in righe:
        a = per.setdefault(r.get("apparato", ""), {"indirizzo": r.get("apparato", ""), "versione": 0, "campionamento": 0})
        a["versione"] = max(a["versione"], int(r.get("versione", 0)))
        a["campionamento"] = max(a["campionamento"], int(r.get("campionamento", 0)))
    return [per[k] for k in sorted(per)]


def _env(percorso: str) -> dict[str, str]:
    """Il file dell'ambiente letto riga per riga, mai eseguito. Vale l'ultima riga di ogni chiave."""
    valori: dict[str, str] = {}
    with open(percorso, encoding="utf-8") as f:
        for linea in f:
            linea = linea.strip()
            if linea and not linea.startswith("#") and "=" in linea:
                k, _, v = linea.partition("=")
                valori[k.strip()] = v.strip().strip("\"'")
    return valori


def genera_filtro(env: str, elenco: str, regole: str) -> list[str]:
    """Scrive il file degli ammessi di pmacct e le regole nftables. Ritorna le fonti da accendere.
    Chiuso di serie: flussi accesi ma nessun esportatore dichiarato = niente si accende, e il file
    degli ammessi resta vuoto (per pmacct un file vuoto vuol dire «rifiuta tutti»)."""
    valori = _env(env)
    indirizzi = sorted(ammessi(valori.get("ESPORTATORI", "")))
    fonti = fonti_accese(valori.get("FLUSSI", "no")) if indirizzi else []
    with open(elenco, "w", encoding="utf-8") as f:
        f.write("".join(f"{i}\n" for i in indirizzi))
    v4 = [i for i in indirizzi if ":" not in i]
    v6 = [i for i in indirizzi if ":" in i]
    porte_udp = ", ".join(str(p) for p in sorted(PORTE.values()))
    righe = ["# Scritto da installa.sh del collector di traffico: non si modifica a mano (ESPORTATORI in collector.env).",
             "table inet collector_flussi", "delete table inet collector_flussi", "table inet collector_flussi {"]
    if v4:
        righe.append(f"  set ammessi4 {{ type ipv4_addr; elements = {{ {', '.join(v4)} }} }}")
    if v6:
        righe.append(f"  set ammessi6 {{ type ipv6_addr; elements = {{ {', '.join(v6)} }} }}")
    righe.append("  chain ingresso {")
    righe.append("    type filter hook input priority filter - 5; policy accept;")
    if v4:
        righe.append(f"    udp dport {{ {porte_udp} }} ip saddr @ammessi4 accept")
    if v6:
        righe.append(f"    udp dport {{ {porte_udp} }} ip6 saddr @ammessi6 accept")
    righe.append(f"    udp dport {{ {porte_udp} }} counter drop")
    righe += ["  }", "}"]
    with open(regole, "w", encoding="utf-8") as f:
        f.write("\n".join(righe) + "\n")
    return fonti


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print("uso: python3 -m collector.apparati <collector.env> <esportatori.lst> <flussi.nft>", file=sys.stderr)
        sys.exit(2)
    for fonte in genera_filtro(sys.argv[1], sys.argv[2], sys.argv[3]):
        print(fonte)
