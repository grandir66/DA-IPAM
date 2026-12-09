"""Archivio SQLite del collector: coppie per finestra, con un numero progressivo (cursore).

Date sempre `AAAA-MM-GG HH:MM:SS` in UTC, mai `isoformat()`: la `T` rompe i confronti
con `datetime('now')`.
"""
from __future__ import annotations

import json
import sqlite3
import time
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS coppia (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, durata_s INTEGER NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL,
  byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL, esterni INTEGER NOT NULL DEFAULT 0,
  fonte TEXT NOT NULL DEFAULT 'mirror');
CREATE INDEX IF NOT EXISTS idx_coppia_inizio ON coppia (inizio);
CREATE TABLE IF NOT EXISTS stato (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fatto (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, visto TEXT NOT NULL, tipo TEXT NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, porta INTEGER NOT NULL, dettaglio TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS nome (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, visto TEXT NOT NULL, client TEXT NOT NULL,
  tipo TEXT NOT NULL, nome TEXT NOT NULL, conteggio INTEGER NOT NULL);
"""

CREATE_IDENTITA = """
CREATE TABLE IF NOT EXISTS identita (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, visto TEXT NOT NULL, mac TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '',
  vlan INTEGER NOT NULL DEFAULT 0, fonte TEXT NOT NULL, nome TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT '',
  UNIQUE (mac, ip, fonte));
"""
CREATE_ESTERNI = """
CREATE TABLE IF NOT EXISTS esterno (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, interno TEXT NOT NULL, ip TEXT NOT NULL,
  verso TEXT NOT NULL DEFAULT 'fuori', proto INTEGER NOT NULL, porta INTEGER NOT NULL,
  byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_esterno_inizio ON esterno (inizio);
CREATE TABLE IF NOT EXISTS nome_ip (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, visto TEXT NOT NULL, ip TEXT NOT NULL, tipo TEXT NOT NULL, nome TEXT NOT NULL,
  UNIQUE (ip, tipo));
"""
CREATE_CONNESSIONI = """
CREATE TABLE IF NOT EXISTS connessione (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, client TEXT NOT NULL DEFAULT '', server TEXT NOT NULL, porta INTEGER NOT NULL,
  tentate INTEGER NOT NULL, senza_risposta INTEGER NOT NULL, rifiutate INTEGER NOT NULL, ripetute INTEGER NOT NULL,
  riuscite INTEGER NOT NULL, ms_minimo INTEGER NOT NULL, ms_mediano INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_connessione_inizio ON connessione (inizio);
"""
CREATE_ACCESSI = """
CREATE TABLE IF NOT EXISTS accesso (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL,
  protocollo TEXT NOT NULL, utente TEXT NOT NULL, dominio TEXT NOT NULL DEFAULT '', esito TEXT NOT NULL, volte INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_accesso_inizio ON accesso (inizio);
"""
CREATE_APPARATI = """
CREATE TABLE IF NOT EXISTS apparato_flussi (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, durata_s INTEGER NOT NULL, apparato TEXT NOT NULL,
  fonte TEXT NOT NULL, if_in INTEGER NOT NULL, if_out INTEGER NOT NULL,
  byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL,
  proto INTEGER NOT NULL DEFAULT 0, porta INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_apparato_flussi_inizio ON apparato_flussi (inizio);
CREATE TABLE IF NOT EXISTS nat (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, durata_s INTEGER NOT NULL, apparato TEXT NOT NULL,
  fonte TEXT NOT NULL, verso TEXT NOT NULL, interno TEXT NOT NULL, pubblico TEXT NOT NULL,
  proto INTEGER NOT NULL, porta INTEGER NOT NULL, porta_interna INTEGER NOT NULL,
  byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_nat_inizio ON nat (inizio);
CREATE TABLE IF NOT EXISTS apparato (
  indirizzo TEXT NOT NULL, fonte TEXT NOT NULL, primo_visto TEXT NOT NULL, ultimo_visto TEXT NOT NULL,
  versione INTEGER NOT NULL DEFAULT 0, campionamento INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (indirizzo, fonte));
"""
CREATE_AVVISI = """
CREATE TABLE IF NOT EXISTS avviso (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, durata_s INTEGER NOT NULL,
  sid INTEGER NOT NULL, gid INTEGER NOT NULL, rev INTEGER NOT NULL, gravita INTEGER NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL,
  verso TEXT NOT NULL, app_proto TEXT NOT NULL DEFAULT '', volte INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_avviso_inizio ON avviso (inizio);
"""
# Valori riservati (S7, ZONA ROSSA): solo testo CIFRATO con la chiave pubblica del cliente, mai il valore. `versione_chiave`
# dice a IPAM con quale chiave privata si apre la riga; sta anche nella chiave unica, così dopo un cambio di chiave lo
# stesso valore dà una riga nuova cifrata con la chiave nuova.
CREATE_RISERVATI = """
CREATE TABLE IF NOT EXISTS riservato (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, giorno TEXT NOT NULL, visto TEXT NOT NULL, tipo TEXT NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, porta INTEGER NOT NULL, impronta TEXT NOT NULL,
  noto INTEGER NOT NULL, troppo_lungo INTEGER NOT NULL, cifrato TEXT NOT NULL, versione_chiave INTEGER NOT NULL,
  volte INTEGER NOT NULL,
  UNIQUE (giorno, versione_chiave, tipo, client, server, porta, impronta));
"""
COLONNE_RISERVATO = ("seq", "giorno", "visto", "tipo", "client", "server", "porta", "impronta", "noto", "troppo_lungo",
                     "cifrato", "versione_chiave", "volte")
RISERVATI_PER_GIORNO = 2000
GIORNI_RISERVATI = 7
# Le firme di Suricata (`/v1/firme`): `seq` cambia solo quando cambiano rev, accesa o testo (riga cancellata e riscritta).
CREATE_FIRME = """
CREATE TABLE IF NOT EXISTS firma (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, sid INTEGER NOT NULL, gid INTEGER NOT NULL, rev INTEGER NOT NULL,
  testo TEXT NOT NULL, categoria TEXT NOT NULL DEFAULT '', gravita INTEGER NOT NULL DEFAULT 3,
  fonte TEXT NOT NULL DEFAULT '', accesa INTEGER NOT NULL, UNIQUE (sid, gid));
"""
COLONNE_FIRMA = ("seq", "sid", "gid", "rev", "testo", "categoria", "gravita", "fonte", "accesa")
COLONNE_AVVISO = ("seq", "inizio", "durata_s", "sid", "gid", "rev", "gravita", "client", "server", "proto", "porta",
                  "verso", "app_proto", "volte")
COLONNE_NAT = ("seq", "inizio", "durata_s", "apparato", "fonte", "verso", "interno", "pubblico", "proto", "porta", "porta_interna", "byte", "pacchetti", "flussi")
COLONNE_APPARATO = ("seq", "inizio", "durata_s", "apparato", "fonte", "if_in", "if_out", "proto", "porta", "byte", "pacchetti", "flussi")
COLONNE_ACCESSO = ("seq", "inizio", "client", "server", "protocollo", "utente", "dominio", "esito", "volte")
# ZONA ROSSA (nomi utente): sul collector restano 2 giorni, quanto basta perché IPAM li legga anche dopo un fermo.
GIORNI_ACCESSI = 2
COLONNE_CONNESSIONE = ("seq", "inizio", "client", "server", "porta", "tentate", "senza_risposta", "rifiutate", "ripetute", "riuscite", "ms_minimo", "ms_mediano")
COLONNE_ESTERNO = ("seq", "inizio", "interno", "ip", "verso", "proto", "porta", "byte", "pacchetti", "flussi", "fonte")
COLONNE_NOME_IP = ("seq", "visto", "ip", "tipo", "nome")
COLONNE_IDENTITA = ("seq", "visto", "mac", "ip", "vlan", "fonte", "nome", "tipo")
COLONNE_FATTO = ("seq", "visto", "tipo", "client", "server", "porta", "dettaglio")
COLONNE_NOME = ("seq", "visto", "client", "tipo", "nome", "conteggio")

# byte_ritorno e risposta: solo dal profilo avanzato (Zeek sa chi ha aperto); NULL = «non so», mai 0.
COLONNE = ("seq", "inizio", "durata_s", "client", "server", "proto", "porta", "byte", "pacchetti", "flussi", "esterni", "fonte",
           "byte_ritorno", "risposta", "apparati")
FONTI = ("mirror", "netflow", "sflow")
FINESTRA_S = 300


def ora_utc(epoca: float | None = None) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(epoca))


def apri(percorso: str) -> sqlite3.Connection:
    db = sqlite3.connect(percorso, timeout=10)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.executescript(SCHEMA)
    db.executescript(CREATE_IDENTITA)
    db.executescript(CREATE_ESTERNI)
    db.executescript(CREATE_CONNESSIONI)
    db.executescript(CREATE_ACCESSI)
    db.executescript(CREATE_APPARATI)
    db.executescript(CREATE_AVVISI)
    db.executescript(CREATE_FIRME)
    db.executescript(CREATE_RISERVATI)
    # Archivio nato prima di NetFlow e sFlow: la colonna si aggiunge, le righe vecchie sono mirror.
    if "fonte" not in [c[1] for c in db.execute("PRAGMA table_info(coppia)")]:
        db.execute("ALTER TABLE coppia ADD COLUMN fonte TEXT NOT NULL DEFAULT 'mirror'")
    gia = [c[1] for c in db.execute("PRAGMA table_info(coppia)")]
    for colonna in ("byte_ritorno", "risposta"):
        if colonna not in gia:
            db.execute(f"ALTER TABLE coppia ADD COLUMN {colonna} INTEGER")
    # Chi ha visto la coppia fra gli apparati che mandano flussi (01/12): indirizzi separati da virgola, NULL = copia.
    if "apparati" not in gia:
        db.execute("ALTER TABLE coppia ADD COLUMN apparati TEXT")
    # Destinazioni esterne anche dai flussi degli apparati (05/12): la fonte dice chi le ha viste, le righe vecchie sono mirror.
    if "fonte" not in [c[1] for c in db.execute("PRAGMA table_info(esterno)")]:
        db.execute("ALTER TABLE esterno ADD COLUMN fonte TEXT NOT NULL DEFAULT 'mirror'")
    # Archivio nato prima dei tipi di traffico per interfaccia (01/12): protocollo e porta del servizio, 0 = non distinti.
    gia = [c[1] for c in db.execute("PRAGMA table_info(apparato_flussi)")]
    for colonna in ("proto", "porta"):
        if colonna not in gia:
            db.execute(f"ALTER TABLE apparato_flussi ADD COLUMN {colonna} INTEGER NOT NULL DEFAULT 0")
    db.commit()
    return db


@contextmanager
def transazione(db: sqlite3.Connection):
    """Una transazione; dentro un'altra già aperta non chiude niente, decide quella di fuori.
    Serve all'adattatore di Zeek: righe di una finestra e nome del registro tradotto insieme, o niente."""
    if db.in_transaction:
        yield
        return
    with db:
        db.execute("BEGIN")
        yield


def scrivi_finestra(db: sqlite3.Connection, inizio: str, coppie: list[dict], durata_s: int = FINESTRA_S, fonte: str = "mirror") -> int:
    """Scrive le coppie di una finestra in una sola transazione. Ritorna quante righe."""
    with transazione(db):
        db.executemany(
            "INSERT INTO coppia (inizio, durata_s, client, server, proto, porta, byte, pacchetti, flussi, esterni, fonte, byte_ritorno, risposta, apparati)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (inizio, durata_s, c["client"], c["server"], c["proto"], c["porta"],
                 c["byte"], c["pacchetti"], c["flussi"], c.get("esterni", 0), fonte, c.get("byte_ritorno"), c.get("risposta"), c.get("apparati") or None)
                for c in coppie
            ],
        )
    return len(coppie)


def leggi_coppie(db: sqlite3.Connection, dopo: int, limite: int) -> tuple[list[dict], int, bool, bool]:
    """Le righe con seq > dopo, al più `limite`. Ritorna (righe, ultimo_seq, altri, buco).
    `buco`: chi legge era rimasto indietro e le righe fra `dopo` e la più vecchia rimasta
    sono state buttate dallo sfoltimento."""
    limite = max(1, min(int(limite), 1000))
    dopo = max(0, int(dopo))
    grezze = db.execute(
        f"SELECT {', '.join(COLONNE)} FROM coppia WHERE seq > ? ORDER BY seq LIMIT ?", (dopo, limite + 1)
    ).fetchall()
    altri = len(grezze) > limite
    righe = [dict(zip(COLONNE, r)) for r in grezze[:limite]]
    ultimo_seq = righe[-1]["seq"] if righe else dopo
    piu_vecchio = db.execute("SELECT MIN(seq) FROM coppia").fetchone()[0]
    buco = dopo > 0 and piu_vecchio is not None and dopo < piu_vecchio - 1
    return righe, ultimo_seq, altri, buco


def ultimo_seq(db: sqlite3.Connection, tabella: str = "coppia") -> int:
    r = db.execute("SELECT seq FROM sqlite_sequence WHERE name = ?", (tabella,)).fetchone()
    return int(r[0]) if r else 0


def scrivi_fatto(db: sqlite3.Connection, visto: str, tipo: str, client: str, server: str, porta: int, dettaglio: dict) -> None:
    with transazione(db):
        db.execute(
            "INSERT INTO fatto (visto, tipo, client, server, porta, dettaglio) VALUES (?, ?, ?, ?, ?, ?)",
            (visto, tipo, client, server, int(porta), json.dumps(dettaglio, separators=(",", ":"), sort_keys=True)),
        )


def scrivi_nomi(db: sqlite3.Connection, visto: str, conteggi: dict[tuple[str, str, str], int]) -> None:
    """`conteggi`: (client, tipo, nome) → quante volte nella finestra."""
    with transazione(db):
        db.executemany(
            "INSERT INTO nome (visto, client, tipo, nome, conteggio) VALUES (?, ?, ?, ?, ?)",
            [(visto, k[0], k[1], k[2], n) for k, n in conteggi.items()],
        )


def _leggi(db: sqlite3.Connection, tabella: str, colonne: tuple[str, ...], dopo: int, limite: int):
    """Stessa forma di `leggi_coppie`, per le tabelle col numero progressivo."""
    limite = max(1, min(int(limite), 1000))
    dopo = max(0, int(dopo))
    grezze = db.execute(
        f"SELECT {', '.join(colonne)} FROM {tabella} WHERE seq > ? ORDER BY seq LIMIT ?", (dopo, limite + 1)
    ).fetchall()
    altri = len(grezze) > limite
    righe = [dict(zip(colonne, r)) for r in grezze[:limite]]
    piu_vecchio = db.execute(f"SELECT MIN(seq) FROM {tabella}").fetchone()[0]
    buco = dopo > 0 and piu_vecchio is not None and dopo < piu_vecchio - 1
    return righe, (righe[-1]["seq"] if righe else dopo), altri, buco


def leggi_fatti(db: sqlite3.Connection, dopo: int, limite: int):
    righe, ultimo, altri, buco = _leggi(db, "fatto", COLONNE_FATTO, dopo, limite)
    for r in righe:
        try:
            r["dettaglio"] = json.loads(r["dettaglio"])
        except ValueError:
            r["dettaglio"] = {}
    return righe, ultimo, altri, buco


def leggi_nomi(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "nome", COLONNE_NOME, dopo, limite)


def scrivi_identita(db: sqlite3.Connection, voci: list[dict]) -> None:
    """Una riga per (mac, ip, fonte): quella vecchia si toglie e la nuova prende un numero nuovo,
    così chi legge col cursore la riceve di nuovo quando qualcosa è cambiato."""
    with transazione(db):
        for v in voci:
            db.execute("DELETE FROM identita WHERE mac = ? AND ip = ? AND fonte = ?", (v["mac"], v["ip"], v["fonte"]))
            db.execute(
                "INSERT INTO identita (visto, mac, ip, vlan, fonte, nome, tipo) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (v["visto"], v["mac"], v["ip"], int(v["vlan"]), v["fonte"], v["nome"], v["tipo"]),
            )


def leggi_identita(db: sqlite3.Connection, dopo: int, limite: int):
    """Come le altre letture, ma senza «buco»: qui le righe si riscrivono, i numeri mancanti sono normali."""
    righe, ultimo, altri, _ = _leggi(db, "identita", COLONNE_IDENTITA, dopo, limite)
    return righe, ultimo, altri, False


def scrivi_esterni(db: sqlite3.Connection, inizio: str, voci: list[dict], fonte: str = "mirror") -> int:
    with transazione(db):
        db.executemany(
            "INSERT INTO esterno (inizio, interno, ip, verso, proto, porta, byte, pacchetti, flussi, fonte) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [(inizio, v["interno"], v["ip"], v["verso"], v["proto"], v["porta"], v["byte"], v["pacchetti"], v["flussi"], fonte) for v in voci],
        )
    return len(voci)


def leggi_esterni(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "esterno", COLONNE_ESTERNO, dopo, limite)


def scrivi_nomi_ip(db: sqlite3.Connection, voci: list[dict]) -> None:
    """Il nome con cui un indirizzo esterno è stato chiesto (DNS) o chiamato (TLS): uno per (ip, tipo), l'ultimo."""
    with transazione(db):
        for v in voci:
            db.execute("DELETE FROM nome_ip WHERE ip = ? AND tipo = ?", (v["ip"], v["tipo"]))
            db.execute("INSERT INTO nome_ip (visto, ip, tipo, nome) VALUES (?, ?, ?, ?)", (v["visto"], v["ip"], v["tipo"], v["nome"]))


def leggi_nomi_ip(db: sqlite3.Connection, dopo: int, limite: int):
    righe, ultimo, altri, _ = _leggi(db, "nome_ip", COLONNE_NOME_IP, dopo, limite)
    return righe, ultimo, altri, False


def scrivi_connessioni(db: sqlite3.Connection, inizio: str, righe: list[dict]) -> None:
    nomi = COLONNE_CONNESSIONE[2:]
    with transazione(db):
        db.executemany(
            f"INSERT INTO connessione (inizio, {', '.join(nomi)}) VALUES (?{', ?' * len(nomi)})",
            [(inizio, *(r[n] for n in nomi)) for r in righe],
        )


def leggi_connessioni(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "connessione", COLONNE_CONNESSIONE, dopo, limite)


def scrivi_accessi(db: sqlite3.Connection, inizio: str, righe: list[dict]) -> None:
    nomi = COLONNE_ACCESSO[2:]
    with transazione(db):
        db.executemany(
            f"INSERT INTO accesso (inizio, {', '.join(nomi)}) VALUES (?{', ?' * len(nomi)})",
            [(inizio, *(r[n] for n in nomi)) for r in righe],
        )


def leggi_accessi(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "accesso", COLONNE_ACCESSO, dopo, limite)


def _chiave_riservati_corrente(db: sqlite3.Connection, versione: int) -> bool:
    r = db.execute("SELECT 1 FROM stato WHERE chiave = 'riservati_versione' AND valore = ?", (str(int(versione)),)).fetchone()
    return r is not None


_CHIAVE_RISERVATO = "giorno = ? AND versione_chiave = ? AND tipo = ? AND client = ? AND server = ? AND porta = ? AND impronta = ?"


def scrivi_riservato(db: sqlite3.Connection, riga: dict, versione: int, tetto: int | None = None) -> str:
    """Una riga di valore riservato (il valore è GIA' cifrato). Entra solo se la chiave con cui è stata cifrata è ancora
    quella del database (`riservati_versione`): il controllo e la scrittura stanno nella stessa transazione, così un
    `DELETE /v1/riservati/chiave` non lascia righe nate dopo. Stessa chiave unica: una riga, `volte` che sale, `seq` nuovo.
    Ritorna "scritta", "chiave" (non più quella corrente) o "tetto" (righe del giorno finite)."""
    tetto = RISERVATI_PER_GIORNO if tetto is None else tetto
    chiavi = (riga["giorno"], int(versione), riga["tipo"], riga["client"], riga["server"], int(riga["porta"]), riga["impronta"])
    db.execute("BEGIN IMMEDIATE")
    try:
        if not _chiave_riservati_corrente(db, versione):
            esito = "chiave"
        else:
            prima = db.execute(f"SELECT volte, cifrato, noto, troppo_lungo FROM riservato WHERE {_CHIAVE_RISERVATO}", chiavi).fetchone()
            if prima is None and db.execute("SELECT COUNT(*) FROM riservato WHERE giorno = ?", (riga["giorno"],)).fetchone()[0] >= tetto:
                esito = "tetto"
            else:
                volte, cifrato, noto, lungo = riga["volte"], riga["cifrato"], riga["noto"], riga["troppo_lungo"]
                if prima is not None:
                    db.execute(f"DELETE FROM riservato WHERE {_CHIAVE_RISERVATO}", chiavi)
                    volte, cifrato, noto, lungo = volte + prima[0], prima[1], prima[2], prima[3]
                db.execute(
                    "INSERT INTO riservato (giorno, visto, tipo, client, server, porta, impronta, noto, troppo_lungo, cifrato,"
                    " versione_chiave, volte) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (riga["giorno"], riga["visto"], riga["tipo"], riga["client"], riga["server"], int(riga["porta"]),
                     riga["impronta"], int(noto), int(lungo), cifrato, int(versione), int(volte)))
                esito = "scritta"
        db.commit()
    except BaseException:
        db.rollback()
        raise
    return esito


def aggiungi_volte_riservati(db: sqlite3.Connection, versione: int, voci: list[tuple[dict, int, str]]) -> None:
    """Le ripetizioni viste in una finestra: `volte` sale e la riga prende un `seq` nuovo (IPAM la rilegge).
    Una riga che non c'è più (potata, o tolta con la chiave) non si ricrea."""
    db.execute("BEGIN IMMEDIATE")
    try:
        if _chiave_riservati_corrente(db, versione):
            for k, n, visto in voci:
                chiavi = (k["giorno"], int(versione), k["tipo"], k["client"], k["server"], int(k["porta"]), k["impronta"])
                r = db.execute(f"SELECT {', '.join(COLONNE_RISERVATO[1:])} FROM riservato WHERE {_CHIAVE_RISERVATO}", chiavi).fetchone()
                if r is None:
                    continue
                db.execute(f"DELETE FROM riservato WHERE {_CHIAVE_RISERVATO}", chiavi)
                nuova = list(r)
                nuova[COLONNE_RISERVATO[1:].index("visto")] = visto
                nuova[COLONNE_RISERVATO[1:].index("volte")] += int(n)
                db.execute(f"INSERT INTO riservato ({', '.join(COLONNE_RISERVATO[1:])}) VALUES ({', '.join('?' * (len(COLONNE_RISERVATO) - 1))})", nuova)
        db.commit()
    except BaseException:
        db.rollback()
        raise


def conta_riservati_giorno(db: sqlite3.Connection, giorno: str) -> int:
    return db.execute("SELECT COUNT(*) FROM riservato WHERE giorno = ?", (giorno,)).fetchone()[0]


def svuota_riservati(db: sqlite3.Connection) -> bool:
    """Toglie tutti i valori riservati e la versione della chiave NELLA STESSA transazione (dopo di lei nessuna riga può
    più entrare: vedi `scrivi_riservato`). `secure_delete` azzera le pagine liberate invece di lasciarle com'erano; poi il
    WAL si tronca, perché lì dentro restano le pagine vecchie con il testo cifrato. NON si tocca `riservati_versione_massima`:
    una versione già usata non si riusa. Ritorna False se il WAL non si è potuto troncare (un lettore lo tiene aperto)."""
    db.execute("PRAGMA secure_delete = ON")
    with transazione(db):
        db.execute("DELETE FROM riservato")
        db.execute("DELETE FROM stato WHERE chiave = 'riservati_versione'")
    for tentativo in range(10):
        if db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0] == 0:
            return True
        time.sleep(0.1)
    return False


def metti_versione_riservati(db: sqlite3.Connection, versione: int) -> None:
    with transazione(db):
        metti_stato(db, "riservati_versione", int(versione))
        metti_stato(db, "riservati_versione_massima", max(int(versione), versione_massima_riservati(db)))


def versione_massima_riservati(db: sqlite3.Connection) -> int:
    """Il massimo storico della versione della chiave (anche dopo un DELETE) e quella in uso, se più alta."""
    try:
        return max(int(leggi_stato(db, "riservati_versione_massima", "0") or 0), int(leggi_stato(db, "riservati_versione", "0") or 0))
    except ValueError:
        return 0


def leggi_riservati(db: sqlite3.Connection, dopo: int, limite: int):
    """Vuota senza chiave: senza `riservati_versione` non si dà niente, qualunque cosa ci fosse."""
    if not leggi_stato(db, "riservati_versione"):
        return [], max(0, int(dopo)), False, False
    return _leggi(db, "riservato", COLONNE_RISERVATO, dopo, limite)


def scrivi_apparati(db: sqlite3.Connection, inizio: str, fonte: str, porte: list[dict], visti: list[dict] | None = None,
                    durata_s: int = FINESTRA_S) -> int:
    """La finestra vista dagli apparati: byte per coppia di interfacce e servizio, e chi ha mandato (con l'ora della finestra)."""
    with transazione(db):
        db.executemany(
            "INSERT INTO apparato_flussi (inizio, durata_s, apparato, fonte, if_in, if_out, proto, porta, byte, pacchetti, flussi)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [(inizio, durata_s, p["apparato"], fonte, p["if_in"], p["if_out"], p.get("proto", 0), p.get("porta", 0),
              p["byte"], p["pacchetti"], p["flussi"]) for p in porte],
        )
        db.executemany(
            "INSERT INTO apparato (indirizzo, fonte, primo_visto, ultimo_visto, versione, campionamento) VALUES (?, ?, ?, ?, ?, ?)"
            " ON CONFLICT(indirizzo, fonte) DO UPDATE SET ultimo_visto = MAX(ultimo_visto, excluded.ultimo_visto),"
            " versione = excluded.versione, campionamento = excluded.campionamento",
            [(v["indirizzo"], fonte, inizio, inizio, v["versione"], v["campionamento"]) for v in (visti or [])],
        )
    return len(porte)


def scrivi_nat(db: sqlite3.Connection, inizio: str, fonte: str, righe: list[dict], durata_s: int = FINESTRA_S) -> int:
    """Le traduzioni NAT della finestra, come le racconta un apparato."""
    nomi = COLONNE_NAT[5:]
    with transazione(db):
        db.executemany(
            f"INSERT INTO nat (inizio, durata_s, apparato, fonte, {', '.join(nomi)}) VALUES (?, ?, ?, ?{', ?' * len(nomi)})",
            [(inizio, durata_s, r["apparato"], fonte, *(r[n] for n in nomi)) for r in righe],
        )
    return len(righe)


def leggi_nat(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "nat", COLONNE_NAT, dopo, limite)


def leggi_apparati(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "apparato_flussi", COLONNE_APPARATO, dopo, limite)


def stato_apparati(db: sqlite3.Connection) -> list[dict]:
    """Gli apparati che hanno mandato flussi: per IPAM, che li lega all'inventario. `ultimo_visto` è l'inizio
    dell'ultima finestra con loro righe: un apparato dichiarato che tace si riconosce da qui."""
    colonne = ("indirizzo", "fonte", "primo_visto", "ultimo_visto", "versione", "campionamento")
    return [dict(zip(colonne, r)) for r in db.execute(f"SELECT {', '.join(colonne)} FROM apparato ORDER BY indirizzo, fonte")]


def scrivi_avvisi(db: sqlite3.Connection, inizio: str, righe: list[dict]) -> None:
    """Gli avvisi di Suricata di una finestra, già aggregati (vedi `eve_adattatore.piega`)."""
    nomi = COLONNE_AVVISO[3:]
    with transazione(db):
        db.executemany(
            f"INSERT INTO avviso (inizio, durata_s, {', '.join(nomi)}) VALUES (?, ?{', ?' * len(nomi)})",
            [(inizio, r.get("durata_s", FINESTRA_S), *(r[n] for n in nomi)) for r in righe],
        )


def leggi_avvisi(db: sqlite3.Connection, dopo: int, limite: int):
    return _leggi(db, "avviso", COLONNE_AVVISO, dopo, limite)


def aggiorna_firme(db: sqlite3.Connection, firme) -> tuple[int, int]:
    """Allinea la tabella `firma` alle firme lette (un iterabile di dict). Una riga prende un `seq` nuovo solo se cambiano
    `rev`, `accesa` o `testo`; una firma sparita dal file si segna spenta. Ritorna (nuove o cambiate, spente)."""
    cambiate = spente = 0
    with transazione(db):
        esistenti = {(r[0], r[1]): r[2:] for r in db.execute("SELECT sid, gid, rev, testo, accesa FROM firma")}
        viste = set()
        for f in firme:
            chiave = (f["sid"], f["gid"])
            viste.add(chiave)
            vecchia = esistenti.get(chiave)
            if vecchia is None or tuple(vecchia) != (f["rev"], f["testo"], f["accesa"]):
                db.execute("DELETE FROM firma WHERE sid = ? AND gid = ?", chiave)
                db.execute(
                    "INSERT INTO firma (sid, gid, rev, testo, categoria, gravita, fonte, accesa) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (f["sid"], f["gid"], f["rev"], f["testo"], f["categoria"], f["gravita"], f["fonte"], f["accesa"]))
                cambiate += 1
            else:  # categoria, gravità e fonte si aggiornano senza muovere il seq
                db.execute("UPDATE firma SET categoria = ?, gravita = ?, fonte = ? WHERE sid = ? AND gid = ?",
                           (f["categoria"], f["gravita"], f["fonte"], *chiave))
        for (sid, gid), (rev, testo, accesa) in esistenti.items():
            if (sid, gid) not in viste and accesa:
                db.execute("DELETE FROM firma WHERE sid = ? AND gid = ?", (sid, gid))
                db.execute("INSERT INTO firma (sid, gid, rev, testo, categoria, gravita, fonte, accesa)"
                           " SELECT ?, ?, ?, ?, '', 3, '', 0", (sid, gid, rev, testo))
                spente += 1
    return cambiate, spente


def leggi_firme(db: sqlite3.Connection, dopo: int, limite: int):
    # I vuoti nella numerazione sono normali (una riga cambiata prende un seq nuovo): non sono mai un «buco» di dati persi.
    righe, ultimo, altri, _ = _leggi(db, "firma", COLONNE_FIRMA, dopo, limite)
    return righe, ultimo, altri, False


def aggiungi_stato(db: sqlite3.Connection, chiave: str, quanto: int) -> None:
    """Un contatore in `stato` che cresce (es. le righe di flussi rifiutate)."""
    if quanto:
        metti_stato(db, chiave, int(leggi_stato(db, chiave, "0") or 0) + int(quanto))


def sfoltisci(db: sqlite3.Connection, giorni: int = 7) -> int:
    """Butta le finestre più vecchie di `giorni`. Ritorna quante righe ha tolto."""
    with transazione(db):
        tolte = db.execute("DELETE FROM coppia WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",)).rowcount
        db.execute("DELETE FROM fatto WHERE visto < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM nome WHERE visto < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM identita WHERE visto < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM esterno WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM nome_ip WHERE visto < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM connessione WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM apparato_flussi WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM nat WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM apparato WHERE ultimo_visto < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM avviso WHERE inizio < datetime('now', ?)", (f"-{int(giorni)} days",))
        db.execute("DELETE FROM riservato WHERE giorno < date('now', ?)", (f"-{min(int(giorni), GIORNI_RISERVATI)} days",))
        db.execute("DELETE FROM accesso WHERE inizio < datetime('now', ?)", (f"-{min(int(giorni), GIORNI_ACCESSI)} days",))
    return tolte


def metti_stato(db: sqlite3.Connection, chiave: str, valore: object) -> None:
    with transazione(db):
        db.execute(
            "INSERT INTO stato (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore",
            (chiave, str(valore)),
        )


def leggi_stato(db: sqlite3.Connection, chiave: str, ripiego: str = "") -> str:
    r = db.execute("SELECT valore FROM stato WHERE chiave = ?", (chiave,)).fetchone()
    return r[0] if r else ripiego
