"""Eventi delle esche sulla sonda (ruolo «esche», 13/12/2026, piano `2026-12-13-sonda-esche.md`).

Il servizio delle esche (lo stesso di DA-IPAM, `da-ipam-esche.mjs`, o OpenCanary col suo adattatore) scrive una riga
JSON per contatto in `<cartella>/eventi-AAAA-MM-GG.jsonl`. Qui le si porta nella tabella `esca_evento` col numero
progressivo, e IPAM le legge col cursore (`GET /v1/esche`) come le altre letture.

Regole da non rompere:
- si legge dal punto in cui ci si era fermati (file e posizione nello `stato`, nella stessa transazione delle righe):
  un errore non perde e non raddoppia righe;
- una riga storta o a metà (il servizio sta scrivendo) non sposta la posizione oltre di lei se è l'ultima, si salta
  se è in mezzo;
- le password non arrivano mai in chiaro: il servizio ne scrive l'impronta e, se IPAM ha mandato la sua chiave pubblica
  (28/12/2026), la password cifrata con quella (`segreto`). La sonda non ha la privata; dopo 2 giorni `segreto` si toglie;
- i contatti degli indirizzi in `ESCHE_ESCLUSI` (IPAM che scandisce la rete) non si archiviano, si contano: in due
  settimane erano 67.172 su 67.195 e coprivano i pochi veri. Elenco a parte da SONDE_NOTE: una macchina di
  monitoraggio che tocca un'esca non lo fa per mestiere, e si deve vedere.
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
# Colonne nate dopo (28/12/2026): si aggiungono all'archivio che c'è già.
AGGIUNTE = (("lunga", "INTEGER NOT NULL DEFAULT 0"), ("segreto", "TEXT NOT NULL DEFAULT ''"))
COLONNE = ("seq", "il", "esca", "porta", "indirizzo", "locale", "utente", "password", "tentativi", "segno", "cliente", "nota", "lunga", "segreto")
NOME_FILE = re.compile(r"^eventi-\d{4}-\d{2}-\d{2}\.jsonl$")
GIORNI = 30
GIORNI_SEGRETO = 2
_SEGRETO = re.compile(r"^[A-Za-z0-9+/]{342,1024}={0,2}$")
PER_GIRO = 20000


def prepara(db: sqlite3.Connection) -> None:
    db.executescript(CREA)
    presenti = {r[1] for r in db.execute("PRAGMA table_info(esca_evento)")}
    for nome, tipo in AGGIUNTE:
        if nome not in presenti:
            db.execute(f"ALTER TABLE esca_evento ADD COLUMN {nome} {tipo}")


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
    p = e.get("password")
    lunga = p.get("lunga") if isinstance(p, dict) else None
    r["lunga"] = lunga if isinstance(lunga, int) and not isinstance(lunga, bool) and lunga > 0 else 0
    s = e.get("segreto")
    r["segreto"] = s if isinstance(s, str) and _SEGRETO.match(s) else ""
    return r


def gira(db: sqlite3.Connection, cartella: str, esclusi: frozenset[str] = frozenset()) -> int:
    """Porta le righe nuove nella tabella. Ritorna quante. `esclusi`: indirizzi i cui contatti si contano e basta."""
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
        righe, consumati, saltate = [], 0, 0
        for pezzo in blocco.split(b"\n")[:-1]:  # l'ultimo pezzo senza a-capo è una riga a metà: resta per il giro dopo
            consumati += len(pezzo) + 1
            r = _riga(pezzo.decode("utf-8", "replace"))
            if r and r["indirizzo"] in esclusi:
                saltate += 1
            elif r:
                righe.append(r)
            if len(righe) >= PER_GIRO:
                break
        with archivio.transazione(db):
            if righe:
                nomi_col = COLONNE[1:]
                db.executemany(f"INSERT INTO esca_evento ({', '.join(nomi_col)}) VALUES ({', '.join('?' * len(nomi_col))})",
                               [tuple(r[c] for c in nomi_col) for r in righe])
            if saltate:
                archivio.aggiungi_stato(db, "esche_escluse", saltate)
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
        db.execute("UPDATE esca_evento SET segreto = '' WHERE segreto <> '' AND il < strftime('%Y-%m-%dT%H:%M:%S', 'now', ?)", (f"-{GIORNI_SEGRETO} days",))
        return db.execute("DELETE FROM esca_evento WHERE il < strftime('%Y-%m-%dT%H:%M:%S', 'now', ?)", (f"-{int(giorni)} days",)).rowcount


# ---- Scelte da IPAM (13/12/2026, tavola approvata, oggetto 4) ------------------------------------------------------
# IPAM manda col gettone di SCRITTURA `PUT /v1/esche/scelte` {"esche": [...], "indirizzi": [{"vlan": 10, "indirizzo":
# "192.0.2.50/24", "nome": "SRV-X", "servizi": ["smb"]}]} (nome e servizi dal 28/12/2026: ogni honeypot ha i suoi;
# `esche` resta l'unione di tutti, perché il servizio ascolta una volta sola per porta). L'API valida e scrive
# `<dati>/esche/richiesta.json`; l'applicatore (root, `python3 -m collector.esche applica`, avviato da collector-esche-applica.path) ri-valida, riscrive le righe ESCHE= ed «esca»
# di /etc/collector-esche.conf (TRUNK e commenti restano) e riavvia rete ed esche. L'esito in una cartella di root.

NOMI_ESCHE = ("ftp", "telnet", "smb", "ssh", "mysql", "rdp", "web", "iis", "php", "java", "fortimanager")
CONF = "/etc/collector-esche.conf"
STATO = "/var/lib/collector-esche-stato/stato.json"
CONFLITTI = "/run/collector-esche-conflitti"
CHIAVE = "/var/lib/collector-esche-chiave/password.pem"
FORMA = 2  # 2 = nome e servizi per indirizzo; IPAM chiede di aggiornare le sonde che dicono meno
MAX_ESCLUSI = 100
MAX_INDIRIZZI = 32
_NOME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$")
_IP = re.compile(r"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})/(\d{1,2})$")


def valida_scelte(doc: object) -> list[str]:
    if not isinstance(doc, dict) or set(doc) != {"esche", "indirizzi"}:
        return ["servono esattamente «esche» e «indirizzi»"]
    errori = []
    esche = doc["esche"]
    if not isinstance(esche, list) or len(esche) > len(NOMI_ESCHE) or any(e not in NOMI_ESCHE for e in esche) or len(set(esche)) != len(esche):
        errori.append("esche: nomi dall'elenco chiuso, senza doppioni")
    ind = doc["indirizzi"]
    if not isinstance(ind, list) or len(ind) > MAX_INDIRIZZI:
        return errori + [f"indirizzi: al più {MAX_INDIRIZZI}"]
    visti = set()
    for i, r in enumerate(ind):
        if not isinstance(r, dict) or not set(r) <= {"vlan", "indirizzo", "nome", "servizi"} or "indirizzo" not in r:
            errori.append(f"indirizzi[{i}]: forma sbagliata")
            continue
        v = r.get("vlan")
        if v is not None and (not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 4094):
            errori.append(f"indirizzi[{i}]: vlan fra 1 e 4094")
        if "nome" in r and not (isinstance(r["nome"], str) and _NOME.match(r["nome"])):
            errori.append(f"indirizzi[{i}]: nome con lettere, cifre, punto e trattino, al più 40")
        if "servizi" in r:
            s = r["servizi"]
            if not isinstance(s, list) or not s or any(e not in NOMI_ESCHE for e in s) or len(set(s)) != len(s) or not isinstance(esche, list) or not set(s) <= set(esche):
                errori.append(f"indirizzi[{i}]: servizi dall'elenco di «esche», almeno uno, senza doppioni")
        m = _IP.match(r["indirizzo"]) if isinstance(r["indirizzo"], str) else None
        if not m or any(int(x) > 255 for x in m.groups()[:4]) or not 8 <= int(m.group(5)) <= 30:
            errori.append(f"indirizzi[{i}]: indirizzo a.b.c.d/nn")
        elif r["indirizzo"].split("/")[0] in visti:
            errori.append(f"indirizzi[{i}]: indirizzo ripetuto")
        else:
            visti.add(r["indirizzo"].split("/")[0])
    return errori


def leggi_conf(percorso: str = CONF) -> dict | None:
    """Quello che c'è sulla sonda adesso. None = esche non installate."""
    try:
        with open(percorso, encoding="utf-8") as f:
            righe = f.read().splitlines()
    except OSError:
        return None
    trunk, esche, indirizzi = "", [], []
    for riga in righe:
        if riga.startswith("TRUNK="):
            trunk = riga[6:].strip()
        elif riga.startswith("ESCHE="):
            esche = [e for e in riga[6:].split(",") if e in NOMI_ESCHE]
        elif riga.startswith("esca "):
            campi = dict(c.split("=", 1) for c in riga.split()[1:] if "=" in c)
            if "indirizzo" in campi:
                r = {"vlan": int(campi["vlan"]) if campi.get("vlan", "").isdigit() else None, "indirizzo": campi["indirizzo"]}
                if campi.get("nome"):
                    r["nome"] = campi["nome"]
                if campi.get("servizi"):
                    r["servizi"] = [e for e in campi["servizi"].split(",") if e in NOMI_ESCHE]
                indirizzi.append(r)
    return {"trunk": trunk, "esche": esche, "indirizzi": indirizzi}


