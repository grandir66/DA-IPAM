#!/usr/bin/env bash
# Installa il collector di traffico su una Debian 12 o 13 pulita.
# Uso (da root):  bash /opt/collector-traffico/installa.sh [--profilo avanzato|leggero] <scheda in mirror> [nome]
#           o:    bash /opt/collector-traffico/installa.sh --solo-flussi [nome]
# --solo-flussi: nessuna scheda in mirror, niente Zeek né ascolto; il collector riceve solo NetFlow/IPFIX/sFlow
# dagli apparati dichiarati in ESPORTATORI (collector.env). Per le sedi dove la copia del traffico non c'è.
# --registra <url dell'invito>: a installazione finita la sonda si registra da sola in IPAM (registra-da-ipam.sh);
# lo usa il comando generato dalla pagina «Traffico» di IPAM, con IPAM_PIN (impronta della chiave di IPAM) nell'ambiente.
# Rilanciarlo aggiorna codice e servizi; gettone, certificato e archivio restano. Rilanciarlo con un altro
# profilo cambia profilo senza toccare l'archivio (il cursore di IPAM non si rompe).
# Profilo di serie: avanzato (Zeek), se la VM ha almeno 2 vCPU e 1900 MB; altrimenti leggero (pmacctd), e lo dice.
# Col profilo avanzato, su Debian 13 con almeno 2 vCPU e 3800 MB, si installa anche Suricata 8 (solo ascolto, regole
# aggiornate ogni giorno): SURICATA=1 in collector.env. SURICATA=0 lo spegne e il valore scritto a mano non si tocca.
set -euo pipefail

# Il repository di Zeek tiene solo l'ultima versione: quando esce la prossima, la versione qui sotto sparisce
# e l'installatore si ferma dicendo quale c'e' (09/12/2026: la 9.0.1 non c'era piu' e un'installazione nuova falliva).
ZEEK_VERSIONE=9.0.2-0
SURICATA_VERSIONE='1:8.0.8-1~bpo13+2'
# shellcheck disable=SC1091
DEBIAN_VERSIONE="$(. /etc/os-release && echo "${VERSION_ID:-}")"
case "$DEBIAN_VERSIONE" in
  12) ZEEK_REPO=https://download.opensuse.org/repositories/security:/zeek/Debian_12/ ;;
  13) ZEEK_REPO=https://download.opensuse.org/repositories/security:/zeek/Debian_13/ ;;
  *) echo "Debian ${DEBIAN_VERSIONE:-sconosciuta}: il collector si installa su Debian 12 o 13." >&2; exit 1 ;;
esac
PROFILO=avanzato
CHIESTO=""
SOLO_FLUSSI=""
REGISTRA=""
while [ $# -gt 0 ]; do
  case "$1" in
    --profilo) PROFILO="${2:-}"; CHIESTO=1; shift 2 ;;
    --profilo=*) PROFILO="${1#*=}"; CHIESTO=1; shift ;;
    --solo-flussi) SOLO_FLUSSI=1; shift ;;
    --registra) REGISTRA="${2:-}"; shift 2 ;;
    --registra=*) REGISTRA="${1#*=}"; shift ;;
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
if [ -n "$REGISTRA" ]; then
  case "$REGISTRA" in https://*/api/traffico/sonde/invito/*) ;; *) echo "--registra vuole l'indirizzo dell'invito dato da IPAM." >&2; exit 1 ;; esac
  [ -n "${IPAM_PIN:-}" ] || { echo "--registra vuole IPAM_PIN (l'impronta della chiave di IPAM) nell'ambiente." >&2; exit 1; }
fi
# Gli apparati che mandano flussi, dati da IPAM alla prima installazione: solo indirizzi e virgole.
ESPORTATORI_INIZIALI="${ESPORTATORI_INIZIALI:-}"
case "$ESPORTATORI_INIZIALI" in *[!0-9.,]*) echo "ESPORTATORI_INIZIALI: solo indirizzi IPv4 separati da virgola." >&2; exit 1 ;; esac
FLUSSI_INIZIALI=no
[ -z "$ESPORTATORI_INIZIALI" ] || FLUSSI_INIZIALI=netflow,sflow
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

