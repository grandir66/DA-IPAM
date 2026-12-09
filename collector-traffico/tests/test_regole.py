"""Regole di Suricata da remoto (S3): validazione, applicazione con i doppi di `subprocess.run`, firme.

Nessun Suricata vero: i comandi sono un doppio che registra gli argomenti. Gli indirizzi sono di documentazione (192.0.2.0/24...).
Vista rossa (09/12/2026): senza il controllo dell'esito di `suricata -T` in `regole._applica_documento`,
`test_prova_che_fallisce_non_cambia_niente` diventa rossa (la cartella viva si sostituisce e Suricata si riavvia).
"""
import copy
import json
import os
import subprocess
import tempfile
import unittest

from collector import archivio, regole

REGOLA = 'alert tcp any any -> any 4444 (msg:"prova"; sid:1000001; rev:1;)'


def buono(**cambia):
    d = {"versione": 1, "home_net": ["192.0.2.0/24"], "fonti": ["et/open"], "spente": ["2019401", "group:emerging-info.rules"],
         "accese": ["2002087"], "soglie": [{"sid": 2002087, "tipo": "limit", "per": "by_src", "volte": 1, "secondi": 3600}],
         "soppressioni": [{"sid": 2003614, "per": "by_src", "ip": "192.0.2.10"}], "nostre": [REGOLA]}
    d.update(cambia)
    return d


class Valida(unittest.TestCase):
    def test_il_documento_buono_passa(self):
        self.assertEqual(regole.valida(buono()), [])

    def test_rifiuti(self):
        casi = {
            "re: nelle spente": buono(spente=["re:."]),
            "re: nelle accese": buono(accese=["re:msg:x"]),
            "regola drop": buono(nostre=[REGOLA.replace("alert", "drop", 1)]),
            "regola reject": buono(nostre=[REGOLA.replace("alert", "reject", 1)]),
            "lua": buono(nostre=['alert tcp any any -> any any (msg:"x"; lua:a.lua; sid:1000002; rev:1;)']),
            "luajit con spazio": buono(nostre=['alert tcp any any -> any any (msg:"x"; luajit :a.lua; sid:1000002; rev:1;)']),
            "dataset": buono(nostre=['alert tcp any any -> any any (msg:"x"; dataset:set,type string,state /x; sid:1000002; rev:1;)']),
            "filestore": buono(nostre=['alert http any any -> any any (msg:"x"; filestore; sid:1000002; rev:1;)']),
            "sid fuori intervallo": buono(nostre=[REGOLA.replace("1000001", "999999")]),
            "sid sopra": buono(nostre=[REGOLA.replace("1000001", "2000000")]),
            "senza rev": buono(nostre=['alert tcp any any -> any any (msg:"x"; sid:1000002;)']),
            "due sid": buono(nostre=['alert tcp any any -> any any (msg:"x"; sid:1000002; sid:1000003; rev:1;)']),
            "sid ripetuto": buono(nostre=[REGOLA, REGOLA]),
            "a capo": buono(nostre=[REGOLA + "\nalert ip any any -> any any (sid:1;)"]),
            "carattere di controllo": buono(nostre=[REGOLA.replace("prova", "pro\x07va")]),
            "troppe nostre": buono(nostre=[REGOLA.replace("1000001", str(1000000 + i)) for i in range(201)]),
            "home_net vuoto": buono(home_net=[]),
            "home_net non CIDR": buono(home_net=["non-una-rete"]),
            "home_net tutto": buono(home_net=["0.0.0.0/0"]),
            "home_net tutto v6": buono(home_net=["::/0"]),
            "fonte sconosciuta": buono(fonti=["et/open", "altra/fonte"]),
            "fonti vuote": buono(fonti=[]),
            "chiave sconosciuta": buono(altro=1),
            "chiave mancante": {k: v for k, v in buono().items() if k != "nostre"},
            "versione zero": buono(versione=0),
            "versione testo": buono(versione="1"),
            "versione bool": buono(versione=True),
            "spente non sid": buono(spente=["2019401; rm -rf /"]),
            "group con barra": buono(spente=["group:../etc/passwd"]),
            "troppe spente": buono(spente=[str(i) for i in range(5001)]),
            "spente e accese": buono(spente=["2002087"], accese=["2002087"]),
            "soglia fuori limite": buono(soglie=[{"sid": 1, "tipo": "limit", "per": "by_src", "volte": 0, "secondi": 10}]),
            "soglia tipo": buono(soglie=[{"sid": 1, "tipo": "rate_filter", "per": "by_src", "volte": 1, "secondi": 10}]),
            "soglia sid enorme": buono(soglie=[{"sid": 4294967296, "tipo": "limit", "per": "by_src", "volte": 1, "secondi": 10}]),
            "soglia secondi": buono(soglie=[{"sid": 1, "tipo": "limit", "per": "by_dst", "volte": 1, "secondi": 86401}]),
            "soppressione ip": buono(soppressioni=[{"sid": 1, "per": "by_src", "ip": "192.0.2.300"}]),
            "soppressione per": buono(soppressioni=[{"sid": 1, "per": "boh", "ip": "192.0.2.1"}]),
            "non un oggetto": [],
        }
        for nome, doc in casi.items():
            with self.subTest(nome):
                self.assertTrue(regole.valida(doc), f"{nome}: doveva essere rifiutato")

    def test_confini_ammessi(self):
        self.assertEqual(regole.valida(buono(nostre=[REGOLA.replace("1000001", "1999999")], versione=2**40)), [])
        self.assertEqual(regole.valida(buono(soppressioni=[{"sid": 4294967295, "per": "by_dst", "ip": "2001:db8::/32"}])), [])


