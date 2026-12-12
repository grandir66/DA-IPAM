"""Regole di Suricata da remoto (S3): validazione, applicazione con i doppi di `subprocess.run`, firme.

Nessun Suricata vero: i comandi sono un doppio che registra gli argomenti. Gli indirizzi sono di documentazione (192.0.2.0/24...).
Vista rossa (09/12/2026): senza il controllo dell'esito di `suricata -T` in `regole._applica_documento`,
`test_prova_che_fallisce_non_cambia_niente` diventa rossa (la cartella viva si sostituisce e Suricata si riavvia).
"""
import copy
import json
import os
import shutil
import signal
import subprocess
import tempfile
import time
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

    def test_cifre_non_ascii_e_a_capo_finale_rifiutati(self):
        casi = {
            "sid con a capo": buono(spente=["123\n"]),
            "sid in cifre arabe": buono(spente=["\u0661\u0662\u0663"]),
            "accese con a capo": buono(accese=["2002087\n"]),
            "group con a capo": buono(spente=["group:emerging-info.rules\n"]),
            "sid della regola in cifre non ASCII": buono(nostre=[REGOLA.replace("1000001", "\u0661\u0660\u0660\u0660\u0660\u0660\u0661")]),
            "rev in cifre non ASCII": buono(nostre=[REGOLA.replace("rev:1", "rev:\u0661")]),
        }
        for nome, doc in casi.items():
            with self.subTest(nome):
                self.assertTrue(regole.valida(doc), f"{nome}: doveva essere rifiutato")

    def test_tempi_coerenti_con_l_unita(self):
        unita = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "suricata-regole-applica.service")
        with open(unita, encoding="utf-8") as f:
            righe = [r.strip() for r in f if r.startswith("TimeoutStartSec=")]
        self.assertEqual(righe, [f"TimeoutStartSec={regole.TIMEOUT_UNITA_S}"])
        self.assertLessEqual(regole.PEGGIORE_CASO_S, regole.TIMEOUT_UNITA_S)
        self.assertGreater(regole.INTERROTTA_DOPO_S, regole.TIMEOUT_UNITA_S)


SCONOSCIUTE = object()


