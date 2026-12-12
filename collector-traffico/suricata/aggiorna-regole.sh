#!/usr/bin/env bash
# Aggiorna le regole di Suricata e lo RIAVVIA se la configurazione passa la prova (suricata -T).
# Da root, lanciato da suricata-regole.service. Si riavvia, non si ricarica a caldo: il 09/12/2026 dopo
# `reload-rules` le anomalie di flusso sono salite di cento volte.
# Se la prova fallisce rimette il file di regole di prima e esce con errore (Suricata resta com'era).
# Le scelte di IPAM (cartella viva `scelte/`, scritta dall'applicatore dopo `suricata -T`) si usano se ci sono; i file di
# serie disable.conf e modify.conf restano SEMPRE applicati (la riga drop/reject -> alert non si scavalca), le scelte si
# sommano. suricata-update prende un solo file per tipo: si uniscono in una cartella di lavoro.
# Un'applicazione alla volta: stesso flock dell'applicatore (collector.regole).
# Le fonti fuori dall'indice di OISF (threatdefence/agentic) le aggiunge e le toglie collector.regole (add-source /
# remove-source): una volta aggiunte, suricata-update qui sotto le scarica come le altre.
set -euo pipefail

CONF=/etc/collector-traffico/suricata
SCELTE="$CONF/scelte"
REGOLE=/var/lib/suricata/rules/suricata.rules
COPIA=""
LAVORO=""
trap '[ -n "$COPIA" ] && rm -f "$COPIA"; [ -n "$LAVORO" ] && rm -rf "$LAVORO"; true' EXIT

exec 9>/run/collector-regole.lock
flock 9
# Fra le due rinomine dell'applicatore la macchina puo' essere ripartita: si rimette l'ultima cartella provata.
if [ ! -d "$SCELTE" ] && [ -d "$SCELTE.prec" ]; then mv "$SCELTE.prec" "$SCELTE"; fi
LAVORO="$(mktemp -d "$CONF/aggiorna.XXXXXX")"
{ cat "$CONF/disable.conf"; echo; [ -f "$SCELTE/disable.conf" ] && cat "$SCELTE/disable.conf"; true; } > "$LAVORO/disable.conf"
{ cat "$CONF/modify.conf"; echo; [ -f "$SCELTE/modify.conf" ] && cat "$SCELTE/modify.conf"; true; } > "$LAVORO/modify.conf"
ARGOMENTI=(--no-reload --disable-conf "$LAVORO/disable.conf" --modify-conf "$LAVORO/modify.conf")
PROVA=(--include "$CONF/sonda.yaml")
[ -s "$SCELTE/enable.conf" ] && ARGOMENTI+=(--enable-conf "$SCELTE/enable.conf")
[ -s "$SCELTE/nostre.rules" ] && ARGOMENTI+=(--local "$SCELTE/nostre.rules")
[ -s "$SCELTE/home_net.yaml" ] && PROVA+=(--include "$SCELTE/home_net.yaml")

if [ -s "$REGOLE" ]; then
  COPIA="$(mktemp "${TMPDIR:-/tmp}/suricata-rules.XXXXXX")"
  cp -p "$REGOLE" "$COPIA"
fi

suricata-update "${ARGOMENTI[@]}"

ESITO="$(suricata -T -c /etc/suricata/suricata.yaml "${PROVA[@]}" 2>&1)" || {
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
# La data dell'ultimo scaricamento va nello stato delle regole (/var/lib/collector-regole/stato.json, di root, letto da
# /v1/regole/stato); se non si scrive, lo si dice.
(cd /opt/collector-traffico && python3 -m collector.regole scaricato) || echo "stato.json: data dello scaricamento non scritta" >&2
echo "regole aggiornate, Suricata riavviato."
