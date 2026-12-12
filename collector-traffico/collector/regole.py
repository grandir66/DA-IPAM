"""Regole di Suricata scelte da IPAM: validazione, file generati, applicazione (root), firme per `/v1/firme`.

Chi fa cosa (separazione dei privilegi, 09/12/2026):
- l'API (utente `collector`) valida il documento e lo scrive in `regole/richiesta.json`: non lancia niente. È l'UNICO
  file che sta in una cartella scrivibile da `collector`;
- root NON scrive mai in una cartella scrivibile da `collector` (un collegamento simbolico messo lì prima di un `chmod`
  per percorso farebbe cambiare i permessi di un file di sistema): lo stato (`stato.json`) sta in `/var/lib/collector-regole/`
  (root:root 755), il file di blocco in `/run`, i file generati sotto `/etc/collector-traffico/suricata/`. `richiesta.json`
  si apre dal descrittore della cartella, senza seguire collegamenti, e i byte validati sono quelli usati;
- l'applicatore (root, `suricata-regole-applica.service`, svegliato da `.path`) RILEGGE e RI-VALIDA la richiesta (non si
  fida di ciò che ha scritto l'altro utente), genera i file in una cartella temporanea, lancia `suricata-update` e
  `suricata -T`; solo se la prova passa mette la cartella al posto di quella viva e RIAVVIA Suricata (mai ricarica a caldo:
  il 09/12 la ricarica fece salire le anomalie di flusso di cento volte). Se qualcosa fallisce le regole di prima tornano.
- Nessuna stringa del documento arriva a una shell: i comandi sono liste di argomenti (`subprocess.run([...])`), i valori
  del documento finiscono solo dentro file, già validati.

Solo libreria standard. Uso da riga di comando (root): `python3 -m collector.regole applica | scaricato`.
"""
from __future__ import annotations

import contextlib
import fcntl
import hashlib
import ipaddress
import json
import os
import pwd
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field

MAX_CORPO = 1024 * 1024
FONTI_AMMESSE = ("et/open", "sslbl/ssl-fp-blacklist", "sslbl/ja3-fingerprints", "oisf/trafficid", "stamus/lateral",
                 "ptrules/open", "threatdefence/agentic")
# Fonti che NON stanno nell'indice di OISF (12/12/2026: threatdefence/agentic, regole sugli strumenti di attacco con agenti
# IA, licenza MIT): `enable-source` non le trova. Si accendono con `add-source <nome> <url>` e si spengono con
# `remove-source` (tolgono anche il file `.disabled`, così una riaccensione riparte pulita). L'indirizzo è fisso nel codice,
# mai preso dal documento.
FONTI_ESTERNE = {
    "threatdefence/agentic":
        "https://github.com/ThreatDefence/agentic-attack-detections/releases/latest/download/agentic-attack-detections.rules",
}
CHIAVI = frozenset(("versione", "home_net", "fonti", "spente", "accese", "soglie", "soppressioni", "nostre"))
MAX_SPENTE = 5000
MAX_SOGLIE = 2000
MAX_NOSTRE = 200
MAX_RETI = 1000
SID_NOSTRI = (1_000_000, 1_999_999)

# Tempi (secondi). Il caso peggiore di UNA richiesta: attesa del blocco (aggiorna-regole.sh lo tiene fino a ~900 s: scarica
# 600 + prova 180 + riavvio 60) + elenco fonti + accensione di tutte e 7 le fonti + suricata-update + prova (-T -v)
# + ripristino delle 7 fonti. Il riavvio (60) non si somma al ripristino: uno esclude l'altro.
T_FONTE = 30
T_UPDATE = 600
T_PROVA = 180
T_RIAVVIO = 60
ATTESA_BLOCCO_S = 900
PEGGIORE_CASO_S = ATTESA_BLOCCO_S + T_FONTE + len(FONTI_AMMESSE) * T_FONTE + T_UPDATE + T_PROVA + len(FONTI_AMMESSE) * T_FONTE
# `TimeoutStartSec` di suricata-regole-applica.service: una sola costante (una prova ne verifica l'unità).
TIMEOUT_UNITA_S = 2400
# Un `in_applicazione` più vecchio di così è un'applicazione morta: SEMPRE oltre il timeout dell'unità, così una
# applicazione viva non si legge mai come interrotta.
INTERROTTA_DOPO_S = TIMEOUT_UNITA_S + 300

# Solo ASCII e `fullmatch`: `$` accetta un a capo finale e `\d` le cifre Unicode (un sid «١٢٣» non è un sid).
_A = re.ASCII
_SID = re.compile(r"\d{1,10}", _A)
_GRUPPO = re.compile(r"group:[A-Za-z0-9._-]{1,80}", _A)
_PROIBITI = re.compile(r"\b(lua|luajit|dataset|datarep)\s*:|filestore", re.IGNORECASE | _A)
_CONTROLLO = re.compile(r"[\x00-\x1f\x7f]", _A)
_SID_REGOLA = re.compile(r"(?<![A-Za-z0-9_])sid\s*:\s*(\d+)\s*;", re.IGNORECASE | _A)
_SID_QUALSIASI = re.compile(r"(?<![A-Za-z0-9_])sid\s*:", re.IGNORECASE | _A)
_REV_REGOLA = re.compile(r"(?<![A-Za-z0-9_])rev\s*:\s*\d+\s*;", re.IGNORECASE | _A)
_FONTE_ELENCO = re.compile(r"\s*-\s+([A-Za-z0-9._/-]+)\s*(?::.*)?", _A)
_CONTEGGI = re.compile(r"(\d+)\s+rules successfully loaded,\s*(\d+)\s+rules failed", re.IGNORECASE)
_RIGA_ERRORE = re.compile(r"^(E|Error)|Error:|<Error>")

