"""Flussi esportati dagli apparati (NetFlow, IPFIX, sFlow): chi li ha mandati, da dove a dove, e chi è ammesso.

Indirizzi da documentazione (192.0.2.0/24 e 198.51.100.0/24 per gli apparati), mai reti vere.
"""
import json
import os
import tempfile
import unittest

from collector import apparati, archivio, piega
from collector.__main__ import giro

RETI = piega.RETI_INTERNE_DI_SERIE
R1, R2, INTRUSO = "198.51.100.1", "198.51.100.2", "198.51.100.66"


def riga(apparato, src, dst, sport, dport, byte, if_in=3, if_out=7, versione=10):
    """Una riga del plugin `print` di nfacctd con l'aggregazione del collector."""
    return json.dumps({"event_type": "purge", "peer_ip_src": apparato, "iface_in": if_in, "iface_out": if_out,
                       "ip_src": src, "ip_dst": dst, "ip_proto": "tcp", "port_src": sport, "port_dst": dport,
                       "export_proto_version": versione, "sampling_rate": 1, "packets": byte // 100, "bytes": byte})


class Pure(unittest.TestCase):
    def test_da_pmacct_porta_apparato_e_interfacce(self):
        r = piega.da_pmacct(riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000))
        self.assertEqual((r[0]["apparato"], r[0]["if_in"], r[0]["if_out"], r[0]["versione"]), (R1, 3, 7, 10))

    def test_due_apparati_stessa_strada_massimo_non_somma(self):
        """Core e router d'uscita vedono lo stesso flusso: la coppia vale il più grande dei due, non la somma."""
        righe = piega.da_pmacct("\n".join([
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000), riga(R1, "10.0.1.9", "10.0.0.5", 443, 40000, 9000),
            riga(R2, "10.0.0.5", "10.0.1.9", 40000, 443, 4000), riga(R2, "10.0.1.9", "10.0.0.5", 443, 40000, 8000)]))
        coppie = apparati.coppie_massimo(righe, RETI)
        self.assertEqual(len(coppie), 1)
        self.assertEqual((coppie[0]["client"], coppie[0]["server"], coppie[0]["porta"], coppie[0]["byte"]), ("10.0.0.5", "10.0.1.9", 443, 14000))

    def test_flusso_visto_da_un_solo_apparato_resta(self):
        righe = piega.da_pmacct("\n".join([
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000), riga(R2, "10.0.0.6", "10.0.1.9", 40001, 22, 700)]))
        self.assertEqual(sorted(c["porta"] for c in apparati.coppie_massimo(righe, RETI)), [22, 443])

    def test_porte_per_apparato(self):
        righe = piega.da_pmacct("\n".join([
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000, 3, 7), riga(R1, "10.0.0.6", "10.0.1.9", 40001, 443, 1000, 3, 7),
            riga(R1, "10.0.1.9", "10.0.0.5", 443, 40000, 9000, 7, 3)]))
        porte = {(p["apparato"], p["if_in"], p["if_out"]): (p["byte"], p["flussi"]) for p in apparati.porte(righe)}
        self.assertEqual(porte, {(R1, 3, 7): (6000, 2), (R1, 7, 3): (9000, 1)})

    def test_ammessi_scarta_chi_non_e_dichiarato(self):
        righe = piega.da_pmacct("\n".join([riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000), riga(INTRUSO, "10.0.0.5", "10.0.1.9", 40000, 443, 99999)]))
        buone, scartate = apparati.solo_ammessi(righe, apparati.ammessi(f"{R1}, {R2}"))
        self.assertEqual(([r["apparato"] for r in buone], scartate), ([R1], 1))

    def test_elenco_vuoto_scarta_tutto(self):
        righe = piega.da_pmacct(riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000))
        self.assertEqual(apparati.solo_ammessi(righe, apparati.ammessi("")), ([], 1))

    def test_ammessi_rifiuta_valori_storti(self):
        """Una rete intera, un nome, un comando: non entrano nell'elenco (finirebbero in una regola del filtro)."""
        self.assertEqual(apparati.ammessi(f"{R1}, $(rm -rf /); 10.0.0.0/8, router.example, 2001:db8::1"), frozenset({R1, "2001:db8::1"}))

    def test_fonti_accese(self):
        self.assertEqual(apparati.fonti_accese("netflow,sflow"), ["netflow", "sflow"])
        self.assertEqual(apparati.fonti_accese("sflow"), ["sflow"])
        self.assertEqual(apparati.fonti_accese("no"), [])
        self.assertEqual(apparati.fonti_accese("netflow, inventato"), ["netflow"])


