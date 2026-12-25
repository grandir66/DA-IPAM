"""Dagli avvisi di Suricata (EVE, JSON a righe) all'archivio: la tabella `avviso`.

Suricata ruota da solo (`rotate-interval: 5m`, nome con l'ora: `eve-AAAAMMGG-HHMMSS.json`): il collector, che è un altro
utente, non può mandargli segnali. A ogni giro si leggono, riga per riga, tutti i file `eve-*.json` TRANNE il più
recente (quello che Suricata sta scrivendo), si piegano, si scrivono e si cancellano. Col freno sul disco tirato
Suricata è ferma e nessuno scrive più: si prende anche l'ultimo, altrimenti resta lì e il disco non si libera.

Elenco chiuso (`CAMPI_AMMESSI`): dell'evento `alert` si copia solo quello che serve a contare. Niente testo della firma
(lo dà `/v1/firme`), niente categoria, niente payload, niente `http`/`tls`/`dns`/`flow`/`metadata` anche se presenti.
Le anomalie non si elencano: si contano per nome e il conteggio va in `stato`. Da `stats`: pacchetti visti e persi.
"""
from __future__ import annotations

import calendar
import glob
import ipaddress
import json
import os
import re
import time

from . import archivio
from .piega import numero_proto

# Campi dell'evento (primo livello) e dell'oggetto `alert` che si copiano; tutto il resto si butta.
CAMPI_EVENTO = frozenset(("timestamp", "src_ip", "dest_ip", "src_port", "dest_port", "proto", "app_proto", "direction"))
CAMPI_ALERT = frozenset(("signature_id", "gid", "rev", "severity"))
CAMPI_AMMESSI = CAMPI_EVENTO | CAMPI_ALERT
AVVISI_PER_FINESTRA = 5000   # oltre, si tengono i più gravi e poi i più frequenti, e `finestra_tagliata` lo dice
ANOMALIE_NOMI = 20           # nomi di anomalia tenuti in `stato`
QUIETE_S = 60                # col freno tirato, l'ultimo file si prende solo se non cambia da tanto
SCARTATI_BYTE = 2048         # della riga rotta si tiene l'inizio, mai il file intero (09/12: 6 GB in scartati/)
SCARTATI_FILE = 50
NOME_EVE = re.compile(r"^eve-(?P<ora>\d{8}-\d{6})\.json$")


def _intero(v: object, ripiego: int = 0) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return ripiego


def _ip(v: object) -> str | None:
    try:
        return str(ipaddress.ip_address(str(v)))
    except ValueError:
        return None


def _proto(v: object) -> int:
    """TCP 6, UDP 17, ICMP 1, il resto 0 (come le altre tabelle: l'ICMPv6 e gli altri non si distinguono qui)."""
    n = numero_proto(v)
    return n if n in (1, 6, 17) else 0


def avviso_da_evento(e: dict) -> dict | None:
    """L'evento `alert` ridotto ai soli campi ammessi e portato nella forma della tabella. None se non è valido."""
    a = e.get("alert")
    if not isinstance(a, dict):
        return None
    sid = _intero(a.get("signature_id"), -1)
    dal_server = e.get("direction") == "to_client"
    src, dest = _ip(e.get("src_ip")), _ip(e.get("dest_ip"))
    if sid < 0 or src is None or dest is None:
        return None
    sp, dp = _intero(e.get("src_port")), _intero(e.get("dest_port"))
    proto = _proto(e.get("proto", 0))
    # client = chi ha aperto la connessione: con to_server è la sorgente del pacchetto, con to_client è la destinazione
    client, server, porta = (dest, src, sp) if dal_server else (src, dest, dp)
    return {"sid": sid, "gid": _intero(a.get("gid")), "rev": _intero(a.get("rev")),
            "gravita": min(max(_intero(a.get("severity"), 3), 1), 255),
            "client": client, "server": server, "proto": proto, "porta": porta if proto in (6, 17) else 0,
            "verso": "to_client" if dal_server else "to_server", "app_proto": _testo_breve(e.get("app_proto"))}


def _testo_breve(v: object, massimo: int = 32) -> str:
    t = str(v or "")
    return t[:massimo] if re.fullmatch(r"[A-Za-z0-9_\-]*", t) else ""


def piega(righe_eve, inizio: str) -> tuple[list[dict], dict]:
    """(avvisi aggregati, contatori). `righe_eve`: oggetti già letti, uno alla volta (si scorre una volta).
    Aggregazione per (sid, gid, client, server, proto, porta); `rev` e `gravita` sono dell'ultimo evento.
    Contatori: scartati, anomalie {nome: volte}, visti/persi (dall'ultimo `stats`, None se non c'è), tagliata."""
    aggregati: dict[tuple, dict] = {}
    anomalie: dict[str, int] = {}
    contatori = {"scartati": 0, "anomalie": anomalie, "visti": None, "persi": None, "tagliata": False}
    for e in righe_eve:
        if not isinstance(e, dict):
            contatori["scartati"] += 1
            continue
        tipo = e.get("event_type")
        if tipo == "alert":
            v = avviso_da_evento(e)
            if v is None:
                contatori["scartati"] += 1
                continue
            chiave = (v["sid"], v["gid"], v["client"], v["server"], v["proto"], v["porta"])
            gia = aggregati.get(chiave)
            if gia is None:
                aggregati[chiave] = {**v, "inizio": inizio, "durata_s": archivio.FINESTRA_S, "volte": 1}
            else:
                gia.update(rev=v["rev"], gravita=v["gravita"], verso=v["verso"], app_proto=v["app_proto"] or gia["app_proto"])
                gia["volte"] += 1
        elif tipo == "anomaly":
            a = e.get("anomaly")
            nome = _testo_breve((a or {}).get("event") or (a or {}).get("type"), 64) if isinstance(a, dict) else ""
            if nome:
                anomalie[nome] = anomalie.get(nome, 0) + 1
        elif tipo == "stats":
            c = (e.get("stats") or {}).get("capture") if isinstance(e.get("stats"), dict) else None
            if isinstance(c, dict):
                contatori["visti"] = max(0, _intero(c.get("kernel_packets")))
                contatori["persi"] = max(0, _intero(c.get("kernel_drops")))
    righe = list(aggregati.values())
    if len(righe) > AVVISI_PER_FINESTRA:
        righe.sort(key=lambda r: (r["gravita"], -r["volte"]))
        righe = righe[:AVVISI_PER_FINESTRA]
        contatori["tagliata"] = True
    contatori["anomalie"] = dict(sorted(anomalie.items(), key=lambda kv: (-kv[1], kv[0]))[:ANOMALIE_NOMI])
    return righe, contatori


