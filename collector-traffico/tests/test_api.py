import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

from collector import api, archivio


class Api(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        percorso = os.path.join(self.dir.name, "c.db")
        db = archivio.apri(percorso)
        archivio.scrivi_finestra(db, archivio.ora_utc(), [
            {"client": "192.168.99.10", "server": "192.168.99.221", "proto": 6, "porta": 502,
             "byte": 1000, "pacchetti": 7, "flussi": 1, "esterni": 0}] * 3)
        archivio.metti_stato(db, "pacchetti_visti", 950)
        archivio.metti_stato(db, "pacchetti_persi", 50)
        db.close()
        self.srv = api.crea_server(percorso, "gettone-di-prova", "banco", "2026-11-20 10:00:00", "127.0.0.1", 0)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.dir.cleanup()

    def chiedi(self, percorso, gettone="gettone-di-prova"):
        r = urllib.request.Request(self.base + percorso)
        if gettone is not None:
            r.add_header("Authorization", f"Bearer {gettone}")
        try:
            with urllib.request.urlopen(r, timeout=5) as risposta:
                return risposta.status, json.loads(risposta.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_401_senza_gettone_o_sbagliato(self):
        self.assertEqual(self.chiedi("/v1/stato", None)[0], 401)
        self.assertEqual(self.chiedi("/v1/coppie?dopo=0", "altro")[0], 401)

    def test_stato(self):
        codice, s = self.chiedi("/v1/stato")
        self.assertEqual(codice, 200)
        self.assertEqual((s["nome"], s["ultimo_seq"], s["pacchetti_visti"], s["pacchetti_persi"], s["copertura"]),
                         ("banco", 3, 950, 50, 0.95))
        # un collector che non ha mai scritto il profilo è il leggero di prima
        self.assertEqual((s["profilo"], s["motore"], s["versione_motore"], s["freno"], s["scartati"]), ("leggero", "pmacct", "", False, 0))
        righe = self.chiedi("/v1/coppie?dopo=0")[1]["righe"]
        self.assertTrue(all(r["byte_ritorno"] is None and r["risposta"] is None for r in righe))  # «non so», mai 0

    def test_avvisi_e_campi_di_suricata_nello_stato(self):
        percorso = os.path.join(self.dir.name, "c.db")
        db = archivio.apri(percorso)
        archivio.scrivi_avvisi(db, "2026-12-09 10:00:00", [
            {"durata_s": 300, "sid": 9000001, "gid": 1, "rev": 2, "gravita": 1, "client": "192.0.2.10", "server": "198.51.100.20",
             "proto": 6, "porta": 80, "verso": "to_server", "app_proto": "http", "volte": 4}])
        archivio.metti_stato(db, "versione_suricata", "8.0.8")
        archivio.metti_stato(db, "suricata_visti", 5000)
        archivio.metti_stato(db, "suricata_persi", 25)
        archivio.metti_stato(db, "eve_scartati", 2)
        archivio.metti_stato(db, "anomalie_flusso", json.dumps({"STREAM_3WHS_ACK_IN_WRONG_DIR": 2}))
        db.close()
        codice, a = self.chiedi("/v1/avvisi?dopo=0")
        self.assertEqual((codice, a["ultimo_seq"], a["altri"], a["buco"]), (200, 1, False, False))
        self.assertEqual(a["righe"], [{"seq": 1, "inizio": "2026-12-09 10:00:00", "durata_s": 300, "sid": 9000001, "gid": 1, "rev": 2,
                                       "gravita": 1, "client": "192.0.2.10", "server": "198.51.100.20", "proto": 6, "porta": 80,
                                       "verso": "to_server", "app_proto": "http", "volte": 4}])
        s = self.chiedi("/v1/stato")[1]
        self.assertEqual((s["versione_suricata"], s["suricata_visti"], s["suricata_persi"], s["eve_scartati"], s["anomalie_flusso"]),
                         ("8.0.8", 5000, 25, 2, {"STREAM_3WHS_ACK_IN_WRONG_DIR": 2}))

    def test_stato_suricata_spento_attivo_fermo(self):
        db = archivio.apri(os.path.join(self.dir.name, "c.db"))
        anteriore = os.environ.get("SURICATA")
        try:
            os.environ.pop("SURICATA", None)
            self.assertEqual(api.stato_suricata(db), "spento")
            self.assertEqual(self.chiedi("/v1/stato")[1]["suricata"], "spento")
            os.environ["SURICATA"] = "0"
            self.assertEqual(api.stato_suricata(db), "spento")
            os.environ["SURICATA"] = "1"
            self.assertEqual(api.stato_suricata(db), "fermo")  # acceso, mai una `stats`
            archivio.metti_stato(db, "suricata_stats_ts", 1000.0)
            self.assertEqual(api.stato_suricata(db, adesso=1000.0 + 899), "attivo")
            self.assertEqual(api.stato_suricata(db, adesso=1000.0 + 901), "fermo")
        finally:
            db.close()
            if anteriore is None:
                os.environ.pop("SURICATA", None)
            else:
                os.environ["SURICATA"] = anteriore

    def test_coppie_col_cursore(self):
        codice, c = self.chiedi("/v1/coppie?dopo=0&limite=2")
        self.assertEqual((codice, len(c["righe"]), c["ultimo_seq"], c["altri"], c["buco"]), (200, 2, 2, True, False))
        self.assertEqual(c["righe"][0]["porta"], 502)
        _, c = self.chiedi("/v1/coppie?dopo=2")
        self.assertEqual((len(c["righe"]), c["ultimo_seq"], c["altri"]), (1, 3, False))

    def test_parametri_sbagliati_e_rotta_sconosciuta(self):
        self.assertEqual(self.chiedi("/v1/coppie?dopo=abc")[0], 400)
        self.assertEqual(self.chiedi("/v1/coppie?limite=5000")[0], 400)
        self.assertEqual(self.chiedi("/v1/altro")[0], 404)

    def test_non_parte_senza_gettone(self):
        with self.assertRaises(ValueError):
            api.crea_server("x.db", "", "banco", "", "127.0.0.1", 0)


class ApiScrittura(unittest.TestCase):
    """Il gettone di scrittura (S3): PUT /v1/regole/scelte, /v1/regole/stato, /v1/firme."""

    @staticmethod
    def _rimetti(chiave, valore):
        if valore is None:
            os.environ.pop(chiave, None)
        else:
            os.environ[chiave] = valore

    def avvia(self, gettone_scrittura="scrittura-di-prova", con_cartella=True, suricata_acceso=True):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.regole = os.path.join(self.dir.name, "regole")
        os.makedirs(self.regole)
        self.stato_dir = os.path.join(self.dir.name, "stato")   # di root: l'API lo legge e basta
        os.makedirs(self.stato_dir)
        for k, v in ({"PROFILO": "avanzato", "SURICATA": "1"} if suricata_acceso else {"PROFILO": "leggero"}).items():
            self.addCleanup(self._rimetti, k, os.environ.get(k))
            os.environ[k] = v
        if not suricata_acceso:
            self.addCleanup(self._rimetti, "SURICATA", os.environ.get("SURICATA"))
            os.environ.pop("SURICATA", None)
        self.db = os.path.join(self.dir.name, "c.db")
        archivio.apri(self.db).close()
        self.srv = api.crea_server(self.db, "lettura-di-prova", "banco", "2026-12-09 10:00:00", "127.0.0.1", 0,
                                   gettone_scrittura=gettone_scrittura, cartella_regole=self.regole if con_cartella else "",
                                   cartella_stato=self.stato_dir)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.porta = self.srv.server_address[1]

    def chiedi(self, metodo, percorso, gettone, corpo=None, intestazioni=None):
        r = urllib.request.Request(f"http://127.0.0.1:{self.porta}{percorso}", method=metodo,
                                   data=None if corpo is None else (corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode()))
        if gettone is not None:
            r.add_header("Authorization", f"Bearer {gettone}")
        for k, v in (intestazioni or {}).items():
            r.add_header(k, v)
        try:
            with urllib.request.urlopen(r, timeout=5) as risposta:
                return risposta.status, json.loads(risposta.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def documento(self, **cambia):
        d = {"versione": 1, "home_net": ["192.0.2.0/24"], "fonti": ["et/open"], "spente": ["2019401"], "accese": [],
             "soglie": [], "soppressioni": [], "nostre": []}
        d.update(cambia)
        return d

    def test_senza_gettone_di_scrittura_ogni_rotta_di_scrittura_e_404(self):
        self.avvia(gettone_scrittura="")
        for metodo in ("PUT", "DELETE"):
            for g in ("lettura-di-prova", "scrittura-di-prova", None):
                self.assertEqual(self.chiedi(metodo, "/v1/regole/scelte", g, self.documento() if metodo == "PUT" else None)[0], 404, (metodo, g))
        self.assertEqual(os.listdir(self.regole), [])

    def test_senza_cartella_delle_regole_e_404(self):
        self.avvia(con_cartella=False)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento())[0], 404)

    def test_il_gettone_di_lettura_su_una_scrittura_e_401(self):
        self.avvia()
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "lettura-di-prova", self.documento())[0], 401)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", None, self.documento())[0], 401)
        self.assertEqual(self.chiedi("DELETE", "/v1/regole/scelte", "lettura-di-prova")[0], 401)
        self.assertEqual(os.listdir(self.regole), [])

    def test_il_gettone_di_scrittura_sulle_letture_e_401(self):
        self.avvia()
        for percorso in ("/v1/stato", "/v1/regole/stato", "/v1/firme?dopo=0", "/v1/coppie?dopo=0"):
            self.assertEqual(self.chiedi("GET", percorso, "scrittura-di-prova")[0], 401, percorso)

    def test_i_due_gettoni_non_possono_essere_uguali(self):
        with self.assertRaises(ValueError):
            api.crea_server("x.db", "stesso", "banco", "", "127.0.0.1", 0, gettone_scrittura="stesso", cartella_regole="/tmp")

    def test_put_valido_scrive_la_richiesta_e_risponde_202(self):
        self.avvia()
        codice, r = self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=5))
        self.assertEqual((codice, r), (202, {"versione": 5, "stato": "in_applicazione"}))
        with open(os.path.join(self.regole, "richiesta.json")) as f:
            self.assertEqual(json.load(f)["versione"], 5)
        self.assertEqual(os.listdir(self.regole), ["richiesta.json"])  # niente temporanei rimasti

    def test_put_rifiutato_non_scrive_niente(self):
        self.avvia()
        codice, r = self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(spente=["re:."]))
        self.assertEqual(codice, 422)
        self.assertTrue(r["motivi"])
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", b"{no")[0], 400)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", b'{"versione":1,"versione":2}')[0], 400)
        self.assertEqual(os.listdir(self.regole), [])

    def test_versione_non_maggiore_e_409(self):
        self.avvia()
        with open(os.path.join(self.stato_dir, "stato.json"), "w") as f:
            json.dump({"versione_applicata": 7}, f)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=7))[0], 409)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=6))[0], 409)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=8))[0], 202)

    def test_applicazione_in_corso_e_409(self):
        self.avvia()
        with open(os.path.join(self.stato_dir, "stato.json"), "w") as f:
            json.dump({"versione_applicata": 1, "in_applicazione": True}, f)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=2))[0], 409)

    def test_senza_suricata_acceso_il_put_e_409_e_non_scrive(self):
        self.avvia(suricata_acceso=False)
        codice, r = self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento())
        self.assertEqual((codice, r["errore"]), (409, "suricata spento su questo collector"))
        self.assertEqual(os.listdir(self.regole), [])
        os.environ["PROFILO"], os.environ["SURICATA"] = "leggero", "1"   # acceso ma profilo leggero: spento lo stesso
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento())[0], 409)
        os.environ["PROFILO"], os.environ["SURICATA"] = "avanzato", "0"
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento())[0], 409)
        self.assertEqual(os.listdir(self.regole), [])

    def test_applicazione_morta_si_racconta_interrotta(self):
        from collector import regole
        self.avvia()
        percorso = os.path.join(self.stato_dir, "stato.json")
        with open(percorso, "w") as f:
            json.dump({"versione_applicata": 1, "in_applicazione": True}, f)
        vecchio = time.time() - regole.INTERROTTA_DOPO_S - 5
        os.utime(percorso, (vecchio, vecchio))
        s = self.chiedi("GET", "/v1/regole/stato", "lettura-di-prova")[1]
        self.assertEqual((s["in_applicazione"], "interrotta" in s["errore"]), (False, True))
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", self.documento(versione=2))[0], 202)

    def _grezza(self, intestazioni, corpo=b""):
        import http.client
        c = http.client.HTTPConnection("127.0.0.1", self.porta, timeout=5)
        c.putrequest("PUT", "/v1/regole/scelte")
        c.putheader("Authorization", "Bearer scrittura-di-prova")
        for k, v in intestazioni.items():
            c.putheader(k, v)
        c.endheaders(corpo)
        r = c.getresponse()
        r.read()
        c.close()
        return r.status

    def test_corpo_troppo_grande_e_411_senza_lunghezza(self):
        self.avvia()
        # 413 prima di leggere il corpo: basta la dichiarazione, il corpo non viene nemmeno mandato
        self.assertEqual(self._grezza({"Content-Length": str(1024 * 1024 + 1)}), 413)
        self.assertEqual(self._grezza({"Content-Length": "999999999"}), 413)
        self.assertEqual(self._grezza({}), 411)
        self.assertEqual(os.listdir(self.regole), [])

    def test_altri_metodi_e_percorsi(self):
        self.avvia()
        self.assertEqual(self.chiedi("DELETE", "/v1/regole/scelte", "scrittura-di-prova")[0], 404)
        self.assertEqual(self.chiedi("DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 404)
        self.assertEqual(self.chiedi("PUT", "/v1/altro", "scrittura-di-prova", self.documento())[0], 404)
        self.assertEqual(self.chiedi("POST", "/v1/regole/scelte", "scrittura-di-prova", self.documento())[0], 405)
        self.assertEqual(os.listdir(self.regole), [])

    def test_stato_delle_regole(self):
        self.avvia()
        codice, s = self.chiedi("GET", "/v1/regole/stato", "lettura-di-prova")
        self.assertEqual((codice, s["versione_applicata"], s["in_applicazione"], s["errore"]), (200, None, False, None))
        with open(os.path.join(self.stato_dir, "stato.json"), "w") as f:
            json.dump({"versione_chiesta": 3, "versione_applicata": 2, "errore": "x", "richiesta_sha256": "interna"}, f)
        s = self.chiedi("GET", "/v1/regole/stato", "lettura-di-prova")[1]
        self.assertEqual((s["versione_chiesta"], s["versione_applicata"], s["errore"]), (3, 2, "x"))
        self.assertNotIn("richiesta_sha256", s)

    def test_firme(self):
        self.avvia()
        db = archivio.apri(self.db)
        archivio.aggiorna_firme(db, [
            {"sid": 2000001, "gid": 1, "rev": 3, "testo": "ET prova", "categoria": "trojan-activity", "gravita": 1, "fonte": "", "accesa": 1},
            {"sid": 2000002, "gid": 1, "rev": 1, "testo": "spenta", "categoria": "", "gravita": 3, "fonte": "", "accesa": 0}])
        db.close()
        codice, f = self.chiedi("GET", "/v1/firme?dopo=0", "lettura-di-prova")
        self.assertEqual((codice, f["ultimo_seq"], f["altri"], f["buco"]), (200, 2, False, False))
        self.assertEqual(f["righe"][0], {"seq": 1, "sid": 2000001, "gid": 1, "rev": 3, "testo": "ET prova",
                                         "categoria": "trojan-activity", "gravita": 1, "fonte": "", "accesa": 1})
        self.assertEqual(f["righe"][1]["accesa"], 0)
        self.assertEqual(self.chiedi("GET", "/v1/firme?dopo=1&limite=1", "lettura-di-prova")[1]["righe"][0]["sid"], 2000002)

    def test_versione(self):
        from collector import VERSIONE
        self.assertEqual(VERSIONE, "0.8.2")


class ApiRiservati(unittest.TestCase):
    """Chiave e sale dei valori riservati (S7): `PUT` e `DELETE /v1/riservati/chiave`, solo col gettone di scrittura."""

    SALE = "ab" * 32

    def avvia(self, gettone_scrittura="scrittura-di-prova", con_cartella=True):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.cartella = os.path.join(self.dir.name, "riservati")
        self.db = os.path.join(self.dir.name, "c.db")
        archivio.apri(self.db).close()
        self.srv = api.crea_server(self.db, "lettura-di-prova", "banco", "2026-12-09 10:00:00", "127.0.0.1", 0,
                                   gettone_scrittura=gettone_scrittura, cartella_riservati=self.cartella if con_cartella else "")
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.porta = self.srv.server_address[1]

    def chiedi(self, metodo, percorso, gettone, corpo=None):
        dati = None if corpo is None else (corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode())
        r = urllib.request.Request(f"http://127.0.0.1:{self.porta}{percorso}", method=metodo, data=dati)
        if gettone is not None:
            r.add_header("Authorization", f"Bearer {gettone}")
        try:
            with urllib.request.urlopen(r, timeout=10) as risposta:
                grezzo = risposta.read()
                return risposta.status, (json.loads(grezzo) if grezzo else None)
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read())
            finally:
                e.close()

    def doc(self, **cambia):
        from tests.chiavi_di_prova import chiavi
        d = {"versione": 1, "chiave_pubblica": chiavi()["a"]["pubblica_pem"], "sale": self.SALE}
        d.update(cambia)
        return d

    def put(self, **cambia):
        return self.chiedi("PUT", "/v1/riservati/chiave", "scrittura-di-prova", self.doc(**cambia))

    def test_senza_gettone_di_scrittura_o_senza_cartella_e_404(self):
        self.avvia(gettone_scrittura="")
        for metodo in ("PUT", "DELETE"):
            for g in ("lettura-di-prova", "scrittura-di-prova", None):
                self.assertEqual(self.chiedi(metodo, "/v1/riservati/chiave", g, self.doc() if metodo == "PUT" else None)[0], 404, (metodo, g))
        self.avvia(con_cartella=False)
        self.assertEqual(self.put()[0], 404)
        self.assertEqual(self.chiedi("DELETE", "/v1/riservati/chiave", "scrittura-di-prova")[0], 404)
        self.assertFalse(os.path.exists(self.cartella))

    def test_il_gettone_di_lettura_su_put_e_delete_e_401(self):
        self.avvia()
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/chiave", "lettura-di-prova", self.doc())[0], 401)
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/chiave", None, self.doc())[0], 401)
        self.assertEqual(self.chiedi("DELETE", "/v1/riservati/chiave", "lettura-di-prova")[0], 401)
        self.assertFalse(os.path.exists(self.cartella))
        self.assertEqual(self.chiedi("GET", "/v1/riservati?dopo=0", "scrittura-di-prova")[0], 401)

    def test_put_valido_salva_con_i_permessi_giusti_e_non_ripete_niente(self):
        self.avvia()
        codice, r = self.put(versione=3)
        self.assertEqual((codice, r), (200, {"versione": 3, "acceso": True}))
        self.assertEqual(oct(os.stat(self.cartella).st_mode & 0o777), "0o700")
        self.assertEqual(sorted(os.listdir(self.cartella)), ["chiave-3.pem", "chiave.json"])
        for nome in os.listdir(self.cartella):
            self.assertEqual(oct(os.stat(os.path.join(self.cartella, nome)).st_mode & 0o777), "0o600", nome)
        s = self.chiedi("GET", "/v1/stato", "lettura-di-prova")[1]
        self.assertEqual((s["riservati"], s["riservati_falliti"]), ({"acceso": True, "versione": 3}, 0))
        self.assertNotIn(self.SALE, json.dumps(s))
        # senza chiave l'elenco è vuoto anche se in tabella ci fosse qualcosa
        self.assertEqual(self.chiedi("GET", "/v1/riservati?dopo=0", "lettura-di-prova")[1]["righe"], [])

    def test_422_chiave_o_sale_sbagliati_senza_ripetere_il_contenuto(self):
        from tests.chiavi_di_prova import chiavi
        self.avvia()
        k = chiavi()
        due_blocchi = k["a"]["pubblica_pem"] + k["b"]["pubblica_pem"]
        grande = "-----BEGIN PUBLIC KEY-----\n" + ("A" * 64 + "\n") * 70 + "-----END PUBLIC KEY-----\n"
        casi = {
            "privata": self.doc(chiave_pubblica=k["a"]["privata_pem"]),
            "rsa 2048": self.doc(chiave_pubblica=k["rsa2048"]["pubblica_pem"]),
            "ec": self.doc(chiave_pubblica=k["ec"]["pubblica_pem"]),
            "due blocchi": self.doc(chiave_pubblica=due_blocchi),
            "oltre 4 KB": self.doc(chiave_pubblica=grande),
            "non pem": self.doc(chiave_pubblica="Marcatore-Non-Pem-9917"),
            "blocco corrotto": self.doc(chiave_pubblica="-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----\n"),
            "sale corto": self.doc(sale="ab" * 31),
            "sale lungo": self.doc(sale="ab" * 33),
            "sale non esadecimale": self.doc(sale="zz" * 32),
            "sale non ascii": self.doc(sale="\uff10" * 64),
            "versione zero": self.doc(versione=0),
            "versione testo": self.doc(versione="1"),
            "versione bool": self.doc(versione=True),
            "chiave in più": {**self.doc(), "altro": 1},
            "chiave mancante": {"versione": 1, "sale": self.SALE},
            "non un oggetto": [1],
        }
        for nome, d in casi.items():
            codice, r = self.chiedi("PUT", "/v1/riservati/chiave", "scrittura-di-prova", d)
            self.assertEqual(codice, 422, nome)
            self.assertNotIn("Marcatore-Non-Pem-9917", json.dumps(r))
            self.assertNotIn("BEGIN", json.dumps(r), nome)
        self.assertEqual(os.listdir(self.cartella) if os.path.isdir(self.cartella) else [], [], "una chiave rifiutata non lascia file")

    def test_409_versione_non_maggiore_e_200_se_maggiore(self):
        self.avvia()
        self.assertEqual(self.put(versione=5)[0], 200)
        self.assertEqual(self.put(versione=5)[0], 409)
        self.assertEqual(self.put(versione=4)[0], 409)
        codice, r = self.put(versione=6)
        self.assertEqual((codice, r["versione"]), (200, 6))
        self.assertEqual(sorted(os.listdir(self.cartella)), ["chiave-5.pem", "chiave-6.pem", "chiave.json"])
        self.assertEqual(self.put(versione=7)[0], 200)
        self.assertEqual(sorted(os.listdir(self.cartella)), ["chiave-6.pem", "chiave-7.pem", "chiave.json"])

    def test_corpo_411_413_400(self):
        import http.client
        self.avvia()

        def grezza(intestazioni, corpo=b""):
            c = http.client.HTTPConnection("127.0.0.1", self.porta, timeout=10)
            c.putrequest("PUT", "/v1/riservati/chiave")
            c.putheader("Authorization", "Bearer scrittura-di-prova")
            for k, v in intestazioni.items():
                c.putheader(k, v)
            c.endheaders(corpo)
            r = c.getresponse()
            r.read()
            c.close()
            return r.status
        self.assertEqual(grezza({}), 411)
        self.assertEqual(grezza({"Content-Length": str(16 * 1024 + 1)}), 413)
        self.assertEqual(grezza({"Content-Length": "-1"}), 400)
        self.assertEqual(grezza({"Content-Length": "abc"}), 400)
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/chiave", "scrittura-di-prova", b"{no")[0], 400)
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/chiave", "scrittura-di-prova", b'{"versione":1,"versione":2}')[0], 400)

    def test_delete_toglie_chiave_sale_e_righe_ed_e_idempotente(self):
        self.avvia()
        self.assertEqual(self.chiedi("DELETE", "/v1/riservati/chiave", "scrittura-di-prova"), (204, None), "niente da togliere: 204")
        self.assertEqual(self.put()[0], 200)
        self.assertEqual(self.chiedi("DELETE", "/v1/riservati/chiave", "scrittura-di-prova"), (204, None))
        self.assertEqual(os.listdir(self.cartella), [])
        self.assertEqual(self.chiedi("GET", "/v1/stato", "lettura-di-prova")[1]["riservati"], {"acceso": False, "versione": 0})
        # dopo un DELETE una versione già usata non si riusa (revisione del 09/12): si riparte da una più alta
        self.assertEqual(self.put(versione=1)[0], 409)
        self.assertEqual(self.put(versione=2)[0], 200)

    def test_query_o_percorso_diversi_sono_404(self):
        self.avvia()
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/chiave?x=1", "scrittura-di-prova", self.doc())[0], 404)
        self.assertEqual(self.chiedi("PUT", "/v1/riservati/altro", "scrittura-di-prova", self.doc())[0], 404)
        self.assertEqual(self.chiedi("PUT", "/v1/regole/scelte", "scrittura-di-prova", {"versione": 1})[0], 404)  # senza cartella delle regole


if __name__ == "__main__":
    unittest.main()
