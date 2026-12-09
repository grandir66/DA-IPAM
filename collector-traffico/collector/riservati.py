"""Valori riservati (passo S7, ZONA ROSSA, 09/12/2026). SPENTO di serie: senza chiave del cliente non si legge niente.

Dalla copia del traffico `collector-ascolto` vede password e comunità SNMP passare in chiaro sulla rete (FTP, POP3, IMAP,
SMTP AUTH, HTTP Basic, LDAP bind semplice, SNMP v1/v2c). Qui il valore viene CIFRATO con la chiave PUBBLICA del cliente
e solo il testo cifrato va nell'archivio: l'appliance non ha la chiave privata e non può rileggere ciò che ha scritto.
IPAM tiene la privata e la usa solo per «Mostra», con motivo e registro.

Regole da non rompere (prova: `tests/test_riservati.py`, con una cattura del banco e valori inventati):
- il valore vive solo in variabili locali, il tempo di cifrarlo: mai in una struttura che dura (cache, deduplicazione).
  Si deduplica sull'impronta HMAC. Dura (30 s, con tetto) solo il nome utente di un FTP/POP3/SMTP in attesa della sua
  password, perché va insieme al valore nello stesso testo cifrato;
- il valore va a `openssl` SOLO dallo stdin: mai in argomenti, mai nell'ambiente, mai in un file temporaneo;
- se `openssl` fallisce o va oltre i 5 secondi la riga NON si scrive (nessun ripiego in chiaro, nessuna riga «vuota» che
  finga) e si conta in `riservati_falliti`, visibile in `/v1/stato`;
- mai un valore (né un oggetto che lo contiene) nei log o negli errori: si scrive solo il tipo dell'eccezione;
- un valore con caratteri non stampabili si scarta intero; tetto di righe per giorno; potatura a 7 giorni.

Dove stanno chiave e sale: `<dati>/riservati/` (700, utente `collector`), scritti dall'API con `PUT /v1/riservati/chiave`:
`chiave-<versione>.pem` (la pubblica) e `chiave.json` (versione e sale; è l'ultimo a essere scritto, quindi è il «punto di
commit»). La versione corrente sta anche nel database (`stato.riservati_versione`): una riga entra solo se la chiave con
cui è stata cifrata è ancora quella del database, nella stessa transazione, così un `DELETE` non lascia righe nate dopo.
"""
from __future__ import annotations

import base64
import binascii
import hmac
import json
import logging
import os
import re
import subprocess
import tempfile

from . import archivio, regole
from .controlli import TCP, UDP, _ber

log = logging.getLogger("collector.riservati")

MAX_CORPO = 16 * 1024
MAX_PEM = 4096
BIT_MINIMI = 3072
LIMITE_JSON = 300          # RSA-3072 con OAEP-SHA256 cifra al massimo 318 byte: oltre 300 niente valore
TIMEOUT_OPENSSL_S = 5
RILETTURA_S = 30           # ogni quanto `collector-ascolto` controlla se chiave e sale sono cambiati
ATTESA_S = 30              # quanto aspetta la password dopo lo USER
ATTESE_MASSIME = 2000
MEMORIA_MASSIMA = 20000
PAUSA_DOPO_GUASTO_S = 60
PULIZIA_OGNI_S = 5         # ogni quanto si tolgono i nomi utente scaduti anche senza nuovi USER
VALORI_PER_COPPIA = 50     # valori distinti cifrati per coppia client/server e giorno
COPPIE_MASSIME = 20000
CIFRATURE_AL_SECONDO = 5   # secchio a gettoni: ritmo di rientro...
CIFRATURE_RISERVA = 20     # ...e riserva (picco ammesso)
FILE_CHIAVE = "chiave.json"
NOTI = frozenset((b"public", b"private", b"admin", b"password", b""))  # valori di serie: si può dire qual è
PORTE_TCP = (21, 25, 80, 110, 143, 389)
_HEX64 = re.compile(r"[0-9a-fA-F]{64}", re.ASCII)
_PEM = re.compile(r"-----BEGIN PUBLIC KEY-----\n(?:[A-Za-z0-9+/]+={0,2}\n)+-----END PUBLIC KEY-----\n?", re.ASCII)
_BITS = re.compile(r"^(?:RSA )?Public-Key: \((\d+) bit\)$", re.M)
_BASIC = re.compile(rb"\n[ \t]*authorization:[ \t]*basic[ \t]+([A-Za-z0-9+/=]+)", re.I)