def testo_conf(vecchio: str, scelte: dict) -> str:
    """Il file nuovo: si tengono commenti e TRUNK, si rimettono ESCHE= e le righe «esca»."""
    tenute = [r for r in vecchio.splitlines() if not r.startswith("ESCHE=") and not r.startswith("esca ")]
    nuove = [f"ESCHE={','.join(scelte['esche'])}"]
    for r in scelte["indirizzi"]:
        nuove.append(("esca " + (f"vlan={r['vlan']} " if r.get("vlan") else "") + f"indirizzo={r['indirizzo']}"
                     + (f" nome={r['nome']}" if r.get("nome") else "") + (f" servizi={','.join(r['servizi'])}" if r.get("servizi") else "")))
    return "\n".join(tenute + nuove) + "\n"


def leggi_stato_applicazione(percorso: str = STATO) -> dict:
    try:
        with open(percorso, encoding="utf-8") as f:
            v = json.load(f)
        return v if isinstance(v, dict) else {}
    except (OSError, ValueError):
        return {}


def _ricevuti(trunk: str, vlan: int | None) -> int | None:
    """Pacchetti arrivati sulla scheda dell'honeypot. 0 = la VLAN non arriva alla sonda (in una rete viva passano sempre
    richieste ARP); None = la scheda non c'è."""
    try:
        with open(f"/sys/class/net/{f'esca{vlan}' if vlan else trunk}/statistics/rx_packets", encoding="ascii") as f:
            return int(f.read().strip())
    except (OSError, ValueError):
        return None