SURICATA_UPDATE = "/usr/bin/suricata-update"
SURICATA = "/usr/bin/suricata"
SYSTEMCTL = "/usr/bin/systemctl"


@dataclass
class Percorsi:
    conf: str = "/etc/collector-traffico"
    dati: str = "/var/lib/collector-traffico"
    file_regole: str = "/var/lib/suricata/rules/suricata.rules"
    suricata_yaml: str = "/etc/suricata/suricata.yaml"
    lock: str = "/run/collector-regole.lock"
    stato_dir: str = "/var/lib/collector-regole"   # di root (755): qui scrive l'applicatore, mai in `regole/`
    proprietari: tuple | None = None               # chi può aver scritto richiesta.json: root e `collector`
    cartella_regole: str = field(init=False)
    richiesta: str = field(init=False)
    stato: str = field(init=False)
    serie: str = field(init=False)
    scelte: str = field(init=False)

    def __post_init__(self) -> None:
        self.cartella_regole = os.path.join(self.dati, "regole")
        self.richiesta = os.path.join(self.cartella_regole, "richiesta.json")
        self.stato = os.path.join(self.stato_dir, "stato.json")
        if self.proprietari is None:
            ammessi = {0, os.geteuid()}
            try:
                ammessi.add(pwd.getpwnam("collector").pw_uid)
            except KeyError:
                pass
            self.proprietari = tuple(sorted(ammessi))
        self.serie = os.path.join(self.conf, "suricata")
        self.scelte = os.path.join(self.serie, "scelte")


# ---------------------------------------------------------------- validazione

def _breve(x: object) -> str:
    return repr(x)[:40]


def _intero(v: object, minimo: int, massimo: int) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and minimo <= v <= massimo


def _rete(x: object, ammetti_zero: bool = False) -> ipaddress.IPv4Network | ipaddress.IPv6Network | None:
    if not isinstance(x, str) or not x or len(x) > 60 or x != x.strip():
        return None
    try:
        r = ipaddress.ip_network(x, strict=False)
    except ValueError:
        return None
    if r.prefixlen == 0 and not ammetti_zero:
        return None
    return r


def valida(documento: object) -> list[str]:
    """Gli errori del documento (elenco vuoto = buono). Non scrive e non lancia niente."""
    if not isinstance(documento, dict):
        return ["il documento non è un oggetto"]
    err: list[str] = []
    for k in documento:
        if k not in CHIAVI:
            err.append(f"chiave sconosciuta: {_breve(k)}")
    for k in sorted(CHIAVI - documento.keys()):
        err.append(f"manca la chiave {k}")
    if err:
        return err
    if not _intero(documento["versione"], 1, 2**53):
        err.append("versione: serve un intero maggiore di zero")

    reti = documento["home_net"]
    if not isinstance(reti, list) or not reti:
        err.append("home_net: serve un elenco non vuoto")
    elif len(reti) > MAX_RETI:
        err.append(f"home_net: al massimo {MAX_RETI} reti")
    else:
        for x in reti:
            if _rete(x) is None:
                err.append(f"home_net: rete non valida o troppo larga ({_breve(x)})")

    fonti = documento["fonti"]
    if not isinstance(fonti, list) or not fonti:
        err.append("fonti: serve un elenco non vuoto")
    else:
        for f in fonti:
            if not isinstance(f, str) or f not in FONTI_AMMESSE:
                err.append(f"fonti: fonte non ammessa ({_breve(f)})")

    insiemi: dict[str, set[str]] = {}
    for nome in ("spente", "accese"):
        voci = documento[nome]
        if not isinstance(voci, list):
            err.append(f"{nome}: serve un elenco")
            continue
        if len(voci) > MAX_SPENTE:
            err.append(f"{nome}: al massimo {MAX_SPENTE} voci")
            continue
        for v in voci:
            # Solo un numero di sid o `group:<file>`: niente `re:` (un'espressione regolare scelta da fuori
            # potrebbe spegnere tutto, o essere lenta).
            if not isinstance(v, str) or not (_SID.fullmatch(v) or _GRUPPO.fullmatch(v)):
                err.append(f"{nome}: voce non ammessa ({_breve(v)}): solo un sid o group:<file>")
        insiemi[nome] = {v for v in voci if isinstance(v, str)}
    if len(insiemi) == 2 and insiemi["spente"] & insiemi["accese"]:
        err.append("spente e accese: la stessa voce è in tutte e due")

    soglie = documento["soglie"]
    if not isinstance(soglie, list) or len(soglie) > MAX_SOGLIE:
        err.append(f"soglie: serve un elenco di al massimo {MAX_SOGLIE} voci")
    else:
        for s in soglie:
            if (not isinstance(s, dict) or set(s) != {"sid", "tipo", "per", "volte", "secondi"}
                    or not _intero(s["sid"], 1, 4294967295) or s["tipo"] not in ("limit", "threshold", "both")
                    or s["per"] not in ("by_src", "by_dst") or not _intero(s["volte"], 1, 100000)
                    or not _intero(s["secondi"], 1, 86400)):
                err.append(f"soglie: voce non valida ({_breve(s)})")
    sopp = documento["soppressioni"]
    if not isinstance(sopp, list) or len(sopp) > MAX_SOGLIE:
        err.append(f"soppressioni: serve un elenco di al massimo {MAX_SOGLIE} voci")
    else:
        for s in sopp:
            if (not isinstance(s, dict) or set(s) != {"sid", "per", "ip"} or not _intero(s["sid"], 1, 4294967295)
                    or s["per"] not in ("by_src", "by_dst") or _rete(s["ip"], ammetti_zero=False) is None):
                err.append(f"soppressioni: voce non valida ({_breve(s)})")

    nostre = documento["nostre"]
    if not isinstance(nostre, list) or len(nostre) > MAX_NOSTRE:
        err.append(f"nostre: serve un elenco di al massimo {MAX_NOSTRE} regole")
    else:
        visti: set[int] = set()
        for r in nostre:
            motivo = _errore_regola(r)
            if motivo:
                err.append(f"nostre: {motivo}")
                continue
            sid = int(_SID_REGOLA.search(r).group(1))  # type: ignore[union-attr]
            if sid in visti:
                err.append(f"nostre: sid {sid} ripetuto")
            visti.add(sid)
    return err