class Fake:
    """Doppio di subprocess.run: registra i comandi; `suricata -T` e il resto si comandano da fuori."""

    def __init__(self, rules, prova_ok=True, uscita_prova="", restart_ok=True, update_ok=True):
        self.rules, self.prova_ok, self.uscita_prova = rules, prova_ok, uscita_prova
        self.restart_ok, self.update_ok = restart_ok, update_ok
        self.chiamate: list[list[str]] = []

    def __call__(self, comando, **kw):
        assert isinstance(comando, list) and kw.get("shell") is False  # mai una stringa, mai shell
        self.chiamate.append(comando)
        prog = os.path.basename(comando[0])
        rc, out = 0, ""
        if prog == "suricata-update" and "--no-reload" in comando:
            if not self.update_ok:
                rc, out = 1, "<Error> -- download fallito"
            else:  # il vero suricata-update riscrive il file di regole
                with open(self.rules, "w") as f:
                    f.write("regole NUOVE\n")
        elif prog == "suricata":
            rc = 0 if self.prova_ok else 1
            out = self.uscita_prova
        elif prog == "systemctl" and not self.restart_ok:
            rc, out = 1, "Failed to restart"
        return subprocess.CompletedProcess(comando, rc, out, "")

    def riavvii(self):
        return [c for c in self.chiamate if os.path.basename(c[0]) == "systemctl" and "restart" in c]