class Filtro(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.env = os.path.join(self.dir.name, "collector.env")

    def tearDown(self):
        self.dir.cleanup()

    def genera(self, testo):
        with open(self.env, "w", encoding="utf-8") as f:
            f.write(testo)
        return apparati.genera_filtro(self.env, os.path.join(self.dir.name, "e.lst"), os.path.join(self.dir.name, "f.nft"))

    def test_genera_elenco_e_regole(self):
        esito = self.genera(f"FLUSSI=netflow,sflow\nESPORTATORI={R1},2001:db8::1\n")
        self.assertEqual(esito, ["netflow", "sflow"])
        with open(os.path.join(self.dir.name, "e.lst"), encoding="utf-8") as f:
            self.assertEqual(f.read().split(), [R1, "2001:db8::1"])
        with open(os.path.join(self.dir.name, "f.nft"), encoding="utf-8") as f:
            nft = f.read()
        self.assertIn("udp dport { 2055, 6343 }", nft)
        self.assertIn(R1, nft)
        self.assertIn("2001:db8::1", nft)
        self.assertIn("drop", nft)

    def test_flussi_accesi_senza_esportatori_non_si_accende(self):
        """Chiuso di serie: senza elenco nessun servizio parte e il file degli ammessi resta vuoto (= rifiuta tutti)."""
        self.assertEqual(self.genera("FLUSSI=netflow\nESPORTATORI=\n"), [])
        self.assertEqual(os.path.getsize(os.path.join(self.dir.name, "e.lst")), 0)

    def test_flussi_spenti(self):
        self.assertEqual(self.genera(f"FLUSSI=no\nESPORTATORI={R1}\n"), [])


class Giro(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.db = archivio.apri(os.path.join(self.dir.name, "c.db"))
        self.inn = os.path.join(self.dir.name, "in")
        os.makedirs(self.inn)

    def tearDown(self):
        self.db.close()
        self.dir.cleanup()

    def file(self, nome, righe):
        with open(os.path.join(self.inn, nome), "w", encoding="utf-8") as f:
            f.write("\n".join(righe) + "\n")
        os.utime(os.path.join(self.inn, nome), (1_000_000, 1_000_000))

    def test_giro_scrive_coppie_apparati_e_scarta_gli_intrusi(self):
        self.file("netflow-20261201-101500.json", [
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000), riga(R2, "10.0.0.5", "10.0.1.9", 40000, 443, 4000),
            riga(INTRUSO, "10.0.0.5", "10.0.1.9", 40000, 443, 99999)])
        giro(self.db, self.inn, RETI, False, adesso=2_000_000, esportatori=apparati.ammessi(f"{R1},{R2}"))
        coppie, *_ = archivio.leggi_coppie(self.db, 0, 100)
        self.assertEqual([(c["byte"], c["fonte"]) for c in coppie], [(5000, "netflow")])
        righe, ultimo, altri, buco = archivio.leggi_apparati(self.db, 0, 100)
        self.assertEqual(sorted((r["apparato"], r["if_in"], r["if_out"], r["byte"], r["fonte"]) for r in righe),
                         [(R1, 3, 7, 5000, "netflow"), (R2, 3, 7, 4000, "netflow")])
        self.assertEqual((altri, buco), (False, False))
        stato = {a["indirizzo"]: a for a in archivio.stato_apparati(self.db)}
        self.assertEqual(sorted(stato), [R1, R2])
        self.assertEqual((stato[R1]["versione"], stato[R1]["fonte"]), (10, "netflow"))
        self.assertEqual(archivio.leggi_stato(self.db, "flussi_rifiutati", "0"), "1")

    def test_solo_fonti_lascia_stare_gli_altri_file(self):
        """Nel profilo con Zeek il giro prende dalla cartella solo i file dei flussi."""
        self.file("netflow-20261201-101500.json", [riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000)])
        self.file("mirror-20261201-101500.json", [riga("", "10.0.0.7", "10.0.1.9", 40000, 80, 300)])
        giro(self.db, self.inn, RETI, False, adesso=2_000_000, esportatori=apparati.ammessi(R1), solo_fonti=("netflow", "sflow"))
        self.assertEqual(os.listdir(self.inn), ["mirror-20261201-101500.json"])
        self.assertEqual(len(archivio.leggi_coppie(self.db, 0, 100)[0]), 1)

    def test_sfoltimento_toglie_le_finestre_vecchie(self):
        archivio.scrivi_apparati(self.db, "2020-01-01 00:00:00", "netflow", [{"apparato": R1, "if_in": 1, "if_out": 2, "byte": 1, "pacchetti": 1, "flussi": 1}])
        archivio.sfoltisci(self.db, 7)
        self.assertEqual(archivio.leggi_apparati(self.db, 0, 100)[0], [])