def _errore_regola(r: object) -> str:
    if not isinstance(r, str):
        return "una regola non è un testo"
    if len(r) > 4000:
        return "regola più lunga di 4000 caratteri"
    if _CONTROLLO.search(r):
        return "regola su più righe o con caratteri di controllo"
    if not r.startswith("alert ") or not r.endswith(")"):
        return f"la regola deve cominciare con «alert » e finire con «)» ({_breve(r)})"
    if _PROIBITI.search(r):
        return "regola con lua, luajit, dataset, datarep o filestore"
    if len(_SID_QUALSIASI.findall(r)) != 1:
        return "serve esattamente un sid"
    m = _SID_REGOLA.search(r)
    if not m or not SID_NOSTRI[0] <= int(m.group(1)) <= SID_NOSTRI[1]:
        return f"il sid deve stare fra {SID_NOSTRI[0]} e {SID_NOSTRI[1]}"
    if not _REV_REGOLA.search(r):
        return "manca rev"
    return ""


# ---------------------------------------------------------------- file generati

def _canoniche(reti: list[str]) -> list[str]:
    return [str(ipaddress.ip_network(x, strict=False)) for x in reti]


# Un file incluso SOSTITUISCE l'intero nodo `vars` di suricata.yaml: se qui manca una variabile, le regole che
# la usano non si caricano (prova del 09/12: senza EXTERNAL_NET 44.653 regole fallite). Quindi si riscrive tutto
# il blocco di serie di Suricata 8, e di nostro cambia solo HOME_NET.
_VARS_DI_SERIE = """    EXTERNAL_NET: "!$HOME_NET"
    HTTP_SERVERS: "$HOME_NET"
    SMTP_SERVERS: "$HOME_NET"
    SQL_SERVERS: "$HOME_NET"
    DNS_SERVERS: "$HOME_NET"
    TELNET_SERVERS: "$HOME_NET"
    AIM_SERVERS: "$EXTERNAL_NET"
    DC_SERVERS: "$HOME_NET"
    DNP3_SERVER: "$HOME_NET"
    DNP3_CLIENT: "$HOME_NET"
    MODBUS_CLIENT: "$HOME_NET"
    MODBUS_SERVER: "$HOME_NET"
    ENIP_CLIENT: "$HOME_NET"
    ENIP_SERVER: "$HOME_NET"
  port-groups:
    HTTP_PORTS: "80"
    SHELLCODE_PORTS: "!80"
    ORACLE_PORTS: 1521
    SSH_PORTS: 22
    DNP3_PORTS: 20000
    MODBUS_PORTS: 502
    FILE_DATA_PORTS: "[$HTTP_PORTS,110,143]"
    FTP_PORTS: 21
    GENEVE_PORTS: 6081
    VXLAN_PORTS: 4789
    TEREDO_PORTS: 3544
    SIP_PORTS: "[5060, 5061]"
"""


def yaml_scelte(home_net: list[str], file_soglie: str) -> str:
    """Il file YAML incluso da Suricata. Solo reti già passate per `ipaddress` e un percorso nostro."""
    return ("%YAML 1.1\n---\n# Generato dall'applicatore delle regole: non si modifica a mano.\n"
            "vars:\n  address-groups:\n"
            f'    HOME_NET: "[{",".join(_canoniche(home_net))}]"\n'
            + _VARS_DI_SERIE +
            f"threshold-file: {file_soglie}\n")


def testo_soglie(documento: dict) -> str:
    righe = ["# Generato dall'applicatore delle regole: non si modifica a mano."]
    for s in documento["soglie"]:
        righe.append(f"threshold gen_id 1, sig_id {s['sid']}, type {s['tipo']}, track {s['per']}, "
                     f"count {s['volte']}, seconds {s['secondi']}")
    for s in documento["soppressioni"]:
        righe.append(f"suppress gen_id 1, sig_id {s['sid']}, track {s['per']}, ip {_canoniche([s['ip']])[0]}")
    return "\n".join(righe) + "\n"


def _elenco(voci: list[str]) -> str:
    return "# Generato dall'applicatore delle regole: non si modifica a mano.\n" + "".join(
        f"{v}\n" for v in sorted(set(voci)))