# Suricata: solo profilo avanzato, Debian 13, 2 vCPU e 3800 MB. Un SURICATA=0 gia' scritto in collector.env
# (spento a mano) vince su tutto; SURICATA_OK resta vuoto fuori dal profilo avanzato (la riga non si scrive).
SURICATA_OK=""
SURICATA_MOTIVO=""
if [ "$PROFILO" = avanzato ]; then
  if grep -qs '^SURICATA=0' "$CONF/collector.env"; then
    SURICATA_OK=0; SURICATA_MOTIVO="SURICATA=0 in $CONF/collector.env: spento a mano, non lo tocco (per accenderlo: SURICATA=1 e rilanciare)"
  elif [ "$DEBIAN_VERSIONE" != 13 ]; then
    SURICATA_OK=0; SURICATA_MOTIVO="Suricata vuole Debian 13 (questa e' la $DEBIAN_VERSIONE): resta solo Zeek"
  elif [ "$CPU" -lt 2 ] || [ "$RAM_MB" -lt 3800 ]; then
    SURICATA_OK=0; SURICATA_MOTIVO="Suricata vuole 2 vCPU e 4 GB (qui $CPU vCPU e $RAM_MB MB): resta solo Zeek"
  elif ! grep -qw sse4_2 /proc/cpuinfo; then
    # Prova del 09/12: col tipo di CPU di serie di Proxmox (kvm64) il pacchetto sse4.2-support non si installa e apt esce con errore.
    SURICATA_OK=0; SURICATA_MOTIVO="Suricata vuole una CPU con SSE4.2 (su Proxmox: tipo di CPU x86-64-v2-AES o host, non kvm64): resta solo Zeek"
  else
    SURICATA_OK=1
  fi
  [ "$SURICATA_OK" = 1 ] || echo "Suricata non installato: $SURICATA_MOTIVO." >&2
fi

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
apt-get update -q
apt-get install -y -q pmacct tcpdump python3 openssl curl nftables
if [ "$PROFILO" = avanzato ]; then
  # Repository del progetto Zeek. La chiave in .asc: apt la legge senza gpg (che una Debian minima non ha).
  # Zeek gia' installato (anche in un'altra versione, in hold): non si tocca.
  # «Installato» vuol dire installato davvero: dopo una rimozione dpkg -s riesce ancora (stato «config-files») e Zeek
  # non veniva rimesso (visto il 10/12 aggiornando una sonda da Debian 12 a 13).
  if [ "$(dpkg-query -W -f='${db:Status-Status}' zeek-lts-core 2>/dev/null)" = installed ] && [ -x /opt/zeek/bin/zeek ]; then
    echo "Zeek gia' installato ($(dpkg-query -W -f='${Version}' zeek-lts-core)): non lo tocco."
  else
    echo "deb $ZEEK_REPO /" > /etc/apt/sources.list.d/zeek.list
    curl -fsSL "${ZEEK_REPO}Release.key" -o /etc/apt/trusted.gpg.d/zeek.asc
    apt-get update -q
    if ! apt-cache madison zeek-lts-core | awk '{print $3}' | grep -qxF "$ZEEK_VERSIONE"; then
      echo "Zeek $ZEEK_VERSIONE non c'e' nel repository $ZEEK_REPO" >&2
      echo "Versioni offerte: $(apt-cache madison zeek-lts-core | awk '{print $3}' | tr '\n' ' ')" >&2
      echo "Aggiornare ZEEK_VERSIONE in installa.sh (il repository tiene solo l'ultima) e rilanciare." >&2
      exit 1
    fi
    apt-get install -y -q "zeek-lts-core=$ZEEK_VERSIONE"
    apt-mark hold zeek-lts-core >/dev/null
  fi
  if [ "$SURICATA_OK" = 1 ]; then
    if dpkg -s suricata >/dev/null 2>&1; then
      echo "Suricata gia' installato ($(dpkg-query -W -f='${Version}' suricata)): non lo tocco."
      apt-get install -y -q suricata-update
    else
      if ! grep -rqsE '^[^#]*trixie-backports|^Suites:.*trixie-backports' /etc/apt/sources.list /etc/apt/sources.list.d/; then
        echo "deb http://deb.debian.org/debian trixie-backports main" > /etc/apt/sources.list.d/trixie-backports.list
        apt-get update -q
      fi
      if ! apt-cache madison suricata | awk '{print $3}' | grep -qxF "$SURICATA_VERSIONE"; then
        echo "Suricata $SURICATA_VERSIONE non c'e' in trixie-backports." >&2
        echo "Versioni offerte: $(apt-cache madison suricata | awk '{print $3}' | tr '\n' ' ')" >&2
        echo "Aggiornare SURICATA_VERSIONE in installa.sh e rilanciare (o SURICATA=0 in collector.env)." >&2
        exit 1
      fi
      apt-get install -y -q -t trixie-backports "suricata=$SURICATA_VERSIONE" suricata-update
    fi
    apt-mark hold suricata >/dev/null
    # Il servizio del pacchetto non serve: si usa suricata-collector.service
    systemctl disable --now suricata.service 2>/dev/null || true
  fi