class TipiPerInterfaccia(unittest.TestCase):
    """01/12/2026: per dire CHE traffico passa da un'interfaccia serve la porta del servizio accanto alle interfacce."""

    def test_la_porta_del_servizio_distingue_le_righe(self):
        righe = piega.da_pmacct("\n".join([
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000, 3, 7), riga(R1, "10.0.0.6", "10.0.1.9", 40001, 445, 1000, 3, 7),
            riga(R1, "10.0.1.9", "10.0.0.5", 443, 40000, 9000, 7, 3)]))
        porte = {(p["if_in"], p["if_out"], p["proto"], p["porta"]): p["byte"] for p in apparati.porte(righe)}
        # la risposta (porta 443 sorgente) è lo stesso servizio 443, sull'altra coppia di interfacce
        self.assertEqual(porte, {(3, 7, 6, 443): 5000, (3, 7, 6, 445): 1000, (7, 3, 6, 443): 9000})

    def test_oltre_il_tetto_il_resto_va_in_altro_e_il_totale_non_cambia(self):
        righe = piega.da_pmacct("\n".join(riga(R1, "10.0.0.5", "10.0.1.9", 40000, 1000 + n, 100 + n, 3, 7) for n in range(40)))
        porte = apparati.porte(righe, tetto=5)
        self.assertEqual(len(porte), 6)
        self.assertEqual(sum(p["byte"] for p in porte), sum(100 + n for n in range(40)))
        altro = [p for p in porte if (p["proto"], p["porta"]) == (0, 0)][0]
        self.assertEqual((altro["flussi"], altro["byte"]), (35, sum(100 + n for n in range(35))))

    def test_archivio_vecchio_prende_le_colonne_e_le_righe_restano(self):
        with tempfile.TemporaryDirectory() as d:
            percorso = os.path.join(d, "a.db")
            db = archivio.apri(percorso)
            db.execute("ALTER TABLE apparato_flussi DROP COLUMN proto")
            db.execute("ALTER TABLE apparato_flussi DROP COLUMN porta")
            db.execute("INSERT INTO apparato_flussi (inizio, durata_s, apparato, fonte, if_in, if_out, byte, pacchetti, flussi)"
                       " VALUES ('2099-01-01 00:00:00', 300, ?, 'netflow', 1, 2, 10, 1, 1)", (R1,))
            db.commit()
            db.close()
            db = archivio.apri(percorso)
            archivio.scrivi_apparati(db, "2099-01-01 00:05:00", "netflow",
                                     [{"apparato": R1, "if_in": 1, "if_out": 2, "proto": 6, "porta": 443, "byte": 7, "pacchetti": 1, "flussi": 1}])
            righe = archivio.leggi_apparati(db, 0, 100)[0]
            self.assertEqual([(r["proto"], r["porta"], r["byte"]) for r in righe], [(0, 0, 10), (6, 443, 7)])
            db.close()


def riga_nat(apparato, src, dst, sport, dport, byte, nat_src="", nat_dst="", nat_sport=0, nat_dport=0):
    return json.dumps({"event_type": "purge", "peer_ip_src": apparato, "iface_in": 1, "iface_out": 2, "ip_src": src, "ip_dst": dst,
                       "ip_proto": "tcp", "port_src": sport, "port_dst": dport, "bytes": byte, "packets": 1, "export_proto_version": 10,
                       "post_nat_ip_src": nat_src, "post_nat_ip_dst": nat_dst, "post_nat_port_src": nat_sport, "post_nat_port_dst": nat_dport})