def genera(documento: dict, cartella: str, cartella_finale: str) -> None:
    """Scrive in `cartella` (temporanea) i file della scelta. `home_net.yaml` punta alle soglie di `cartella_finale`
    (dove la cartella andrà a stare); `home_net.prova.yaml` punta a quelle di `cartella`, per `suricata -T`."""
    os.makedirs(cartella, mode=0o755, exist_ok=True)

    def scrivi(nome: str, testo: str) -> None:
        with open(os.path.join(cartella, nome), "w", encoding="utf-8") as f:
            f.write(testo)
        os.chmod(os.path.join(cartella, nome), 0o644)

    scrivi("disable.conf", _elenco(documento["spente"]))
    scrivi("enable.conf", _elenco(documento["accese"]))
    scrivi("modify.conf", "# Nessuna modifica dal documento: quelle di serie restano sempre applicate.\n")
    scrivi("threshold.config", testo_soglie(documento))
    scrivi("nostre.rules", "".join(f"{r}\n" for r in documento["nostre"]))
    scrivi("home_net.yaml", yaml_scelte(documento["home_net"], os.path.join(cartella_finale, "threshold.config")))
    scrivi("home_net.prova.yaml", yaml_scelte(documento["home_net"], os.path.join(cartella, "threshold.config")))
    scrivi("versione", f"{documento['versione']}\n")


# ---------------------------------------------------------------- stato

STATO_VUOTO = {"versione_chiesta": None, "versione_applicata": None, "applicata_il": None, "caricate": None,
               "fallite": None, "errore": None, "ultimo_scaricamento": None, "in_applicazione": False}


def ora_utc(epoca: float | None = None) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(epoca))


def scrivi_atomico(percorso: str, dati: bytes, permessi: int = 0o644) -> None:
    """File temporaneo (nome casuale, O_EXCL) nella stessa cartella e `os.replace`: mai un file scritto a metà.
    I permessi si danno sul DESCRITTORE (`fchmod`), mai per percorso: chi scrive in una cartella altrui non può
    sostituire il temporaneo con un collegamento prima del cambio. Root lo usa solo in cartelle di root."""
    cartella = os.path.dirname(percorso)
    fd, tmp = tempfile.mkstemp(dir=cartella, prefix=".tmp-")
    try:
        try:
            os.fchmod(fd, permessi)
        except BaseException:
            os.close(fd)
            raise
        with os.fdopen(fd, "wb") as f:
            f.write(dati)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, percorso)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _leggi_file_limitato(percorso: str, dir_fd: int | None = None) -> bytes | None:
    """Apre senza seguire collegamenti e senza bloccarsi (una FIFO non ferma nessuno), `fstat` sul descrittore, solo un
    file regolare di al massimo 1 MB; legge da quel descrittore una volta sola. None se il file non c'è.
    Solleva OSError/ErroreApplicazione negli altri casi."""
    try:
        fd = os.open(percorso, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dir_fd)
    except FileNotFoundError:
        return None
    with os.fdopen(fd, "rb") as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode):
            raise ErroreApplicazione("non è un file regolare")
        if st.st_size > MAX_CORPO:
            raise ErroreApplicazione("oltre 1 MB")
        dati = f.read(MAX_CORPO + 1)
    if len(dati) > MAX_CORPO:
        raise ErroreApplicazione("oltre 1 MB")
    return dati


def leggi_stato(percorso: str) -> dict:
    """Lo stato (valori nulli se il file non c'è). Un file illeggibile o rotto dà lo stato vuoto con l'errore dichiarato,
    non un «tutto bene» e non un blocco."""
    rotto = {**STATO_VUOTO, "errore": "stato.json illeggibile"}
    try:
        dati = _leggi_file_limitato(percorso)
        if dati is None:
            return dict(STATO_VUOTO)
        v = json.loads(dati.decode("utf-8"))
    except (OSError, ValueError, RecursionError, ErroreApplicazione):
        return rotto
    if not isinstance(v, dict):
        return rotto
    return {**STATO_VUOTO, **v}


def stato_pubblico(stato: dict) -> dict:
    """Solo i campi del contratto (la somma di controllo della richiesta resta interna)."""
    return {k: stato.get(k) for k in STATO_VUOTO}


def _morta(percorso: str, adesso: float | None = None) -> bool:
    """`in_applicazione` da più di INTERROTTA_DOPO_S (o non misurabile): l'applicazione non c'è più."""
    try:
        eta = (time.time() if adesso is None else adesso) - os.path.getmtime(percorso)
    except OSError:
        return True
    return eta > INTERROTTA_DOPO_S


MSG_INTERROTTA = "interrotta: l'applicazione non è finita"


def in_corso(percorso: str, adesso: float | None = None) -> bool:
    """Un'applicazione sta girando davvero: `in_applicazione` e il file toccato da meno di INTERROTTA_DOPO_S."""
    return bool(leggi_stato(percorso).get("in_applicazione")) and not _morta(percorso, adesso)


def stato_visto(percorso: str, adesso: float | None = None) -> dict:
    """Lo stato come lo racconta l'API (che non può scrivere nella cartella di root): un `in_applicazione` morto si
    legge già come errore «interrotta», anche se l'applicatore non è ancora passato a correggere il file."""
    s = leggi_stato(percorso)
    if s.get("in_applicazione") and _morta(percorso, adesso):
        s.update(in_applicazione=False, errore=MSG_INTERROTTA)
    return s


