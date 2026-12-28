#!/usr/bin/env bash
# Prepara una sonda gia' registrata a ospitare honeypot (28/12/2026). NON si lancia a mano: IPAM lo serve coi dati scritti qui
# sotto, e il comando della pagina «Honeypot distribuiti» e'
#   curl -fsSk --pinnedpubkey 'sha256//…' https://<ipam>/api/traffico/sonde/invito/<codice>/script | bash
# Gira da root SULLA SONDA: la porta alla versione di IPAM, installa il ruolo e dice a IPAM com'e' andata. Archivio, gettoni,
# certificato e honeypot che ci sono gia' restano. Serve una scheda di rete libera (senza indirizzo, diversa da quella in
# copia) attaccata alle reti; TRUNK=<nome> davanti a bash la sceglie senza domanda.
set -Eeuo pipefail
# @DATI_INVITO@

BASE="$IPAM_URL/api/traffico/sonde/invito/$CODICE"
ENV=/etc/collector-traffico/collector.env
APP=/opt/collector-traffico
CONF_ESCHE=/etc/collector-esche.conf
PASSO=2
LAVORO=""

ipam() { curl -fsSk --pinnedpubkey "$IPAM_PIN" --connect-timeout 10 "$@"; }
di() { echo "==> $*"; }
pulito() { printf '%s' "$1" | tr -cd 'A-Za-z0-9 .,:;_/()=+-' | cut -c1-280; }
passo() {
  local corpo="{\"passo\":$1}"
  [ $# -gt 1 ] && corpo="{\"passo\":$1,\"errore\":\"$(pulito "$2")\"}"
  ipam --max-time 20 -o /dev/null -H 'Content-Type: application/json' --data "$corpo" "$BASE/passo" 2>/dev/null || true
}
ferma() { trap - ERR; echo >&2; echo "FERMO: $1" >&2; passo "$PASSO" "$1"; exit 1; }
pulisci() { [ -n "$LAVORO" ] && rm -rf "$LAVORO"; return 0; }
trap pulisci EXIT
trap 'ferma "errore imprevisto alla riga $LINENO dello script"' ERR
valore() { sed -n "s/^$1=//p" "$ENV" | tail -1; }
versione_di() { sed -n 's/^VERSIONE = "\([0-9.]*\)".*/\1/p' "$1" 2>/dev/null || true; }

principale() {
  [ "$(id -u)" = 0 ] || ferma "va lanciato da root"
  [ -f "$ENV" ] && [ -d "$APP/collector" ] || ferma "questa macchina non e' una sonda di traffico: il comando si incolla sulla sonda «$NOME»"
  local ip="${INDIRIZZO%/*}"
  ip -4 -o addr show | grep -q " $ip/" || ferma "questa macchina non ha l'indirizzo $ip: il comando si incolla sulla sonda «$NOME»"

  # La scheda per gli honeypot: quella gia' scritta, o una libera.
  local scheda="${TRUNK:-}" copia s candidate="" quante=0
  copia="$(valore MIRROR_IF)"
  [ -n "$scheda" ] || scheda="$(sed -n 's/^TRUNK=\([A-Za-z0-9._-]*\)$/\1/p' "$CONF_ESCHE" 2>/dev/null | tail -1 || true)"
  if [ -z "$scheda" ]; then
    for s in /sys/class/net/*; do
      s="${s##*/}"
      [ -e "/sys/class/net/$s/device" ] && [ "$s" != "$copia" ] || continue
      if ip -4 -o addr show dev "$s" | grep -q inet; then continue; fi
      candidate="$candidate $s"; quante=$((quante + 1))
    done
    [ "$quante" -gt 0 ] || ferma "manca una scheda di rete libera per gli honeypot. Se la sonda e' una VM di Proxmox, sul nodo: qm set ID --net2 virtio,bridge=BRIDGE (il bridge delle reti, senza tag); poi rilanciare questo comando"
    scheda="${candidate# }"
    if [ "$quante" -gt 1 ]; then
      { exec 3</dev/tty; } 2>/dev/null || ferma "ci sono piu' schede libere ($candidate): rilanciare con TRUNK=<nome> davanti a bash"
      printf 'Scheda attaccata alle reti, per gli honeypot (%s): ' "${candidate# }" >&2
      read -r scheda <&3 || true
      exec 3<&-
    fi
  fi
  [ -n "$scheda" ] && [ -d "/sys/class/net/$scheda" ] || ferma "la scheda ${scheda:-senza nome} non esiste"
  [ "$scheda" != "$copia" ] || ferma "la scheda $scheda e' quella in copia: per gli honeypot ne serve un'altra"

  di "Scarico la sonda da IPAM"
  LAVORO="$(mktemp -d "${TMPDIR:-/var/tmp}/prepara.XXXXXX")"
  ipam --max-time 120 -o "$LAVORO/collector.tar.gz" "$BASE/pacchetto" || ferma "non riesco a scaricare il collector da IPAM"
  tar -xzf "$LAVORO/collector.tar.gz" -C "$LAVORO"
  local qui="$LAVORO/collector-traffico" nuova vecchia
  nuova="$(versione_di "$qui/collector/__init__.py")"; vecchia="$(versione_di "$APP/collector/__init__.py")"
  [ -n "$nuova" ] && [ -f "$qui/esche/installa-esche.sh" ] || ferma "il pacchetto scaricato da IPAM non contiene gli honeypot"
  passo 2; PASSO=3

  if [ "$nuova" != "$vecchia" ]; then
    di "Porto la sonda dalla ${vecchia:-sconosciuta} alla $nuova (qualche minuto)"
    local nome; nome="$(valore NOME)"; nome="${nome:-$NOME}"
    if [ -n "$copia" ]; then
      ESCHE_TRUNK="$scheda" bash "$qui/installa.sh" --profilo "$(valore PROFILO)" "$copia" "$nome" || ferma "l'aggiornamento della sonda non e' riuscito (l'errore e' qui sopra)"
    else
      ESCHE_TRUNK="$scheda" bash "$qui/installa.sh" --solo-flussi "$nome" || ferma "l'aggiornamento della sonda non e' riuscito (l'errore e' qui sopra)"
    fi
  else
    di "Installo il ruolo"
    cp -R "$qui/esche" "$APP/"
    bash "$APP/esche/installa-esche.sh" "$scheda" || ferma "l'installazione degli honeypot non e' riuscita (l'errore e' qui sopra)"
  fi
  passo 3; PASSO=4
  local n=0
  until curl -sk --max-time 3 -o /dev/null https://127.0.0.1:8477/v1/stato 2>/dev/null; do
    n=$((n + 1)); [ "$n" -le 30 ] || ferma "l'API della sonda non risponde (systemctl status collector-traffico)"
    sleep 2
  done
  passo 4
  echo
  di "Fatto. La sonda «$NOME» puo' ospitare honeypot: si mettono dalla pagina «Honeypot distribuiti» di IPAM."
}
principale
