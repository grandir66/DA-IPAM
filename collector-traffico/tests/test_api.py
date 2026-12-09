import json
import os
import tempfile
import threading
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


if __name__ == "__main__":
    unittest.main()
