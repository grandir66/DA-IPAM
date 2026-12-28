#!/usr/bin/env bash
# Rete delle esche sulla sonda (ruolo «esche», 13/12/2026, piano docs/superpowers/plans/2026-12-13-sonda-esche.md).
# Legge /etc/collector-esche.conf e mette gli indirizzi esca, uno per VLAN, poi la tabella nftables che porta le
# porte vere di ogni indirizzo esca alle porte alte del servizio delle esche.
#
#   TRUNK=ens19                                       scheda in trunk 802.1q (per le righe con vlan=)
#   ESCHE=ssh,smb,rdp,iis,php                         esche accese
#   esca vlan=10 indirizzo=192.0.2.50/24              un indirizzo esca nella VLAN 10
#   esca vlan=10 indirizzo=… nome=SRV-X servizi=smb,rdp   un honeypot coi suoi finti servizi (28/12/2026); senza
#                                                     servizi= presenta tutti quelli di ESCHE=
#   esca indirizzo=198.51.100.50/24                   senza vlan=: sulla scheda TRUNK, senza tag
#
# Regole da non rompere:
# - un indirizzo esca non ha gateway né rotte oltre la sua rete: la sonda non diventa un passaggio fra VLAN
#   (ip_forward resta 0, e le schede esca non hanno default route);
# - le porte vere sono portate al servizio delle esche SOLO sugli indirizzi esca: SSH di gestione e API restano
#   sull'indirizzo di gestione;
# - su un indirizzo esca entra SOLO ciò che è stato portato a un finto servizio, più il ping: senza il filtro un honeypot
#   che non presenta SSH lasciava vedere l'SSH vero della sonda (28/12/2026, DA-COLLECTOR-PX01). Il filtro guarda
#   l'indirizzo e non la scheda: se la VLAN esca è anche quella di gestione, la gestione può arrivare da tutte e due;
# - il filtro si carica prima di accendere gli indirizzi e si toglie per ultimo: mai un momento scoperto;
# - un indirizzo già usato da un'altra macchina NON si prende (arping -D): si salta, si scrive in $CONFLITTI, e
#   l'applicatore (`collector.esche applica`) torna alla configurazione di prima dicendo quale;
# - `prova` stampa i comandi senza eseguirli (prova a vuoto e test).
# Uso: esche-rete.sh applica | togli | prova [file]
set -euo pipefail
AZIONE="${1:-prova}"
CONF="${2:-/etc/collector-esche.conf}"
CONFLITTI="${CONFLITTI:-/run/collector-esche-conflitti}"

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
SERVIZI=()
# La scheda in trunk si accende prima delle VLAN (13/12/2026, sul DA-COLLECTOR-PX01: «ip link set esca4 up: Network is
# down» con la scheda nuova ancora spenta). Senza indirizzo e senza IPv6: porta solo le VLAN.
COMANDI=()
[ -z "$TRUNK" ] || COMANDI+=("sysctl -qw net.ipv6.conf.$TRUNK.disable_ipv6=1" "ip link set $TRUNK up")
while read -r parola resto; do
  [ "$parola" = "esca" ] || continue
  vlan=""; ind=""; servizi="$ESCHE"
  for c in $resto; do case "$c" in vlan=*) vlan="${c#vlan=}" ;; indirizzo=*) ind="${c#indirizzo=}" ;; servizi=*) servizi="${c#servizi=}" ;; esac; done
  case "$vlan" in ""|[0-9]|[0-9][0-9]|[0-9][0-9][0-9]|[0-9][0-9][0-9][0-9]) ;; *) echo "esche-rete: vlan non valida: $vlan" >&2; exit 1 ;; esac
  [[ "$ind" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]] || { echo "esche-rete: indirizzo non valido: $ind" >&2; exit 1; }
  case "$servizi" in *[!a-z,]*) echo "esche-rete: servizi non validi: $servizi" >&2; exit 1 ;; esac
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
  # arp_ignore=1: la scheda esca risponde solo per i suoi indirizzi, non per quello di gestione della sonda.
  COMANDI+=("sysctl -qw net.ipv4.conf.$dev.arp_ignore=1" "sysctl -qw net.ipv4.conf.$dev.rp_filter=2" "sysctl -qw net.ipv6.conf.$dev.disable_ipv6=1" "ip addr add $ind dev $dev metric 1000")
  INDIRIZZI+=("${ind%/*}")
  SERVIZI+=("$servizi")
done < "$CONF"

nft_testo() {
  echo "table inet collector_esche {"
  echo "  chain prerouting { type nat hook prerouting priority dstnat; policy accept;"
  local n p k i
  for k in "${!INDIRIZZI[@]}"; do
    i="${INDIRIZZI[$k]}"
    for n in ${SERVIZI[$k]//,/ }; do
      p="$(porta_vera "$n")"; [ -n "$p" ] || continue
      # dnat verso lo stesso indirizzo, non redirect: il servizio vede quale indirizzo esca è stato toccato (`locale`).
      echo "    ip daddr $i tcp dport ${p% *} dnat ip to $i:${p#* }"
    done
  done
  echo "  }"
  echo "  chain ingresso { type filter hook input priority filter; policy accept;"
  for i in ${INDIRIZZI[@]+"${INDIRIZZI[@]}"}; do
    echo "    ip daddr $i ct status dnat accept"
    echo "    ip daddr $i icmp type echo-request accept"
    echo "    ip daddr $i drop"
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
    : > "$CONFLITTI"
    nft_testo | nft -f -
    for c in "${COMANDI[@]}"; do
      case "$c" in "ip addr add "*)
        read -r _ _ _ ind _ dev _ <<< "$c"
        # Uscita 1 = qualcuno ha risposto: l'indirizzo è suo. Senza arping non si controlla (sonda preparata prima del 28/12).
        if command -v arping >/dev/null 2>&1; then
          esito=0; arping -D -q -c 2 -w 2 -I "$dev" "${ind%/*}" >/dev/null 2>&1 || esito=$?
          if [ "$esito" = 1 ]; then echo "${ind%/*}" >> "$CONFLITTI"; echo "esche-rete: ${ind%/*} è già usato da un'altra macchina, lo salto" >&2; continue; fi
        fi ;;
      esac
      if ! err="$($c 2>&1)"; then
        case "$err" in *"File exists"*) ;; *) echo "esche-rete: fallito «$c»: $err" >&2; exit 1 ;; esac
      fi
    done ;;
  togli)
    for d in $(ip -o link show | sed -n 's/^[0-9]*: \(esca[0-9]*\)@.*/\1/p'); do ip link del "$d"; done
    # Gli indirizzi esca senza VLAN stanno sulla scheda in trunk: si riconoscono dalla metrica messa qui sopra.
    if [ -n "$TRUNK" ]; then
      for a in $(ip -o -4 addr show dev "$TRUNK" 2>/dev/null | awk '/ metric 1000 /{print $4}'); do ip addr del "$a" dev "$TRUNK" || true; done
    fi
    nft delete table inet collector_esche 2>/dev/null || true ;;
  *) echo "Uso: $0 applica|togli|prova [file]" >&2; exit 1 ;;
esac
