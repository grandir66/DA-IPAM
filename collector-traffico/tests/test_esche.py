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

    def test_i_contatti_di_ipam_si_contano_e_non_si_archiviano(self):
        self.scrivi("2026-12-13", self.ev(1) + self.ev(2) + self.ev(1))
        self.assertEqual(esche.gira(self.db, self.cartella, frozenset({"192.0.2.1"})), 1)
        self.assertEqual([r["indirizzo"] for r in esche.leggi(self.db, 0, 10)[0]], ["192.0.2.2"])
        self.assertEqual(archivio.leggi_stato(self.db, "esche_escluse", "0"), "2")
        self.assertEqual(esche.gira(self.db, self.cartella, frozenset({"192.0.2.1"})), 0)  # la posizione avanza lo stesso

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
        self.assertLess(out.index("ip link set ens19 up"), out.index("ip link add link ens19 name esca10 type vlan id 10"))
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


class Scelte(unittest.TestCase):
    """Le esche scelte da IPAM: validate, applicate da root riscrivendo solo ESCHE= ed «esca», tornando indietro se un riavvio fallisce."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conf = os.path.join(self.dir.name, "collector-esche.conf")
        with open(self.conf, "w") as f:
            f.write("# commento\nTRUNK=ens19\nESCHE=ssh\nesca vlan=5 indirizzo=192.0.2.9/24\n")
        self.richiesta = os.path.join(self.dir.name, "richiesta.json")
        self.stato = os.path.join(self.dir.name, "stato", "stato.json")

    def tearDown(self):
        self.dir.cleanup()

    def test_valida(self):
        buono = {"esche": ["iis", "smb"], "indirizzi": [{"vlan": 10, "indirizzo": "192.0.2.50/24"}, {"indirizzo": "198.51.100.5/24"}]}
        self.assertEqual(esche.valida_scelte(buono), [])
        self.assertTrue(esche.valida_scelte({"esche": ["rm -rf"], "indirizzi": []}))
        self.assertTrue(esche.valida_scelte({"esche": [], "indirizzi": [{"vlan": 0, "indirizzo": "192.0.2.1/24"}]}))
        self.assertTrue(esche.valida_scelte({"esche": [], "indirizzi": [{"indirizzo": "192.0.2.1/24; reboot"}]}))
        self.assertTrue(esche.valida_scelte({"esche": [], "indirizzi": [], "altro": 1}))

    def _applica(self, rc):
        import subprocess
        from unittest import mock
        with open(self.richiesta, "w") as f:
            json.dump({"esche": ["iis"], "indirizzi": [{"vlan": 10, "indirizzo": "192.0.2.50/24"}]}, f)
        with mock.patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], rc, "", "rotto")):
            return esche.applica(self.richiesta, self.conf, self.stato)

    def test_applica_tiene_trunk_e_commenti(self):
        self.assertEqual(self._applica(0), 0)
        with open(self.conf) as f:
            self.assertEqual(f.read(), "# commento\nTRUNK=ens19\nESCHE=iis\nesca vlan=10 indirizzo=192.0.2.50/24\n")
        s = esche.stato_pubblico(self.conf, self.stato)
        self.assertEqual((s["installate"], s["esche"], s["indirizzi"], s["applicazione"]["esito"]), (True, ["iis"], [{"vlan": 10, "indirizzo": "192.0.2.50/24"}], "applicata"))
        self.assertFalse(os.path.exists(self.richiesta))

    def test_riavvio_fallito_torna_a_prima(self):
        self.assertEqual(self._applica(1), 1)
        with open(self.conf) as f:
            self.assertIn("ESCHE=ssh", f.read())
        self.assertEqual(esche.stato_pubblico(self.conf, self.stato)["applicazione"]["esito"], "fallita")


class Distribuiti(unittest.TestCase):
    """28/12/2026: ogni honeypot ha nome e finti servizi suoi; password cifrate con la chiave di IPAM; indirizzi di IPAM da IPAM."""

    QUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    SCELTA = {"esche": ["smb", "rdp", "ssh"], "indirizzi": [
        {"vlan": 10, "indirizzo": "192.0.2.50/24", "nome": "SRV-ARCHIVIO", "servizi": ["smb", "rdp"]},
        {"vlan": None, "indirizzo": "198.51.100.5/24", "nome": "NAS-BACKUP", "servizi": ["ssh"]}]}

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conf = os.path.join(self.dir.name, "collector-esche.conf")
        with open(self.conf, "w") as f:
            f.write("TRUNK=ens19\nESCHE=\n")

    def tearDown(self):
        self.dir.cleanup()

    def test_scelta_scritta_e_riletta_uguale(self):
        self.assertEqual(esche.valida_scelte(self.SCELTA), [])
        with open(self.conf, "w") as f:
            f.write(esche.testo_conf("TRUNK=ens19\nESCHE=\n", self.SCELTA))
        letto = esche.leggi_conf(self.conf)
        self.assertEqual((letto["esche"], letto["indirizzi"]), (self.SCELTA["esche"], self.SCELTA["indirizzi"]))

    def test_nome_e_servizi_storti_rifiutati(self):
        for r in ({"nome": "a b"}, {"nome": "x\nesca"}, {"servizi": []}, {"servizi": ["iis"]}, {"servizi": ["smb", "smb"]}):
            doc = {"esche": ["smb"], "indirizzi": [{"indirizzo": "192.0.2.50/24", **r}]}
            self.assertTrue(esche.valida_scelte(doc), r)

    def test_ogni_indirizzo_porta_solo_i_suoi_servizi(self):
        import subprocess
        with open(self.conf, "w") as f:
            f.write(esche.testo_conf("TRUNK=ens19\nESCHE=\n", self.SCELTA))
        out = subprocess.run(["bash", os.path.join(self.QUI, "esche", "esche-rete.sh"), "prova", self.conf], capture_output=True, text=True, check=True).stdout
        porte = sorted(r.split()[2] + ":" + r.split()[5] for r in out.splitlines() if "dnat ip to" in r)
        self.assertEqual(porte, ["192.0.2.50:3389", "192.0.2.50:445", "198.51.100.5:22"])

    def test_su_un_honeypot_entrano_solo_i_finti_servizi(self):
        """28/12/2026, DA-COLLECTOR-PX01: un honeypot senza SSH fra i finti servizi mostrava l'SSH vero della sonda."""
        import subprocess
        with open(self.conf, "w") as f:
            f.write(esche.testo_conf("TRUNK=ens19\nESCHE=\n", self.SCELTA))
        rete = os.path.join(self.QUI, "esche", "esche-rete.sh")
        out = subprocess.run(["bash", rete, "prova", self.conf], capture_output=True, text=True, check=True).stdout
        for ip in ("192.0.2.50", "198.51.100.5"):
            righe = [r.strip() for r in out.splitlines() if r.strip().startswith(f"ip daddr {ip} ") and "dnat ip to" not in r]
            self.assertEqual(righe, [f"ip daddr {ip} ct status dnat accept", f"ip daddr {ip} icmp type echo-request accept", f"ip daddr {ip} drop"])
        with open(rete, encoding="utf-8") as f:
            applica = f.read().split("\n  applica)")[1].split("\n  togli)")[0]
        self.assertLess(applica.index("nft -f -"), applica.index("ip addr add"), "il filtro si carica prima di accendere gli indirizzi")

    def test_indirizzo_gia_usato_torna_a_prima(self):
        import subprocess
        from unittest import mock
        richiesta, stato, conflitti = (os.path.join(self.dir.name, n) for n in ("richiesta.json", "s/stato.json", "conflitti"))
        with open(richiesta, "w") as f:
            json.dump(self.SCELTA, f)
        with open(conflitti, "w") as f:
            f.write("192.0.2.50\n")
        with mock.patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "", "")):
            self.assertEqual(esche.applica(richiesta, self.conf, stato, conflitti), 1)
        with open(self.conf) as f:
            self.assertEqual(f.read(), "TRUNK=ens19\nESCHE=\n")
        s = esche.leggi_stato_applicazione(stato)
        self.assertEqual(s["esito"], "fallita")
        self.assertIn("192.0.2.50 è già usato", s["errore"])

    def test_impostazioni_da_ipam(self):
        chiave = os.path.join(self.dir.name, "password.pem")
        pem = "-----BEGIN PUBLIC KEY-----\nQUJD\n-----END PUBLIC KEY-----\n"
        self.assertEqual(esche.valida_impostazioni({"esclusi": ["192.0.2.8"], "chiave_password": pem}), [])
        for storto in ({"esclusi": []}, {"esclusi": ["192.0.2.999"], "chiave_password": None}, {"esclusi": [], "chiave_password": "-----BEGIN PRIVATE KEY-----"}):
            self.assertTrue(esche.valida_impostazioni(storto), storto)
        esche.salva_impostazioni({"esclusi": ["192.0.2.8"], "chiave_password": pem}, self.dir.name, chiave)
        self.assertEqual(esche.leggi_esclusi(self.dir.name), frozenset({"192.0.2.8"}))
        self.assertEqual(len(esche.impronta_chiave(chiave)), 64)
        esche.salva_impostazioni({"esclusi": [], "chiave_password": None}, self.dir.name, chiave)
        self.assertEqual((esche.leggi_esclusi(self.dir.name), esche.impronta_chiave(chiave)), (frozenset(), ""))

    def test_segreto_arriva_intero_e_dopo_due_giorni_si_toglie(self):
        db = archivio.apri(os.path.join(self.dir.name, "c.db"))
        try:
            segreto = "A" * 512
            with open(os.path.join(self.dir.name, "eventi-2026-12-13.jsonl"), "w") as f:
                f.write(json.dumps({"il": "2026-12-13T10:00:00.000Z", "esca": "ftp", "indirizzo": "192.0.2.1",
                                    "password": {"lunga": 7, "impronta": "ab"}, "segreto": segreto}) + "\n")
            esche.gira(db, self.dir.name)
            r = esche.leggi(db, 0, 10)[0][0]
            self.assertEqual((r["lunga"], r["segreto"]), (7, segreto))
            esche.sfoltisci(db, 36500)
            self.assertEqual(esche.leggi(db, 0, 10)[0][0]["segreto"], "")
        finally:
            db.close()
