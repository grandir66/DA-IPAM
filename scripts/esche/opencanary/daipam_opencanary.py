"""DA-IPAM — OpenCanary come motore delle esche (Protezione; ADR 0041; Riccardo, 08/12/2026).

Due pezzi, senza dipendenze oltre la libreria standard:

* ``Gestore``: gestore del ``logging`` di Python che OpenCanary usa come unico registro (lo dichiara la
  configurazione che scrive ``conf``). Ogni evento diventa una riga nel formato del servizio nostro
  (``scripts/esche/da-ipam-esche.mjs``) in ``<cartella>/eventi-AAAA-MM-GG.jsonl``, la stessa forma che
  ``src/lib/protezione/tentativi.ts`` legge già. OpenCanary scrive in chiaro utente e PASSWORD provati (FTP,
  login HTTP, SSH, MySQL) e gli argomenti di comandi come ``AUTH`` di Redis: qui della password restano solo
  la lunghezza e un'impronta HMAC con una chiave che non esce dalla macchina, e tutto il resto di ``logdata``
  si butta. Nessun altro registro è dichiarato: il file con le password in chiaro non nasce.
* ``conf``: ``python3 daipam_opencanary.py conf /etc/da-ipam/esche.conf`` stampa la configurazione JSON di
  OpenCanary per le esche accese. I servizi ascoltano sulle STESSE porte alte del servizio nostro (21 → 20021,
  ...): la tabella nftables ``inet daipam_esche`` ci porta le porte finte, e il processo resta senza privilegi.
  Il modulo ``portscan`` resta spento (usa iptables; qui c'è nftables).

Dal 09/12/2026 (Riccardo: «i tentativi di accesso alle relative password devono essere memorizzati»): con
``ESCHE_PASSWORD=si`` la password provata passa a DA-IPAM, che la cifra con la chiave dell'installazione; vedi
``Gestore``. Senza, resta come sopra: solo lunghezza e impronta.
"""

import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sys
from datetime import datetime, timezone

# Elenco CHIUSO: nome dell'esca → porta finta, porta alta, modulo di OpenCanary. Porte uguali a ESCHE in
# da-ipam-esche.mjs e a ESCHE_NOTE nell'esecutore (una prova le confronta). SMB non c'è: lo fa il servizio nostro.
ESCHE = {
    "ftp": {"porta": 21, "ascolta": 20021, "modulo": "ftp"},
    "telnet": {"porta": 23, "ascolta": 20023, "modulo": "telnet"},
    "ssh": {"porta": 2222, "ascolta": 22222, "modulo": "ssh"},
    "mysql": {"porta": 3306, "ascolta": 23306, "modulo": "mysql"},
    "rdp": {"porta": 3389, "ascolta": 23389, "modulo": "rdp"},
    "web": {"porta": 8081, "ascolta": 28081, "modulo": "http"},
    # Dal 09/12/2026 (Riccardo: «verificare in OpenCanary che altri protocolli possono essere presentati»).
    "git": {"porta": 9418, "ascolta": 29418, "modulo": "git"},
    "proxy": {"porta": 3128, "ascolta": 23128, "modulo": "httpproxy"},
    "mssql": {"porta": 1433, "ascolta": 21433, "modulo": "mssql"},
    "redis": {"porta": 6379, "ascolta": 26379, "modulo": "redis"},
    "vnc": {"porta": 5900, "ascolta": 25900, "modulo": "vnc"},
    "mongodb": {"porta": 27017, "ascolta": 27018, "modulo": "mongodb"},
    # Su UDP: la tabella delle esche le porta con una riga sua.
    "snmp": {"porta": 161, "ascolta": 20161, "modulo": "snmp"},
    "ntp": {"porta": 123, "ascolta": 20123, "modulo": "ntp"},
    "sip": {"porta": 5060, "ascolta": 25060, "modulo": "sip"},
    "tftp": {"porta": 69, "ascolta": 20069, "modulo": "tftp"},
}
PER_PORTA_ALTA = {v["ascolta"]: n for n, v in ESCHE.items()}

# Moduli che esistono in OpenCanary e che qui restano sempre spenti: https (443 è dell'hub), smb (vuole Samba vero:
# lo fa il servizio nostro), portscan (iptables e registro del kernel; qui c'è nftables), llmnr (manda richieste lui
# sulla rete), tcpbanner (nessun caso d'uso ancora).
SPENTI = ["https", "llmnr", "portscan", "smb", "tcpbanner"]

# Righe che dicono solo «la connessione va avanti» (versione mandata, inizio del login FTP): non sono un contatto in più.
SOLO_RUMORE = {2001, 4001}

MAX_NOME = 64


