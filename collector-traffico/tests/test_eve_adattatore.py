"""Adattatore di EVE (Suricata): aggregazione, elenco chiuso dei campi, righe rotte, tetto, rotazione."""
import json
import os
import shutil
import tempfile
import unittest

from collector import archivio, eve_adattatore as ea

DATI = os.path.join(os.path.dirname(__file__), "dati", "eve")


def eventi(nome):
    with open(os.path.join(DATI, nome), encoding="utf-8") as f:
        return [json.loads(r) for r in f if r.startswith("{")]


def alert(sid=9000010, src="192.0.2.1", dst="198.51.100.1", sp=40000, dp=80, **resto):
    return {"event_type": "alert", "src_ip": src, "dest_ip": dst, "src_port": sp, "dest_port": dp, "proto": "TCP",
            "direction": "to_server", "alert": {"gid": 1, "signature_id": sid, "rev": 1, "severity": 2}, **resto}


class Piega(unittest.TestCase):
    def setUp(self):
        self.avvisi, self.c = ea.piega(eventi("eve-20261209-100000.json"), "2026-12-09 10:00:00")

    def per_sid(self, sid):
        return [a for a in self.avvisi if a["sid"] == sid]

    def test_aggrega_e_prende_rev_e_gravita_dell_ultimo(self):
        a = self.per_sid(9000001)
        self.assertEqual(len(a), 1)
        self.assertEqual((a[0]["volte"], a[0]["rev"], a[0]["gravita"], a[0]["durata_s"], a[0]["inizio"]),
                         (2, 4, 1, 300, "2026-12-09 10:00:00"))
        self.assertEqual((a[0]["client"], a[0]["server"], a[0]["proto"], a[0]["porta"], a[0]["verso"], a[0]["app_proto"]),
                         ("192.0.2.10", "198.51.100.20", 6, 80, "to_server", "http"))

    def test_to_client_rovescia_client_e_server(self):
        a = self.per_sid(9000002)[0]
        self.assertEqual((a["client"], a["server"], a["porta"], a["verso"]), ("192.0.2.11", "203.0.113.7", 443, "to_client"))

    def test_anomalie_contate_per_nome_e_non_elencate(self):
        self.assertEqual(self.c["anomalie"], {"STREAM_3WHS_ACK_IN_WRONG_DIR": 2, "APPLAYER_DETECT_PROTOCOL_ONLY_ONE_DIRECTION": 1})
        self.assertEqual(len(self.avvisi), 3)  # solo gli alert

    def test_stats_dell_ultimo(self):
        self.assertEqual((self.c["visti"], self.c["persi"]), (5000, 25))

    def test_campo_fuori_elenco_non_lascia_traccia(self):
        testo = json.dumps(self.avvisi)
        for vietato in ("TESTO DELLA FIRMA", "Categoria", "segreto.example", "NONCOPIARE", "agente-segreto", "PASSWORD", "UEFTU1"):
            self.assertNotIn(vietato, testo)
        self.assertEqual(set(self.per_sid(9000003)[0]), {
            "sid", "gid", "rev", "gravita", "client", "server", "proto", "porta", "verso", "app_proto", "inizio", "durata_s", "volte"})

    def test_indirizzo_non_valido_scartato_e_contato(self):
        avvisi, c = ea.piega([alert(src="non-un-ip"), alert(), "stringa"], "2026-12-09 10:00:00")
        self.assertEqual((len(avvisi), c["scartati"]), (1, 2))

    def test_tetto_tiene_i_piu_gravi_poi_i_piu_frequenti(self):
        ev = [alert(sid=9100000 + n, dp=1000 + n) for n in range(ea.AVVISI_PER_FINESTRA + 10)]
        ev.append({**alert(sid=9200000), "alert": {"gid": 1, "signature_id": 9200000, "rev": 1, "severity": 1}})
        for _ in range(3):
            ev.append(alert(sid=9100003, dp=1003))
        avvisi, c = ea.piega(ev, "2026-12-09 10:00:00")
        self.assertTrue(c["tagliata"])
        self.assertEqual(len(avvisi), ea.AVVISI_PER_FINESTRA)
        self.assertEqual(avvisi[0]["sid"], 9200000)   # gravità 1 prima
        self.assertEqual(avvisi[1]["sid"], 9100003)   # poi la più frequente