def _servizio_attivo() -> bool | None:
    import subprocess
    try:
        s = subprocess.run(["systemctl", "is-active", "collector-esche.service"], capture_output=True, text=True, timeout=5).stdout.strip()
        return s == "active" if s else None  # senza risposta di systemd non si sa: non è «fermo»
    except (OSError, subprocess.SubprocessError):
        return None


# ---- Impostazioni da IPAM (28/12/2026) -----------------------------------------------------------------------------
# `PUT /v1/esche/impostazioni` {"esclusi": ["192.0.2.8"], "chiave_password": "-----BEGIN PUBLIC KEY-----…" | null}: gli
# indirizzi di IPAM, che prima si scrivevano a mano in ESCHE_ESCLUSI, e la chiave pubblica per le password. Niente root.

def valida_impostazioni(doc: object) -> list[str]:
    if not isinstance(doc, dict) or set(doc) != {"esclusi", "chiave_password"}:
        return ["servono esattamente «esclusi» e «chiave_password»"]
    errori = []
    e = doc["esclusi"]
    if not isinstance(e, list) or len(e) > MAX_ESCLUSI or any(not isinstance(x, str) or not _IP.match(x + "/32") or any(int(n) > 255 for n in x.split(".")) for x in e):
        errori.append(f"esclusi: al più {MAX_ESCLUSI} indirizzi IPv4")
    k = doc["chiave_password"]
    if k is not None and not (isinstance(k, str) and len(k) < 4096 and k.startswith("-----BEGIN PUBLIC KEY-----") and k.rstrip().endswith("-----END PUBLIC KEY-----")):
        errori.append("chiave_password: una chiave pubblica PEM, o null")
    return errori


def salva_impostazioni(doc: dict, cartella: str, percorso_chiave: str = CHIAVE) -> None:
    from .regole import scrivi_atomico
    os.makedirs(cartella, exist_ok=True)
    scrivi_atomico(os.path.join(cartella, "esclusi.json"), json.dumps(sorted(set(doc["esclusi"]))).encode(), 0o600)
    if doc["chiave_password"] is None:
        try:
            os.unlink(percorso_chiave)
        except FileNotFoundError:
            pass
    else:
        scrivi_atomico(percorso_chiave, doc["chiave_password"].encode("ascii"), 0o640)


