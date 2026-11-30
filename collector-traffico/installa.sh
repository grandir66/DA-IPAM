#!/usr/bin/env bash
# Installa il collector di traffico su una Debian 12 pulita.
# Uso (da root):  bash /opt/collector-traffico/installa.sh [--profilo avanzato|leggero] <scheda in mirror> [nome]
#           o:    bash /opt/collector-traffico/installa.sh --solo-flussi [nome]
# --solo-flussi: nessuna scheda in mirror, niente Zeek né ascolto; il collector riceve solo NetFlow/IPFIX/sFlow
# dagli apparati dichiarati in ESPORTATORI (collector.env). Per le sedi dove la copia del traffico non c'è.
# Rilanciarlo aggiorna codice e servizi; gettone, certificato e archivio restano. Rilanciarlo con un altro
# profilo cambia profilo senza toccare l'archivio (il cursore di IPAM non si rompe).
# Profilo di serie: avanzato (Zeek), se la VM ha almeno 2 vCPU e 1900 MB; altrimenti leggero (pmacctd), e lo dice.
set -euo pipefail

ZEEK_VERSIONE=9.0.1-0
ZEEK_REPO=https://download.opensuse.org/repositories/security:/zeek/Debian_12/
PROFILO=avanzato
CHIESTO=""
SOLO_FLUSSI=""
while [ $# -gt 0 ]; do
  case "$1" in
    --profilo) PROFILO="${2:-}"; CHIESTO=1; shift 2 ;;
    --profilo=*) PROFILO="${1#*=}"; CHIESTO=1; shift ;;
    --solo-flussi) SOLO_FLUSSI=1; shift ;;
    *) break ;;
  esac
done
case "$PROFILO" in avanzato|leggero) ;; *) echo "Profilo sconosciuto: $PROFILO (avanzato o leggero)." >&2; exit 1 ;; esac

if [ -n "$SOLO_FLUSSI" ]; then
  SCHEDA=""; NOME="${1:-$(hostname)}"; PROFILO=leggero
else
  SCHEDA="${1:-}"
  NOME="${2:-$(hostname)}"
fi
QUI="$(cd "$(dirname "$0")" && pwd)"
CONF=/etc/collector-traffico
DATI=/var/lib/collector-traffico
APP=/opt/collector-traffico

[ "$(id -u)" = "0" ] || { echo "Va lanciato da root." >&2; exit 1; }
if [ -z "$SOLO_FLUSSI" ]; then
  [ -n "$SCHEDA" ] || { echo "Uso: bash $0 <scheda in mirror> [nome]   oppure   bash $0 --solo-flussi [nome]" >&2; exit 1; }
  [ -d "/sys/class/net/$SCHEDA" ] || { echo "La scheda $SCHEDA non esiste (ip -br link)." >&2; exit 1; }
  if ip -4 -o addr show dev "$SCHEDA" | grep -q inet; then
    echo "La scheda $SCHEDA ha un indirizzo: quella in mirror non deve averne." >&2; exit 1
  fi
fi

CPU=$(nproc)
RAM_MB=$(( $(awk '/^MemTotal:/{print $2}' /proc/meminfo) / 1024 ))
if [ "$PROFILO" = avanzato ] && { [ "$CPU" -lt 2 ] || [ "$RAM_MB" -lt 1900 ]; }; then
  echo "ATTENZIONE: $CPU vCPU e $RAM_MB MB, il profilo avanzato ne vuole 2 e 1900: installo il profilo leggero." >&2
  [ -n "$CHIESTO" ] && echo "(il profilo avanzato era stato chiesto: portare la VM a 2 vCPU e 2 GB e rilanciare)" >&2
  PROFILO=leggero
fi

