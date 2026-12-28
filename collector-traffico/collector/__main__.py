"""Servizio del collector: prende i file di pmacct, li piega in coppie, li archivia, espone l'API.

Configurazione da variabili d'ambiente (systemd le carica da /etc/collector-traffico/collector.env):
MIRROR_IF, RETI_INTERNE (aggiunte, separate da virgola), MIRROR_DOPPIO=1, NOME, DATI, CONF,
FLUSSI (no | netflow | sflow | netflow,sflow) ed ESPORTATORI (gli apparati ammessi a mandare flussi, separati da virgola),
SONDE_NOTE (indirizzi che scandiscono per mestiere, separati da virgola: il loro traffico non si conta),
ESCHE_ESCLUSI (indirizzi i cui contatti con le esche non si archiviano: IPAM che scandisce, separati da virgola),
SURICATA (1 = avvisi di Suricata da DATI/suricata, solo con PROFILO=avanzato),
PROFILO (avanzato = registri di Zeek in DATI/zeek; leggero = file di pmacct in DATI/in).
"""
from __future__ import annotations

import calendar
import os
import re
import subprocess
import sys
import threading
import time

from . import api, apparati, archivio, esche, eve_adattatore, piega, regole, zeek_adattatore

OGNI_S = 30
# Un file più giovane di così può essere ancora in scrittura da parte di pmacct.
FERMO_DA_S = 5
# 05/12: un file di flussi da 71 MB (picco dei firewall del 04/12 alle 09:02) superava il tetto di memoria del servizio
# (256 MB): il processo moriva a ogni avvio sullo stesso file e per 16 ore non ha elaborato più niente. Un file più
# grande di così si mette da parte in `scartati/`, si conta nello stato e si dice nel log; gli altri vanno avanti.
# 10/12: il tetto di 24 MB scartava tutti i file della sonda che riceve tre apparati (25-42 MB l'uno, 72 su 72 in sei ore).
# Ora il file si legge una riga alla volta: misurato su un file vero da 38 MB, 74 MB di picco invece di 149. A 56 MB
# il picco resta sui 110 MB, dentro il tetto del servizio.
# 10/12, secondo caso: un router di core che manda 180.000 record a finestra fa file da 70 MB. Il tetto si alza per
# quella sonda con FILE_MASSIMO_MB in collector.env, insieme al tetto di memoria del servizio (README, «Flussi»).
def _tetto_mb() -> int:
    try:
        return max(1, int(os.environ.get("FILE_MASSIMO_MB", "56")))
    except ValueError:
        return 56


FILE_MASSIMO_BYTE = _tetto_mb() * 1024 * 1024
_ORA_NEL_NOME = re.compile(r"(\d{8})-(\d{6})")


