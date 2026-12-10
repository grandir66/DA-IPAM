#!/usr/bin/env bash
# La sonda si registra da sola in IPAM (10/12/2026). Lo lancia installa.sh --registra a installazione finita.
# Uso:  IPAM_PIN='sha256//…' bash registra-da-ipam.sh <url dell'invito>
# Manda a IPAM l'impronta del certificato e i due gettoni. I gettoni passano da un file (curl --data @file):
# mai in un argomento, mai a schermo, mai in un registro. IPAM richiama la sonda al suo indirizzo prima di salvarla.
set -euo pipefail
BASE="${1:?manca l indirizzo dell invito}"
CONF="${COLLECTOR_CONF:-/etc/collector-traffico}"
PORTA="${COLLECTOR_PORTA:-8477}"
[ -n "${IPAM_PIN:-}" ] || { echo "Manca IPAM_PIN (l'impronta della chiave di IPAM)." >&2; exit 1; }
for f in cert.pem gettone gettone-scrittura; do
  [ -s "$CONF/$f" ] || { echo "Manca $CONF/$f: il collector non e' installato." >&2; exit 1; }
done
ipam() { curl -sSk --pinnedpubkey "$IPAM_PIN" --connect-timeout 10 "$@"; }

# Passo 3 fatto: collector, Zeek e Suricata sono installati.
ipam -f --max-time 20 -o /dev/null -H 'Content-Type: application/json' --data '{"passo":3}' "$BASE/passo" 2>/dev/null || true

# IPAM richiama subito la sonda: si aspetta che l'API risponda (senza gettone da' 401, che qui basta).
n=0
until curl -sk --max-time 3 -o /dev/null "https://127.0.0.1:$PORTA/v1/stato" 2>/dev/null; do
  n=$((n + 1))
  [ "$n" -le 30 ] || { echo "L'API del collector non risponde sulla porta $PORTA (systemctl status collector-traffico)." >&2; exit 1; }
  sleep 2
done

IMPRONTA="$(openssl x509 -in "$CONF/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)"
# L'indirizzo con cui la sonda esce: IPAM lo confronta con quello dell'invito e, se e' un altro, lo dice.
INDIRIZZO="${COLLECTOR_INDIRIZZO:-$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1 || true)}"

T="$(mktemp -d "${TMPDIR:-/tmp}/registra.XXXXXX")"
trap 'rm -rf "$T"' EXIT
umask 077
# Il corpo lo scrive python leggendo i gettoni dai file: i valori non passano da nessun argomento.
python3 - "$CONF/gettone" "$CONF/gettone-scrittura" "$IMPRONTA" "$INDIRIZZO" > "$T/corpo" <<'PY'
import json
import sys

def leggi(percorso):
    with open(percorso, encoding="ascii") as f:
        return f.read().strip()

corpo = {"impronta": sys.argv[3], "gettone": leggi(sys.argv[1]), "gettone_scrittura": leggi(sys.argv[2])}
if sys.argv[4]:
    corpo["indirizzo"] = sys.argv[4]
json.dump(corpo, sys.stdout)
PY

STATO=000
for _ in 1 2 3; do
  STATO="$(ipam --max-time 120 -o "$T/risposta" -w '%{http_code}' -H 'Content-Type: application/json' --data @"$T/corpo" "$BASE/registra" 2>"$T/errore" || true)"
  [ "$STATO" = 201 ] && { echo "Sonda registrata in IPAM."; exit 0; }
  case "$STATO" in 502|000) sleep 10 ;; *) break ;; esac
done
MOTIVO="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("error",""))' "$T/risposta" 2>/dev/null || true)"
case "$STATO" in
  404) MOTIVO="il codice non vale piu' (scaduto, gia' usato o annullato): generarne uno nuovo in IPAM" ;;
  000) MOTIVO="IPAM non risponde o non e' quello atteso ($(tr -d '\n' < "$T/errore" | cut -c1-200))" ;;
esac
echo "Registrazione in IPAM non riuscita (risposta $STATO): ${MOTIVO:-nessun dettaglio}" >&2
echo "Il collector e' installato: si puo' registrare a mano dalla pagina Traffico di IPAM." >&2
exit 1