# Dove si vuole Zeek e basta (Riccardo, 24/11, collector Domarc) il leggero non si installa, né a mano né dal sorvegliante.
if [ -z "$SOLO_FLUSSI" ] && [ "$PROFILO" = leggero ] && grep -qs '^RITORNO_LEGGERO=0' "$CONF/collector.env"; then
  echo "RITORNO_LEGGERO=0 in $CONF/collector.env: resto col profilo avanzato, non tocco niente." >&2; exit 3
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q pmacct tcpdump python3 openssl curl nftables
if [ "$PROFILO" = avanzato ]; then
  # Repository del progetto Zeek. La chiave in .asc: apt la legge senza gpg (che una Debian minima non ha).
  echo "deb $ZEEK_REPO /" > /etc/apt/sources.list.d/zeek.list
  curl -fsSL "${ZEEK_REPO}Release.key" -o /etc/apt/trusted.gpg.d/zeek.asc
  apt-get update -q
  apt-get install -y -q "zeek-lts-core=$ZEEK_VERSIONE"
  apt-mark hold zeek-lts-core >/dev/null
fi
# Il pacchetto accende i suoi servizi generici: qui si usa solo il nostro.
systemctl disable --now pmacctd.service nfacctd.service sfacctd.service uacctd.service 2>/dev/null || true

id collector >/dev/null 2>&1 || useradd --system --home-dir "$DATI" --shell /usr/sbin/nologin collector
install -d -m 750 -o root -g collector "$CONF"
install -d -m 750 -o collector -g collector "$DATI" "$DATI/in" "$DATI/zeek"

if [ "$QUI" != "$APP" ]; then
  install -d "$APP"
  cp -R "$QUI/collector" "$QUI/zeek" "$APP/"
  cp "$QUI"/*.conf "$QUI"/*.service "$QUI"/*.timer "$QUI/installa.sh" "$APP/"
fi
find "$APP" -name __pycache__ -type d -prune -exec rm -rf {} +
install -m 644 "$APP/pmacctd.conf" "$APP/nfacctd.conf" "$APP/sfacctd.conf" "$CONF/"

if [ ! -s "$CONF/gettone" ]; then
  (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$CONF/gettone")
fi
chown collector:collector "$CONF/gettone"; chmod 600 "$CONF/gettone"

if [ ! -s "$CONF/cert.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=$NOME" \
    -keyout "$CONF/chiave.pem" -out "$CONF/cert.pem" 2>/dev/null
fi
chown collector:collector "$CONF/chiave.pem" "$CONF/cert.pem"; chmod 600 "$CONF/chiave.pem"; chmod 644 "$CONF/cert.pem"

if [ ! -f "$CONF/collector.env" ]; then
  cat > "$CONF/collector.env" <<ENV
MIRROR_IF=$SCHEDA
NOME=$NOME
# Reti interne in più oltre a quelle private, separate da virgola (es. 100.64.0.0/10)
RETI_INTERNE=
# 1 se lo switch copia entrata e uscita e ogni pacchetto arriva due volte
MIRROR_DOPPIO=0
# Macchine che scandiscono la rete per mestiere (IPAM, Zabbix), separate da virgola: il loro traffico non si conta
SONDE_NOTE=
# Flussi esportati da router, firewall e switch: no | netflow (UDP 2055: NetFlow v5/v9 e IPFIX) | sflow (UDP 6343) | netflow,sflow
FLUSSI=no
# Gli apparati ammessi a mandare flussi: indirizzi singoli separati da virgola. Vuoto = nessuno, e i ricevitori non partono.
ESPORTATORI=
# avanzato = Zeek; leggero = pmacctd. Si cambia rilanciando installa.sh --profilo
PROFILO=$PROFILO
# 0 = resta sempre su Zeek: installa.sh e il sorvegliante non rimettono il profilo leggero
RITORNO_LEGGERO=1
# ZONA ROSSA: 1 = legge i nomi utente degli accessi (Kerberos, SMB, LDAP). Spento di serie: lo accende Riccardo a mano
ACCESSI=0
ENV
else
  sed -i "s/^MIRROR_IF=.*/MIRROR_IF=$SCHEDA/" "$CONF/collector.env"
  if grep -q '^PROFILO=' "$CONF/collector.env"; then
    sed -i "s/^PROFILO=.*/PROFILO=$PROFILO/" "$CONF/collector.env"
  else
    printf '# avanzato = Zeek; leggero = pmacctd. Si cambia rilanciando installa.sh --profilo\nPROFILO=%s\n' "$PROFILO" >> "$CONF/collector.env"
  fi
  grep -q '^ESPORTATORI=' "$CONF/collector.env" || printf '# Gli apparati ammessi a mandare flussi (indirizzi separati da virgola). Vuoto = nessuno\nESPORTATORI=\n' >> "$CONF/collector.env"
  grep -q '^SONDE_NOTE=' "$CONF/collector.env" || printf '# Macchine che scandiscono la rete per mestiere (IPAM, Zabbix), separate da virgola\nSONDE_NOTE=\n' >> "$CONF/collector.env"
  # un archivio di prima della tappa 7: la riga si aggiunge spenta; un valore già scritto non si tocca mai
  grep -q '^ACCESSI=' "$CONF/collector.env" || printf '# ZONA ROSSA: 1 = legge i nomi utente degli accessi. Spento di serie\nACCESSI=0\n' >> "$CONF/collector.env"