class ErroreCifratura(Exception):
    """`openssl` non ha cifrato. Il messaggio è sempre un testo fisso o il NOME di un tipo, mai dati."""


def _openssl(argomenti: list[str], dati: bytes = b"") -> subprocess.CompletedProcess:
    """`openssl` con una lista di argomenti (mai shell), ambiente minimo, tempo limite. Il chiamante non registra stderr."""
    return subprocess.run(["openssl", *argomenti], input=dati, capture_output=True, timeout=TIMEOUT_OPENSSL_S, check=False,
                          env={"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "LC_ALL": "C"})


def cifra(valore: bytes, chiave: str) -> str:
    """Il valore cifrato con la chiave pubblica nel file `chiave`, in base64. Il valore va SOLO allo stdin."""
    try:
        r = _openssl(["pkeyutl", "-encrypt", "-pubin", "-inkey", chiave, "-pkeyopt", "rsa_padding_mode:oaep",
                      "-pkeyopt", "rsa_oaep_md:sha256", "-pkeyopt", "rsa_mgf1_md:sha256"], valore)
    except (OSError, subprocess.SubprocessError) as e:
        nome = type(e).__name__
    else:
        nome = ""
    if nome:
        raise ErroreCifratura(nome)
    if r.returncode != 0 or len(r.stdout) < BIT_MINIMI // 8:
        raise ErroreCifratura("openssl")
    return base64.b64encode(r.stdout).decode("ascii")


# ----------------------------------------------------------------------------------------------- chiave e sale

def leggi_chiave(cartella: str) -> tuple[int, bytes, str] | None:
    """(versione, sale, percorso della chiave pubblica) se c'è tutto e torna; altrimenti None (= chiuso)."""
    try:
        with open(os.path.join(cartella, FILE_CHIAVE), "rb") as f:
            d = json.loads(f.read(MAX_PEM).decode("utf-8"))
        versione, sale = d["versione"], d["sale"]
        if isinstance(versione, bool) or not isinstance(versione, int) or versione < 1:
            return None
        if not isinstance(sale, str) or not _HEX64.fullmatch(sale):
            return None
        pem = os.path.join(cartella, f"chiave-{versione}.pem")
        if not os.path.isfile(pem):
            return None
        return versione, bytes.fromhex(sale), pem
    except (OSError, ValueError, KeyError, TypeError):  # il contenuto non si ripete mai
        return None


class Chiave:
    """La chiave vista da `collector-ascolto`: si rilegge quando il file cambia, controllando al più ogni 30 secondi.
    Assente o illeggibile = `None` = non si legge NIENTE dei valori."""

    def __init__(self, cartella: str):
        self._file = os.path.join(cartella, FILE_CHIAVE)
        self._cartella = cartella
        self._controllata: float | None = None
        self._data: int | None = None
        self._valore: tuple[int, bytes, str] | None = None

    def dimentica(self) -> None:
        """Al prossimo pacchetto si rilegge lo stato dal disco (file sparito o chiave cambiata sotto i piedi)."""
        self._controllata = None

    def corrente(self, adesso: float) -> tuple[int, bytes, str] | None:
        if self._controllata is not None and 0 <= adesso - self._controllata < RILETTURA_S:
            return self._valore
        self._controllata = adesso
        try:
            data = os.stat(self._file).st_mtime_ns
        except OSError:
            self._data, self._valore = None, None
            return None
        if data != self._data or self._valore is None:
            self._valore = leggi_chiave(self._cartella)
            self._data = data
        return self._valore


# ---------------------------------------------------------------------------------------- scrittura della chiave

def valida_documento(d: object) -> list[str]:
    """Solo la forma del documento di `PUT /v1/riservati/chiave`. I motivi sono testi fissi: mai il contenuto."""
    if not isinstance(d, dict):
        return ["il documento deve essere un oggetto"]
    errori = []
    if set(d) != {"versione", "chiave_pubblica", "sale"}:
        errori.append("chiavi ammesse: versione, chiave_pubblica, sale (tutte)")
    v = d.get("versione")
    if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= 2**31 - 1:
        errori.append("versione: un intero da 1")
    s = d.get("sale")
    if not isinstance(s, str) or not _HEX64.fullmatch(s):
        errori.append("sale: esattamente 64 cifre esadecimali")
    p = d.get("chiave_pubblica")
    if not isinstance(p, str):
        errori.append("chiave_pubblica: un testo PEM")
    elif len(p.encode("utf-8", "replace")) > MAX_PEM:
        errori.append("chiave_pubblica: oltre 4 KB")
    elif not _PEM.fullmatch(p.replace("\r\n", "\n")):
        errori.append("chiave_pubblica: serve un solo blocco PEM «PUBLIC KEY»")
    return errori


def verifica_chiave_pubblica(pem: str, cartella: str) -> str | None:
    """None se `pem` è una chiave pubblica RSA di almeno 3072 bit; altrimenti il motivo (testo fisso).
    Solleva `ErroreCifratura` se `openssl` non si può usare (non è colpa di chi manda la chiave)."""
    fd, tmp = tempfile.mkstemp(dir=cartella, prefix=".verifica-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(pem.encode("ascii"))
        try:
            r = _openssl(["pkey", "-pubin", "-in", tmp, "-noout", "-text"])
        except (OSError, subprocess.SubprocessError) as e:
            raise ErroreCifratura(type(e).__name__) from None
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass
    if r.returncode != 0:
        return "chiave_pubblica: openssl non la legge come chiave pubblica"
    testo = r.stdout.decode("ascii", "replace")
    m = _BITS.search(testo)
    if not m or "Modulus:" not in testo or "Exponent:" not in testo:
        return "chiave_pubblica: non è una chiave RSA"
    if int(m.group(1)) < BIT_MINIMI:
        return f"chiave_pubblica: servono almeno {BIT_MINIMI} bit"
    return None


def versione_presente(cartella: str) -> int:
    k = leggi_chiave(cartella)
    return k[0] if k else 0


def salva_chiave(cartella: str, versione: int, pem: str, sale: str) -> None:
    """Prima la pubblica (nome con la versione), poi `chiave.json` che la rende valida. Scrittura atomica, 600.
    Restano la chiave nuova e la precedente (chi ascolta potrebbe non aver ancora riletto)."""
    precedente = versione_presente(cartella)
    os.makedirs(cartella, mode=0o700, exist_ok=True)
    regole.scrivi_atomico(os.path.join(cartella, f"chiave-{versione}.pem"), pem.replace("\r\n", "\n").encode("ascii"), 0o600)
    regole.scrivi_atomico(os.path.join(cartella, FILE_CHIAVE), json.dumps({"versione": versione, "sale": sale.lower()}).encode(), 0o600)
    tieni = {f"chiave-{versione}.pem", f"chiave-{precedente}.pem"}
    for nome in os.listdir(cartella):
        if nome.startswith("chiave-") and nome.endswith(".pem") and nome not in tieni:
            try:
                os.unlink(os.path.join(cartella, nome))  # solo chiavi pubbliche vecchie: se non va via non succede niente
            except OSError:
                pass


def togli_file(cartella: str) -> None:
    """Toglie chiave e sale (prima `chiave.json`: da lì si è «chiusi»). Un errore sale: il chiamante lo dice."""
    try:
        nomi = os.listdir(cartella)
    except FileNotFoundError:
        return
    for nome in sorted(nomi, key=lambda n: n != FILE_CHIAVE):
        if nome == FILE_CHIAVE or (nome.startswith("chiave-") and nome.endswith(".pem")) or nome.startswith((".tmp-", ".verifica-")):
            try:
                os.unlink(os.path.join(cartella, nome))
            except FileNotFoundError:
                pass


def stato_pubblico(db, cartella: str) -> dict:
    """Per `/v1/stato`: mai la chiave, mai il sale."""
    try:
        versione = int(archivio.leggi_stato(db, "riservati_versione", "0") or 0)
    except ValueError:
        versione = 0
    k = leggi_chiave(cartella) if cartella else None
    acceso = versione > 0 and k is not None and k[0] == versione
    return {"acceso": acceso, "versione": versione if acceso else 0}


# ------------------------------------------------------------------------------------------- lettura dei valori

def _righe(carico: bytes) -> list[bytes]:
    return [r.rstrip(b"\r") for r in carico.split(b"\n")[:8]]


def _testo(b: bytes) -> str | None:
    """Testo stampabile o None: un valore con caratteri strani si scarta intero, non si «ripulisce»."""
    try:
        t = b.decode("utf-8")
    except UnicodeDecodeError:
        return None
    return t if t.isprintable() else None


def _b64(b: bytes) -> bytes | None:
    try:
        return base64.b64decode(b.strip(), validate=True)
    except (binascii.Error, ValueError):
        return None


def _atomi_imap(riga: bytes) -> list[bytes] | None:
    """`tag LOGIN utente "password"`: parole o testi fra virgolette (con `\\`). None se non torna o c'è un letterale."""
    fuori, i = [], 0
    while i < len(riga) and len(fuori) < 5:
        if riga[i:i + 1] == b" ":
            i += 1
        elif riga[i:i + 1] == b'"':
            i += 1
            parte = bytearray()
            while i < len(riga) and riga[i:i + 1] != b'"':
                if riga[i:i + 1] == b"\\" and i + 1 < len(riga):
                    i += 1
                parte.append(riga[i])
                i += 1
            if i >= len(riga):
                return None
            i += 1
            fuori.append(bytes(parte))
        else:
            j = riga.find(b" ", i)
            j = len(riga) if j < 0 else j
            if riga[i:i + 1] == b"{":
                return None
            fuori.append(riga[i:j])
            i = j
    return fuori


def _ldap(carico: bytes) -> tuple[bytes, bytes] | None:
    """(nome, password) da un bindRequest con autenticazione semplice e password non vuota."""
    e = _ber(carico, 0)
    if not e or e[0] != 0x30:
        return None
    m = _ber(carico, e[1])  # messageID
    if not m or m[0] != 0x02:
        return None
    b = _ber(carico, m[1] + m[2])  # bindRequest
    if not b or b[0] != 0x60:
        return None
    v = _ber(carico, b[1])  # version
    if not v or v[0] != 0x02:
        return None
    n = _ber(carico, v[1] + v[2])  # name
    if not n or n[0] != 0x04:
        return None
    p = _ber(carico, n[1] + n[2])  # authentication: simple [0]
    if not p or p[0] != 0x80 or p[2] == 0 or p[1] + p[2] > len(carico) or n[1] + n[2] > len(carico):
        return None
    return carico[n[1]:n[1] + n[2]], carico[p[1]:p[1] + p[2]]


def _snmp(carico: bytes) -> bytes | None:
    """La comunità di una richiesta SNMP v1/v2c."""
    e = _ber(carico, 0)
    if not e or e[0] != 0x30:
        return None
    v = _ber(carico, e[1])
    if not v or v[0] != 0x02 or v[2] != 1 or v[1] >= len(carico) or carico[v[1]] not in (0, 1):
        return None
    c = _ber(carico, v[1] + v[2])
    if not c or c[0] != 0x04 or c[1] + c[2] > len(carico):
        return None
    return carico[c[1]:c[1] + c[2]]


def crea(db, cartella: str, fallita) -> "Riservati":
    """Il collegamento di produzione, usato da `ascolto.main()` e dalle prove: archivio, tetti e contatori veri."""
    return Riservati(
        Chiave(cartella),
        lambda riga, versione: archivio.scrivi_riservato(db, riga, versione),
        lambda versione, voci: archivio.aggiungi_volte_riservati(db, versione, voci),
        fallita,
        conta=lambda giorno: archivio.conta_riservati_giorno(db, giorno),
        scartati=lambda n: archivio.aggiungi_stato(db, "riservati_scartati", n))


class Riservati:
    """Una per `Ascolto`. `scrivi(riga, versione) -> "scritta"|"chiave"|"tetto"`, `aggiorna(versione, voci)` per le
    ripetizioni, `fallita()` conta un guasto di cifratura. Tutti e tre si passano da fuori, come per gli accessi.
    Opzionali: `conta(giorno)` dice quante righe ha il giorno (tetto controllato PRIMA di cifrare) e `scartati(n)` somma
    ciò che i limiti hanno scartato (solo il numero, scritto al più ogni pochi secondi)."""

    def __init__(self, chiave, scrivi, aggiorna, fallita, lato=None, conta=None, scartati=None):
        self._lato = lato  # chi lo costruisce dentro `Ascolto` non lo passa: lo mette `collega`
        self._chiave = chiave
        self._scrivi = scrivi
        self._aggiorna = aggiorna
        self._fallita = fallita
        self._conta = conta
        self._scartati = scartati
        self._da_scrivere = 0                                    # scarti non ancora passati al contatore
        self._pulita = 0                                         # ultima pulizia delle attese
        self._per_coppia: dict[tuple, int] = {}                  # (giorno, client, server) → valori cifrati
        self._gettoni = float(CIFRATURE_RISERVA)
        self._gettoni_a: float | None = None
        self._attese: dict[tuple, tuple[bytes, int, str]] = {}  # flusso → (nome utente, scadenza, fase): MAI una password
        self._viste: set[tuple] = set()                          # chiavi (con l'impronta) già scritte
        self._volte: dict[tuple, int] = {}                       # chiavi ripetute da sommare a fine finestra
        self._giorno = ""
        self._pieno = ""
        self._pausa_fino = 0.0

    def collega(self, lato) -> None:
        self._lato = lato

    # -- nomi utente in attesa della loro password

    def _ricorda(self, adesso: int, flusso: tuple, utente: bytes, fase: str) -> None:
        self._scadute(adesso)  # a ogni chiamata: un USER senza PASS non resta oltre la sua scadenza
        if len(self._attese) >= ATTESE_MASSIME and flusso not in self._attese:
            return
        self._attese[flusso] = (utente, adesso + ATTESA_S, fase)

    def _scadute(self, adesso: int) -> None:
        for k in [k for k, v in self._attese.items() if v[1] <= adesso]:
            del self._attese[k]

    def _manutenzione(self, adesso: int, forza: bool = False) -> None:
        """Al più ogni 5 secondi (un confronto d'orologio): attese scadute via, scarti al contatore."""
        if not forza and 0 <= adesso - self._pulita < PULIZIA_OGNI_S:
            return
        self._pulita = adesso
        self._scadute(adesso)
        if self._da_scrivere and self._scartati:
            n, self._da_scrivere = self._da_scrivere, 0
            try:
                self._scartati(n)
            except Exception as e:  # il conteggio non deve fermare l'ascolto; mai altro che il tipo
                log.warning("riservati: conteggio degli scarti non scritto (%s)", type(e).__name__)

    def _scarta(self) -> None:
        self._da_scrivere += 1

    def _gettone(self, adesso: float) -> bool:
        """Secchio a gettoni: al più 5 cifrature al secondo, con riserva di 20."""
        if self._gettoni_a is not None and adesso > self._gettoni_a:
            self._gettoni = min(float(CIFRATURE_RISERVA), self._gettoni + (adesso - self._gettoni_a) * CIFRATURE_AL_SECONDO)
        self._gettoni_a = adesso
        if self._gettoni < 1:
            return False
        self._gettoni -= 1
        return True

    def _prendi(self, adesso: int, flusso: tuple) -> tuple[bytes, str] | None:
        a = self._attese.pop(flusso, None)
        return (a[0], a[2]) if a and a[1] > adesso else None

    # -- un pacchetto

    def pacchetto(self, adesso: int, proto: int, src: str, dst: str, sport: int, dport: int, carico: bytes) -> None:
        self._manutenzione(adesso)
        if not carico:
            return
        if proto == TCP:
            if dport not in PORTE_TCP:
                return
        elif proto != UDP or dport != 161:
            return
        k = self._chiave.corrente(adesso)
        if k is None:
            return  # spento di serie, chiuso se la chiave manca o non si legge
        flusso = (src, sport, dst, dport)
        for tipo, utente, valore in self._estrai(adesso, proto, flusso, dport, carico):
            self._registra(adesso, k, tipo, src, dst, dport, utente, valore)

    def _estrai(self, adesso: int, proto: int, flusso: tuple, porta: int, carico: bytes) -> list[tuple[str, bytes, bytes]]:
        fuori: list[tuple[str, bytes, bytes]] = []
        if proto == UDP:
            c = _snmp(carico)
            if c is not None:
                fuori.append(("snmp_vecchio", b"", c))
        elif porta in (21, 110):
            tipo = "chiaro_ftp" if porta == 21 else "chiaro_posta"
            for riga in _righe(carico):
                if riga[:5].upper() == b"USER ":
                    self._ricorda(adesso, flusso, riga[5:], "user")
                elif riga[:5].upper() == b"PASS ":
                    a = self._prendi(adesso, flusso)
                    fuori.append((tipo, a[0] if a else b"", riga[5:]))
        elif porta == 143:
            for riga in _righe(carico):
                atomi = _atomi_imap(riga)
                if atomi and len(atomi) == 4 and atomi[1].upper() == b"LOGIN":
                    fuori.append(("chiaro_posta", atomi[2], atomi[3]))
        elif porta == 25:
            fuori.extend(self._smtp(adesso, flusso, carico))
        elif porta == 80:
            m = _BASIC.search(carico[:2048])
            d = _b64(m.group(1)) if m else None
            if d is not None and b":" in d:
                utente, _, valore = d.partition(b":")
                fuori.append(("chiaro_http_basic", utente, valore))
        elif porta == 389:
            r = _ldap(carico)
            if r:
                fuori.append(("chiaro_ldap", r[0], r[1]))
        return fuori

    def _smtp(self, adesso: int, flusso: tuple, carico: bytes) -> list[tuple[str, bytes, bytes]]:
        fuori = []
        for riga in _righe(carico):
            if not riga:
                continue
            parole = riga.split(None, 2)
            if len(parole) >= 2 and parole[0].upper() == b"AUTH" and parole[1].upper() in (b"PLAIN", b"LOGIN"):
                self._attese.pop(flusso, None)
                meccanismo, iniziale = parole[1].upper(), (parole[2] if len(parole) == 3 else b"")
                if meccanismo == b"PLAIN":
                    if iniziale:
                        fuori.extend(self._plain(iniziale))
                    else:
                        self._ricorda(adesso, flusso, b"", "plain")
                elif iniziale:
                    u = _b64(iniziale)
                    if u is not None:
                        self._ricorda(adesso, flusso, u, "login_p")
                else:
                    self._ricorda(adesso, flusso, b"", "login_u")
                continue
            a = self._prendi(adesso, flusso)
            if a is None:
                continue
            dati = _b64(riga)
            if dati is None:
                continue
            if a[1] == "plain":
                fuori.extend(self._plain(riga))
            elif a[1] == "login_u":
                self._ricorda(adesso, flusso, dati, "login_p")
            elif a[1] == "login_p":
                fuori.append(("chiaro_posta", a[0], dati))
        return fuori

    @staticmethod
    def _plain(b64: bytes) -> list[tuple[str, bytes, bytes]]:
        parti = (_b64(b64) or b"").split(b"\0")
        return [("chiaro_posta", parti[1], parti[2])] if len(parti) == 3 else []

    # -- un valore: impronta, cifratura, riga

    def _registra(self, adesso: int, k: tuple[int, bytes, str], tipo: str, src: str, dst: str, porta: int,
                  utente: bytes, valore: bytes) -> None:
        versione, sale, percorso = k
        u, v = _testo(utente), _testo(valore)
        if u is None or v is None:
            return
        visto = archivio.ora_utc(adesso)
        giorno = visto[:10]
        if giorno != self._giorno:
            self._giorno = giorno
            self._viste = set()
            self._per_coppia = {}
        impronta = hmac.new(sale, valore, "sha256").hexdigest()[:32]
        client, server = self._lato(src), self._lato(dst)
        chiave = (giorno, versione, tipo, client, server, porta, impronta)
        if chiave in self._viste:
            self._volte[chiave] = self._volte.get(chiave, 0) + 1
            return
        if adesso < self._pausa_fino:
            return
        # I limiti vengono PRIMA di `openssl`: tetto del giorno, tetto della coppia, ritmo. Ciò che scartano si conta.
        if giorno == self._pieno:
            self._scarta()
            return
        if self._conta and self._conta(giorno) >= archivio.RISERVATI_PER_GIORNO:
            self._pieno = giorno
            self._scarta()
            return
        coppia = (giorno, client, server)
        if len(self._per_coppia) >= COPPIE_MASSIME and coppia not in self._per_coppia:
            self._scarta()
            return
        if self._per_coppia.get(coppia, 0) >= VALORI_PER_COPPIA or not self._gettone(adesso):
            self._scarta()
            return
        if not os.path.isfile(percorso):  # chiave tolta o cambiata sotto i piedi: non è un guasto, si rilegge lo stato
            self._chiave.dimentica()
            return
        self._per_coppia[coppia] = self._per_coppia.get(coppia, 0) + 1
        cifrato, troppo_lungo = "", 0
        carico_utile = json.dumps({"u": u, "v": v}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(carico_utile) > LIMITE_JSON:
            troppo_lungo = 1
        else:
            try:
                cifrato = cifra(carico_utile, percorso)
            except ErroreCifratura as e:
                if not os.path.isfile(percorso):  # il file è sparito mentre si cifrava: stesso caso, niente pausa
                    self._chiave.dimentica()
                    return
                self._guasto(adesso, e.args[0] if e.args else "?")
                return
        riga = {"giorno": giorno, "visto": visto, "tipo": tipo, "client": client, "server": server, "porta": porta,
                "impronta": impronta, "noto": 1 if valore in NOTI else 0, "troppo_lungo": troppo_lungo, "cifrato": cifrato,
                "volte": 1}
        esito = self._scrivi(riga, versione)
        if esito == "scritta":
            if len(self._viste) >= MEMORIA_MASSIMA:
                self._viste = set()
            self._viste.add(chiave)
        elif esito == "tetto":
            self._pieno = giorno
        elif esito == "chiave":
            self._chiave.dimentica()

    def _guasto(self, adesso: int, perche: str) -> None:
        self._pausa_fino = adesso + PAUSA_DOPO_GUASTO_S
        self._fallita()
        log.warning("riservati: cifratura non riuscita (%s), valore non salvato", perche)

    def chiudi_finestra(self, adesso: int) -> None:
        """Le ripetizioni (stesso valore, stessi due host, stesso giorno) si sommano una volta per finestra."""
        self._manutenzione(adesso, forza=True)
        if not self._volte:
            return
        per_versione: dict[int, list] = {}
        for (giorno, versione, tipo, client, server, porta, impronta), n in self._volte.items():
            per_versione.setdefault(versione, []).append(
                ({"giorno": giorno, "tipo": tipo, "client": client, "server": server, "porta": porta, "impronta": impronta},
                 n, archivio.ora_utc(adesso)))
        self._volte = {}
        for versione, voci in per_versione.items():
            self._aggiorna(versione, voci)