class Fake:
    """Doppio di subprocess.run: registra i comandi; `suricata -T` e il resto si comandano da fuori."""

    def __init__(self, rules, prova_ok=True, uscita_prova="", restart_ok=True, update_ok=True, accese=None,
                 fonte_rotta=None, durante_prova=None):
        self.rules, self.prova_ok, self.uscita_prova = rules, prova_ok, uscita_prova
        self.restart_ok, self.update_ok = restart_ok, update_ok
        # fonti accese ora (default: la sola di serie); SCONOSCIUTE = uscita di list-enabled-sources non riconoscibile
        self.accese = ["et/open"] if accese is None else accese
        self.fonte_rotta = fonte_rotta  # enable-source di questa fonte esce con 1
        self.durante_prova = durante_prova  # chiamato dentro `suricata -T`
        self.chiamate: list[list[str]] = []

    def __call__(self, comando, **kw):
        assert isinstance(comando, list) and kw.get("shell") is False  # mai una stringa, mai shell
        self.chiamate.append(comando)
        prog = os.path.basename(comando[0])
        rc, out = 0, ""
        if prog == "suricata-update" and comando[1] == "list-enabled-sources":
            if self.accese is not SCONOSCIUTE:
                out = "Enabled sources:\n" + "".join(f"  - {f}\n" for f in self.accese) if self.accese else "No enabled sources.\n"
        elif prog == "suricata-update" and comando[1].endswith("-source"):
            if comando[1] == "enable-source" and comando[2] == self.fonte_rotta:
                rc, out = 1, "<Error> -- fonte non trovata"
            elif self.accese is not SCONOSCIUTE:
                (self.accese.append if comando[1] == "enable-source" else self.accese.remove)(comando[2])
        elif prog == "suricata-update" and "--no-reload" in comando:
            if not self.update_ok:
                rc, out = 1, "<Error> -- download fallito"
            else:  # il vero suricata-update riscrive il file di regole
                with open(self.rules, "w") as f:
                    f.write("regole NUOVE\n")
        elif prog == "suricata":
            if self.durante_prova:
                self.durante_prova()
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
                                 suricata_yaml=os.path.join(r, "suricata.yaml"), lock=os.path.join(r, "lock"),
                                 stato_dir=os.path.join(r, "stato"))   # cartella di root, fuori da `regole/`
        os.makedirs(self.p.stato_dir, mode=0o755)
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
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed", accese=["stamus/lateral"])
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

    def test_interrotta_dopo_il_tetto_dell_unita(self):
        s = {**regole.leggi_stato(self.p.stato), "in_applicazione": True, "versione_chiesta": 4}
        regole.scrivi_atomico(self.p.stato, json.dumps(s).encode())
        ora = os.path.getmtime(self.p.stato)
        self.assertFalse(regole.chiudi_interrotta(self.p.stato, adesso=ora + regole.INTERROTTA_DOPO_S - 1))
        self.assertTrue(regole.leggi_stato(self.p.stato)["in_applicazione"])
        self.assertTrue(regole.chiudi_interrotta(self.p.stato, adesso=ora + regole.INTERROTTA_DOPO_S + 1))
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

    # ---- root non si fida dell'albero di `collector` (passo S3, correzioni dalla revisione)

    def senza_blocco(self, secondi=5):
        """Una FIFO non deve bloccare: se si blocca, l'allarme fa fallire la prova invece di appenderla."""
        def scatta(*_):
            raise AssertionError("l'applicatore si e' bloccato")
        vecchio = signal.signal(signal.SIGALRM, scatta)
        signal.alarm(secondi)
        self.addCleanup(signal.signal, signal.SIGALRM, vecchio)
        self.addCleanup(signal.alarm, 0)

    def test_collegamento_al_posto_della_richiesta_non_si_segue(self):
        bersaglio = os.path.join(self.d.name, "bersaglio.json")
        with open(bersaglio, "w") as f:
            json.dump(buono(versione=4), f)          # un documento buono: se lo seguisse, lo applicherebbe
        os.symlink(bersaglio, self.p.richiesta)
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertIn("collegamento", regole.leggi_stato(self.p.stato)["errore"])
        self.assertEqual(self.rules(), "regole VECCHIE\n")

    def test_fifo_al_posto_della_richiesta_non_blocca(self):
        self.senza_blocco()
        os.mkfifo(self.p.richiesta)
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertIn("non è un file regolare", regole.leggi_stato(self.p.stato)["errore"])

    def test_cartella_regole_che_e_un_collegamento_si_rifiuta(self):
        altra = os.path.join(self.d.name, "altra")
        os.makedirs(altra)
        with open(os.path.join(altra, "richiesta.json"), "w") as f:
            json.dump(buono(versione=4), f)
        os.unlink(self.p.richiesta) if os.path.exists(self.p.richiesta) else None
        os.rmdir(self.p.cartella_regole)
        os.symlink(altra, self.p.cartella_regole)
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertIn("collegamento", regole.leggi_stato(self.p.stato)["errore"])

    def test_proprietario_non_ammesso_si_rifiuta(self):
        self.chiedi(buono(versione=4))
        self.p.proprietari = (os.getuid() + 1,)
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertIn("proprietario", regole.leggi_stato(self.p.stato)["errore"])

    def test_richiesta_oltre_un_mega_si_rifiuta(self):
        with open(self.p.richiesta, "wb") as f:
            f.write(b" " * (regole.MAX_CORPO + 1))
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertIn("1 MB", regole.leggi_stato(self.p.stato)["errore"])

    def test_root_non_scrive_in_regole(self):
        self.chiedi(buono(versione=4))
        regole.applica(self.p, Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed"))
        self.assertEqual(os.listdir(self.p.cartella_regole), ["richiesta.json"])
        self.assertTrue(os.path.isfile(self.p.stato))
        self.assertTrue(self.p.stato.startswith(self.p.stato_dir + os.sep))
        self.assertFalse(self.p.stato_dir.startswith(self.p.dati))

    def test_stato_fifo_o_rotto_o_enorme_da_stato_vuoto_senza_bloccare(self):
        self.senza_blocco()
        os.unlink(self.p.stato)
        os.mkfifo(self.p.stato)
        self.assertEqual(regole.leggi_stato(self.p.stato)["versione_applicata"], None)
        os.unlink(self.p.stato)
        for contenuto in (b"{rotto", b"[1]", b"\xff\xfe", b" " * (regole.MAX_CORPO + 1)):
            with open(self.p.stato, "wb") as f:
                f.write(contenuto)
            s = regole.leggi_stato(self.p.stato)
            self.assertEqual((s["versione_applicata"], bool(s["errore"])), (None, True), contenuto[:10])

    def test_scrivi_atomico_da_i_permessi_sul_descrittore(self):
        percorso = os.path.join(self.d.name, "x.json")
        vero = os.chmod

        def mai(*a, **k):
            raise AssertionError("chmod per percorso")
        os.chmod = mai
        try:
            regole.scrivi_atomico(percorso, b"{}", 0o640)
        finally:
            os.chmod = vero
        self.assertEqual(os.stat(percorso).st_mode & 0o777, 0o640)
        self.assertEqual(os.listdir(self.d.name).count("x.json"), 1)
        self.assertEqual([n for n in os.listdir(self.d.name) if n.startswith(".tmp-")], [])

    def test_cartella_di_stato_collegamento_o_scrivibile_si_rifiuta(self):
        altra = os.path.join(self.d.name, "altra-stato")
        os.makedirs(altra)
        shutil.rmtree(self.p.stato_dir)
        os.symlink(altra, self.p.stato_dir)
        with self.assertRaises(regole.ErroreApplicazione):
            regole.prepara_cartella_stato(self.p)
        os.unlink(self.p.stato_dir)
        os.makedirs(self.p.stato_dir, mode=0o777)
        os.chmod(self.p.stato_dir, 0o777)
        with self.assertRaises(regole.ErroreApplicazione):
            regole.prepara_cartella_stato(self.p)
        os.chmod(self.p.stato_dir, 0o755)
        regole.prepara_cartella_stato(self.p)

    def test_la_cartella_di_stato_si_crea_se_manca(self):
        shutil.rmtree(self.p.stato_dir)
        regole.applica(self.p, Fake(self.p.file_regole))
        self.assertEqual(os.stat(self.p.stato_dir).st_mode & 0o777, 0o755)

    # ---- SIGTERM, fonti, rimando, conteggi

    def test_sigterm_durante_l_applicazione_rimette_regole_e_fonti(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "oisf/trafficid"]))

        def segnale():
            os.kill(os.getpid(), signal.SIGTERM)
            time.sleep(2)   # il gestore solleva qui dentro

        fake = Fake(self.p.file_regole, accese=["et/open", "stamus/lateral"], durante_prova=segnale)
        with regole.gestisci_segnali():
            regole.applica(self.p, fake)
        self.assertEqual(self.rules(), "regole VECCHIE\n")
        self.assertEqual(self.file_viva("versione"), "3\n")
        self.assertFalse(os.path.exists(self.p.scelte + ".nuova"))
        self.assertEqual(fake.riavvii(), [])
        self.assertEqual(sorted(fake.accese), ["et/open", "stamus/lateral"])   # fonti com'erano
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], s["in_applicazione"]), (3, False))
        self.assertIn("interrotta", s["errore"])
        self.assertEqual(signal.getsignal(signal.SIGTERM), signal.SIG_DFL)   # gestore tolto

    def test_fonte_che_non_si_accende_e_un_fallimento_e_le_fonti_tornano(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "oisf/trafficid", "stamus/lateral"]))
        fake = Fake(self.p.file_regole, accese=["et/open", "sslbl/ja3-fingerprints"], fonte_rotta="stamus/lateral")
        regole.applica(self.p, fake)
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual(s["versione_applicata"], 3)
        self.assertIn("enable-source stamus/lateral", s["errore"])
        self.assertEqual(sorted(fake.accese), ["et/open", "sslbl/ja3-fingerprints"])   # oisf riportata com'era
        self.assertEqual(self.rules(), "regole VECCHIE\n")
        self.assertEqual(self.file_viva("versione"), "3\n")
        self.assertEqual(fake.riavvii(), [])
        self.assertFalse([c for c in fake.chiamate if "--no-reload" in c])    # non e' arrivata alla scarica

    def test_fonti_accese_e_spente_tornano_dopo_un_guasto_dopo_di_loro(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "oisf/trafficid"]))
        fake = Fake(self.p.file_regole, accese=["et/open", "stamus/lateral"], update_ok=False)
        regole.applica(self.p, fake)
        self.assertEqual(sorted(fake.accese), ["et/open", "stamus/lateral"])
        ops = [(c[1], c[2]) for c in fake.chiamate if len(c) == 3 and c[1].endswith("-source")]
        self.assertEqual(ops, [("enable-source", "oisf/trafficid"), ("disable-source", "stamus/lateral"),
                               ("enable-source", "stamus/lateral"), ("disable-source", "oisf/trafficid")])

    def test_si_toccano_solo_le_fonti_che_cambiano(self):
        self.chiedi(buono(versione=4, fonti=["et/open"]))
        fake = Fake(self.p.file_regole, accese=["et/open"], uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        self.assertEqual([c for c in fake.chiamate if len(c) == 3 and c[1].endswith("-source")], [])

    def test_elenco_delle_fonti_sconosciuto_accende_le_chieste_e_lo_dice(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "oisf/trafficid"]))
        fake = Fake(self.p.file_regole, accese=SCONOSCIUTE, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        ops = {(c[1], c[2]) for c in fake.chiamate if len(c) == 3 and c[1].endswith("-source")}
        self.assertEqual(ops, {("enable-source", "et/open"), ("enable-source", "oisf/trafficid")})
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual(s["versione_applicata"], 4)
        self.assertIn("non riconosciuto", s["errore"])

    def test_elenco_sconosciuto_e_fonte_che_non_si_accende_fallisce(self):
        self.chiedi(buono(versione=4, fonti=["et/open"]))
        fake = Fake(self.p.file_regole, accese=SCONOSCIUTE, fonte_rotta="et/open")
        regole.applica(self.p, fake)
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], "enable-source et/open" in s["errore"]), (3, True))

    def test_il_riconoscimento_dell_elenco_delle_fonti(self):
        def esegui(out, rc=0):
            return lambda c, **kw: subprocess.CompletedProcess(c, rc, out, "")
        riconosciuti = {
            "Enabled sources:\n  - et/open\n  - oisf/trafficid: Traffic ID\n": {"et/open", "oisf/trafficid"},
            "No enabled sources.\n": set(),
        }
        for out, atteso in riconosciuti.items():
            self.assertEqual(regole.fonti_accese(esegui(out)), atteso)
        for out, rc in (("", 0), ("boh\n", 0), ("Enabled sources:\n  - et open con spazio\n", 0), ("Enabled sources:\n  - et/open\n", 1)):
            self.assertIsNone(regole.fonti_accese(esegui(out, rc)), out)

    def test_dopo_un_guasto_transitorio_la_stessa_richiesta_si_riprova(self):
        self.chiedi(buono(versione=4))
        regole.applica(self.p, Fake(self.p.file_regole, update_ok=False))
        self.assertNotIn("richiesta_sha256", {k: v for k, v in regole.leggi_stato(self.p.stato).items() if v})
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)                       # stessi byte, rimandata
        self.assertEqual(len(fake.riavvii()), 1)
        self.assertEqual(regole.leggi_stato(self.p.stato)["versione_applicata"], 4)

    def test_dopo_un_guasto_di_prova_la_stessa_richiesta_si_riprova(self):
        self.chiedi(buono(versione=4))
        regole.applica(self.p, Fake(self.p.file_regole, prova_ok=False, uscita_prova="<Error> x"))
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        regole.applica(self.p, fake)
        self.assertEqual(len(fake.riavvii()), 1)

    def test_un_rifiuto_di_validazione_non_si_riprova(self):
        self.chiedi(buono(versione=4, spente=["re:."]))
        fake = Fake(self.p.file_regole)
        regole.applica(self.p, fake)
        regole.applica(self.p, fake)
        self.assertEqual(fake.chiamate, [])
        self.assertTrue(regole.leggi_stato(self.p.stato)["richiesta_sha256"])

    def test_una_richiesta_per_esecuzione(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed")
        self.assertEqual(len(regole.applica(self.p, fake)), 1)

    def test_la_prova_si_lancia_con_v_e_le_fallite_si_riportano_senza_fallire(self):
        self.chiedi(buono(versione=4))
        fake = Fake(self.p.file_regole, uscita_prova="Info: detect: 1 rule files processed. 64395 rules successfully loaded, 3 rules failed, 0 rules skipped")
        regole.applica(self.p, fake)
        prova = [c for c in fake.chiamate if os.path.basename(c[0]) == "suricata"][0]
        self.assertIn("-v", prova)
        s = regole.leggi_stato(self.p.stato)
        self.assertEqual((s["versione_applicata"], s["caricate"], s["fallite"], s["errore"]), (4, 64395, 3, None))
        self.assertEqual(len(fake.riavvii()), 1)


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


class FakeEsterne(Fake):
    """Il doppio di sopra, più `add-source`/`remove-source` (le fonti fuori dall'indice di OISF)."""

    def __call__(self, comando, **kw):
        if os.path.basename(comando[0]) == "suricata-update" and comando[1] in ("add-source", "remove-source"):
            assert kw.get("shell") is False
            self.chiamate.append(comando)
            if comando[1] == "add-source":
                self.accese.append(comando[-2])
            else:
                self.accese.remove(comando[2])
            return subprocess.CompletedProcess(comando, 0, "", "")
        return super().__call__(comando, **kw)


class FonteEsterna(unittest.TestCase):
    """12/12/2026: settima fonte `threatdefence/agentic`, fuori dall'indice di OISF: `enable-source` non la troverebbe."""
    setUp = Applica.setUp
    tearDown = Applica.tearDown
    chiedi = Applica.chiedi
    URL = regole.FONTI_ESTERNE["threatdefence/agentic"]

    def test_ammessa_e_con_indirizzo_fisso(self):
        self.assertIn("threatdefence/agentic", regole.FONTI_AMMESSE)
        self.assertEqual(regole.valida(buono(fonti=["et/open", "threatdefence/agentic"])), [])
        self.assertTrue(self.URL.startswith("https://github.com/ThreatDefence/agentic-attack-detections/releases/"))
        self.assertEqual(regole.comando_fonte("enable-source", "et/open"), [regole.SURICATA_UPDATE, "enable-source", "et/open"])

    def test_si_accende_con_add_source(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "threatdefence/agentic"]))
        fake = FakeEsterne(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed", accese=["et/open"])
        regole.applica(self.p, fake)
        self.assertIn([regole.SURICATA_UPDATE, "add-source", "--no-checksum", "threatdefence/agentic", self.URL], fake.chiamate)
        self.assertNotIn([regole.SURICATA_UPDATE, "enable-source", "threatdefence/agentic"], fake.chiamate)
        self.assertEqual(sorted(fake.accese), ["et/open", "threatdefence/agentic"])

    def test_si_spegne_con_remove_source(self):
        self.chiedi(buono(versione=4, fonti=["et/open"]))
        fake = FakeEsterne(self.p.file_regole, uscita_prova="1 rules successfully loaded, 0 rules failed",
                           accese=["et/open", "threatdefence/agentic"])
        regole.applica(self.p, fake)
        self.assertIn([regole.SURICATA_UPDATE, "remove-source", "threatdefence/agentic"], fake.chiamate)
        self.assertEqual(fake.accese, ["et/open"])

    def test_prova_che_fallisce_la_toglie_di_nuovo(self):
        self.chiedi(buono(versione=4, fonti=["et/open", "threatdefence/agentic"]))
        fake = FakeEsterne(self.p.file_regole, prova_ok=False, uscita_prova="<Error> -- regola rotta", accese=["et/open"])
        regole.applica(self.p, fake)
        self.assertEqual(fake.accese, ["et/open"])
        self.assertIn([regole.SURICATA_UPDATE, "remove-source", "threatdefence/agentic"], fake.chiamate)
        self.assertEqual(fake.riavvii(), [])


if __name__ == "__main__":
    unittest.main()