fi
# Il pacchetto accende i suoi servizi generici: qui si usa solo il nostro.
systemctl disable --now pmacctd.service nfacctd.service sfacctd.service uacctd.service 2>/dev/null || true

id collector >/dev/null 2>&1 || useradd --system --home-dir "$DATI" --shell /usr/sbin/nologin collector
install -d -m 750 -o root -g collector "$CONF"
install -d -m 750 -o collector -g collector "$DATI" "$DATI/in" "$DATI/zeek"
# Richiesta delle regole di Suricata: l'API (collector) scrive richiesta.json, e basta. Root NON scrive qui dentro (un
# collegamento messo da collector farebbe cambiare i permessi di un file di sistema): lo stato sta in una cartella di root.
install -d -m 770 -o collector -g collector "$DATI/regole"
install -d -m 755 -o root -g root /var/lib/collector-regole
# Valori riservati (S7): chiave PUBBLICA e sale del cliente, scritti dall'API (collector) con PUT /v1/riservati/chiave e letti da
# collector-ascolto (stesso utente). Solo `collector` ci entra (700). Rilanciare l'installatore NON tocca i file che ci sono.
install -d -m 700 -o collector -g collector "$DATI/riservati"
# Lo stato di prima stava in regole/stato.json: ora e' ignorato (si toglie; un'applicazione nuova lo riscrive nel posto giusto).
rm -f "$DATI/regole/stato.json"