class Applica(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        r = self.d.name
        self.p = regole.Percorsi(conf=os.path.join(r, "etc"), dati=os.path.join(r, "var"),
                                 file_regole=os.path.join(r, "suricata.rules"),
                                 suricata_yaml=os.path.join(r, "suricata.yaml"), lock=os.path.join(r, "lock"))
        os.makedirs(self.p.serie)
        os.makedirs(self.p.cartella_regole)
        for nome, testo in (("disable.conf", "re:msg:\"SURICATA \"\n2016149\n"), ("modify.conf", "re:. ^(drop|reject) alert\n"),
                            ("sonda.yaml", "%YAML 1.1\n---\n")):
            with open(os.path.join(self.p.serie, nome), "w") as f:
                f.write(testo)
        with open(self.p.file_regole, "w") as f:
            f.write("regole VECCHIE\n")
        # un insieme già vivo, versione 3
        os.makedirs(self.p.scelte)
        for nome, testo in (("versione", "3\n"), ("disable.conf", "1\n")):
            with open(os.path.join(self.p.scelte, nome), "w") as f:
                f.write(testo)
        regole.scrivi_atomico(self.p.stato, json.dumps({**regole.STATO_VUOTO, "versione_applicata": 3}).encode())

    def tearDown(self):
        self.d.cleanup()

    def chiedi(self, doc):
        regole.scrivi_atomico(self.p.richiesta, json.dumps(doc).encode())

    def file_viva(self, nome):
        with open(os.path.join(self.p.scelte, nome)) as f:
            return f.read()

    def rules(self):
        with open(self.p.file_regole) as f:
            return f.read()

    def test_prova_che_fallisce_non_cambia_niente(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, prova_ok=False, uscita_prova="<Error> (rule-parse.c:1) -- regola rotta alla riga 7")
        regole.applica(self.p, fake)
        self.assertEqual(self.rules(), "regole VECCHIE\n")          # file di regole rimesso
        self.assertEqual(self.file_viva("versione"), "3\n")         # cartella viva intatta
        self.assertEqual(self.file_viva("disable.conf"), "1\n")
        self.assertFalse(os.path.exists(self.p.scelte + ".nuova"))
        self.assertEqual(fake.riavvii(), [])                        # nessun riavvio
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual(s["versione_applicata"], 3)
        self.assertEqual(s["versione_chiesta"], 4)
        self.assertFalse(s["in_applicazione"])
        self.assertIn("regola rotta", s["errore"])
        self.assertLessEqual(len(s["errore"]), 500)

    def test_suricata_update_che_fallisce_rimette_le_regole(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, update_ok=False)
        regole.applica(self.p, fake)
        self.assertEqual(self.rules(), "regole VECCHIE\n")
        self.assertEqual(fake.riavvii(), [])
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], bool(s["errore"])), (3, True))

    def test_tutto_bene(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, uscita_prova="12 rules successfully loaded, 2 rules failed, 0 rules skipped")
        regole.applica(self.p, fake)
        self.assertEqual(self.rules(), "regole NUOVE\n")
        self.assertEqual(self.file_viva("versione"), "4\n")
        self.assertIn("2002087", self.file_viva("enable.conf"))
        self.assertIn("2019401", self.file_viva("disable.conf"))
        self.assertIn("threshold gen_id 1, sig_id 2002087, type limit, track by_src, count 1, seconds 3600", self.file_viva("threshold.config"))
        self.assertIn("suppress gen_id 1, sig_id 2003614, track by_src, ip 192.0.2.10", self.file_viva("threshold.config"))
        self.assertIn(REGOLA, self.file_viva("nostre.rules"))
        y = self.file_viva("home_net.yaml")
        self.assertIn('HOME_NET: "[192.0.2.0/24]"', y)
        self.assertIn(f"threshold-file: {os.path.join(self.p.scelte, 'threshold.config')}", y)
        self.assertFalse(os.path.exists(os.path.join(self.p.scelte, "home_net.prova.yaml")))
        self.assertFalse(os.path.exists(self.p.scelte + ".prec"))
        self.assertEqual(len(fake.riavvii()), 1)
        self.assertEqual(fake.riavvii()[0][-1], "suricata-collector.service")
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], s["versione_chiesta"], s["caricate"], s["fallite"], s["errore"], s["in_applicazione"]),
                         (4, 4, 12, 2, None, False))
        self.assertTrue(s["applicata_il"] and s["ultimo_scaricamento"])

    def test_i_file_di_serie_restano_applicati_e_le_fonti_si_allineano(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "oisf/trafficid"]))
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        update = [c for c in fake.chiamate if "--no-reload" in c][0]
        # suricata-update prende un file per tipo: quello unito contiene la serie e le scelte
        self.assertEqual(update[update.index("--local") + 1], os.path.join(self.p.scelte + ".nuova", "nostre.rules"))
        fonti = {(c[1], c[2]) for c in fake.chiamate if len(c) == 3 and c[1].endswith("-source")}
        self.assertIn(("enable-source", "et/open"), fonti)
        self.assertIn(("enable-source", "oisf/trafficid"), fonti)
        self.assertIn(("disable-source", "stamus/lateral"), fonti)
        self.assertNotIn(("enable-source", "stamus/lateral"), fonti)

    def test_il_file_unito_ha_serie_e_scelte(self):
        visto = {}

        class Spia(Fake):
            def __call__(inner, comando, **kw):
                if "--no-reload" in comando:
                    for opz in ("--disable-conf", "--modify-conf"):
                        with open(comando[comando.index(opz) + 1]) as f:
                            visto[opz] = f.read()
                return super().__call__(comando, **kw)

        self.chiedi(buono(versione=4))
        regole.applica(self.p, Spia(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed"))
        self.assertIn("2016149", visto["--disable-conf"])        # di serie
        self.assertIn("2019401", visto["--disable-conf"])        # del documento
        self.assertIn("re:. ^(drop|reject) alert", visto["--modify-conf"])

    def test_riga_dei_conteggi_assente_da_null(self):
        self.chiedi(buono(versione=4))
        regole.applica(self.p, Fake(self.p.file_regole, uscita_prova="Configuration provided was successfully loaded."))
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], s["caricate"], s["fallite"]), (4, None, None))

    def test_riavvio_fallito_si_dice(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, restart_ok=False)
        regole.applica(self.p, fake)
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual(s["versione_applicata"], 4)
        self.assertIn("riavvio", s["errore"])

    def test_non_si_fida_della_richiesta(self):
        # scritta a mano dall'altro utente, anche se l'API l'avrebbe rifiutata: l'applicatore la ri-valida
        for nome, doc in (("re", buono(versione=4, spente=["re:."])), ("drop", buono(versione=4, nostre=[REGOLA.replace("alert", "drop", 1)])),
                          ("versione vecchia", buono(versione=3))):
            with self.subTest(nome):
                self.chiedi(doc)
                fake = Fake(self.p.file_regole)
                regole.applica(self.p, fake)
                self.assertEqual(fake.chiamate, [])
                self.assertEqual(self.rules(), "regole VECCHIE\n")
                s = regole.leggi_stato(self.p.stato)
                self.assertEqual(s["versione_applicata"], 3)
                self.assertTrue(s["errore"])

    def test_json_rotto_e_collegamento(self):
        regole.scrivi_atomico(self.p.richiesta, b"{non json")
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual((fake.chiamate, bool(regole.leggi_stato(self.p.stato)["errore"])), ([], True))
        os.unlink(self.p.richiesta)
        os.symlink("/etc/hosts", self.p.richiesta)
        regole.applica(self.p, fake)
        s = regole.leggi_stato(self.p.stato)
        self.assertIn("collegamento", s["errore"])
        self.assertEqual(fake.chiamate, [])

    def test_la_stessa_richiesta_non_si_applica_due_volte(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        regole.applica(self.p, fake)
        self.assertEqual(len(fake.riavvii()), 1)

    def test_un_comando_che_non_esiste_e_un_errore_dichiarato(self):
        self.chiedi(buono(versione=4))

        def manca(comando, **kw):
            raise FileNotFoundError(comando[0])

        regole.applica(self.p, manca)
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], "FileNotFoundError" in s["errore"]), (3, True))
        self.assertEqual(self.rules(), "regole VECCHIE\n")

    def test_interrotta_dopo_15_minuti(self):
        s = {**regole.leggi_stato(self.p.stato), "in_applicazione": True, "versione_chiesta": 4}
        regole.scrivi_atomico(self.p.stato, json.dumps(s).encode())
        ora = os.path.getmtime(self.p.stato)
        self.assertFalse(regole.chiudi_interrotta(self.p.stato, adesso=ora + 600))
        self.assertTrue(regole.leggi_stato(self.p.stato)["in_applicazione"])
        self.assertTrue(regole.chiudi_interrotta(self.p.stato, adesso=ora + 901))
        s = regole.leggi_stato(self.p.stato)
        self.assertFalse(s["in_applicazione"])
        self.assertIn("interrotta", s["errore"])

    def test_cartella_viva_a_meta_rinomina_si_ripristina(self):
        os.rename(self.p.scelte, self.p.scelte + ".prec")
        regole.ripristina_cartella(self.p)
        self.assertEqual(self.file_viva("versione"), "3\n")

    def test_il_documento_non_arriva_mai_a_una_shell(self):
        self.chiedi(buono(versione=4, nostre=['alert tcp any any -> any any (msg:"$(touch /x); `id`"; sid:1000009; rev:1;)']))
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        for c in fake.chiamate:
            self.assertFalse(any("touch" in a or "`" in a for a in c), c)


