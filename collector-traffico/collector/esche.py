"""Eventi delle esche sulla sonda (ruolo «esche», 13/12/2026, piano `2026-12-13-sonda-esche.md`).

Il servizio delle esche (lo stesso di DA-IPAM, `da-ipam-esche.mjs`, o OpenCanary col suo adattatore) scrive una riga
JSON per contatto in `<cartella>/eventi-AAAA-MM-GG.jsonl`. Qui le si porta nella tabella `esca_evento` col numero
progressivo, e IPAM le legge col cursore (`GET /v1/esche`) come le altre letture.

Regole da non rompere:
- si legge dal punto in cui ci si era fermati (file e posizione nello `stato`, nella stessa transazione delle righe):
  un errore non perde e non raddoppia righe;
- una riga storta o a metà (il servizio sta scrivendo) non sposta la posizione oltre di lei se è l'ultima, si salta
  se è in mezzo;
- le password non arrivano mai in chiaro: il servizio ne scrive solo l'impronta, e qui non si aggiunge niente.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3

from . import archivio

CREA = """
CREATE TABLE IF NOT EXISTS esca_evento (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, il TEXT NOT NULL, esca TEXT NOT NULL, porta INTEGER NOT NULL DEFAULT 0,
  indirizzo TEXT NOT NULL DEFAULT '', locale TEXT NOT NULL DEFAULT '', utente TEXT NOT NULL DEFAULT '',
  password TEXT NOT NULL DEFAULT '', tentativi INTEGER NOT NULL DEFAULT 0, segno TEXT NOT NULL DEFAULT '',
  cliente TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_esca_evento_il ON esca_evento (il);
"""
COLONNE = ("seq", "il", "esca", "porta", "indirizzo", "locale", "utente", "password", "tentativi", "segno", "cliente", "nota")
NOME_FILE = re.compile(r"^eventi-\d{4}-\d{2}-\d{2}\.jsonl$")
GIORNI = 30
PER_GIRO = 20000


def prepara(db: sqlite3.Connection) -> None:
    db.executescript(CREA)


def _riga(testo: str) -> dict | None:
    try:
        e = json.loads(testo)
    except ValueError:
        return None
    if not isinstance(e, dict) or not isinstance(e.get("il"), str) or not isinstance(e.get("esca"), str):
        return None
    r = {"il": e["il"][:32], "esca": e["esca"][:32]}
    for nome in ("indirizzo", "locale", "utente", "password", "segno", "cliente", "nota"):
        v = e.get(nome)
        r[nome] = str(v)[:200] if v is not None else ""
    for nome in ("porta", "tentativi"):
        try:
            r[nome] = int(e.get(nome) or 0)
        except (TypeError, ValueError):
            r[nome] = 0
    return r


def gira(db: sqlite3.Connection, cartella: str) -> int:
    """Porta le righe nuove nella tabella. Ritorna quante."""
    prepara(db)
    try:
        nomi = sorted(f for f in os.listdir(cartella) if NOME_FILE.match(f))
    except FileNotFoundError:
        return 0
    file_ora = archivio.leggi_stato(db, "esche_file", "")
    try:
        posizione = int(archivio.leggi_stato(db, "esche_posizione", "0") or 0)
    except ValueError:
        posizione = 0
    scritte = 0
    for nome in nomi:
        if nome < file_ora:
            continue
        inizio = posizione if nome == file_ora else 0
        with open(os.path.join(cartella, nome), "rb") as f:
            f.seek(inizio)
            blocco = f.read()
        righe, consumati = [], 0
        for pezzo in blocco.split(b"\n")[:-1]:  # l'ultimo pezzo senza a-capo è una riga a metà: resta per il giro dopo
            consumati += len(pezzo) + 1
            r = _riga(pezzo.decode("utf-8", "replace"))
            if r:
                righe.append(r)
            if len(righe) >= PER_GIRO:
                break
        with archivio.transazione(db):
            if righe:
                nomi_col = COLONNE[1:]
                db.executemany(f"INSERT INTO esca_evento ({', '.join(nomi_col)}) VALUES ({', '.join('?' * len(nomi_col))})",
                               [tuple(r[c] for c in nomi_col) for r in righe])
            archivio.metti_stato(db, "esche_file", nome)
            archivio.metti_stato(db, "esche_posizione", str(inizio + consumati))
        scritte += len(righe)
        file_ora, posizione = nome, inizio + consumati
        if scritte >= PER_GIRO:
            break
    return scritte


def leggi(db: sqlite3.Connection, dopo: int, limite: int):
    prepara(db)
    return archivio._leggi(db, "esca_evento", COLONNE, dopo, limite)


def sfoltisci(db: sqlite3.Connection, giorni: int = GIORNI) -> int:
    prepara(db)
    with archivio.transazione(db):
        return db.execute("DELETE FROM esca_evento WHERE il < strftime('%Y-%m-%dT%H:%M:%S', 'now', ?)", (f"-{int(giorni)} days",)).rowcount