def leggi_esclusi(cartella: str) -> frozenset[str]:
    try:
        with open(os.path.join(cartella, "esclusi.json"), encoding="utf-8") as f:
            v = json.load(f)
        return frozenset(x for x in v if isinstance(x, str)) if isinstance(v, list) else frozenset()
    except (OSError, ValueError):
        return frozenset()


def impronta_chiave(percorso: str = CHIAVE) -> str:
    """SHA-256 della chiave pubblica presente ("" = nessuna): IPAM la confronta con la sua."""
    import hashlib
    try:
        with open(percorso, "rb") as f:
            return hashlib.sha256(f.read().strip()).hexdigest()
    except OSError:
        return ""


def stato_pubblico(percorso_conf: str = CONF, percorso_stato: str = STATO, cartella: str = "", percorso_chiave: str = CHIAVE) -> dict:
    conf = leggi_conf(percorso_conf)
    s = leggi_stato_applicazione(percorso_stato)
    return {"installate": conf is not None, **(conf or {"trunk": "", "esche": [], "indirizzi": []}), "forma": FORMA,
            "ricevuti": {r["indirizzo"].split("/")[0]: _ricevuti(conf["trunk"], r["vlan"]) for r in conf["indirizzi"]} if conf else {},
            "servizio": _servizio_attivo() if conf else None, "conflitti": sorted(leggi_conflitti()),
            "esclusi": sorted(leggi_esclusi(cartella)) if cartella else [], "chiave": impronta_chiave(percorso_chiave),
            "applicazione": {k: s.get(k) for k in ("esito", "il", "errore")}}


def leggi_conflitti(percorso: str = CONFLITTI) -> set[str]:
    try:
        with open(percorso, encoding="utf-8") as f:
            return set(f.read().split())
    except OSError:
        return set()


def applica(richiesta: str, percorso_conf: str = CONF, percorso_stato: str = STATO, percorso_conflitti: str = CONFLITTI) -> int:
    """Root: una richiesta per esecuzione. Ritorna il codice d'uscita."""
    import subprocess
    import time

    from .regole import scrivi_atomico

    def esito(e: str, errore: str = "") -> None:
        os.makedirs(os.path.dirname(percorso_stato), mode=0o755, exist_ok=True)
        scrivi_atomico(percorso_stato, json.dumps({"esito": e, "il": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "errore": errore[:300]}).encode())

    try:
        with open(richiesta, "rb") as f:
            doc = json.loads(f.read().decode("utf-8"))
    except FileNotFoundError:
        return 0
    except (OSError, ValueError):
        esito("rifiutata", "richiesta illeggibile")
        return 1
    errori = valida_scelte(doc)
    if errori:
        esito("rifiutata", "; ".join(errori))
        return 1
    try:
        with open(percorso_conf, encoding="utf-8") as f:
            vecchio = f.read()
    except OSError:
        esito("rifiutata", "esche non installate su questa sonda")
        return 1
    di_prima = {r["indirizzo"].split("/")[0] for r in (leggi_conf(percorso_conf) or {"indirizzi": []})["indirizzi"]}

    def indietro(motivo: str) -> int:
        scrivi_atomico(percorso_conf, vecchio.encode())
        subprocess.run(["systemctl", "restart", "collector-esche-rete.service", "collector-esche.service"], timeout=180)
        try:
            os.unlink(richiesta)
        except OSError:
            pass
        esito("fallita", motivo)
        return 1

    scrivi_atomico(percorso_conf, testo_conf(vecchio, doc).encode())
    for unita in ("collector-esche-rete.service", "collector-esche.service"):
        r = subprocess.run(["systemctl", "restart", unita], capture_output=True, text=True, timeout=180)
        if r.returncode != 0:
            return indietro(f"{unita}: {(r.stderr or '').strip()[-200:]}")
    # Un indirizzo nuovo già usato da un'altra macchina: non si tiene metà scelta, si torna a prima e si dice quale.
    occupati = sorted(leggi_conflitti(percorso_conflitti) - di_prima)
    if occupati:
        return indietro(f"{', '.join(occupati)} è già usato da un'altra macchina della rete")
    try:
        os.unlink(richiesta)
    except OSError:
        pass
    esito("applicata")
    return 0


if __name__ == "__main__":
    import sys
    if sys.argv[1:2] == ["applica"]:
        sys.exit(applica(os.environ.get("RICHIESTA_ESCHE", "/var/lib/collector-traffico/esche/richiesta.json")))
    print("Uso: python3 -m collector.esche applica", file=sys.stderr)
    sys.exit(2)