def inizio_da_nome(nome: str, mtime: float, durata_s: int = archivio.FINESTRA_S) -> str:
    """pmacct mette nel nome l'ora (UTC) in cui chiude la finestra: l'inizio è 300 secondi prima.
    Nome senza ora: si ripiega sull'ora del file."""
    m = _ORA_NEL_NOME.search(nome)
    if m:
        try:
            fine = calendar.timegm(time.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S"))
            return archivio.ora_utc(fine - durata_s)
        except ValueError:
            pass
    return archivio.ora_utc(mtime - durata_s)


def fonte_da_nome(nome: str) -> str:
    """Il prefisso del file dice da dove viene il conteggio: `netflow-…`, `sflow-…`; il resto è mirror."""
    prefisso = nome.split("-", 1)[0]
    return prefisso if prefisso in archivio.FONTI else "mirror"


def contatori_scheda(scheda: str, testo: str) -> tuple[int, int] | None:
    """Da /proc/net/dev: (pacchetti ricevuti, pacchetti scartati in ricezione) della scheda."""
    for linea in testo.splitlines():
        nome, _, resto = linea.partition(":")
        if nome.strip() == scheda:
            campi = resto.split()
            if len(campi) >= 5:
                # ricezione: bytes packets errs drop fifo ...
                return int(campi[1]), int(campi[3]) + int(campi[4])
    return None


def giro(db, cartella_in: str, reti: list[str], doppio: bool, adesso: float | None = None, tetto_esterni: int = 0,
         sonde: frozenset[str] = frozenset(), esportatori: frozenset[str] | None = None,
         solo_fonti: tuple[str, ...] | None = None) -> int:
    """Un giro: ogni file pronto diventa una finestra, poi si cancella. Ritorna le righe scritte.
    `esportatori`: gli apparati ammessi a mandare flussi (None = non si filtra: file senza apparato, prove).
    `solo_fonti`: si prendono solo i file di quelle fonti, gli altri restano dove sono."""
    adesso = time.time() if adesso is None else adesso
    scritte = 0
    for nome in sorted(os.listdir(cartella_in)):
        percorso = os.path.join(cartella_in, nome)
        fonte = fonte_da_nome(nome)
        if solo_fonti is not None and fonte not in solo_fonti:
            continue
        dagli_apparati: list[dict] = []
        try:
            mtime = os.path.getmtime(percorso)
            if not os.path.isfile(percorso) or adesso - mtime < FERMO_DA_S:
                continue
            grandezza = os.path.getsize(percorso)
            if grandezza > FILE_MASSIMO_BYTE:
                scartati = os.path.join(os.path.dirname(os.path.abspath(cartella_in)), "scartati")
                os.makedirs(scartati, exist_ok=True)
                os.replace(percorso, os.path.join(scartati, nome))
                archivio.aggiungi_stato(db, "file_scartati", 1)
                print(f"collector: {nome} messo da parte in scartati/ ({grandezza // 1048576} MB, oltre il tetto)",
                      file=sys.stderr, flush=True)
                continue
            with open(percorso, encoding="utf-8", errors="replace") as f:
                righe = piega.da_pmacct(f)
            if fonte != "mirror" and any("apparato" in r for r in righe):
                if esportatori is not None:
                    righe, rifiutate = apparati.solo_ammessi(righe, esportatori)
                    archivio.aggiungi_stato(db, "flussi_rifiutati", rifiutate)
                dagli_apparati = righe
                # Due apparati sulla stessa strada vedono lo stesso flusso: il massimo, non la somma.
                grezze = apparati.coppie_massimo(righe, reti)
            else:
                grezze = piega.piega(righe, reti)
            coppie = [c for c in grezze if not piega.rumore_di_sonda(c["client"], c["server"], c["proto"], c["porta"], sonde)]
        except OSError:
            continue
        # Il raddoppio è del mirror (entrata e uscita copiate): i flussi esportati dagli apparati non c'entrano.
        if doppio and fonte == "mirror":
            coppie = piega.dimezza(coppie)
        if dagli_apparati:
            archivio.scrivi_apparati(db, inizio_da_nome(nome, mtime), fonte, apparati.porte(dagli_apparati), apparati.visti(dagli_apparati))
            tradotti = apparati.nat(dagli_apparati)
            if tradotti:
                archivio.scrivi_nat(db, inizio_da_nome(nome, mtime), fonte, tradotti)
        scritte += archivio.scrivi_finestra(db, inizio_da_nome(nome, mtime), coppie, fonte=fonte)
        # Le destinazioni esterne da ogni fonte, con la fonte segnata (05/12): IPAM prende il massimo fra le fonti,
        # così la copia e i flussi dello stesso tratto non si sommano; un host visto solo dal firewall ha le sue.
        if tetto_esterni > 0:
            if fonte == "mirror":
                fuori = piega.esterni(righe, reti, tetto_esterni)
                if doppio:
                    fuori = [{**v, "byte": v["byte"] // 2, "pacchetti": (v["pacchetti"] + 1) // 2} for v in fuori]
            elif dagli_apparati:
                fuori = apparati.esterni_massimo(dagli_apparati, reti, tetto_esterni)
            else:
                fuori = piega.esterni(righe, reti, tetto_esterni)
            archivio.scrivi_esterni(db, inizio_da_nome(nome, mtime), fuori, fonte)
        os.unlink(percorso)
    return scritte


def versione_motore(profilo: str) -> tuple[str, str]:
    """(motore, versione) per /v1/stato: chi conta davvero su questa VM."""
    comando = ["/opt/zeek/bin/zeek", "--version"] if profilo == "avanzato" else ["/usr/sbin/pmacctd", "-V"]
    try:
        uscita = subprocess.run(comando, capture_output=True, text=True, timeout=10).stdout + ""
    except (OSError, subprocess.SubprocessError):
        uscita = ""
    m = re.search(r"(\d+\.\d+(?:\.\d+)?)", uscita)
    return ("zeek" if profilo == "avanzato" else "pmacct"), (m.group(1) if m else "")


def versione_suricata() -> str:
    """Da `suricata -V`, letta una volta all'avvio; stringa vuota se il comando non c'è."""
    try:
        uscita = subprocess.run(["/usr/bin/suricata", "-V"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return ""
    m = re.search(r"(\d+\.\d+(?:\.\d+)?)", uscita)
    return m.group(1) if m else ""


def crea_api(dati: str, percorso_db: str, gettone: str, gettone_scrittura: str, avviato: str, *,
             certificato: str | None, chiave: str | None, indirizzo: str, porta: int):
    """Il server dell'API come lo vuole la produzione. La cartella dei valori riservati è `<dati>/riservati`: la stessa
    che crea `installa.sh` e che legge `collector-ascolto`; senza passarla le rotte della chiave rispondono sempre 404
    (la revisione del 09/12: la funzione non si sarebbe potuta accendere)."""
    return api.crea_server(
        percorso_db, gettone, os.environ.get("NOME", os.uname().nodename), avviato,
        indirizzo=indirizzo, porta=porta, certificato=certificato, chiave=chiave,
        gettone_scrittura=gettone_scrittura, cartella_regole=os.path.join(dati, "regole"),
        cartella_stato=os.environ.get("STATO_REGOLE", "/var/lib/collector-regole"),
        cartella_riservati=os.path.join(dati, "riservati"),
    )


def main() -> int:
    dati = os.environ.get("DATI", "/var/lib/collector-traffico")
    conf = os.environ.get("CONF", "/etc/collector-traffico")
    scheda = os.environ.get("MIRROR_IF", "")
    reti = piega.RETI_INTERNE_DI_SERIE + [r for r in os.environ.get("RETI_INTERNE", "").split(",") if r.strip()]
    sonde = piega.sonde_note(os.environ.get("SONDE_NOTE", ""))
    esche_esclusi = piega.sonde_note(os.environ.get("ESCHE_ESCLUSI", ""))
    doppio = os.environ.get("MIRROR_DOPPIO", "0") == "1"
    # Flussi dagli apparati: elenco chiuso. Vuoto = nessuna riga di flussi entra, qualunque cosa arrivi.
    esportatori = apparati.ammessi(os.environ.get("ESPORTATORI", ""))
    flussi = tuple(apparati.fonti_accese(os.environ.get("FLUSSI", "no")))
    # Quanti indirizzi esterni tenere per host e finestra; 0 (o ESTERNI=0) li spegne.
    try:
        tetto_esterni = 0 if os.environ.get("ESTERNI", "1") == "0" else max(0, int(os.environ.get("ESTERNI_PER_HOST", str(piega.ESTERNI_PER_HOST))))
    except ValueError:
        tetto_esterni = piega.ESTERNI_PER_HOST
    try:
        with open(os.path.join(conf, "gettone"), encoding="utf-8") as f:
            gettone = f.read().strip()
    except OSError:
        print("collector: gettone non leggibile, non parto", file=sys.stderr)
        return 1
    if not gettone:
        print("collector: gettone vuoto, non parto", file=sys.stderr)
        return 1

    # Gettone di SCRITTURA (regole di Suricata da IPAM): un file a parte. Manca o è vuoto = nessuna rotta di scrittura (404).
    try:
        with open(os.path.join(conf, "gettone-scrittura"), encoding="utf-8") as f:
            gettone_scrittura = f.read().strip()
    except OSError:
        gettone_scrittura = ""
    cartella_regole = os.path.join(dati, "regole")
    if gettone_scrittura:
        os.makedirs(cartella_regole, exist_ok=True)
        # lo stato sta in una cartella di root (`/var/lib/collector-regole`): l'API lo legge e basta; un `in_applicazione`
        # morto lo corregge l'applicatore al giro dopo, e intanto l'API lo racconta già come «interrotta»

    profilo = os.environ.get("PROFILO", "leggero")
    cartella_zeek = os.path.join(dati, "zeek")
    percorso_db = os.path.join(dati, "collector.db")
    cartella_in = os.path.join(dati, "in")
    os.makedirs(cartella_in, exist_ok=True)
    db = archivio.apri(percorso_db)
    avviato = archivio.ora_utc()
    motore, versione = versione_motore(profilo)
    archivio.metti_stato(db, "profilo", profilo)
    archivio.metti_stato(db, "motore", motore)
    archivio.metti_stato(db, "versione_motore", versione)
    archivio.metti_stato(db, "versione_suricata", versione_suricata())
    cartella_suricata = os.path.join(dati, "suricata")
    srv = crea_api(dati, percorso_db, gettone, gettone_scrittura, avviato, certificato=os.path.join(conf, "cert.pem"),
                   chiave=os.path.join(conf, "chiave.pem"), indirizzo=os.environ.get("ASCOLTA", "0.0.0.0"),
                   porta=int(os.environ.get("PORTA", api.PORTA)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"collector: avviato, scheda in mirror {'presente' if scheda else 'NON configurata'}, "
          f"flussi dagli apparati {'/'.join(flussi) if flussi else 'spenti'} ({len(esportatori)} dichiarati)", flush=True)

    ultimo_sfoltimento = 0.0
    file_regole = os.environ.get("FILE_REGOLE", "/var/lib/suricata/rules/suricata.rules")
    ultima_data_regole = ""
    while True:
        try:
            if profilo == "avanzato":
                scritte = zeek_adattatore.giro_zeek(db, cartella_zeek, reti, tetto_esterni, sonde=sonde) if os.path.isdir(cartella_zeek) else 0
                if flussi:  # con Zeek la copia la conta lui: dalla cartella di pmacct si prendono solo i flussi degli apparati
                    scritte += giro(db, cartella_in, reti, False, tetto_esterni=tetto_esterni, sonde=sonde,
                                    esportatori=esportatori, solo_fonti=flussi)
            else:
                scritte = giro(db, cartella_in, reti, doppio, tetto_esterni=tetto_esterni, sonde=sonde, esportatori=esportatori)
            # Le esche (ruolo «esche», 13/12/2026): giro a sé, un guasto lì non ferma il resto.
            cartella_esche = os.environ.get("CARTELLA_ESCHE", "/var/lib/da-ipam-esche")
            if os.environ.get("ESCHE", "0") == "1" and os.path.isdir(cartella_esche):
                try:
                    esche.gira(db, cartella_esche, esche_esclusi | esche.leggi_esclusi(os.path.join(dati, "esche")))
                except Exception as e:
                    print(f"collector: giro delle esche fallito ({type(e).__name__})", file=sys.stderr, flush=True)
            # Gli avvisi di Suricata hanno il loro giro: un guasto lì non ferma Zeek e le coppie.
            if profilo == "avanzato" and os.environ.get("SURICATA", "0") == "1" and os.path.isdir(cartella_suricata):
                try:
                    eve_adattatore.gira(db, cartella_suricata, os.path.exists(os.path.join(dati, "zeek-freno")))
                except Exception as e:
                    print(f"collector: giro degli avvisi fallito ({type(e).__name__})", file=sys.stderr, flush=True)
            # Le firme: si rilegge suricata.rules solo quando cambia la sua data di modifica.
            if profilo == "avanzato" and os.environ.get("SURICATA", "0") == "1":
                try:
                    data = str(os.stat(file_regole).st_mtime_ns)
                    if data != ultima_data_regole:
                        priorita = regole.priorita_classtype(os.environ.get("CLASSIFICATION", "/etc/suricata/classification.config"))
                        nuove, spente = archivio.aggiorna_firme(db, regole.leggi_firme(file_regole, priorita))
                        ultima_data_regole = data
                        print(f"collector: firme riallineate ({nuove} nuove o cambiate, {spente} sparite)", flush=True)
                except FileNotFoundError:
                    pass  # ancora nessuna scarica di regole
                except Exception as e:
                    print(f"collector: lettura delle firme fallita ({type(e).__name__})", file=sys.stderr, flush=True)
            if scritte:
                print(f"collector: {scritte} coppie archiviate", flush=True)
            if profilo == "avanzato":
                # il freno lo tira zeek-freno.timer (root); qui si dice solo se è tirato
                archivio.metti_stato(db, "freno", 1 if os.path.exists(os.path.join(dati, "zeek-freno")) else 0)
            elif scheda:  # nel profilo avanzato i contatori vengono da stats.log di Zeek (adattatore)
                try:
                    with open("/proc/net/dev", encoding="ascii") as f:
                        c = contatori_scheda(scheda, f.read())
                except OSError:
                    c = None
                if c:
                    archivio.metti_stato(db, "pacchetti_visti", c[0])
                    archivio.metti_stato(db, "pacchetti_persi", c[1])
            if time.time() - ultimo_sfoltimento > 3600:
                archivio.sfoltisci(db, 7)
                esche.sfoltisci(db)
                ultimo_sfoltimento = time.time()
        except Exception as e:  # il giro dopo riprova: il servizio non deve morire per un file storto
            print(f"collector: giro fallito ({type(e).__name__})", file=sys.stderr, flush=True)
        time.sleep(OGNI_S)


if __name__ == "__main__":
    sys.exit(main())
