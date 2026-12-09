"""Regole di Suricata scelte da IPAM: validazione, file generati, applicazione (root), firme per `/v1/firme`.

Chi fa cosa (separazione dei privilegi, 09/12/2026):
- l'API (utente `collector`) valida il documento e lo scrive in `regole/richiesta.json`: non lancia niente;
- l'applicatore (root, `suricata-regole-applica.service`, svegliato da `.path`) RILEGGE e RI-VALIDA la richiesta (non si
  fida di ciò che ha scritto l'altro utente), genera i file in una cartella temporanea, lancia `suricata-update` e
  `suricata -T`; solo se la prova passa mette la cartella al posto di quella viva e RIAVVIA Suricata (mai ricarica a caldo:
  il 09/12 la ricarica fece salire le anomalie di flusso di cento volte). Se qualcosa fallisce le regole di prima tornano.
- Nessuna stringa del documento arriva a una shell: i comandi sono liste di argomenti (`subprocess.run([...])`), i valori
  del documento finiscono solo dentro file, già validati.

Solo libreria standard. Uso da riga di comando (root): `python3 -m collector.regole applica | scaricato`.
"""
from __future__ import annotations

import fcntl
import hashlib
import ipaddress
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field

MAX_CORPO = 1024 * 1024
FONTI_AMMESSE = ("et/open", "sslbl/ssl-fp-blacklist", "sslbl/ja3-fingerprints", "oisf/trafficid", "stamus/lateral",
                 "ptrules/open")
CHIAVI = frozenset(("versione", "home_net", "fonti", "spente", "accese", "soglie", "soppressioni", "nostre"))
MAX_SPENTE = 5000
MAX_SOGLIE = 2000
MAX_NOSTRE = 200
MAX_RETI = 1000
SID_NOSTRI = (1_000_000, 1_999_999)
INTERROTTA_DOPO_S = 15 * 60

_SID = re.compile(r"^\d{1,10}$")
_GRUPPO = re.compile(r"^group:[A-Za-z0-9._-]{1,80}$")
_PROIBITI = re.compile(r"\b(lua|luajit|dataset|datarep)\s*:|filestore", re.IGNORECASE)
_CONTROLLO = re.compile(r"[\x00-\x1f\x7f]")
_SID_REGOLA = re.compile(r"(?<![A-Za-z0-9_])sid\s*:\s*(\d+)\s*;", re.IGNORECASE)
_SID_QUALSIASI = re.compile(r"(?<![A-Za-z0-9_])sid\s*:", re.IGNORECASE)
_REV_REGOLA = re.compile(r"(?<![A-Za-z0-9_])rev\s*:\s*\d+\s*;", re.IGNORECASE)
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
    cartella_regole: str = field(init=False)
    richiesta: str = field(init=False)
    stato: str = field(init=False)
    serie: str = field(init=False)
    scelte: str = field(init=False)

    def __post_init__(self) -> None:
        self.cartella_regole = os.path.join(self.dati, "regole")
        self.richiesta = os.path.join(self.cartella_regole, "richiesta.json")
        self.stato = os.path.join(self.cartella_regole, "stato.json")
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
            if not isinstance(v, str) or not (_SID.match(v) or _GRUPPO.match(v)):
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
    """File temporaneo (nome casuale, O_EXCL) nella stessa cartella e `os.replace`: mai un file scritto a metà."""
    cartella = os.path.dirname(percorso)
    fd, tmp = tempfile.mkstemp(dir=cartella, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(dati)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, permessi)
        os.replace(tmp, percorso)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def leggi_stato(percorso: str) -> dict:
    """Lo stato (valori nulli se il file non c'è). Un file illeggibile è un errore dichiarato, non un «tutto bene»."""
    try:
        with open(percorso, encoding="utf-8") as f:
            v = json.load(f)
    except FileNotFoundError:
        return dict(STATO_VUOTO)
    except (OSError, ValueError):
        return {**STATO_VUOTO, "errore": "stato.json illeggibile"}
    if not isinstance(v, dict):
        return {**STATO_VUOTO, "errore": "stato.json illeggibile"}
    return {**STATO_VUOTO, **v}


def stato_pubblico(stato: dict) -> dict:
    """Solo i campi del contratto (la somma di controllo della richiesta resta interna)."""
    return {k: stato.get(k) for k in STATO_VUOTO}


def in_corso(percorso: str, adesso: float | None = None) -> bool:
    """Un'applicazione sta girando davvero: `in_applicazione` e il file toccato da meno di 15 minuti."""
    s = leggi_stato(percorso)
    if not s.get("in_applicazione"):
        return False
    try:
        eta = (time.time() if adesso is None else adesso) - os.path.getmtime(percorso)
    except OSError:
        return False
    return eta <= INTERROTTA_DOPO_S