class Gira(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.cartella = os.path.join(self.dir.name, "suricata")
        shutil.copytree(DATI, self.cartella)
        self.db = archivio.apri(os.path.join(self.dir.name, "c.db"))

    def tearDown(self):
        self.db.close()
        self.dir.cleanup()

    def test_legge_tutti_tranne_il_piu_recente_e_cancella(self):
        ea.gira(self.db, self.cartella)
        self.assertEqual(os.listdir(self.cartella), ["eve-20261209-100500.json"])
        righe, ultimo, altri, buco = archivio.leggi_avvisi(self.db, 0, 1000)
        self.assertEqual((len(righe), altri, buco), (3, False, False))
        self.assertEqual(archivio.leggi_stato(self.db, "eve_scartati"), "1")
        self.assertEqual(archivio.leggi_stato(self.db, "suricata_visti"), "5000")
        self.assertEqual(archivio.leggi_stato(self.db, "suricata_persi"), "25")
        self.assertEqual(json.loads(archivio.leggi_stato(self.db, "anomalie_flusso"))["STREAM_3WHS_ACK_IN_WRONG_DIR"], 2)
        ea.gira(self.db, self.cartella)  # niente di nuovo: non ripete
        self.assertEqual(archivio.leggi_avvisi(self.db, 0, 1000)[1], ultimo)

    def test_col_freno_tirato_prende_anche_l_ultimo_ma_solo_se_fermo(self):
        ultimo = os.path.join(self.cartella, "eve-20261209-100500.json")
        os.utime(ultimo)                      # appena scritto: Suricata sta ancora chiudendo
        ea.gira(self.db, self.cartella, True)
        self.assertEqual(os.listdir(self.cartella), ["eve-20261209-100500.json"])
        os.utime(ultimo, (0, 0))
        ea.gira(self.db, self.cartella)       # senza freno resta, anche se è vecchio
        self.assertEqual(os.listdir(self.cartella), ["eve-20261209-100500.json"])
        ea.gira(self.db, self.cartella, True)
        self.assertEqual(os.listdir(self.cartella), [])
        self.assertEqual(archivio.leggi_stato(self.db, "eve_ultimo"), "eve-20261209-100500.json")

    def test_niente_dati_nel_database_dei_campi_vietati(self):
        ea.gira(self.db, self.cartella)
        riga = json.dumps(archivio.leggi_avvisi(self.db, 0, 1000)[0])
        self.assertNotIn("riservato", riga)
        self.assertNotIn("PASSWORD", riga)
        self.db.close()
        with open(os.path.join(self.dir.name, "c.db"), "rb") as f:
            self.assertNotIn(b"NONCOPIARE", f.read())
        self.db = archivio.apri(os.path.join(self.dir.name, "c.db"))

    def test_riga_rotta_non_blocca_e_lascia_poco(self):
        ea.gira(self.db, self.cartella)
        rotte = os.listdir(os.path.join(self.dir.name, "scartati"))
        self.assertEqual(rotte, ["eve-20261209-100000.txt"])
        self.assertLess(os.path.getsize(os.path.join(self.dir.name, "scartati", rotte[0])), 2100)

    def test_scartati_al_massimo_50_file(self):
        dove = os.path.join(self.dir.name, "scartati")
        os.makedirs(dove)
        for n in range(ea.SCARTATI_FILE):
            open(os.path.join(dove, f"eve-vecchio{n}.txt"), "w").close()
        ea.gira(self.db, self.cartella)
        self.assertEqual(len(os.listdir(dove)), ea.SCARTATI_FILE)
        self.assertEqual(archivio.leggi_stato(self.db, "eve_scartati"), "1")  # contata comunque

    def test_file_illeggibile_si_conta_e_non_blocca(self):
        os.unlink(os.path.join(self.cartella, "eve-20261209-100000.json"))
        illeggibile = os.path.join(self.cartella, "eve-20261209-095500.json")
        open(illeggibile, "w").close()
        os.chmod(illeggibile, 0)  # open fallisce (la prova non gira da root)
        ea.gira(self.db, self.cartella)
        self.assertEqual(archivio.leggi_stato(self.db, "eve_scartati"), "1")

    def test_file_gia_fatto_prima_di_un_arresto_non_si_ripete(self):
        archivio.metti_stato(self.db, "eve_ultimo", "eve-20261209-100000.json")
        ea.gira(self.db, self.cartella)
        self.assertEqual(archivio.leggi_avvisi(self.db, 0, 1000)[0], [])
        self.assertEqual(os.listdir(self.cartella), ["eve-20261209-100500.json"])


if __name__ == "__main__":
    unittest.main()