def chiudi_interrotta(percorso: str, adesso: float | None = None) -> bool:
    """La macchina è ripartita a metà e `in_applicazione` sarebbe `true` per sempre: oltre INTERROTTA_DOPO_S si scrive
    l'errore «interrotta». Solo l'applicatore (root, cartella di root). Ritorna True se ha corretto."""
    s = leggi_stato(percorso)
    if not s.get("in_applicazione") or not _morta(percorso, adesso):
        return False
    s.update(in_applicazione=False, errore=MSG_INTERROTTA)
    scrivi_atomico(percorso, json.dumps(s, separators=(",", ":")).encode())
    return True


def _salva_stato(p: Percorsi, s: dict) -> None:
    scrivi_atomico(p.stato, json.dumps(s, separators=(",", ":")).encode())


def prepara_cartella_stato(p: Percorsi) -> None:
    """La cartella di root dove sta lo stato: la crea (755) se manca e rifiuta un collegamento o una cartella
    scrivibile da altri (o, da root, non di root)."""
    os.makedirs(p.stato_dir, mode=0o755, exist_ok=True)
    st = os.lstat(p.stato_dir)
    if not stat.S_ISDIR(st.st_mode):
        raise ErroreApplicazione(f"{p.stato_dir} non è una cartella vera (collegamento?)")
    if st.st_mode & 0o022 or (os.geteuid() == 0 and st.st_uid != 0):
        raise ErroreApplicazione(f"{p.stato_dir} non è una cartella di root non scrivibile da altri")


# ---------------------------------------------------------------- applicazione (root)

class ErroreApplicazione(Exception):
    pass


class Interrotta(ErroreApplicazione):
    """SIGTERM/SIGINT durante l'applicazione."""


_PROTETTO = False


@contextlib.contextmanager
def _protetto():
    """Tratti che non si interrompono (sostituzione della cartella viva, riavvio, ripristino): un segnale arrivato qui
    non fa niente, l'applicazione finisce e l'unità, scaduto il tempo, la ferma comunque."""
    global _PROTETTO
    prima, _PROTETTO = _PROTETTO, True
    try:
        yield
    finally:
        _PROTETTO = prima


@contextlib.contextmanager
def gestisci_segnali():
    """SIGTERM e SIGINT sollevano `Interrotta` dove l'applicazione si trova: i rami di fallimento rimettono le regole e
    le fonti di prima (subprocess.run ferma da sé il comando figlio) e lo stato dice «interrotta»."""
    def gestore(_n, _frame):
        if not _PROTETTO:
            raise Interrotta("interrotta: applicazione fermata da un segnale")

    vecchi = {s: signal.signal(s, gestore) for s in (signal.SIGTERM, signal.SIGINT)}
    try:
        yield
    finally:
        for s, v in vecchi.items():
            signal.signal(s, v)


def _esegui(esegui, comando: list[str], timeout: int):
    try:
        return esegui(comando, capture_output=True, text=True, timeout=timeout, shell=False)
    except (OSError, subprocess.SubprocessError) as e:
        raise ErroreApplicazione(f"{os.path.basename(comando[0])}: {type(e).__name__}") from e


def _righe_errore(testo: str) -> str:
    righe = [r.strip() for r in testo.splitlines() if _RIGA_ERRORE.search(r.strip())]
    if not righe:
        righe = [r.strip() for r in testo.splitlines() if r.strip()][-5:]
    return "\n".join(righe[-10:])[:500]


def _unisci(destinazione: str, *file: str) -> None:
    with open(destinazione, "w", encoding="utf-8") as out:
        for f in file:
            if os.path.isfile(f):
                with open(f, encoding="utf-8") as src:
                    out.write(src.read().rstrip("\n") + "\n")


