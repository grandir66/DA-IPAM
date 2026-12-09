"""API del collector: HTTPS, gettone in `Authorization: Bearer`. Si legge col gettone di lettura.

Si scrive in un solo posto, `PUT /v1/regole/scelte`, e solo col gettone di SCRITTURA (un secondo file, a parte): l'API
valida il documento e lo mette in `regole/richiesta.json` (scrittura atomica). Non lancia comandi: ci pensa l'applicatore
(root, vedi `regole.py`), che scrive lo stato in una cartella di root (`cartella_stato`): l'API lo legge soltanto.
Senza Suricata acceso (PROFILO=avanzato e SURICATA=1) nessuno applicherebbe la richiesta: 409. I due gettoni non si scambiano: quello di lettura su una rotta di scrittura dà 401 e viceversa.

Chi legge (IPAM) tiene il cursore: `GET /v1/coppie?dopo=<seq>`. Il collector non conosce IPAM.
Nei log non finisce niente delle richieste (niente IP, niente gettoni).
"""
from __future__ import annotations

import hmac
import json
import os
import ssl
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from . import VERSIONE, archivio, regole

PORTA = 8477
# Tutte con la stessa forma: ?dopo=<seq>&limite=<1..1000> → {righe, ultimo_seq, altri, buco}
LETTURE = {"/v1/coppie": archivio.leggi_coppie, "/v1/fatti": archivio.leggi_fatti, "/v1/nomi": archivio.leggi_nomi,
           "/v1/identita": archivio.leggi_identita,
           "/v1/esterni": archivio.leggi_esterni, "/v1/nomi-ip": archivio.leggi_nomi_ip,
           "/v1/connessioni": archivio.leggi_connessioni,
           "/v1/apparati": archivio.leggi_apparati,  # flussi esportati dagli apparati, per coppia di interfacce
           "/v1/nat": archivio.leggi_nat,  # traduzioni NAT raccontate dagli apparati (uscita e pubblicazioni)
           "/v1/firme": archivio.leggi_firme,  # le firme di Suricata (da suricata.rules), con accesa/spenta
           "/v1/avvisi": archivio.leggi_avvisi,  # avvisi di Suricata per firma e coppia (vuota senza Suricata)
           "/v1/accessi": archivio.leggi_accessi}  # vuota finché sul collector ACCESSI non è 1


def _intero(valori: dict, nome: str, ripiego: int) -> int:
    try:
        return int(valori.get(nome, [ripiego])[0])
    except (TypeError, ValueError):
        raise ValueError(nome)


# Suricata scrive `stats` ogni 60 secondi: se in 15 minuti non ne è arrivato uno, da acceso è fermo.
STATS_RECENTI_S = 900


def stato_suricata(db, adesso: float | None = None) -> str:
    """"spento" (SURICATA=0 o assente), "attivo" (acceso e `stats` recenti), "fermo" (acceso e niente da 15 minuti)."""
    if os.environ.get("SURICATA", "0") != "1":
        return "spento"
    try:
        ultimo = float(archivio.leggi_stato(db, "suricata_stats_ts", "0") or 0)
    except ValueError:
        ultimo = 0.0
    return "attivo" if (time.time() if adesso is None else adesso) - ultimo <= STATS_RECENTI_S else "fermo"


def _anomalie(db) -> dict:
    try:
        v = json.loads(archivio.leggi_stato(db, "anomalie_flusso", "{}") or "{}")
    except ValueError:
        return {}
    return v if isinstance(v, dict) else {}


def _senza_doppioni(coppie: list[tuple[str, object]]) -> dict:
    d = dict(coppie)
    if len(d) != len(coppie):
        raise ValueError("chiave ripetuta")
    return d


