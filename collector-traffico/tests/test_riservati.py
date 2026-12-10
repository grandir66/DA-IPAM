"""Valori riservati (S7, ZONA ROSSA): cifrati con la chiave pubblica del cliente, mai in chiaro in nessun posto.

La cattura `dati/riservati-banco.pcap` si rifà con `dati/genera_riservati_pcap.py`; i valori sono inventati
(`Prova-Segreto-7731`, `comunita-di-prova-7731`). Le chiavi si generano qui, con `openssl genpkey` (`chiavi_di_prova.py`).

Vista rossa: `test_non_fuga_estesa` deve diventare ROSSA se `riservati.cifra` restituisce il valore com'è. Si prova così
(vedi il commit): sostituire il corpo di `cifra` con `return valore.decode()`, lanciare questa prova, rimettere com'era.
"""
import base64
import contextlib
import hmac
import io
import json
import logging
import os
import subprocess
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock

from collector import __main__ as principale
from collector import api, archivio, profili, riservati
from collector.ascolto import Ascolto, leggi_pcap
from tests.chiavi_di_prova import chiavi, decifra
from tests.dati import genera_riservati_pcap as gen

PCAP = os.path.join(os.path.dirname(__file__), "dati", "riservati-banco.pcap")
RETI = ["192.0.2.0/24", "198.51.100.0/24"]
SALE = "ab" * 32
SEGRETO, COMUNITA, UTENTE = "Prova-Segreto-7731", "comunita-di-prova-7731", "prova-utente"
SEGRETI = (SEGRETO, COMUNITA, UTENTE)