if [ "$QUI" != "$APP" ]; then
  install -d "$APP"
  cp -R "$QUI/collector" "$QUI/zeek" "$QUI/suricata" "$QUI/esche" "$APP/"
  cp "$QUI"/*.conf "$QUI"/*.service "$QUI"/*.timer "$QUI"/*.path "$QUI/installa.sh" "$QUI/registra-da-ipam.sh" "$APP/"
fi
find "$APP" -name __pycache__ -type d -prune -exec rm -rf {} +
install -m 644 "$APP/pmacctd.conf" "$APP/nfacctd.conf" "$APP/sfacctd.conf" "$CONF/"

if [ ! -s "$CONF/gettone" ]; then
  (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$CONF/gettone")
fi
chown collector:collector "$CONF/gettone"; chmod 600 "$CONF/gettone"
# Secondo gettone, di SCRITTURA: l'unico che vale per PUT /v1/regole/scelte (e non vale per le letture). Mai stampato.
if [ ! -s "$CONF/gettone-scrittura" ]; then
  (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(32))' > "$CONF/gettone-scrittura")
fi
chown collector:collector "$CONF/gettone-scrittura"; chmod 600 "$CONF/gettone-scrittura"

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
# Reti dei server (es. 192.168.10.0/24), separate da virgola: i controlli sui server degli script Zeek agentic. Vuoto = spenti
SERVER_NETS=
# Flussi esportati da router, firewall e switch: no | netflow (UDP 2055: NetFlow v5/v9 e IPFIX) | sflow (UDP 6343) | netflow,sflow
FLUSSI=$FLUSSI_INIZIALI
# Gli apparati ammessi a mandare flussi: indirizzi singoli separati da virgola. Vuoto = nessuno, e i ricevitori non partono.
ESPORTATORI=$ESPORTATORI_INIZIALI
# avanzato = Zeek; leggero = pmacctd. Si cambia rilanciando installa.sh --profilo
PROFILO=$PROFILO
# 0 = resta sempre su Zeek: installa.sh e il sorvegliante non rimettono il profilo leggero
RITORNO_LEGGERO=1
# ZONA ROSSA: 1 = legge i nomi utente degli accessi (Kerberos, SMB, LDAP). Spento di serie: lo accende Riccardo a mano
ACCESSI=0
ENV
  if [ -n "$SURICATA_OK" ]; then
    printf '# 1 = Suricata 8 (solo profilo avanzato, Debian 13). 0 lo spegne e installa.sh non lo riaccende\nSURICATA=%s\n' "$SURICATA_OK" >> "$CONF/collector.env"
  fi
else
  sed -i "s/^MIRROR_IF=.*/MIRROR_IF=$SCHEDA/" "$CONF/collector.env"
  if grep -q '^PROFILO=' "$CONF/collector.env"; then
    sed -i "s/^PROFILO=.*/PROFILO=$PROFILO/" "$CONF/collector.env"
  else
    printf '# avanzato = Zeek; leggero = pmacctd. Si cambia rilanciando installa.sh --profilo\nPROFILO=%s\n' "$PROFILO" >> "$CONF/collector.env"
  fi
  grep -q '^ESPORTATORI=' "$CONF/collector.env" || printf '# Gli apparati ammessi a mandare flussi (indirizzi separati da virgola). Vuoto = nessuno\nESPORTATORI=\n' >> "$CONF/collector.env"
  grep -q '^SONDE_NOTE=' "$CONF/collector.env" || printf '# Macchine che scandiscono la rete per mestiere (IPAM, Zabbix), separate da virgola\nSONDE_NOTE=\n' >> "$CONF/collector.env"
  grep -q '^SERVER_NETS=' "$CONF/collector.env" || printf '# Reti dei server (es. 192.168.10.0/24), separate da virgola: i controlli sui server degli script Zeek agentic. Vuoto = spenti\nSERVER_NETS=\n' >> "$CONF/collector.env"
  # un archivio di prima della tappa 7: la riga si aggiunge spenta; un valore già scritto non si tocca mai
  grep -q '^ACCESSI=' "$CONF/collector.env" || printf '# ZONA ROSSA: 1 = legge i nomi utente degli accessi. Spento di serie\nACCESSI=0\n' >> "$CONF/collector.env"
  # SURICATA: la riga si aggiunge col valore calcolato; un valore gia' scritto non si tocca (tranne un 1 che qui non regge)
  if [ -n "$SURICATA_OK" ]; then
    if ! grep -q '^SURICATA=' "$CONF/collector.env"; then
      printf '# 1 = Suricata 8 (solo profilo avanzato, Debian 13). 0 lo spegne e installa.sh non lo riaccende\nSURICATA=%s\n' "$SURICATA_OK" >> "$CONF/collector.env"
    elif [ "$SURICATA_OK" = 0 ] && grep -q '^SURICATA=1' "$CONF/collector.env"; then
      # un 1 scritto prima, ma la macchina non regge (o non e' Debian 13): si porta a 0, detto sopra col motivo
      sed -i 's/^SURICATA=1/SURICATA=0/' "$CONF/collector.env"
    fi
  fi
fi
chmod 640 "$CONF/collector.env"; chgrp collector "$CONF/collector.env"

install -m 644 "$APP/collector-traffico.service" "$APP/pmacctd-collector.service" "$APP/collector-ascolto.service" \
  "$APP/nfacctd-collector.service" "$APP/sfacctd-collector.service" "$APP/zeek-collector.service" \
  "$APP/zeek-freno.service" "$APP/zeek-freno.timer" "$APP/collector-flussi-filtro.service" \
  "$APP/suricata-collector.service" "$APP/suricata-regole.service" "$APP/suricata-regole.timer" \
  "$APP/suricata-regole-applica.service" "$APP/suricata-regole-applica.path" /etc/systemd/system/