def crea_server(percorso_db: str, gettone: str, nome: str, avviato: str,
                indirizzo: str = "0.0.0.0", porta: int = PORTA,
                certificato: str | None = None, chiave: str | None = None,
                gettone_scrittura: str = "", cartella_regole: str = "",
                cartella_stato: str = "/var/lib/collector-regole") -> ThreadingHTTPServer:
    """Il server pronto (non ancora in ascolto attivo: chi chiama fa `serve_forever`).
    Senza certificato parla HTTP: serve solo alle prove.
    Senza `gettone_scrittura` (o senza `cartella_regole`) ogni rotta di scrittura risponde 404, come se non esistesse."""
    if not gettone:
        raise ValueError("gettone vuoto: l'API non parte senza")
    if gettone_scrittura and hmac.compare_digest(gettone_scrittura.encode(), gettone.encode()):
        raise ValueError("il gettone di scrittura deve essere diverso da quello di lettura")
    atteso = f"Bearer {gettone}".encode()
    atteso_scrittura = f"Bearer {gettone_scrittura}".encode() if gettone_scrittura and cartella_regole else b""
    percorso_richiesta = os.path.join(cartella_regole, "richiesta.json") if cartella_regole else ""
    percorso_stato = os.path.join(cartella_stato, "stato.json") if cartella_stato else ""

    class Richiesta(BaseHTTPRequestHandler):
        server_version = "collector"
        sys_version = ""
        protocol_version = "HTTP/1.1"

        def log_message(self, *_a: object) -> None:  # niente IP nei log
            return

        def _rispondi(self, codice: int, corpo: dict) -> None:
            dati = json.dumps(corpo, separators=(",", ":")).encode()
            self.send_response(codice)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(dati)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(dati)

        def _scrittura(self, metodo: str) -> None:
            """PUT e DELETE: stessa guardia. Nessun gettone di scrittura configurato = la rotta non esiste (404)."""
            self.close_connection = True  # un corpo non letto non deve sporcare la richiesta dopo
            if not atteso_scrittura:
                self._rispondi(404, {"errore": "rotta sconosciuta"})
                return
            dato = (self.headers.get("Authorization") or "").encode()
            if not hmac.compare_digest(dato, atteso_scrittura):
                self._rispondi(401, {"errore": "gettone mancante o sbagliato"})
                return
            url = urlsplit(self.path)
            if metodo == "PUT" and url.path == "/v1/regole/scelte" and not url.query:
                self._metti_scelte()
            else:  # DELETE: il passo S7 ci metterà le sue rotte
                self._rispondi(404, {"errore": "rotta sconosciuta"})

        def _metti_scelte(self) -> None:
            lunghezza = self.headers.get("Content-Length")
            if lunghezza is None:
                self._rispondi(411, {"errore": "serve Content-Length"})
                return
            try:
                n = int(lunghezza)
            except ValueError:
                self._rispondi(400, {"errore": "Content-Length non valido"})
                return
            if n < 0:
                self._rispondi(400, {"errore": "Content-Length non valido"})
                return
            if n > regole.MAX_CORPO:
                self._rispondi(413, {"errore": "corpo oltre 1 MB"})
                return
            corpo = self.rfile.read(n)
            try:
                documento = json.loads(corpo.decode("utf-8"), object_pairs_hook=_senza_doppioni)
            except (ValueError, RecursionError):
                self._rispondi(400, {"errore": "il corpo non è JSON valido"})
                return
            errori = regole.valida(documento)
            if errori:
                self._rispondi(422, {"errore": "documento rifiutato", "motivi": errori[:20]})
                return
            if os.environ.get("PROFILO", "leggero") != "avanzato" or os.environ.get("SURICATA", "0") != "1":
                self._rispondi(409, {"errore": "suricata spento su questo collector"})
                return
            stato = regole.leggi_stato(percorso_stato)
            applicata = stato.get("versione_applicata")
            if isinstance(applicata, int) and documento["versione"] <= applicata:
                self._rispondi(409, {"errore": "versione non maggiore di quella applicata", "versione_applicata": applicata})
                return
            if regole.in_corso(percorso_stato):
                self._rispondi(409, {"errore": "un'applicazione è già in corso", "versione_chiesta": stato.get("versione_chiesta")})
                return
            try:
                os.makedirs(cartella_regole, exist_ok=True)
                regole.scrivi_atomico(percorso_richiesta, corpo)
            except OSError:
                self._rispondi(500, {"errore": "richiesta non scritta"})
                return
            self._rispondi(202, {"versione": documento["versione"], "stato": "in_applicazione"})

        def do_PUT(self) -> None:  # noqa: N802
            self._scrittura("PUT")

        def do_DELETE(self) -> None:  # noqa: N802
            self._scrittura("DELETE")

        def _non_ammesso(self) -> None:
            self.close_connection = True
            self._rispondi(405, {"errore": "metodo non ammesso"})

        do_POST = do_PATCH = do_HEAD = do_OPTIONS = _non_ammesso  # noqa: N815

        def do_GET(self) -> None:  # noqa: N802 (nome imposto da http.server)
            dato = (self.headers.get("Authorization") or "").encode()
            if not hmac.compare_digest(dato, atteso):
                self._rispondi(401, {"errore": "gettone mancante o sbagliato"})
                return
            url = urlsplit(self.path)
            try:
                db = archivio.apri(percorso_db)
                try:
                    if url.path == "/v1/stato":
                        visti = int(archivio.leggi_stato(db, "pacchetti_visti", "0"))
                        persi = int(archivio.leggi_stato(db, "pacchetti_persi", "0"))
                        self._rispondi(200, {
                            "versione": VERSIONE, "nome": nome, "avviato": avviato,
                            "ultimo_seq": archivio.ultimo_seq(db),
                            "ultimo_fatto": archivio.ultimo_seq(db, "fatto"),
                            "ultimo_nome": archivio.ultimo_seq(db, "nome"),
                            "pacchetti_visti": visti, "pacchetti_persi": persi,
                            "copertura": 1.0 if visti + persi == 0 else round(1 - persi / (visti + persi), 6),
                            # sonda avanzata (23/11): chi conta, e se Zeek è fermo per il disco
                            "profilo": archivio.leggi_stato(db, "profilo", "leggero"),
                            "motore": archivio.leggi_stato(db, "motore", "pmacct"),
                            "versione_motore": archivio.leggi_stato(db, "versione_motore", ""),
                            "freno": archivio.leggi_stato(db, "freno", "0") == "1",
                            # l'ultima finestra in cui il tetto sulle righe ha tagliato del dettaglio ("" = mai)
                            "finestra_tagliata": archivio.leggi_stato(db, "finestra_tagliata", ""),
                            "scartati": int(archivio.leggi_stato(db, "zeek_scartati", "0") or 0),
                            # flussi dagli apparati (01/12): chi manda, e quante righe sono arrivate da chi non è dichiarato
                            "apparati": archivio.stato_apparati(db),
                            "flussi_rifiutati": int(archivio.leggi_stato(db, "flussi_rifiutati", "0") or 0),
                            # Suricata (09/12): acceso o no, pacchetti visti e persi, righe EVE scartate
                            "suricata": stato_suricata(db),
                            "versione_suricata": archivio.leggi_stato(db, "versione_suricata", ""),
                            "suricata_visti": int(archivio.leggi_stato(db, "suricata_visti", "0") or 0),
                            "suricata_persi": int(archivio.leggi_stato(db, "suricata_persi", "0") or 0),
                            "eve_scartati": int(archivio.leggi_stato(db, "eve_scartati", "0") or 0),
                            "anomalie_flusso": _anomalie(db),
                        })
                    elif url.path == "/v1/regole/stato":
                        self._rispondi(200, regole.stato_pubblico(regole.stato_visto(percorso_stato)))
                    elif url.path in LETTURE:
                        q = parse_qs(url.query)
                        dopo, limite = _intero(q, "dopo", 0), _intero(q, "limite", 1000)
                        if dopo < 0 or not 1 <= limite <= 1000:
                            raise ValueError("limite")
                        righe, ultimo, altri, buco = LETTURE[url.path](db, dopo, limite)
                        self._rispondi(200, {"righe": righe, "ultimo_seq": ultimo, "altri": altri, "buco": buco})
                    else:
                        self._rispondi(404, {"errore": "rotta sconosciuta"})
                finally:
                    db.close()
            except ValueError as e:
                self._rispondi(400, {"errore": f"parametro non valido: {e}"})

    srv = ThreadingHTTPServer((indirizzo, porta), Richiesta)
    srv.daemon_threads = True
    if certificato:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(certificato, chiave)
        srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    return srv