def _b64_varianti(b: bytes) -> set[bytes]:
    """Il base64 di `b` comunque cada rispetto ai gruppi di 3 byte (anche dentro un testo più lungo)."""
    fuori = {base64.b64encode(b)}
    for p in (1, 2):
        enc = base64.b64encode(b"\0" * p + b)
        fuori.add(enc[(8 * p) // 6 + 1:-2])
    return fuori


def varianti() -> set[bytes]:
    base = [s.encode() for s in SEGRETI] + [f"{UTENTE}:{SEGRETO}".encode(), f"\0{UTENTE}\0{SEGRETO}".encode(),
                                           json.dumps({"u": UTENTE, "v": SEGRETO}, separators=(",", ":")).encode()]
    fuori = set()
    for b in base:
        fuori |= {b, b.hex().encode(), b.hex().upper().encode()} | _b64_varianti(b)
    return fuori


def trovati(cartella: str, extra: tuple[bytes, ...] = ()) -> list[str]:
    """I file sotto `cartella` (database, -wal, -shm, temporanei, chiavi) che contengono un valore in una delle forme."""
    fuori = []
    for radice, _, nomi in os.walk(cartella):
        for nome in nomi:
            with open(os.path.join(radice, nome), "rb") as f:
                dati = f.read()
            if any(v in dati for v in varianti()) or any(e in dati for e in extra):
                fuori.append(os.path.join(radice, nome))
    return fuori


def chiama(base: str, metodo: str, percorso: str, gettone: str | None, corpo: object = None) -> tuple[int, bytes]:
    dati = None if corpo is None else (corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode())
    r = urllib.request.Request(base + percorso, method=metodo, data=dati)
    if gettone is not None:
        r.add_header("Authorization", f"Bearer {gettone}")
    try:
        with urllib.request.urlopen(r, timeout=10) as risposta:
            return risposta.status, risposta.read()
    except urllib.error.HTTPError as e:
        try:
            return e.code, e.read()
        finally:
            e.close()


class _Registro(logging.Handler):
    def __init__(self):
        super().__init__(logging.DEBUG)
        self.testi: list[str] = []

    def emit(self, record):
        self.testi.append(record.getMessage())


class Banco(unittest.TestCase):
    """Una cartella di lavoro per prova: database, cartella della chiave, e il collegamento come in `ascolto.main()`."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.lavoro = self._tmp.name
        self.db_path = os.path.join(self.lavoro, "collector.db")
        self.cartella = os.path.join(self.lavoro, "riservati")
        os.makedirs(self.cartella, mode=0o700)
        self.falliti = 0
        self.registro = _Registro()
        radice = logging.getLogger()
        self._livello = radice.level
        radice.setLevel(logging.DEBUG)
        radice.addHandler(self.registro)
        self.addCleanup(lambda: (radice.removeHandler(self.registro), radice.setLevel(self._livello)))

    def metti_chiave(self, versione=1, nome="a", sale=SALE):
        riservati.salva_chiave(self.cartella, versione, chiavi()[nome]["pubblica_pem"], sale)
        db = archivio.apri(self.db_path)
        archivio.metti_versione_riservati(db, versione)
        db.close()

    def _fallita(self):
        self.falliti += 1
        db = archivio.apri(self.db_path)
        archivio.aggiungi_stato(db, "riservati_falliti", 1)
        db.close()

    def esegui(self, profilo="leggero", chiudi=True, pcap=PCAP):
        """Lo stesso collegamento di `ascolto.main()`: la cattura passa da `Ascolto` con un `Riservati` vero."""
        db = archivio.apri(self.db_path)
        self.fatti = []
        ris = riservati.Riservati(
            riservati.Chiave(self.cartella),
            lambda riga, versione: archivio.scrivi_riservato(db, riga, versione),
            lambda versione, voci: archivio.aggiungi_volte_riservati(db, versione, voci),
            self._fallita)
        a = Ascolto(RETI, lambda *x: self.fatti.append(x), lambda v, c: None, profilo=profilo, riservati=ris)
        ultimo = 0
        with open(pcap, "rb") as f:
            for t, p in leggi_pcap(f):
                a.pacchetto(int(t), p)
                ultimo = int(t)
        a.chiudi(ultimo + 600)
        if chiudi:
            db.close()
            return None
        return db

    def righe(self):
        db = archivio.apri(self.db_path)
        try:
            return archivio.leggi_riservati(db, 0, 1000)[0]
        finally:
            db.close()

    def server(self):
        self.db_api = self.db_path
        srv = api.crea_server(self.db_path, "lettura-di-prova", "banco", "2026-12-09 10:00:00", "127.0.0.1", 0,
                              gettone_scrittura="scrittura-di-prova", cartella_riservati=self.cartella)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        return f"http://127.0.0.1:{srv.server_address[1]}"


class Riservati(Banco):
    def test_1_senza_chiave_non_esce_niente(self):
        self.esegui()
        self.assertEqual(self.righe(), [])
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM riservato").fetchone()[0], 0)
        self.assertEqual(archivio.leggi_stato(db, "riservati_falliti", "0"), "0")

    def test_1b_il_database_dice_si_ma_i_file_no_resta_chiuso(self):
        self.metti_chiave()
        os.unlink(os.path.join(self.cartella, riservati.FILE_CHIAVE))
        self.esegui()
        self.assertEqual(self.righe(), [])

    def test_2_con_la_chiave_le_righe_si_aprono_con_la_privata(self):
        self.metti_chiave(1, "a")
        self.esegui()
        righe = self.righe()
        per_porta = {(r["tipo"], r["porta"], r["server"]): r for r in righe}
        self.assertEqual(len(righe), 8, [(r["tipo"], r["porta"]) for r in righe])
        atteso = {
            ("chiaro_ftp", 21, "198.51.100.21"): (UTENTE, SEGRETO, 2),
            ("chiaro_posta", 110, "198.51.100.110"): (UTENTE, SEGRETO, 1),
            ("chiaro_posta", 143, "198.51.100.143"): (UTENTE, SEGRETO, 1),
            ("chiaro_posta", 25, "198.51.100.25"): (UTENTE, SEGRETO, 1),    # AUTH PLAIN
            ("chiaro_posta", 25, "198.51.100.26"): (UTENTE, SEGRETO, 1),    # AUTH LOGIN
            ("chiaro_http_basic", 80, "198.51.100.80"): (UTENTE, SEGRETO, 1),
            ("chiaro_ldap", 389, "198.51.100.89"): (f"cn={UTENTE},dc=esempio,dc=test", SEGRETO, 1),
            ("snmp_vecchio", 161, "198.51.100.61"): ("", COMUNITA, 1),
        }
        self.assertEqual(set(per_porta), set(atteso))
        for chiave, (u, v, volte) in atteso.items():
            r = per_porta[chiave]
            self.assertEqual(decifra(chiavi()["a"]["privata"], r["cifrato"]), {"u": u, "v": v}, chiave)
            self.assertEqual((r["versione_chiave"], r["volte"], r["noto"], r["troppo_lungo"], r["client"]), (1, volte, 0, 0, "192.0.2.10"), chiave)
            self.assertEqual(r["impronta"], hmac.new(bytes.fromhex(SALE), v.encode(), "sha256").hexdigest()[:32])
            self.assertEqual(r["giorno"], "2026-12-09")

    def test_2b_stesso_valore_stessa_impronta_fra_protocolli(self):
        self.metti_chiave()
        self.esegui()
        impronte = {r["impronta"] for r in self.righe() if r["tipo"] != "snmp_vecchio"}
        self.assertEqual(len(impronte), 1)

    def test_2c_avanzato_legge_i_valori_ma_non_scrive_il_fatto_due_volte(self):
        """Nel profilo avanzato i fatti di FTP, HTTP Basic, LDAP e SNMP sono di Zeek: `ascolto` legge solo il valore."""
        self.metti_chiave()
        self.esegui(profilo="avanzato")
        self.assertEqual(len(self.righe()), 8)
        self.assertFalse({f[1] for f in self.fatti} & profili.DA_ZEEK)

    def test_3_non_fuga_estesa(self):
        """I valori inventati — in chiaro, in base64 e in esadecimale — non sono in NESSUN file della cartella di lavoro
        (database con il suo -wal e -shm, file temporanei), né nei log, né nell'uscita, né in una risposta dell'API."""
        base = self.server()
        pem = chiavi()["a"]["pubblica_pem"]
        codice, _ = chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova",
                           {"versione": 1, "chiave_pubblica": pem, "sale": SALE})
        self.assertEqual(codice, 200)
        fuori, errori = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(fuori), contextlib.redirect_stderr(errori):
            db = self.esegui(chiudi=False)  # aperto: il -wal c'è ancora
        try:
            self.assertTrue(os.path.exists(self.db_path + "-wal") and os.path.getsize(self.db_path + "-wal") > 0,
                            "senza -wal la prova non guarda dove i dati passano per primi")
            self.assertEqual(trovati(self.lavoro), [])
        finally:
            db.close()
        self.assertEqual(trovati(self.lavoro), [])
        self.assertEqual(len(self.righe()), 8)
        corpi = [chiama(base, "GET", p, "lettura-di-prova")[1] for p in ("/v1/riservati?dopo=0", "/v1/stato", "/v1/riservati?dopo=x", "/v1/fatti?dopo=0")]
        corpi += [chiama(base, "GET", "/v1/stato", None)[1], chiama(base, "GET", "/v1/riservati", "scrittura-di-prova")[1],
                  chiama(base, "PUT", "/v1/riservati/chiave", "lettura-di-prova", {"x": 1})[1],
                  chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", {"versione": 2, "chiave_pubblica": SEGRETO, "sale": COMUNITA})[1],
                  chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", b"{" + SEGRETO.encode())[1]]
        tutto = [c for c in corpi] + [fuori.getvalue().encode(), errori.getvalue().encode(), "\n".join(self.registro.testi).encode()]
        for testo in tutto:
            for v in varianti():
                self.assertNotIn(v, testo)
        # mai il sale né la chiave nelle risposte
        for c in corpi:
            self.assertNotIn(SALE.encode(), c)
            self.assertNotIn(pem.splitlines()[1].encode(), c)
        # la risposta di /v1/riservati ha il testo cifrato (che non è nessuna delle forme) e non il valore
        self.assertIn(b'"cifrato":"', corpi[0])

    def test_3b_la_prova_sa_trovare(self):
        """Controllo della prova: se un valore fosse su disco, `trovati` lo direbbe (anche in base64 e in esadecimale)."""
        for scritto in (SEGRETO.encode(), SEGRETO.encode().hex().encode(), base64.b64encode(f"{UTENTE}:{SEGRETO}".encode()),
                        b"xx" + base64.b64encode(b"A" + COMUNITA.encode()) + b"yy"):
            with tempfile.TemporaryDirectory() as t:
                with open(os.path.join(t, "wal"), "wb") as f:
                    f.write(b"\0" * 10 + scritto + b"\0")
                self.assertTrue(trovati(t), scritto)

    def test_4_delete_svuota_e_chiude(self):
        base = self.server()
        chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova",
               {"versione": 1, "chiave_pubblica": chiavi()["a"]["pubblica_pem"], "sale": SALE})
        self.esegui()
        self.assertEqual(len(json.loads(chiama(base, "GET", "/v1/riservati?dopo=0", "lettura-di-prova")[1])["righe"]), 8)
        self.assertEqual(chiama(base, "DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 204)
        self.assertEqual(json.loads(chiama(base, "GET", "/v1/riservati?dopo=0", "lettura-di-prova")[1])["righe"], [])
        db = archivio.apri(self.db_path)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM riservato").fetchone()[0], 0)
        self.assertEqual(archivio.leggi_stato(db, "riservati_versione"), "")
        self.assertEqual(os.listdir(self.cartella), [])
        # un ascolto che aveva ancora la chiave in memoria non può scrivere dopo il DELETE: lo vieta la transazione
        riga = {"giorno": "2026-12-09", "visto": "2026-12-09 10:00:00", "tipo": "chiaro_ftp", "client": "a", "server": "b", "porta": 21,
                "impronta": "0" * 32, "noto": 0, "troppo_lungo": 0, "cifrato": "x", "volte": 1}
        self.assertEqual(archivio.scrivi_riservato(db, riga, 1), "chiave")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM riservato").fetchone()[0], 0)
        db.close()
        # idempotente, e nuova cattura senza chiave: niente
        self.assertEqual(chiama(base, "DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 204)
        self.esegui()
        self.assertEqual(self.righe(), [])
        stato = json.loads(chiama(base, "GET", "/v1/stato", "lettura-di-prova")[1])
        self.assertEqual(stato["riservati"], {"acceso": False, "versione": 0})

    def _ftp(self, valore: bytes, adesso=1796810400):
        db = archivio.apri(self.db_path)
        ris = riservati.Riservati(riservati.Chiave(self.cartella), lambda r, v: archivio.scrivi_riservato(db, r, v),
                                  lambda v, voci: archivio.aggiungi_volte_riservati(db, v, voci), self._fallita, lato=lambda ip: ip)
        ris.pacchetto(adesso, 6, "192.0.2.10", "198.51.100.21", 40001, 21, b"USER u\r\n")
        ris.pacchetto(adesso, 6, "192.0.2.10", "198.51.100.21", 40001, 21, b"PASS " + valore + b"\r\n")
        db.close()

    def test_5_valore_lungo_niente_testo_cifrato(self):
        self.metti_chiave()
        # {"u":"u","v":"…"} = 16 byte di cornice + il valore: 284 byte di valore = 300 → si cifra; 286 → 302, no
        self._ftp(b"x" * 284)
        self._ftp(b"y" * 286)
        r = {x["impronta"]: x for x in self.righe()}
        self.assertEqual(len(r), 2)
        corta, lunga = [x for x in self.righe() if x["troppo_lungo"] == 0][0], [x for x in self.righe() if x["troppo_lungo"] == 1][0]
        self.assertEqual(decifra(chiavi()["a"]["privata"], corta["cifrato"]), {"u": "u", "v": "x" * 284})
        self.assertEqual((lunga["cifrato"], lunga["troppo_lungo"]), ("", 1))
        self.assertEqual(len(lunga["impronta"]), 32)

    def test_5b_noto_per_i_valori_di_serie(self):
        self.metti_chiave()
        db = archivio.apri(self.db_path)
        ris = riservati.Riservati(riservati.Chiave(self.cartella), lambda r, v: archivio.scrivi_riservato(db, r, v),
                                  lambda v, voci: archivio.aggiungi_volte_riservati(db, v, voci), self._fallita, lato=lambda ip: ip)
        for i, c in enumerate((b"public", b"private", b"altra-comunita")):
            ris.pacchetto(1796810400, 17, "192.0.2.10", "198.51.100.61", 40000 + i, 161, gen.snmp_v2c(c))
        db.close()
        self.assertEqual(sorted((decifra(chiavi()["a"]["privata"], r["cifrato"])["v"], r["noto"]) for r in self.righe()),
                         [("altra-comunita", 0), ("private", 1), ("public", 1)])

    def test_6_openssl_fallisce_nessuna_riga_il_contatore_sale_nessun_valore_nei_log(self):
        self.metti_chiave()
        guasti = [subprocess.CompletedProcess([], 1, b"", b"errore con " + SEGRETO.encode()),
                  subprocess.TimeoutExpired(["openssl"], 5), FileNotFoundError("openssl")]
        for guasto in guasti:
            self.setUp()  # cartella nuova per ogni guasto
            self.metti_chiave()
            doppio = mock.Mock(side_effect=[guasto] * 20) if isinstance(guasto, BaseException) else mock.Mock(return_value=guasto)
            with mock.patch.object(riservati, "_openssl", doppio), self.assertLogs("collector.riservati", level="WARNING") as log:
                self.esegui()
            self.assertEqual(self.righe(), [], guasto)
            self.assertEqual(self.falliti, 1, "dopo un guasto si aspetta 60 secondi prima di riprovare")
            self.assertEqual(doppio.call_count, 1)
            db = archivio.apri(self.db_path)
            self.assertEqual(archivio.leggi_stato(db, "riservati_falliti"), "1")
            db.close()
            for v in varianti():
                self.assertNotIn(v.decode("latin-1"), "\n".join(log.output) + "\n".join(self.registro.testi))
            self.assertEqual(trovati(self.lavoro), [])

    def test_6b_il_valore_va_solo_allo_stdin(self):
        self.metti_chiave()
        visti = []
        vero = subprocess.run

        def spia(argomenti, **kw):
            visti.append((list(argomenti), kw.get("env"), kw.get("input")))
            return vero(argomenti, **kw)
        with mock.patch.object(riservati.subprocess, "run", spia):
            self.esegui()
        self.assertEqual(len(visti), 8)
        for argomenti, env, dati in visti:
            self.assertEqual(argomenti[:3], ["openssl", "pkeyutl", "-encrypt"])
            self.assertIn("rsa_oaep_md:sha256", argomenti)
            self.assertIn("rsa_mgf1_md:sha256", argomenti)
            self.assertTrue(dati.startswith(b'{"u":'))
            for s in SEGRETI:
                self.assertFalse(any(s in a for a in argomenti) or any(s in str(v) for v in (env or {}).values()))

    def test_7_cambio_di_chiave_righe_nuove_con_la_versione_nuova(self):
        self.metti_chiave(1, "a")
        self.esegui()
        self.metti_chiave(2, "b", sale="cd" * 32)
        self.esegui()
        righe = self.righe()
        self.assertEqual(sorted({r["versione_chiave"] for r in righe}), [1, 2])
        self.assertEqual(len(righe), 16)
        for r in righe:
            mia, altra = ("a", "b") if r["versione_chiave"] == 1 else ("b", "a")
            self.assertEqual(decifra(chiavi()[mia]["privata"], r["cifrato"])["v"] in (SEGRETO, COMUNITA), True)
            with self.assertRaises(subprocess.CalledProcessError):
                decifra(chiavi()[altra]["privata"], r["cifrato"])
        # il sale è cambiato: la stessa password ha un'impronta diversa fra le due versioni
        self.assertEqual(len({r["impronta"] for r in righe if r["tipo"] == "chiaro_ftp"}), 2)

    def test_8_valori_non_stampabili_si_scartano_interi(self):
        self.metti_chiave()
        self._ftp(b"abc\x01def")
        self._ftp(b"\xff\xfe")
        self.assertEqual(self.righe(), [])
        self.assertEqual(self.falliti, 0)

    def test_9_tetto_di_righe_per_giorno(self):
        self.metti_chiave()
        spia = mock.Mock(wraps=riservati.cifra)
        with mock.patch.object(archivio, "RISERVATI_PER_GIORNO", 3), mock.patch.object(riservati, "cifra", spia):
            self.esegui()
        self.assertEqual(len(self.righe()), 3)
        self.assertEqual(spia.call_count, 4, "dopo il tetto non si cifra più niente")

    def test_10_potatura_a_sette_giorni(self):
        self.metti_chiave()
        self.esegui()
        db = archivio.apri(self.db_path)
        db.execute("UPDATE riservato SET giorno = date('now', '-8 days') WHERE tipo = 'chiaro_ftp'")
        db.commit()
        archivio.sfoltisci(db, 7)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM riservato").fetchone()[0], 7)
        db.close()


BASE = 1796810400  # 2026-12-09 10:00:00 UTC


class Correzioni(Banco):
    """Revisione del 09/12 sul passo S7: rotta della chiave collegata, limiti PRIMA di `openssl`, versioni, WAL."""

    def ris(self, db):
        r = riservati.crea(db, self.cartella, self._fallita)
        r.collega(lambda ip: ip)
        return r

    def pass_(self, ris, valore: str, adesso: int, client="192.0.2.10", server="198.51.100.21", porta=40001):
        ris.pacchetto(adesso, 6, client, server, porta, 21, b"PASS " + valore.encode() + b"\r\n")

    @contextlib.contextmanager
    def conta_openssl(self):
        chiamate = []
        vero = subprocess.run

        def spia(argomenti, **kw):
            chiamate.append(list(argomenti))
            return vero(argomenti, **kw)
        with mock.patch.object(riservati.subprocess, "run", spia):
            yield chiamate

    # 1. la rotta della chiave, come la costruisce la produzione
    def test_1_main_collega_la_rotta_della_chiave(self):
        dati = os.path.join(self.lavoro, "dati")
        os.makedirs(dati)
        srv = principale.crea_api(dati, os.path.join(dati, "collector.db"), "lettura-di-prova", "scrittura-di-prova",
                                  "2026-12-09 10:00:00", certificato=None, chiave=None, indirizzo="127.0.0.1", porta=0)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        base = f"http://127.0.0.1:{srv.server_address[1]}"
        doc = {"versione": 1, "chiave_pubblica": chiavi()["a"]["pubblica_pem"], "sale": SALE}
        self.assertEqual(chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", doc)[0], 200)
        self.assertTrue(os.path.isfile(os.path.join(dati, "riservati", riservati.FILE_CHIAVE)), "la cartella è <dati>/riservati")
        self.assertEqual(chiama(base, "DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 204)

    # 2. nomi utente in attesa
    def test_2_gli_utenti_in_attesa_scadono_senza_nuovi_user(self):
        self.metti_chiave()
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        r = self.ris(db)
        r.pacchetto(BASE, 6, "192.0.2.10", "198.51.100.21", 40001, 21, b"USER mario\r\n")
        self.assertEqual(len(r._attese), 1)
        r.pacchetto(BASE + 4, 6, "192.0.2.11", "198.51.100.21", 40002, 21, b"NOOP\r\n")
        self.assertEqual(len(r._attese), 1, "prima della scadenza resta")
        r.pacchetto(BASE + 36, 6, "192.0.2.11", "198.51.100.21", 40002, 21, b"NOOP\r\n")
        self.assertEqual(len(r._attese), 0, "oltre ~35 secondi non resta in memoria")
        r._ricorda(BASE + 100, ("a", 1, "b", 21), b"x", "user")
        r._ricorda(BASE + 131, ("c", 1, "b", 21), b"y", "user")
        self.assertEqual(list(r._attese), [("c", 1, "b", 21)], "ogni _ricorda toglie le scadute")

    # 3. limiti prima di cifrare
    def test_3_cento_password_in_un_secondo_sulla_stessa_coppia(self):
        self.metti_chiave()
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        r = self.ris(db)
        with self.conta_openssl() as chiamate:
            for i in range(100):
                self.pass_(r, f"Prova-pw-{i:03d}", BASE)
        self.assertLessEqual(len(chiamate), 25)
        self.assertLessEqual(len(self.righe()), 50)
        r.chiudi_finestra(BASE + 600)
        self.assertEqual(int(archivio.leggi_stato(db, "riservati_scartati", "0")), 100 - len(chiamate))

    def test_3b_tetto_per_coppia_cinquanta_valori_distinti(self):
        self.metti_chiave()
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        r = self.ris(db)
        with self.conta_openssl() as chiamate:
            for i in range(100):
                self.pass_(r, f"Prova-pw-{i:03d}", BASE + i // 5)  # 5 al secondo: il ritmo non scarta niente
            self.pass_(r, "Prova-altra-coppia", BASE + 30, client="192.0.2.99")
        self.assertEqual(len(chiamate), 51)
        self.assertEqual(len(self.righe()), 51)
        r.chiudi_finestra(BASE + 600)
        self.assertEqual(int(archivio.leggi_stato(db, "riservati_scartati", "0")), 50)

    def test_3c_tetto_del_giorno_pieno_non_si_cifra(self):
        self.metti_chiave()
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        r = self.ris(db)
        with mock.patch.object(archivio, "RISERVATI_PER_GIORNO", 3):
            for i in range(3):
                self.pass_(r, f"Prova-pw-{i}", BASE + i)
            self.assertEqual(len(self.righe()), 3)
            r2 = self.ris(db)  # un ascolto ripartito: la memoria è vuota, il conto lo dice il database
            with self.conta_openssl() as chiamate:
                for i in range(10):
                    self.pass_(r2, f"Prova-nuova-{i}", BASE + 10 + i, client=f"192.0.2.{20 + i}")
        self.assertEqual(chiamate, [])
        r2.chiudi_finestra(BASE + 600)
        base = self.server()
        stato = json.loads(chiama(base, "GET", "/v1/stato", "lettura-di-prova")[1])
        self.assertEqual(stato["riservati_scartati"], 10)

    # 4. versione già usata
    def test_4_versione_usata_non_si_riusa_dopo_delete(self):
        base = self.server()
        doc = {"versione": 1, "chiave_pubblica": chiavi()["a"]["pubblica_pem"], "sale": SALE}
        self.assertEqual(chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", doc)[0], 200)
        self.assertEqual(chiama(base, "DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 204)
        self.assertEqual(chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", doc)[0], 409)
        self.assertEqual(chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova", dict(doc, versione=2))[0], 200)

    # 5. niente falso guasto
    def test_5_chiave_tolta_o_cambiata_non_e_un_guasto(self):
        self.metti_chiave(1, "a")
        db = archivio.apri(self.db_path)
        self.addCleanup(db.close)
        r = self.ris(db)
        self.pass_(r, "Prova-A", BASE)
        self.metti_chiave(3, "b", sale="cd" * 32)  # chiave-1.pem sparisce, la cache di Chiave dice ancora 1
        self.pass_(r, "Prova-B", BASE + 1)
        self.assertEqual((self.falliti, r._pausa_fino), (0, 0.0))
        self.pass_(r, "Prova-C", BASE + 2)  # nessuna pausa: la chiave nuova si legge e si usa
        self.assertEqual(sorted(x["versione_chiave"] for x in self.righe()), [1, 3])
        riservati.togli_file(self.cartella)
        self.pass_(r, "Prova-D", BASE + 3)
        self.pass_(r, "Prova-E", BASE + 4)
        self.assertEqual((self.falliti, r._pausa_fino), (0, 0.0))
        self.assertEqual(len(self.righe()), 2)

    # 6. WAL
    def test_6_delete_toglie_il_cifrato_da_ogni_file_del_database(self):
        base = self.server()
        chiama(base, "PUT", "/v1/riservati/chiave", "scrittura-di-prova",
               {"versione": 1, "chiave_pubblica": chiavi()["a"]["pubblica_pem"], "sale": SALE})
        aperto = self.esegui(chiudi=False)  # la connessione dell'ascolto resta aperta: il WAL resta
        self.addCleanup(aperto.close)
        cifrati = [r["cifrato"].encode() for r in self.righe()]
        self.assertEqual(len(cifrati), 8)

        def nei_file(c):
            trovati_in = []
            for n in os.listdir(self.lavoro):
                if os.path.isfile(os.path.join(self.lavoro, n)):
                    with open(os.path.join(self.lavoro, n), "rb") as f:
                        if c in f.read():
                            trovati_in.append(n)
            return trovati_in
        self.assertTrue(nei_file(cifrati[0]), "la prova sa trovare il testo cifrato")
        self.assertEqual(chiama(base, "DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 204)
        for c in cifrati:
            self.assertEqual(nei_file(c), [])


class ChiaveRiletta(Banco):
    def test_si_rilegge_quando_cambia_al_piu_ogni_30_secondi(self):
        c = riservati.Chiave(self.cartella)
        self.assertIsNone(c.corrente(1000))
        self.metti_chiave(1, "a")
        self.assertIsNone(c.corrente(1010), "dentro i 30 secondi non rilegge")
        self.assertEqual(c.corrente(1031)[0], 1)
        self.metti_chiave(2, "b", sale="cd" * 32)
        self.assertEqual(c.corrente(1040)[0], 1)
        k = c.corrente(1062)
        self.assertEqual((k[0], k[1]), (2, bytes.fromhex("cd" * 32)))
        os.unlink(os.path.join(self.cartella, riservati.FILE_CHIAVE))
        self.assertIsNone(c.corrente(1100))

    def test_chiusa_se_manca_o_non_si_legge(self):
        self.metti_chiave(1, "a")
        file = os.path.join(self.cartella, riservati.FILE_CHIAVE)
        for contenuto in (b"{no", b"[]", b'{"versione":1}', b'{"versione":1,"sale":"zz"}', json.dumps({"versione": True, "sale": SALE}).encode(),
                          json.dumps({"versione": 0, "sale": SALE}).encode(), json.dumps({"versione": 1, "sale": SALE + "0"}).encode()):
            with open(file, "wb") as f:
                f.write(contenuto)
            self.assertIsNone(riservati.leggi_chiave(self.cartella), contenuto)
        with open(file, "w") as f:
            json.dump({"versione": 1, "sale": SALE}, f)
        self.assertIsNotNone(riservati.leggi_chiave(self.cartella))
        os.unlink(os.path.join(self.cartella, "chiave-1.pem"))
        self.assertIsNone(riservati.leggi_chiave(self.cartella))
        self.assertIsNone(riservati.Chiave(os.path.join(self.lavoro, "non-c-e")).corrente(0))


if __name__ == "__main__":
    unittest.main()