def chiudi_interrotta(percorso: str, adesso: float | None = None) -> bool:
    """Caso 1 del piano: la macchina è ripartita a metà e `in_applicazione` sarebbe `true` per sempre.
    Più vecchio di 15 minuti si legge come errore «interrotta». Ritorna True se ha corretto."""
    s = leggi_stato(percorso)
    if not s.get("in_applicazione"):
        return False
    try:
        eta = (time.time() if adesso is None else adesso) - os.path.getmtime(percorso)
    except OSError:
        return False
    if eta <= INTERROTTA_DOPO_S:
        return False
    s.update(in_applicazione=False, errore="interrotta: l'applicazione non è finita")
    scrivi_atomico(percorso, json.dumps(s, separators=(",", ":")).encode())
    return True


def _salva_stato(p: Percorsi, s: dict) -> None:
    scrivi_atomico(p.stato, json.dumps(s, separators=(",", ":")).encode())


# ---------------------------------------------------------------- applicazione (root)

class ErroreApplicazione(Exception):
    pass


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


def leggi_richiesta(percorso: str) -> bytes | None:
    """Rilegge la richiesta scritta dall'altro utente: solo un file regolare (mai un collegamento), al massimo 1 MB."""
    try:
        fd = os.open(percorso, os.O_RDONLY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return None
    except OSError as e:
        raise ErroreApplicazione("richiesta.json non apribile (collegamento?)") from e
    with os.fdopen(fd, "rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            raise ErroreApplicazione("richiesta.json non è un file regolare")
        dati = f.read(MAX_CORPO + 1)
    if len(dati) > MAX_CORPO:
        raise ErroreApplicazione("richiesta.json oltre 1 MB")
    return dati


def _versione_viva(p: Percorsi) -> int:
    try:
        with open(os.path.join(p.scelte, "versione"), encoding="utf-8") as f:
            return int(f.read().strip())
    except (OSError, ValueError):
        return 0


def _applica_documento(p: Percorsi, doc: dict, esegui, stato: dict) -> tuple[int | None, int | None]:
    """Genera, prova, e solo se la prova passa mette al posto della cartella viva e riavvia. Ritorna (caricate, fallite).
    Qualunque fallimento solleva ErroreApplicazione DOPO aver rimesso il file di regole di prima."""
    nuova = p.scelte + ".nuova"
    precedente = p.scelte + ".prec"
    shutil.rmtree(nuova, ignore_errors=True)
    lavoro = tempfile.mkdtemp(prefix="applica-", dir=p.serie)
    copia = os.path.join(lavoro, "suricata.rules.prima")
    avevo = os.path.isfile(p.file_regole)

    def ripristina() -> None:
        """Rimette il file di regole di prima (o lo toglie, se non c'era). La cartella viva non si è toccata."""
        if avevo:
            tmp = p.file_regole + ".ripristino"
            shutil.copy2(copia, tmp)
            os.replace(tmp, p.file_regole)
        elif os.path.exists(p.file_regole):
            os.unlink(p.file_regole)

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
            for fonte in FONTI_AMMESSE:
                azione = "enable-source" if fonte in doc["fonti"] else "disable-source"
                r = _esegui(esegui, [SURICATA_UPDATE, azione, fonte], 30)
                testo = (r.stdout or "") + (r.stderr or "")
                # «già accesa» / «non accesa» non sono guasti: la fonte è già come la si vuole
                if r.returncode != 0 and not re.search(r"already|not enabled|is not", testo, re.IGNORECASE):
                    raise ErroreApplicazione(f"{azione} {fonte}: {_righe_errore(testo)}")
            comando = [SURICATA_UPDATE, "--no-reload", "--disable-conf", disable, "--modify-conf", modify,
                       "--enable-conf", os.path.join(nuova, "enable.conf")]
            if doc["nostre"]:
                comando += ["--local", os.path.join(nuova, "nostre.rules")]
            r = _esegui(esegui, comando, 600)
            if r.returncode != 0:
                raise ErroreApplicazione("suricata-update: " + _righe_errore((r.stdout or "") + (r.stderr or "")))
            stato["ultimo_scaricamento"] = ora_utc()
            r = _esegui(esegui, [SURICATA, "-T", "-c", p.suricata_yaml, "--include", os.path.join(p.serie, "sonda.yaml"),
                                 "--include", os.path.join(nuova, "home_net.prova.yaml")], 180)
            uscita = (r.stdout or "") + (r.stderr or "")
            if r.returncode != 0:
                raise ErroreApplicazione("suricata -T: " + _righe_errore(uscita))
        except BaseException:
            ripristina()
            raise
        m = _CONTEGGI.search(uscita)
        caricate, fallite = (int(m.group(1)), int(m.group(2))) if m else (None, None)
        try:
            os.unlink(os.path.join(nuova, "home_net.prova.yaml"))
            # La prova è passata: la cartella nuova prende il posto della viva (due rinomine; se la macchina riparte fra
            # le due, `ripristina_cartella` rimette la precedente all'avvio dell'applicatore).
            shutil.rmtree(precedente, ignore_errors=True)
            if os.path.isdir(p.scelte):
                os.rename(p.scelte, precedente)
            os.rename(nuova, p.scelte)
        except BaseException:
            ripristina()
            ripristina_cartella(p)
            raise
        shutil.rmtree(precedente, ignore_errors=True)
        r = _esegui(esegui, [SYSTEMCTL, "restart", "suricata-collector.service"], 60)
        if r.returncode != 0:
            # Le regole nuove sono già quelle vive (valgono anche al prossimo avvio): si dice che il riavvio non è andato.
            stato["errore"] = "riavvio di suricata-collector fallito: " + _righe_errore((r.stdout or "") + (r.stderr or ""))
        return caricate, fallite
    finally:
        shutil.rmtree(lavoro, ignore_errors=True)
        shutil.rmtree(nuova, ignore_errors=True)


def ripristina_cartella(p: Percorsi) -> None:
    """Fra le due rinomine la macchina è ripartita: manca la viva e c'è la precedente, che era l'ultima provata."""
    if not os.path.isdir(p.scelte) and os.path.isdir(p.scelte + ".prec"):
        os.rename(p.scelte + ".prec", p.scelte)


def applica(p: Percorsi, esegui=subprocess.run) -> list[dict]:
    """Un'applicazione alla volta (flock). Ritorna gli stati scritti, uno per richiesta trattata (le prove li leggono)."""
    os.makedirs(os.path.dirname(p.lock) or ".", exist_ok=True)
    trattati: list[dict] = []
    with open(p.lock, "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # in attesa: chi arriva dopo trova la richiesta più recente
        ripristina_cartella(p)
        chiudi_interrotta(p.stato)
        while True:
            stato = leggi_stato(p.stato)
            try:
                dati = leggi_richiesta(p.richiesta)
            except ErroreApplicazione as e:
                stato.update(errore=str(e), in_applicazione=False)
                _salva_stato(p, stato)
                trattati.append(stato)
                break
            if dati is None:
                break
            impronta = hashlib.sha256(dati).hexdigest()
            if impronta == stato.get("richiesta_sha256"):
                break  # già trattata (riuscita o no): una richiesta nuova ha un altro contenuto
            stato["richiesta_sha256"] = impronta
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
                stato.update(errore="; ".join(errori)[:500], in_applicazione=False)
                _salva_stato(p, stato)
                trattati.append(stato)
                continue
            stato.update(in_applicazione=True, errore=None)
            _salva_stato(p, stato)
            try:
                caricate, fallite = _applica_documento(p, doc, esegui, stato)
                stato.update(versione_applicata=doc["versione"], applicata_il=ora_utc(), caricate=caricate,
                             fallite=fallite, in_applicazione=False)
            except ErroreApplicazione as e:
                stato.update(errore=str(e)[:500], in_applicazione=False)
            except Exception as e:  # qualunque altro guasto è comunque un fallimento dichiarato
                stato.update(errore=f"errore imprevisto: {type(e).__name__}", in_applicazione=False)
            _salva_stato(p, stato)
            trattati.append(stato)
    return trattati


def segna_scaricamento(p: Percorsi) -> None:
    """Chiamata da `aggiorna-regole.sh` (che tiene già il flock) dopo un aggiornamento riuscito."""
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
    p = Percorsi(conf=os.environ.get("CONF", "/etc/collector-traffico"), dati=os.environ.get("DATI", "/var/lib/collector-traffico"))
    if len(argv) != 2 or argv[1] not in ("applica", "scaricato"):
        print("uso: python3 -m collector.regole applica|scaricato", file=sys.stderr)
        return 2
    if argv[1] == "scaricato":
        segna_scaricamento(p)
        return 0
    trattati = applica(p)
    for s in trattati:
        print(f"regole: versione {s.get('versione_chiesta')} "
              f"{'RIFIUTATA/FALLITA: ' + str(s.get('errore')) if s.get('errore') else 'applicata'}", flush=True)
    return 1 if any(s.get("errore") and s.get("versione_applicata") != s.get("versione_chiesta") for s in trattati) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
