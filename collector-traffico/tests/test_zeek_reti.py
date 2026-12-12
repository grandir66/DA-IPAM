"""Reti dei server per gli script Zeek di ThreatDefence (12/12/2026): SERVER_NETS → `redef AgenticBehaviors::server_nets`."""
import os
import tempfile
import unittest
from unittest import mock

from collector import zeek_reti


class Reti(unittest.TestCase):
    def test_buone_doppioni_e_scarti(self):
        buone, scartate = zeek_reti.reti(" 192.0.2.0/24, 198.51.100.7,192.0.2.5/24,, 2001:db8::/32 ,ciao,0.0.0.0/0,::/0")
        self.assertEqual([zeek_reti.letterale(r) for r in buone], ["192.0.2.0/24", "198.51.100.7/32", "[2001:db8::]/32"])
        self.assertEqual(scartate, ["ciao", "0.0.0.0/0", "::/0"])

    def test_nessuna_iniezione_nel_file(self):
        buone, scartate = zeek_reti.reti('192.0.2.0/24 }; @load /tmp/x; {')
        self.assertEqual(buone, [])
        self.assertNotIn("@load", zeek_reti.testo_zeek(buone))

    def test_file_scritto(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "agentic-reti.zeek")
            with mock.patch.dict(os.environ, {"SERVER_NETS": "192.0.2.0/24,2001:db8::/48"}):
                self.assertEqual(zeek_reti.main(["x", f]), 0)
            with open(f) as h:
                righe = [r for r in h.read().splitlines() if not r.startswith("#")]
            self.assertEqual(righe, ["redef AgenticBehaviors::server_nets += { 192.0.2.0/24, [2001:db8::]/48 };"])
            with mock.patch.dict(os.environ, {"SERVER_NETS": ""}):
                zeek_reti.main(["x", f])
            with open(f) as h:
                self.assertNotIn("redef", h.read())


if __name__ == "__main__":
    unittest.main()
