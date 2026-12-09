#!/usr/bin/env bash
# Aggiorna le regole di Suricata e lo RIAVVIA se la configurazione passa la prova (suricata -T).
# Da root, lanciato da suricata-regole.service. Si riavvia, non si ricarica a caldo: il 09/12/2026 dopo
# `reload-rules` le anomalie di flusso sono salite di cento volte.
# Se la prova fallisce rimette il file di regole di prima e esce con errore (Suricata resta com'era).
set -euo pipefail

CONF=/etc/collector-traffico/suricata
REGOLE=/var/lib/suricata/rules/suricata.rules
COPIA=""
trap '[ -n "$COPIA" ] && rm -f "$COPIA"' EXIT

if [ -s "$REGOLE" ]; then
  COPIA="$(mktemp "${TMPDIR:-/tmp}/suricata-rules.XXXXXX")"
  cp -p "$REGOLE" "$COPIA"
fi

suricata-update --no-reload --disable-conf "$CONF/disable.conf" --modify-conf "$CONF/modify.conf"

ESITO="$(suricata -T -c /etc/suricata/suricata.yaml --include "$CONF/sonda.yaml" 2>&1)" || {
  echo "suricata -T non passa con le regole nuove: rimetto quelle di prima. Errore:" >&2
  # L'errore vero si stampa (09/12: nascosto, sembrava un guasto di rete ed era un permesso).
  printf '%s\n' "$ESITO" | grep -E '^(E|Error)|Error:' | tail -5 >&2
  if [ -n "$COPIA" ]; then
    cp -p "$COPIA" "$REGOLE"
  else
    rm -f "$REGOLE"
  fi
  exit 1
}

# Solo ora si riavvia. Se il freno sul disco e' tirato o SURICATA=0, l'ExecCondition dell'unita' lo lascia spento.
systemctl restart suricata-collector.service
echo "regole aggiornate, Suricata riavviato."