systemctl daemon-reload
if [ -n "$SOLO_FLUSSI" ]; then
  systemctl disable -q --now pmacctd-collector.service collector-ascolto.service zeek-collector.service zeek-freno.timer \
    suricata-collector.service suricata-regole.timer suricata-regole-applica.path 2>/dev/null || true
  rm -f "$DATI/zeek-freno"
  systemctl enable -q collector-traffico.service
  systemctl restart collector-traffico.service
elif [ "$PROFILO" = avanzato ]; then
  systemctl disable -q --now pmacctd-collector.service 2>/dev/null || true
  systemctl enable -q collector-traffico.service zeek-collector.service collector-ascolto.service zeek-freno.timer
  systemctl restart zeek-collector.service collector-traffico.service collector-ascolto.service zeek-freno.timer
  if [ "$SURICATA_OK" = 1 ]; then
    # Configurazione di serie (si riscrive a ogni giro) e cartella dei registri: eve.json lo scrive suricata, lo legge collector.
    install -d -m 755 "$CONF/suricata"
    install -m 644 "$APP/suricata/sonda.yaml" "$APP/suricata/disable.conf" "$APP/suricata/modify.conf" "$CONF/suricata/"
    # Il pacchetto Debian non crea l'utente (di suo Suricata gira da root): lo creiamo noi, sonda.yaml lo usa in run-as.
    id suricata >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin suricata
    # 2770: il collector (gruppo) cancella gli eve-*.json che Suricata ha ruotato da solo (niente segnali fra utenti)
    install -d -m 2770 -o suricata -g collector "$DATI/suricata"
    systemctl enable -q suricata-collector.service suricata-regole.timer
    systemctl restart suricata-regole.timer
    # Le regole scelte da IPAM: l'applicatore (root) parte quando l'API scrive richiesta.json.
    systemctl enable -q --now suricata-regole-applica.path
    # Prima scarica delle regole: senza rete l'installazione NON fallisce, ci riprova il timer (Suricata parte allora).
    if suricata-update update-sources \
        && suricata-update enable-source et/open \
        && suricata-update enable-source sslbl/ssl-fp-blacklist \
        && suricata-update enable-source sslbl/ja3-fingerprints \
        && "$APP/suricata/aggiorna-regole.sh"; then
      echo "Suricata: regole scaricate, servizio riavviato."
    else
      echo "ATTENZIONE: prima scarica delle regole di Suricata non riuscita (l'errore e' qui sopra). Il servizio parte quando riesce:" >&2
      echo "ci riprova suricata-regole.timer, o a mano: systemctl start suricata-regole.service" >&2
      systemctl stop suricata-collector.service 2>/dev/null || true
    fi
  else
    systemctl disable -q --now suricata-collector.service suricata-regole.timer suricata-regole-applica.path 2>/dev/null || true
  fi
else
  systemctl disable -q --now zeek-collector.service zeek-freno.timer suricata-collector.service suricata-regole.timer suricata-regole-applica.path 2>/dev/null || true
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
echo "Collector installato. Nome: $NOME · scheda in mirror: ${SCHEDA:-nessuna (solo flussi)} · porta: 8477 · profilo: $PROFILO · suricata: ${SURICATA_OK:-no} · flussi: ${ACCESE:-spenti}"
echo "Impronta SHA-256 del certificato (da dare a IPAM):"
openssl x509 -in "$CONF/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2
echo "Il gettone sta in $CONF/gettone (non viene stampato)."
echo "Il gettone di scrittura (regole di Suricata da IPAM) sta in $CONF/gettone-scrittura (non viene stampato)."

# Ruolo «honeypot» (28/12/2026): chiesto da IPAM (ESCHE_TRUNK = scheda sulle reti), o gia' presente: allora si aggiorna col resto.
if [ -n "${ESCHE_TRUNK:-}" ] || [ -f /etc/collector-esche.conf ]; then
  echo
  bash "$APP/esche/installa-esche.sh" "${ESCHE_TRUNK:-}"
fi

# Dal comando generato da IPAM: la sonda si registra da sola (impronta e gettoni vanno a IPAM, mai a schermo).
if [ -n "$REGISTRA" ]; then
  echo
  IPAM_PIN="$IPAM_PIN" bash "$APP/registra-da-ipam.sh" "$REGISTRA"
fi