def leggi_richiesta(p: Percorsi) -> bytes | None:
    """Rilegge la richiesta scritta dall'altro utente. `regole/` deve essere una cartella vera (`lstat`, poi aperta con
    O_NOFOLLOW|O_DIRECTORY: la si tiene per descrittore, così non si può sostituire fra il controllo e l'uso);
    `richiesta.json` si apre da lì con O_NOFOLLOW|O_NONBLOCK, `fstat` sul descrittore: file regolare, di root o di
    `collector`, al massimo 1 MB; si legge una volta sola (i byte validati sono quelli usati). None se non c'è."""
    try:
        st = os.lstat(p.cartella_regole)
    except FileNotFoundError:
        return None
    except OSError as e:
        raise ErroreApplicazione("regole/ non leggibile") from e
    if not stat.S_ISDIR(st.st_mode):
        raise ErroreApplicazione("regole/ non è una cartella vera (collegamento?)")
    try:
        dfd = os.open(p.cartella_regole, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError as e:
        raise ErroreApplicazione("regole/ non apribile (collegamento?)") from e
    try:
        try:
            fd = os.open("richiesta.json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dfd)
        except FileNotFoundError:
            return None
        except OSError as e:
            raise ErroreApplicazione("richiesta.json non apribile (collegamento?)") from e
        with os.fdopen(fd, "rb") as f:
            fs = os.fstat(f.fileno())
            if not stat.S_ISREG(fs.st_mode):
                raise ErroreApplicazione("richiesta.json non è un file regolare")
            if fs.st_uid not in p.proprietari:
                raise ErroreApplicazione("richiesta.json di un proprietario non ammesso")
            if fs.st_size > MAX_CORPO:
                raise ErroreApplicazione("richiesta.json oltre 1 MB")
            dati = f.read(MAX_CORPO + 1)
        if len(dati) > MAX_CORPO:
            raise ErroreApplicazione("richiesta.json oltre 1 MB")
        return dati
    finally:
        os.close(dfd)


def _versione_viva(p: Percorsi) -> int:
    try:
        with open(os.path.join(p.scelte, "versione"), encoding="utf-8") as f:
            return int(f.read().strip())
    except (OSError, ValueError):
        return 0


def fonti_accese(esegui) -> set[str] | None:
    """Le fonti accese ora, da `suricata-update list-enabled-sources`. None se l'uscita non si riconosce (esito diverso
    da 0, niente intestazione «Enabled sources», una riga d'elenco in forma strana): meglio non sapere che indovinare."""
    r = _esegui(esegui, [SURICATA_UPDATE, "list-enabled-sources"], T_FONTE)
    if r.returncode != 0:
        return None
    righe = ((r.stdout or "") + "\n" + (r.stderr or "")).splitlines()
    if not any(re.match(r"\s*(enabled sources|no enabled sources)", x, re.IGNORECASE) for x in righe):
        return None
    fuori: set[str] = set()
    for x in righe:
        if x.lstrip().startswith("-"):
            m = _FONTE_ELENCO.fullmatch(x)
            if not m:
                return None
            fuori.add(m.group(1))
    return fuori


def comando_fonte(azione: str, fonte: str) -> list[str]:
    """Il comando di suricata-update che accende (`enable-source`) o spegne (`disable-source`) una fonte. Per le fonti fuori
    dall'indice di OISF (FONTI_ESTERNE) diventano `add-source --no-checksum <nome> <url>` e `remove-source <nome>`:
    il rilascio su GitHub non pubblica un `.md5` accanto al file."""
    url = FONTI_ESTERNE.get(fonte)
    if url is None:
        return [SURICATA_UPDATE, azione, fonte]
    if azione == "enable-source":
        return [SURICATA_UPDATE, "add-source", "--no-checksum", fonte, url]
    return [SURICATA_UPDATE, "remove-source", fonte]


def _cambia_fonte(esegui, azione: str, fonte: str) -> None:
    r = _esegui(esegui, comando_fonte(azione, fonte), T_FONTE)
    if r.returncode != 0:
        raise ErroreApplicazione(f"{azione} {fonte}: {_righe_errore((r.stdout or '') + (r.stderr or ''))}")


def _applica_documento(p: Percorsi, doc: dict, esegui, stato: dict) -> tuple[int | None, int | None]:
    """Genera, prova, e solo se la prova passa mette al posto della cartella viva e riavvia. Ritorna (caricate, fallite).
    Qualunque fallimento (anche un segnale) solleva ErroreApplicazione DOPO aver rimesso il file di regole e le fonti di
    prima. Tutti i file temporanei stanno sotto `p.serie` (di root), mai nella cartella dati."""
    nuova = p.scelte + ".nuova"
    precedente = p.scelte + ".prec"
    shutil.rmtree(nuova, ignore_errors=True)
    lavoro = tempfile.mkdtemp(prefix="applica-", dir=p.serie)
    copia = os.path.join(lavoro, "suricata.rules.prima")
    avevo = os.path.isfile(p.file_regole)
    cambiate: list[tuple[str, str]] = []  # (azione, fonte) riuscite: le inverse le riportano com'erano
    avvisi: list[str] = []

    def ripristina() -> str:
        """Rimette fonti e file di regole di prima (o toglie il file, se non c'era). La cartella viva non si è toccata.
        Ritorna i problemi incontrati (testo vuoto = tutto rimesso)."""
        problemi: list[str] = []
        with _protetto():
            for azione, fonte in reversed(cambiate):
                inversa = "disable-source" if azione == "enable-source" else "enable-source"
                try:
                    _cambia_fonte(esegui, inversa, fonte)
                except ErroreApplicazione as e:
                    problemi.append(f"fonte {fonte} non riportata ({str(e)[:100]})")
            try:
                if avevo:
                    tmp = p.file_regole + ".ripristino"
                    shutil.copy2(copia, tmp)
                    os.replace(tmp, p.file_regole)
                elif os.path.exists(p.file_regole):
                    os.unlink(p.file_regole)
            except OSError as e:
                problemi.append(f"file di regole non rimesso ({type(e).__name__})")
        return "; ".join(problemi)

    def fallisci(e: BaseException) -> None:
        problemi = ripristina()
        if problemi and isinstance(e, ErroreApplicazione):
            raise type(e)(f"{e}; {problemi}") from e

    try:
        genera(doc, nuova, p.scelte)
        if avevo:
            shutil.copy2(p.file_regole, copia)
        try:
            # i file di suricata-update sono uno per tipo: quelli di serie e quelli del documento si uniscono
            disable = os.path.join(lavoro, "disable.conf")
            modify = os.path.join(lavoro, "modify.conf")
            _unisci(disable, os.path.join(p.serie, "disable.conf"), os.path.join(nuova, "disable.conf"))
            _unisci(modify, os.path.join(p.serie, "modify.conf"), os.path.join(nuova, "modify.conf"))
            # Solo le fonti che cambiano; ogni esito diverso da 0 è un fallimento (niente filtri sul testo).
            volute = set(doc["fonti"])
            prima = fonti_accese(esegui)
            if prima is None:
                # elenco sconosciuto: si accendono tutte le chieste (un esito 0 le dà per accese) e non si spegne niente
                da_accendere, da_spegnere = sorted(volute), []
                if set(FONTI_AMMESSE) - volute:
                    avvisi.append("elenco delle fonti accese non riconosciuto: le fonti non chieste non sono state spente")
            else:
                da_accendere = sorted(volute - prima)
                da_spegnere = sorted((set(FONTI_AMMESSE) - volute) & prima)
            for azione, fonte in [("enable-source", f) for f in da_accendere] + [("disable-source", f) for f in da_spegnere]:
                _cambia_fonte(esegui, azione, fonte)
                if prima is not None:  # con l'elenco sconosciuto non si sa com'era: niente da invertire
                    cambiate.append((azione, fonte))
            comando = [SURICATA_UPDATE, "--no-reload", "--disable-conf", disable, "--modify-conf", modify,
                       "--enable-conf", os.path.join(nuova, "enable.conf")]
            if doc["nostre"]:
                comando += ["--local", os.path.join(nuova, "nostre.rules")]
            r = _esegui(esegui, comando, T_UPDATE)
            if r.returncode != 0:
                raise ErroreApplicazione("suricata-update: " + _righe_errore((r.stdout or "") + (r.stderr or "")))
            stato["ultimo_scaricamento"] = ora_utc()
            # `-v`: senza, `suricata -T` non stampa la riga dei conteggi («N rules successfully loaded, M rules failed»)
            r = _esegui(esegui, [SURICATA, "-T", "-v", "-c", p.suricata_yaml, "--include", os.path.join(p.serie, "sonda.yaml"),
                                 "--include", os.path.join(nuova, "home_net.prova.yaml")], T_PROVA)
            uscita = (r.stdout or "") + (r.stderr or "")
            if r.returncode != 0:
                raise ErroreApplicazione("suricata -T: " + _righe_errore(uscita))
        except BaseException as e:
            fallisci(e)
            raise
        m = _CONTEGGI.search(uscita)
        caricate, fallite = (int(m.group(1)), int(m.group(2))) if m else (None, None)  # fallite > 0 non è un fallimento
        with _protetto():
            try:
                os.unlink(os.path.join(nuova, "home_net.prova.yaml"))
                # La prova è passata: la cartella nuova prende il posto della viva (due rinomine; se la macchina riparte fra
                # le due, `ripristina_cartella` rimette la precedente all'avvio dell'applicatore).
                shutil.rmtree(precedente, ignore_errors=True)
                if os.path.isdir(p.scelte):
                    os.rename(p.scelte, precedente)
                os.rename(nuova, p.scelte)
            except BaseException as e:
                try:
                    fallisci(e)
                finally:
                    ripristina_cartella(p)
                raise
            shutil.rmtree(precedente, ignore_errors=True)
            r = _esegui(esegui, [SYSTEMCTL, "restart", "suricata-collector.service"], T_RIAVVIO)
            if r.returncode != 0:
                # Le regole nuove sono già quelle vive (valgono anche al prossimo avvio): si dice che il riavvio non è andato.
                avvisi.append("riavvio di suricata-collector fallito: " + _righe_errore((r.stdout or "") + (r.stderr or "")))
        if avvisi:
            stato["errore"] = "; ".join(avvisi)[:500]
        return caricate, fallite
    finally:
        shutil.rmtree(lavoro, ignore_errors=True)
        shutil.rmtree(nuova, ignore_errors=True)


def ripristina_cartella(p: Percorsi) -> None:
    """Fra le due rinomine la macchina è ripartita: manca la viva e c'è la precedente, che era l'ultima provata."""
    if not os.path.isdir(p.scelte) and os.path.isdir(p.scelte + ".prec"):
        os.rename(p.scelte + ".prec", p.scelte)


def applica(p: Percorsi, esegui=subprocess.run) -> list[dict]:
    """UNA richiesta per esecuzione, un'applicazione alla volta (flock). Ritorna gli stati scritti (zero o uno).

    Contratto di rimando: l'impronta della richiesta (`richiesta_sha256`) si salva come «già trattata» solo dopo
    un'applicazione RIUSCITA o un rifiuto di VALIDAZIONE. Dopo un fallimento di rete, di scarica o di `suricata -T` la
    stessa richiesta rimandata si riprova. Se una richiesta nuova arriva mentre l'unità gira, l'API la rifiuta (409,
    `in_applicazione`) e IPAM, che rilegge lo stato, la rimanda."""
    prepara_cartella_stato(p)
    os.makedirs(os.path.dirname(p.lock) or ".", exist_ok=True)
    with open(p.lock, "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # in attesa: chi arriva dopo trova la richiesta più recente
        ripristina_cartella(p)
        chiudi_interrotta(p.stato)
        stato = leggi_stato(p.stato)
        try:
            dati = leggi_richiesta(p)
        except ErroreApplicazione as e:
            stato.update(errore=str(e), in_applicazione=False)
            _salva_stato(p, stato)
            return [stato]
        if dati is None:
            return []
        impronta = hashlib.sha256(dati).hexdigest()
        if impronta == stato.get("richiesta_sha256"):
            return []  # già trattata (riuscita o rifiutata): una richiesta nuova ha un altro contenuto
        try:
            doc = json.loads(dati.decode("utf-8"))
        except (ValueError, RecursionError):
            doc = None
        errori = valida(doc) if doc is not None else ["richiesta.json non è JSON"]
        if isinstance(doc, dict) and isinstance(doc.get("versione"), int) and not isinstance(doc["versione"], bool):
            stato["versione_chiesta"] = doc["versione"]
        if not errori and doc["versione"] <= _versione_viva(p):
            errori = ["versione non maggiore di quella già applicata"]
        if errori:
            stato.update(errore="; ".join(errori)[:500], in_applicazione=False, richiesta_sha256=impronta)
            _salva_stato(p, stato)
            return [stato]
        stato.update(in_applicazione=True, errore=None)
        try:
            _salva_stato(p, stato)
            caricate, fallite = _applica_documento(p, doc, esegui, stato)
            stato.update(versione_applicata=doc["versione"], applicata_il=ora_utc(), caricate=caricate,
                         fallite=fallite, in_applicazione=False, richiesta_sha256=impronta)
        except ErroreApplicazione as e:  # anche Interrotta
            stato.update(errore=str(e)[:500], in_applicazione=False)
        except Exception as e:  # qualunque altro guasto è comunque un fallimento dichiarato
            stato.update(errore=f"errore imprevisto: {type(e).__name__}", in_applicazione=False)
        _salva_stato(p, stato)
        return [stato]


def segna_scaricamento(p: Percorsi) -> None:
    """Chiamata da `aggiorna-regole.sh` (che tiene già il flock) dopo un aggiornamento riuscito."""
    prepara_cartella_stato(p)
    s = leggi_stato(p.stato)
    s["ultimo_scaricamento"] = ora_utc()
    _salva_stato(p, s)


# ---------------------------------------------------------------- firme (lettura di suricata.rules)

_RIGA_REGOLA = re.compile(r"^\s*(#+\s*)?(alert|drop|reject|pass)\s+\S+.*\)\s*$")
_MSG = re.compile(r'msg\s*:\s*"((?:[^"\\]|\\.)*)"')
_CLASSTYPE = re.compile(r"classtype\s*:\s*([A-Za-z0-9_.-]+)\s*;")
_SID_F = re.compile(r"(?<![A-Za-z0-9_])sid\s*:\s*(\d+)\s*;")
_GID_F = re.compile(r"(?<![A-Za-z0-9_])gid\s*:\s*(\d+)\s*;")
_REV_F = re.compile(r"(?<![A-Za-z0-9_])rev\s*:\s*(\d+)\s*;")


def priorita_classtype(percorso: str) -> dict[str, int]:
    """`classification.config`: righe `config classification: nome,descrizione,priorità`."""
    fuori: dict[str, int] = {}
    try:
        with open(percorso, encoding="utf-8", errors="replace") as f:
            for riga in f:
                if riga.startswith("config classification:"):
                    campi = [c.strip() for c in riga.split(":", 1)[1].split(",")]
                    if len(campi) >= 3 and campi[2].isdigit():
                        fuori[campi[0]] = int(campi[2])
    except OSError:
        pass
    return fuori


def leggi_firme(percorso: str, priorita: dict[str, int] | None = None):
    """Un generatore di firme da `suricata.rules`, riga per riga. Una regola commentata (`# alert …`) è spenta."""
    priorita = priorita or {}
    with open(percorso, encoding="utf-8", errors="replace") as f:
        for riga in f:
            m = _RIGA_REGOLA.match(riga)
            if not m:
                continue
            sid = _SID_F.search(riga)
            if not sid:
                continue
            msg, cl = _MSG.search(riga), _CLASSTYPE.search(riga)
            gid, rev = _GID_F.search(riga), _REV_F.search(riga)
            categoria = cl.group(1) if cl else ""
            yield {"sid": int(sid.group(1)), "gid": int(gid.group(1)) if gid else 1,
                   "rev": int(rev.group(1)) if rev else 0,
                   "testo": (msg.group(1) if msg else "")[:500], "categoria": categoria,
                   "gravita": priorita.get(categoria, 3),
                   "fonte": "",  # il file unito di suricata-update non dice da dove viene ogni regola
                   "accesa": 0 if m.group(1) else 1}


def main(argv: list[str]) -> int:
    p = Percorsi(conf=os.environ.get("CONF", "/etc/collector-traffico"), dati=os.environ.get("DATI", "/var/lib/collector-traffico"),
                  stato_dir=os.environ.get("STATO_REGOLE", "/var/lib/collector-regole"))
    if len(argv) != 2 or argv[1] not in ("applica", "scaricato"):
        print("uso: python3 -m collector.regole applica|scaricato", file=sys.stderr)
        return 2
    try:
        if argv[1] == "scaricato":
            segna_scaricamento(p)
            return 0
        with gestisci_segnali():
            trattati = applica(p)
    except ErroreApplicazione as e:  # cartella di stato non sana, o segnale prima di cominciare
        print(f"regole: {e}", file=sys.stderr, flush=True)
        return 1
    for s in trattati:
        print(f"regole: versione {s.get('versione_chiesta')} "
              f"{'RIFIUTATA/FALLITA: ' + str(s.get('errore')) if s.get('errore') else 'applicata'}", flush=True)
    return 1 if any(s.get("errore") and s.get("versione_applicata") != s.get("versione_chiesta") for s in trattati) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
