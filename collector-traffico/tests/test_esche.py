"""Ruolo «esche» della sonda (13/12/2026): dai file del servizio alla tabella, col cursore, senza perdere né raddoppiare."""
import json
import os
import tempfile
import unittest

from collector import archivio, esche


class Esche(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.db = archivio.apri(os.path.join(self.dir.name, "c.db"))
        self.cartella = os.path.join(self.dir.name, "esche")
        os.mkdir(self.cartella)

    def tearDown(self):
        self.db.close()
        self.dir.cleanup()

    def scrivi(self, giorno, testo):
        with open(os.path.join(self.cartella, f"eventi-{giorno}.jsonl"), "a") as f:
            f.write(testo)

    def ev(self, n, giorno="2026-12-13"):
        return json.dumps({"il": f"{giorno}T10:00:{n:02d}.000Z", "esca": "iis", "porta": 8088, "indirizzo": f"192.0.2.{n}",
                           "locale": "198.51.100.5", "tentativi": 0, "segno": "NemesIIS"}) + "\n"

    def test_riprende_dal_punto_e_aspetta_la_riga_a_meta(self):
        self.scrivi("2026-12-13", self.ev(1) + "storta\n" + self.ev(2) + '{"il":"2026')
        self.assertEqual(esche.gira(self.db, self.cartella), 2)
        self.assertEqual(esche.gira(self.db, self.cartella), 0)
        self.scrivi("2026-12-13", '-12-13T10:00:03Z","esca":"php"}\n')
        self.scrivi("2026-12-14", self.ev(4, "2026-12-14"))
        self.assertEqual(esche.gira(self.db, self.cartella), 2)
        righe, ultimo, altri, buco = esche.leggi(self.db, 0, 1000)
        self.assertEqual([r["esca"] for r in righe], ["iis", "iis", "php", "iis"])
        self.assertEqual((righe[0]["locale"], righe[0]["segno"], ultimo, altri, buco), ("198.51.100.5", "NemesIIS", 4, False, False))
        self.assertEqual(esche.leggi(self.db, 2, 1)[0][0]["seq"], 3)

    def test_senza_cartella_niente(self):
        self.assertEqual(esche.gira(self.db, os.path.join(self.dir.name, "manca")), 0)


if __name__ == "__main__":
    unittest.main()


class Rete(unittest.TestCase):
    """esche-rete.sh: un indirizzo per VLAN, nessuna rotta né gateway, porte portate solo sugli indirizzi esca."""

    def test_prova_a_vuoto(self):
        import subprocess
        qui = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with tempfile.NamedTemporaryFile("w", suffix=".conf", delete=False) as f:
            f.write("TRUNK=ens19\nESCHE=ssh,iis\nesca vlan=10 indirizzo=192.0.2.50/24\n")
        try:
            out = subprocess.run(["bash", os.path.join(qui, "esche", "esche-rete.sh"), "prova", f.name], capture_output=True, text=True, check=True).stdout
        finally:
            os.unlink(f.name)
        self.assertIn("ip link add link ens19 name esca10 type vlan id 10", out)
        self.assertIn("ip daddr 192.0.2.50 tcp dport 22 dnat ip to 192.0.2.50:22222", out)
        self.assertNotIn("route", out)
        self.assertNotIn(" via ", out)
        self.assertNotIn("forward=1", out)

    def test_servizio_uguale_a_quello_di_ipam(self):
        qui = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        originale = os.path.join(qui, "..", "scripts", "esche", "da-ipam-esche.mjs")
        if not os.path.exists(originale):
            self.skipTest("fuori dal repository di DA-IPAM")
        with open(originale, "rb") as a, open(os.path.join(qui, "esche", "da-ipam-esche.mjs"), "rb") as b:
            self.assertEqual(a.read(), b.read(), "copia del servizio delle esche diversa: cp scripts/esche/da-ipam-esche.mjs collector-traffico/esche/")
