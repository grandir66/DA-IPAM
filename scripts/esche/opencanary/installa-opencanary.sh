#!/bin/bash
# DA-IPAM — installa OpenCanary per le esche (Riccardo, 08/12/2026). Un venv suo, versione fissata (con Scapy, che serve all'esca SNMP), niente servizio:
# l'unità la mette `da-ipam-accessi.sh esche` quando dalla pagina si sceglie il motore OpenCanary.
# Uso (root): installa-opencanary.sh [cartella]   predefinita /opt/opencanary
set -u
VERSIONE="0.9.10"
DIR="${1:-/opt/opencanary}"
errore() { echo "installa-opencanary: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || errore "vuole root"
case "$DIR" in /*) ;; *) errore "la cartella va data per intero" ;; esac
case "$DIR" in *[!A-Za-z0-9_./-]*) errore "cartella non adatta: $DIR" ;; esac
command -v python3 >/dev/null 2>&1 || errore "python3 non c'è"
if ! python3 -c 'import venv, ensurepip' 2>/dev/null; then
  command -v apt-get >/dev/null 2>&1 || errore "manca il modulo venv di python3"
  NEEDRESTART_MODE=l DEBIAN_FRONTEND=noninteractive apt-get install -y -q python3-venv >/dev/null || errore "python3-venv non installato"
fi
[ -x "$DIR/bin/python" ] || python3 -m venv "$DIR" || errore "venv non creato in $DIR"
"$DIR/bin/pip" install -q --disable-pip-version-check "opencanary==$VERSIONE" "scapy==2.6.1" || errore "pip non ha installato opencanary $VERSIONE"
[ -x "$DIR/bin/twistd" ] && [ -f "$DIR/bin/opencanary.tac" ] || errore "installazione incompleta: manca twistd o opencanary.tac"
echo "installa-opencanary: OpenCanary $VERSIONE in $DIR"