fi
chmod 640 "$CONF/collector.env"; chgrp collector "$CONF/collector.env"

install -m 644 "$APP/collector-traffico.service" "$APP/pmacctd-collector.service" "$APP/collector-ascolto.service" \
  "$APP/nfacctd-collector.service" "$APP/sfacctd-collector.service" "$APP/zeek-collector.service" \
  "$APP/zeek-freno.service" "$APP/zeek-freno.timer" "$APP/collector-flussi-filtro.service" /etc/systemd/system/
systemctl daemon-reload
if [ -n "$SOLO_FLUSSI" ]; then
  systemctl disable -q --now pmacctd-collector.service collector-ascolto.service zeek-collector.service zeek-freno.timer 2>/dev/null || true
  rm -f "$DATI/zeek-freno"
  systemctl enable -q collector-traffico.service
  systemctl restart collector-traffico.service
elif [ "$PROFILO" = avanzato ]; then
  systemctl disable -q --now pmacctd-collector.service 2>/dev/null || true
  systemctl enable -q collector-traffico.service zeek-collector.service collector-ascolto.service zeek-freno.timer
  systemctl restart zeek-collector.service collector-traffico.service collector-ascolto.service zeek-freno.timer
else
  systemctl disable -q --now zeek-collector.service zeek-freno.timer 2>/dev/null || true
  rm -f "$DATI/zeek-freno"
  systemctl enable -q collector-traffico.service pmacctd-collector.service collector-ascolto.service
  systemctl restart pmacctd-collector.service collector-traffico.service collector-ascolto.service
fi

# Flussi dagli apparati: spenti di serie. Si accendono le fonti scritte in FLUSSI, e solo se ESPORTATORI
# dichiara chi può mandare. Il filtro (nftables) e il file degli ammessi di pmacct si riscrivono a ogni giro.
systemctl disable -q --now nfacctd-collector.service sfacctd-collector.service 2>/dev/null || true
ACCESE="$(cd "$APP" && python3 -m collector.apparati "$CONF/collector.env" "$CONF/esportatori.lst" "$CONF/flussi.nft")"
chmod 644 "$CONF/esportatori.lst" "$CONF/flussi.nft"
systemctl enable -q collector-flussi-filtro.service
systemctl restart collector-flussi-filtro.service
for FONTE in $ACCESE; do
  case "$FONTE" in
    netflow) systemctl enable -q --now nfacctd-collector.service ;;
    sflow) systemctl enable -q --now sfacctd-collector.service ;;
  esac
done
CHIESTE="$(sed -n 's/^FLUSSI=//p' "$CONF/collector.env" | tail -1)"
if [ -z "$ACCESE" ] && [ -n "$CHIESTE" ] && [ "$CHIESTE" != no ]; then
  echo "ATTENZIONE: FLUSSI=$CHIESTE ma ESPORTATORI è vuoto: i ricevitori NON sono stati accesi." >&2
  echo "Scrivere in $CONF/collector.env gli indirizzi degli apparati (ESPORTATORI=a,b) e rilanciare." >&2
fi

echo
echo "Collector installato. Nome: $NOME · scheda in mirror: ${SCHEDA:-nessuna (solo flussi)} · porta: 8477 · profilo: $PROFILO · flussi: ${ACCESE:-spenti}"
echo "Impronta SHA-256 del certificato (da dare a IPAM):"
openssl x509 -in "$CONF/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2
echo "Il gettone sta in $CONF/gettone (non viene stampato)."
