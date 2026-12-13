#!/usr/bin/env bash
# Rete delle esche sulla sonda (ruolo «esche», 13/12/2026, piano docs/superpowers/plans/2026-12-13-sonda-esche.md).
# Legge /etc/collector-esche.conf e mette gli indirizzi esca, uno per VLAN, poi la tabella nftables che porta le
# porte vere di ogni indirizzo esca alle porte alte del servizio delle esche.
#
#   TRUNK=ens19                                       scheda in trunk 802.1q (per le righe con vlan=)
#   ESCHE=ssh,smb,rdp,iis,php                         esche accese
#   esca vlan=10 indirizzo=192.0.2.50/24              un indirizzo esca nella VLAN 10
#   esca indirizzo=198.51.100.50/24                   senza vlan=: sulla scheda TRUNK, senza tag
#
# Regole da non rompere:
# - un indirizzo esca non ha gateway né rotte oltre la sua rete: la sonda non diventa un passaggio fra VLAN
#   (ip_forward resta 0, e le schede esca non hanno default route);
# - le porte vere sono portate al servizio delle esche SOLO sugli indirizzi esca: SSH di gestione e API restano
#   sull'indirizzo di gestione;
# - `prova` stampa i comandi senza eseguirli (prova a vuoto e test).
# Uso: esche-rete.sh applica | togli | prova [file]
set -euo pipefail
AZIONE="${1:-prova}"
CONF="${2:-/etc/collector-esche.conf}"

# Porta vera presentata sulla sonda → porta alta del servizio (le stesse di da-ipam-esche.mjs).
porta_vera() { case "$1" in
  ftp) echo "21 20021" ;; telnet) echo "23 20023" ;; ssh) echo "22 22222" ;; smb) echo "445 20445" ;;
  mysql) echo "3306 23306" ;; rdp) echo "3389 23389" ;; web) echo "8081 28081" ;; iis) echo "80 28088" ;;
  php) echo "8888 28888" ;; java) echo "8080 28180" ;; fortimanager) echo "541 20541" ;; *) echo "" ;;
esac; }

[ -r "$CONF" ] || { echo "esche-rete: manca $CONF" >&2; exit 1; }
TRUNK="$(sed -n 's/^TRUNK=\([A-Za-z0-9._-]*\)$/\1/p' "$CONF" | tail -1)"
ESCHE="$(sed -n 's/^ESCHE=\([a-z,]*\)$/\1/p' "$CONF" | tail -1)"
INDIRIZZI=()
# La scheda in trunk si accende prima delle VLAN (13/12/2026, sul DA-COLLECTOR-PX01: «ip link set esca4 up: Network is
# down» con la scheda nuova ancora spenta). Senza indirizzo e senza IPv6: porta solo le VLAN.
COMANDI=()
[ -z "$TRUNK" ] || COMANDI+=("sysctl -qw net.ipv6.conf.$TRUNK.disable_ipv6=1" "ip link set $TRUNK up")
while read -r parola resto; do
  [ "$parola" = "esca" ] || continue
  vlan=""; ind=""
  for c in $resto; do case "$c" in vlan=*) vlan="${c#vlan=}" ;; indirizzo=*) ind="${c#indirizzo=}" ;; esac; done
  case "$vlan" in ""|[0-9]|[0-9][0-9]|[0-9][0-9][0-9]|[0-9][0-9][0-9][0-9]) ;; *) echo "esche-rete: vlan non valida: $vlan" >&2; exit 1 ;; esac
  [[ "$ind" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]] || { echo "esche-rete: indirizzo non valido: $ind" >&2; exit 1; }
  [ -n "$TRUNK" ] || { echo "esche-rete: manca TRUNK=" >&2; exit 1; }
  if [ -n "$vlan" ]; then
    dev="esca${vlan}"
    COMANDI+=("ip link add link $TRUNK name $dev type vlan id $vlan" "ip link set $dev up")
  else
    dev="$TRUNK"
    COMANDI+=("ip link set $dev up")
  fi
  # Rotta della rete locale con metrica alta: se la VLAN esca è anche quella di gestione (visto sul PX01, VLAN 4) la
  # gestione resta su eth0. Nessun gateway, mai.
  COMANDI+=("sysctl -qw net.ipv4.conf.$dev.rp_filter=2" "sysctl -qw net.ipv6.conf.$dev.disable_ipv6=1" "ip addr add $ind dev $dev metric 1000")
  INDIRIZZI+=("${ind%/*}")
done < "$CONF"

nft_testo() {
  echo "table inet collector_esche {"
  echo "  chain prerouting { type nat hook prerouting priority dstnat; policy accept;"
  local n p
  for n in ${ESCHE//,/ }; do
    p="$(porta_vera "$n")"; [ -n "$p" ] || continue
    # dnat verso lo stesso indirizzo, non redirect: il servizio vede quale indirizzo esca è stato toccato (`locale`).
    for i in "${INDIRIZZI[@]}"; do echo "    ip daddr $i tcp dport ${p% *} dnat ip to $i:${p#* }"; done
  done
  echo "  }"
  echo "}"
}

case "$AZIONE" in
  prova)
    printf '%s\n' "${COMANDI[@]}"
    nft_testo ;;
  applica)
    "$0" togli "$CONF" >/dev/null 2>&1 || true
    sysctl -qw net.ipv4.ip_forward=0
    for c in "${COMANDI[@]}"; do
      if ! err="$($c 2>&1)"; then
        case "$err" in *"File exists"*) ;; *) echo "esche-rete: fallito «$c»: $err" >&2; exit 1 ;; esac
      fi
    done
    nft_testo | nft -f - ;;
  togli)
    nft delete table inet collector_esche 2>/dev/null || true
    for d in $(ip -o link show | sed -n 's/^[0-9]*: \(esca[0-9]*\)@.*/\1/p'); do ip link del "$d"; done ;;
  *) echo "Uso: $0 applica|togli|prova [file]" >&2; exit 1 ;;
esac
