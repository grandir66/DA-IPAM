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

import ipaddress
import sys

from . import piega

PORTE = {"netflow": 2055, "sflow": 6343}
MAX_ESPORTATORI = 200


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


def coppie_massimo(righe: list[dict], reti: list[str]) -> list[dict]:
    """Le coppie della finestra: piegate apparato per apparato, poi per ogni coppia vince l'apparato che
    ne ha visti più byte (la riga intera è la sua: byte, pacchetti e flussi restano coerenti fra loro)."""
    per_apparato: dict[str, list[dict]] = {}
    for r in righe:
        per_apparato.setdefault(r.get("apparato", ""), []).append(r)
    migliori: dict[tuple, dict] = {}
    for gruppo in per_apparato.values():
        for c in piega.piega(gruppo, reti):
            k = (c["client"], c["server"], c["proto"], c["porta"])
            if k not in migliori or c["byte"] > migliori[k]["byte"]:
                migliori[k] = c
    return list(migliori.values())


def porte(righe: list[dict]) -> list[dict]:
    """Per apparato e coppia di interfacce: byte, pacchetti e righe (flussi) della finestra."""
    conti: dict[tuple[str, int, int], list[int]] = {}
    for r in righe:
        c = conti.setdefault((r.get("apparato", ""), int(r.get("if_in", 0)), int(r.get("if_out", 0))), [0, 0, 0])
        c[0] += r["byte"]
        c[1] += r["pacchetti"]
        c[2] += 1
    return [{"apparato": k[0], "if_in": k[1], "if_out": k[2], "byte": v[0], "pacchetti": v[1], "flussi": v[2]}
            for k, v in sorted(conti.items())]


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
