"""Le reti dei server per gli script Zeek di ThreatDefence (`zeek/agentic`, 12/12/2026).

`AgenticBehaviors::server_nets` è una costante (`const ... &redef`): Zeek non la lascia cambiare in `zeek_init` come si fa
con SONDE_NOTE (`getenv`). Questo modulo legge SERVER_NETS (collector.env, reti separate da virgola, es.
`192.168.10.0/24,10.0.5.0/24`) e scrive un file Zeek con la sola `redef`, che `zeek-collector.service` passa a Zeek dopo
`sonda.zeek`. Lo lancia root (ExecStartPre) da /opt/collector-traffico; il file sta in /run/collector-zeek (di root),
mai nella cartella dei registri, che è scrivibile da `collector`.

Ogni voce si controlla con `ipaddress`: quelle che non sono reti si saltano e si dice quali (una rete in meno spegne
solo i controlli sui server per quella rete); la rete /0 non si accetta (renderebbe «server» ogni portatile). Vuoto =
controlli sui server spenti, come dicono gli script stessi.

Uso (root): `python3 -m collector.zeek_reti /run/collector-zeek/agentic-reti.zeek`
"""
from __future__ import annotations

import ipaddress
import os
import sys

MAX_RETI = 1000


def reti(testo: str) -> tuple[list[ipaddress.IPv4Network | ipaddress.IPv6Network], list[str]]:
    """(reti buone senza doppioni, nell'ordine; voci scartate)."""
    buone: list = []
    scartate: list[str] = []
    for voce in testo.split(","):
        voce = voce.strip()
        if not voce:
            continue
        try:
            r = ipaddress.ip_network(voce, strict=False)
        except ValueError:
            scartate.append(voce[:60])
            continue
        if r.prefixlen == 0 or len(buone) >= MAX_RETI:
            scartate.append(voce[:60])
            continue
        if r not in buone:
            buone.append(r)
    return buone, scartate


def letterale(r: ipaddress.IPv4Network | ipaddress.IPv6Network) -> str:
    """La rete scritta come la legge Zeek: `10.0.0.0/8`, `[2001:db8::]/32`."""
    if r.version == 6:
        return f"[{r.network_address}]/{r.prefixlen}"
    return str(r)


def testo_zeek(buone: list) -> str:
    righe = ["# Scritto da collector/zeek_reti.py all'avvio di zeek-collector.service: non modificare a mano.",
             "# Le reti vengono da SERVER_NETS in /etc/collector-traffico/collector.env."]
    if buone:
        righe.append("redef AgenticBehaviors::server_nets += { " + ", ".join(letterale(r) for r in buone) + " };")
    else:
        righe.append("# SERVER_NETS vuoto: i controlli sui server degli script agentic restano spenti.")
    return "\n".join(righe) + "\n"


def scrivi(percorso: str, testo: str) -> None:
    tmp = percorso + ".nuovo"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(testo)
    os.chmod(tmp, 0o644)
    os.replace(tmp, percorso)


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("uso: python3 -m collector.zeek_reti <file.zeek>", file=sys.stderr)
        return 2
    buone, scartate = reti(os.environ.get("SERVER_NETS", ""))
    if scartate:
        print("SERVER_NETS: voci scartate (non sono reti, o /0): " + ", ".join(scartate), file=sys.stderr)
    scrivi(argv[1], testo_zeek(buone))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