def leggi_conf_esche(testo):
    valori = {}
    for grezza in testo.split("\n"):
        riga = grezza.strip()
        if not riga or riga.startswith("#") or "=" not in riga:
            continue
        k, v = riga.split("=", 1)
        valori[k.strip()] = v.strip()
    accese = [n for n in re.split(r"[,\s]+", valori.get("ESCHE", "")) if n in ESCHE]
    if valori.get("ESCHE_MOTORE") != "opencanary":
        accese = []
    return sorted(set(accese), key=list(ESCHE).index)


def vuole_password(testo):
    """``ESCHE_PASSWORD=si``: le password provate si passano a DA-IPAM, che le cifra. Altrimenti solo l'impronta."""
    for grezza in testo.split("\n"):
        if grezza.strip() == "ESCHE_PASSWORD=si":
            return True
    return False


def configurazione(accese, nodo="da-ipam-esche", password=False):
    """La configurazione di OpenCanary: solo le esche accese, sulle porte alte, registro solo nel Gestore."""
    c = {
        "device.node_id": nodo,
        "ip.ignorelist": [],
        "logtype.ignorelist": [],
        "logger": {
            "class": "PyLogger",
            "kwargs": {"formatters": {}, "handlers": {"daipam": {"class": "daipam_opencanary.Gestore", **({"password": True} if password else {})}}},
        },
    }
    for m in SPENTI:
        c["%s.enabled" % m] = False
    for nome, v in ESCHE.items():
        m = v["modulo"]
        c["%s.enabled" % m] = nome in accese
        c["%s.port" % m] = v["ascolta"]
    # Dettagli dei moduli accesi: niente che somigli a una macchina nostra.
    c.update({
        "ftp.banner": "FTP server ready",
        "http.banner": "Apache/2.4.58 (Ubuntu)",
        "http.skin": "basicLogin",
        "ssh.version": "SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13.5",
        "telnet.banner": "",
        "telnet.honeycreds": [],
        # OpenCanary rifiuta un banner che non comincia per 3-6 («Invalid MySQL Banner», visto sul 118 l'08/12).
        "mysql.banner": "5.7.44-0ubuntu0.18.04.1",
        "httpproxy.skin": "squid",
        "mssql.version": "2019",
        "mongodb.version": "4.4.6",
        "git.max_connections": 32,
        "git.timeout": 10,
    })
    return c


def pulisci(testo):
    """Solo caratteri stampabili, tagliato: ciò che arriva da fuori finisce in un registro che qualcuno leggerà."""
    return re.sub(r"[^\x20-\x7e]", "", str(testo)).strip()[:MAX_NOME]


def pulisci_lungo(testo, quanto=2000):
    return re.sub(r"[^\x20-\x7e\n]", "", str(testo)).strip()[:quanto]


def impronta_password(chiave, password):
    if not isinstance(password, str) or password == "":
        return None
    return {"lunga": len(password.encode("utf-8")), "impronta": hmac.new(chiave, password.encode("utf-8"), hashlib.sha256).hexdigest()[:16]}