RIGHE_REGOLE = """\
# commento
alert tcp $HOME_NET any -> $EXTERNAL_NET 80 (msg:"ET prova uno"; flow:to_server; classtype:trojan-activity; sid:2000001; rev:3;)
#alert udp any any -> any 53 (msg:"ET prova due"; classtype:bad-unknown; sid:2000002; rev:1; metadata:a b;)
# alert ip any any -> any any (msg:"SURICATA spenta"; sid:2200001; rev:2;)
drop ip any any -> any any (msg:"vuole bloccare"; sid:2000003; rev:1;)
alert ip any any -> any any (msg:"senza classtype"; gid:2; sid:2000004; rev:1;)
alert ip any any -> any any (msg:"manca il sid"; rev:1;)
"""


class Firme(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.rules = os.path.join(self.d.name, "suricata.rules")
        self.cl = os.path.join(self.d.name, "classification.config")
        with open(self.cl, "w") as f:
            f.write("# c\nconfig classification: trojan-activity,A Network Trojan was detected,1\n"
                    "config classification: bad-unknown,Potentially Bad Traffic,2\n")
        with open(self.rules, "w") as f:
            f.write(RIGHE_REGOLE)

    def tearDown(self):
        self.d.cleanup()

    def firme(self):
        return list(regole.leggi_firme(self.rules, regole.priorita_classtype(self.cl)))

    def test_lettura(self):
        f = {(x["sid"], x["gid"]): x for x in self.firme()}
        self.assertEqual(sorted(k[0] for k in f), [2000001, 2000002, 2000003, 2000004, 2200001])
        uno = f[(2000001, 1)]
        self.assertEqual((uno["rev"], uno["testo"], uno["categoria"], uno["gravita"], uno["accesa"], uno["fonte"]),
                         (3, "ET prova uno", "trojan-activity", 1, 1, ""))
        self.assertEqual((f[(2000002, 1)]["accesa"], f[(2000002, 1)]["gravita"]), (0, 2))   # commentata = spenta
        self.assertEqual(f[(2200001, 1)]["accesa"], 0)
        self.assertEqual((f[(2000004, 2)]["categoria"], f[(2000004, 2)]["gravita"]), ("", 3))  # senza classtype: 3

    def test_seq_cambia_solo_con_rev_accesa_testo(self):
        db = archivio.apri(os.path.join(self.d.name, "c.db"))
        archivio.aggiorna_firme(db, self.firme())
        prima = {r[1]: r[0] for r in db.execute("SELECT seq, sid FROM firma")}
        self.assertEqual(archivio.aggiorna_firme(db, self.firme()), (0, 0))   # niente di nuovo: seq fermi
        self.assertEqual({r[1]: r[0] for r in db.execute("SELECT seq, sid FROM firma")}, prima)
        with open(self.rules, "w") as f:  # sid 2000001: rev 4; sid 2000002: accesa
            f.write(RIGHE_REGOLE.replace("sid:2000001; rev:3", "sid:2000001; rev:4").replace("#alert udp", "alert udp"))
        archivio.aggiorna_firme(db, self.firme())
        dopo = {r[1]: r[0] for r in db.execute("SELECT seq, sid FROM firma")}
        self.assertGreater(dopo[2000001], max(prima.values()))
        self.assertGreater(dopo[2000002], max(prima.values()))
        self.assertEqual(dopo[2000004], prima[2000004])
        # solo il gruppo e la gravità: seq fermo
        with open(self.cl, "w") as f:
            f.write("config classification: trojan-activity,x,3\n")
        archivio.aggiorna_firme(db, self.firme())
        self.assertEqual({r[1]: r[0] for r in db.execute("SELECT seq, sid FROM firma")}, dopo)
        db.close()

    def test_firma_sparita_si_segna_spenta(self):
        db = archivio.apri(os.path.join(self.d.name, "c.db"))
        archivio.aggiorna_firme(db, self.firme())
        with open(self.rules, "w") as f:
            f.write("alert ip any any -> any any (msg:\"sola\"; sid:2000004; gid:2; rev:1;)\n")
        _, spente = archivio.aggiorna_firme(db, self.firme())
        self.assertGreaterEqual(spente, 1)
        self.assertEqual(db.execute("SELECT accesa FROM firma WHERE sid = 2000001").fetchone()[0], 0)
        db.close()


if __name__ == "__main__":
    unittest.main()