def inizio_finestra(nome: str, mtime: float) -> str:
    """Dall'ora nel nome (UTC) all'inizio della finestra di 5 minuti; senza ora valida, dall'ora del file."""
    m = NOME_EVE.match(nome)
    if m:
        try:
            t = calendar.timegm(time.strptime(m["ora"], "%Y%m%d-%H%M%S"))
            return archivio.ora_utc(t - t % archivio.FINESTRA_S)
        except ValueError:
            pass
    return archivio.ora_utc(mtime - mtime % archivio.FINESTRA_S)


def _righe(percorso: str, rotte: list[str]):
    """Gli oggetti JSON di un file, una riga alla volta (un file può pesare decine di MB). Una riga che non si
    legge si conta e se ne tiene l'inizio in `rotte`, senza fermare la lettura."""
    with open(percorso, encoding="utf-8", errors="replace") as f:
        for linea in f:
            linea = linea.strip()
            if not linea:
                continue
            try:
                o = json.loads(linea)
            except ValueError:
                o = None
            if isinstance(o, dict):
                yield o
            else:
                rotte.append(linea[:SCARTATI_BYTE])
                yield None  # `piega` lo conta fra gli scartati


def _tieni_rotta(cartella: str, nome: str, riga: str) -> None:
    """Le prime 2 KB di una riga rotta in `scartati/eve-<ora>.txt`, al massimo 50 file in tutto."""
    dove = os.path.join(os.path.dirname(os.path.abspath(cartella)), "scartati")
    try:
        os.makedirs(dove, exist_ok=True)
        if len(glob.glob(os.path.join(dove, "eve-*.txt"))) >= SCARTATI_FILE:
            return
        with open(os.path.join(dove, f"eve-{nome[4:-5]}.txt"), "w", encoding="utf-8") as f:
            f.write(riga[:SCARTATI_BYTE] + "\n")
    except OSError:
        pass  # la prova della riga rotta è un di più: il conteggio in stato resta


def _da_fare(cartella: str, fermo: bool) -> list[str]:
    """I file da leggere, dal più vecchio. L'ultimo solo se il freno ha fermato Suricata e il file non cambia più."""
    nomi = sorted(n for n in os.listdir(cartella) if NOME_EVE.match(n))
    if fermo and nomi:
        try:
            if time.time() - os.path.getmtime(os.path.join(cartella, nomi[-1])) >= QUIETE_S:
                return nomi
        except OSError:
            pass
    return nomi[:-1]


def gira(db, cartella: str, fermo: bool = False) -> None:
    """Un giro: ogni `eve-*.json` tranne il più recente diventa una finestra di avvisi, poi si cancella.
    Righe e conteggi nella stessa transazione; il nome dell'ultimo file fatto è in `stato.eve_ultimo`, così un arresto
    fra scrittura e cancellazione non ripete il file. Un file illeggibile si conta e si toglie: mai bloccare il giro.
    `fermo`: il freno sul disco ha fermato Suricata (25/12/2026: un ultimo file da 9 GB teneva fermo tutto per ore)."""
    for nome in _da_fare(cartella, fermo):
        percorso = os.path.join(cartella, nome)
        if nome <= archivio.leggi_stato(db, "eve_ultimo", ""):
            _togli(percorso)
            continue
        rotte: list[str] = []
        try:
            mtime = os.path.getmtime(percorso)
            avvisi, c = piega(_righe(percorso, rotte), inizio_finestra(nome, mtime))
        except OSError:
            archivio.aggiungi_stato(db, "eve_scartati", 1)
            _togli(percorso)
            continue
        inizio = inizio_finestra(nome, mtime)
        with archivio.transazione(db):
            archivio.scrivi_avvisi(db, inizio, avvisi)
            archivio.aggiungi_stato(db, "eve_scartati", c["scartati"])
            archivio.metti_stato(db, "anomalie_flusso", json.dumps(c["anomalie"], separators=(",", ":"), sort_keys=True))
            if c["visti"] is not None:
                archivio.metti_stato(db, "suricata_visti", c["visti"])
                archivio.metti_stato(db, "suricata_persi", c["persi"])
                archivio.metti_stato(db, "suricata_stats_ts", time.time())
            if c["tagliata"]:
                archivio.metti_stato(db, "finestra_tagliata", inizio)
            archivio.metti_stato(db, "eve_ultimo", nome)
        if rotte:
            _tieni_rotta(cartella, nome, rotte[0])
        _togli(percorso)


def _togli(percorso: str) -> None:
    try:
        os.unlink(percorso)
    except FileNotFoundError:
        pass