def evento_da_opencanary(dati, chiave, quando=None, con_segreto=False):
    """Una riga di OpenCanary → evento nel formato nostro, o None. ``logdata`` non passa: solo nome e impronta."""
    if not isinstance(dati, dict):
        return None
    try:
        tipo = int(dati.get("logtype", 0))
        porta_alta = int(dati.get("dst_port", -1))
    except (TypeError, ValueError):
        return None
    if tipo in SOLO_RUMORE or tipo < 2000:
        return None
    esca = PER_PORTA_ALTA.get(porta_alta)
    indirizzo = str(dati.get("src_host", "")).replace("::ffff:", "")
    if esca is None or not re.fullmatch(r"[0-9a-fA-F:.]{3,45}", indirizzo):
        return None
    quando = quando or datetime.now(timezone.utc)
    evento = {"il": quando.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (quando.microsecond // 1000), "esca": esca, "porta": ESCHE[esca]["porta"], "indirizzo": indirizzo, "tentativi": 0, "motore": "opencanary"}
    logdata = dati.get("logdata") if isinstance(dati.get("logdata"), dict) else {}
    nome = logdata.get("USERNAME")
    if isinstance(nome, str) and nome:
        evento["utente"] = pulisci(nome)
        evento["tentativi"] = 1
    segreto = password_provata(logdata)
    p = impronta_password(chiave, segreto)
    if p:
        evento["password"] = p
        evento["tentativi"] = 1
    # Con che programma ha provato (Riccardo, 09/12/2026: «con che sistema»): la versione del client SSH, lo User-Agent.
    for campo in ("REMOTEVERSION", "USERAGENT"):
        if isinstance(logdata.get(campo), str) and logdata[campo]:
            evento["cliente"] = pulisci(logdata[campo])
            break
    if con_segreto:
        return evento, segreto
    return evento


def password_provata(logdata):
    """La password in chiaro dove il modulo la dà: campo ``PASSWORD``, ``AUTH`` di Redis, quella trovata da VNC, la community SNMP."""
    p = logdata.get("PASSWORD")
    if isinstance(p, str) and p:
        return p
    if str(logdata.get("CMD", "")).upper() == "AUTH" and isinstance(logdata.get("ARGS"), str) and logdata["ARGS"]:
        return logdata["ARGS"]
    v = logdata.get("VNC Password")
    if isinstance(v, str) and v and not v.startswith("<"):
        return v
    c = logdata.get("COMMUNITY_STRING")
    if isinstance(c, (str, bytes)) and c:
        return c.decode("utf-8", "replace") if isinstance(c, bytes) else c
    return None


# Le password in attesa che DA-IPAM le cifri: un file per evento, cancellato appena letto (entro due minuti).
MAX_IN_ATTESA = 5000
MAX_PASSWORD = 256


class Gestore(logging.Handler):
    """Il registro di OpenCanary. Cartella: ``STATE_DIRECTORY`` di systemd, o ``DAIPAM_OPENCANARY_STATO``."""

    def __init__(self, cartella=None, password=False):
        super().__init__(level=logging.NOTSET)
        # Riccardo, 09/12/2026: le password provate si conservano, cifrate da DA-IPAM. Questo processo non ha la
        # chiave dell'installazione: lascia la password in un file suo (cartella 0700 dentro lo stato del servizio,
        # che fuori legge solo root) e nell'evento ne mette il nome; il giro dei tentativi la cifra e cancella il file.
        self.password = bool(password)
        self.in_attesa = 0
        self.contati = 0
        self.cartella = cartella or os.environ.get("DAIPAM_OPENCANARY_STATO") or os.environ.get("STATE_DIRECTORY") or "/var/lib/da-ipam-opencanary"
        os.makedirs(self.cartella, exist_ok=True)
        file_chiave = os.path.join(self.cartella, "chiave")
        if not os.path.exists(file_chiave):
            fd = os.open(file_chiave, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(secrets.token_bytes(32))
        with open(file_chiave, "rb") as f:
            self.chiave = f.read()

    def emit(self, record):
        try:
            dati = json.loads(record.getMessage())
        except (ValueError, TypeError):
            return  # le righe «[ERR] …» di OpenCanary e tutto ciò che non è un evento: non si scrivono
        if isinstance(dati, dict) and str(dati.get("logtype", "")).isdigit() and int(dati["logtype"]) < 2000:
            # Messaggi di OpenCanary su se stesso (avvio, «Failed to …» di un modulo): al journal, mai un evento.
            # Non vengono da fuori e non portano credenziali; senza questo un modulo che non parte sparisce muto.
            testo = dati.get("logdata")
            while isinstance(testo, dict):
                testo = testo.get("logdata", testo.get("msg", ""))
            print("daipam_opencanary: %s" % pulisci_lungo(testo), file=sys.stderr, flush=True)
            return
        esito = evento_da_opencanary(dati, self.chiave, datetime.fromtimestamp(record.created, timezone.utc), con_segreto=True)
        if esito is None:
            return
        evento, segreto = esito
        if self.password and segreto:
            nome = self.metti_in_attesa(segreto)
            if nome:
                evento["attesa"] = nome
        try:
            percorso = os.path.join(self.cartella, "eventi-%s.jsonl" % evento["il"][:10])
            fd = os.open(percorso, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o640)
            with os.fdopen(fd, "a", encoding="utf-8") as f:
                f.write(json.dumps(evento, separators=(",", ":")) + "\n")
        except OSError as e:
            print("daipam_opencanary: evento non scritto: %s" % e, file=sys.stderr)


def _metti_in_attesa(self, segreto):
    """Scrive la password in ``attesa/<nome>`` e ne dà il nome; None se la coda è piena o il disco non scrive."""
    try:
        cartella = os.path.join(self.cartella, "attesa")
        os.makedirs(cartella, mode=0o700, exist_ok=True)
        # Chi martella le esche non riempie il disco: oltre il tetto resta solo l'impronta. Si riconta ogni 200 eventi.
        if self.contati % 200 == 0:
            self.in_attesa = len(os.listdir(cartella))
        self.contati += 1
        if self.in_attesa >= MAX_IN_ATTESA:
            return None
        nome = secrets.token_hex(16)
        fd = os.open(os.path.join(cartella, nome), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(re.sub(r"[\x00-\x1f\x7f]", "", str(segreto))[:MAX_PASSWORD])
        self.in_attesa += 1
        return nome
    except OSError as e:
        print("daipam_opencanary: password non messa in attesa: %s" % e, file=sys.stderr)
        return None


Gestore.metti_in_attesa = _metti_in_attesa


def main(argv):
    if len(argv) == 3 and argv[1] == "conf":
        with open(argv[2], encoding="utf-8") as f:
            testo = f.read()
        print(json.dumps(configurazione(leggi_conf_esche(testo), password=vuole_password(testo)), indent=2, sort_keys=True))
        return 0
    print("Uso: daipam_opencanary.py conf <esche.conf>", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
