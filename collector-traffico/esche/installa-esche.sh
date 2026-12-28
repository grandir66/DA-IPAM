#!/usr/bin/env bash
# Ruolo «esche» della sonda (13/12/2026, piano docs/superpowers/plans/2026-12-13-sonda-esche.md).
# Uso (da root, dopo installa.sh): bash /opt/collector-traffico/esche/installa-esche.sh [scheda in trunk]
# La scheda serve la prima volta; poi si legge da TRUNK= in /etc/collector-esche.conf.
# Rilanciarlo aggiorna servizi e codice; /etc/collector-esche.conf scritto a mano non si tocca.
# Gli eventi li porta in archivio il collector (ESCHE=1 in collector.env) e IPAM li legge con GET /v1/esche.
set -euo pipefail
TRUNK="${1:-}"
APP=/opt/collector-traffico
CONF_ESCHE=/etc/collector-esche.conf
[ -n "$TRUNK" ] || TRUNK="$(sed -n 's/^TRUNK=\([A-Za-z0-9._-]*\)$/\1/p' "$CONF_ESCHE" 2>/dev/null | tail -1 || true)"
ENV=/etc/collector-traffico/collector.env
[ "$(id -u)" = "0" ] || { echo "Va lanciato da root." >&2; exit 1; }
[ -n "$TRUNK" ] && ip link show "$TRUNK" >/dev/null 2>&1 || { echo "Uso: bash $0 <scheda in trunk> (es. ens19)" >&2; exit 1; }
[ -f "$ENV" ] || { echo "Prima installa la sonda: bash $APP/installa.sh …" >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
command -v node >/dev/null 2>&1 && command -v nft >/dev/null 2>&1 && command -v arping >/dev/null 2>&1 || { apt-get update -qq; apt-get install -y -qq nodejs nftables iputils-arping >/dev/null; }
id esche >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin esche
usermod -aG esche collector

if [ ! -f "$CONF_ESCHE" ]; then
  cat > "$CONF_ESCHE" <<CONF
# Honeypot della sonda: li scrive DA-IPAM (Sicurezza › Honeypot distribuiti). Una riga «esca» per indirizzo; vlan= per una VLAN del trunk, senza per la rete senza tag.
# Gli indirizzi esca non hanno gateway: rispondono solo nella loro rete. Dopo una modifica:
#   systemctl restart collector-esche-rete collector-esche
TRUNK=$TRUNK
ESCHE=
# esca vlan=10 indirizzo=192.0.2.50/24 nome=SRV-X servizi=smb,rdp
CONF
  chmod 644 "$CONF_ESCHE"
fi
chmod 755 "$APP/esche/esche-rete.sh"
install -m 644 "$APP/esche/collector-esche.service" "$APP/esche/collector-esche-rete.service" \
  "$APP/esche/collector-esche-applica.service" "$APP/esche/collector-esche-applica.path" /etc/systemd/system/
# La cartella della richiesta: la scrive l'API (utente collector), la legge l'applicatore (root).
install -d -o collector -g collector -m 750 /var/lib/collector-traffico/esche
# La chiave PUBBLICA di IPAM con cui il servizio cifra le password provate: la scrive l'API (collector), la legge il
# servizio delle esche (gruppo esche, setgid). Senza file le password non si conservano.
install -d -o collector -g esche -m 2750 /var/lib/collector-esche-chiave
mkdir -p /etc/systemd/system/collector-traffico.service.d
printf '[Service]\nSupplementaryGroups=esche\nReadWritePaths=/var/lib/collector-esche-chiave\n' > /etc/systemd/system/collector-traffico.service.d/esche.conf
grep -q '^ESCHE=' "$ENV" && sed -i 's/^ESCHE=.*/ESCHE=1/' "$ENV" || echo 'ESCHE=1' >> "$ENV"
grep -q '^ESCHE_ESCLUSI=' "$ENV" || printf '# Indirizzi di IPAM, separati da virgola: le sue scansioni toccano le esche a ogni giro. I loro contatti si contano e basta\nESCHE_ESCLUSI=\n' >> "$ENV"
systemctl daemon-reload
systemctl enable -q collector-esche-rete.service collector-esche.service
systemctl enable -q --now collector-esche-applica.path
systemctl restart collector-esche-rete.service collector-esche.service collector-traffico.service
echo "Esche installate. Indirizzi in $CONF_ESCHE (nessuno ancora se non ne hai scritti); stato:"
systemctl is-active collector-esche-rete.service collector-esche.service collector-traffico.service