class ChiHaVistoENat(unittest.TestCase):
    """01/12/2026 (Riccardo: «Anche l'apparato», «Solo applicazione e NAT»): ogni coppia dice da quali apparati
    è passata, e un firewall racconta le traduzioni. Indirizzi da documentazione."""

    def test_la_coppia_porta_tutti_gli_apparati_che_l_hanno_vista(self):
        righe = piega.da_pmacct("\n".join([
            riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000), riga(R2, "10.0.0.5", "10.0.1.9", 40000, 443, 4000),
            riga(R2, "10.0.0.6", "10.0.1.9", 40001, 22, 700)]))
        coppie = {c["porta"]: (c["byte"], c["apparati"]) for c in apparati.coppie_massimo(righe, RETI)}
        self.assertEqual(coppie, {443: (5000, f"{R1},{R2}"), 22: (700, R2)})

    def test_nat_in_uscita_una_riga_per_interno_e_pubblico_senza_le_risposte(self):
        righe = piega.da_pmacct("\n".join([
            riga_nat(R1, "10.0.0.5", "203.0.113.80", 40000, 443, 1000, nat_src="198.51.100.200", nat_sport=50001),
            riga_nat(R1, "10.0.0.5", "203.0.113.81", 40002, 443, 500, nat_src="198.51.100.200", nat_sport=50002),
            # la risposta: stessa traduzione al contrario, non si conta
            riga_nat(R1, "203.0.113.80", "198.51.100.200", 443, 50001, 9000, nat_dst="10.0.0.5", nat_dport=40000),
            # non tradotto: i campi ci sono ma vuoti
            riga_nat(R1, "10.0.0.7", "10.0.1.9", 40003, 445, 77)]))
        self.assertEqual([(n["verso"], n["interno"], n["pubblico"], n["porta"], n["byte"], n["flussi"]) for n in apparati.nat(righe)],
                         [("uscita", "10.0.0.5", "198.51.100.200", 0, 1500, 2)])

    def test_nat_in_entrata_e_una_pubblicazione_con_le_due_porte(self):
        righe = piega.da_pmacct("\n".join([
            riga_nat(R1, "203.0.113.50", "198.51.100.200", 51000, 8443, 3000, nat_dst="10.0.1.9", nat_dport=443),
            riga_nat(R1, "203.0.113.51", "198.51.100.200", 51001, 8443, 2000, nat_dst="10.0.1.9", nat_dport=443)]))
        self.assertEqual([(n["verso"], n["pubblico"], n["porta"], n["interno"], n["porta_interna"], n["byte"], n["flussi"]) for n in apparati.nat(righe)],
                         [("entrata", "198.51.100.200", 8443, "10.0.1.9", 443, 5000, 2)])

    def test_pubblicazione_raccontata_al_contrario_l_interno_e_quello_privato(self):
        # Visto il 01/12 su uno Stormshield vero: la destinazione del flusso è già il server interno e la porta interna,
        # nei campi «dopo il NAT» ci sono indirizzo e porta pubblici. La riga deve uscire uguale a quella «di norma».
        righe = piega.da_pmacct(riga_nat(R1, "203.0.113.50", "10.0.1.9", 51000, 22, 3000, nat_dst="198.51.100.200", nat_dport=11122))
        self.assertEqual([(n["verso"], n["pubblico"], n["porta"], n["interno"], n["porta_interna"]) for n in apparati.nat(righe)],
                         [("entrata", "198.51.100.200", 11122, "10.0.1.9", 22)])

    def test_un_apparato_che_non_manda_i_campi_del_nat_non_produce_righe(self):
        righe = piega.da_pmacct(riga(R1, "10.0.0.5", "10.0.1.9", 40000, 443, 5000))
        self.assertEqual(apparati.nat(righe), [])

    def test_il_giro_scrive_apparati_e_nat_e_l_archivio_li_rilegge(self):
        with tempfile.TemporaryDirectory() as d:
            db = archivio.apri(os.path.join(d, "a.db"))
            cartella = os.path.join(d, "in")
            os.mkdir(cartella)
            with open(os.path.join(cartella, "netflow-20990101-000000.json"), "w", encoding="utf-8") as f:
                f.write(riga_nat(R1, "10.0.0.5", "203.0.113.80", 40000, 443, 1000, nat_src="198.51.100.200", nat_sport=50001) + "\n")
            giro(db, cartella, RETI, False, adesso=4102444800 + 3600, esportatori=apparati.ammessi(R1))
            coppie = archivio.leggi_coppie(db, 0, 100)[0]
            self.assertEqual([c["apparati"] for c in coppie], [R1])
            tradotti = archivio.leggi_nat(db, 0, 100)[0]
            self.assertEqual([(n["verso"], n["interno"], n["pubblico"], n["fonte"]) for n in tradotti], [("uscita", "10.0.0.5", "198.51.100.200", "netflow")])
            db.close()


if __name__ == "__main__":
    unittest.main()
