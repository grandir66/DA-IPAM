#!/bin/bash
# DA-INVENT — Auto-update guidato da timer systemd.
#
# Strategia "appliance sempre allineata a main, no-op se già in pari":
#   1. forza il branch target (default: main, override DA_INVENT_BRANCH)
#      — se la working tree è su un altro branch, checkout
#      — se ci sono modifiche locali su tracked files, reset --hard (appliance
#        immutable: i file tracked non vanno modificati a mano)
#   2. git fetch + confronto fra origin/<branch> e il commit AVVIATO con salute
#      buona (scripts/stato-aggiornamento.mjs), non HEAD: HEAD avanza col pull
#      prima del build, e un build fallito restava «già aggiornato» per sempre
#      (16/10/2026). Senza stato (primo giro) vale HEAD, come prima.
#   3. se coincidono → esci 0 (NESSUN build, NESSUN restart)
#   4. se lo stesso commit è già fallito MAX_TENTATIVI volte → esci 0 e aspetta un
#      commit nuovo (DA_INVENT_FORZA_AGGIORNAMENTO=1 per riprovare subito)
#      — «Aggiorna ora» dell'interfaccia lascia data/aggiornamento-richiesto e
#        avvia questo servizio: vale come la forzatura
#   5. altrimenti → delega a update.sh --restart (pull + npm install + build + restart)
#   Prima del checkout (22/10/2026): se origin/<branch> è una versione più VECCHIA
#   di quella installata → esci 1 senza toccare niente (lib/guardia-versione.sh)
#
# Ogni giro lascia il suo esito in data/aggiornamento.json (ultimo_controllo),
# che la pagina Aggiornamenti legge.
# Lock con flock per evitare run sovrapposti. Output → journald (systemd).
# Override branch con DA_INVENT_BRANCH; directory con DA_INVENT_DIR.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
APP_DIR="${DA_INVENT_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
cd "$APP_DIR"

if [ -z "${DA_INVENT_BRANCH:-}" ] && [ -f "$APP_DIR/.env.local" ]; then
  DA_INVENT_BRANCH="$(grep -E '^[[:space:]]*DA_INVENT_BRANCH=' "$APP_DIR/.env.local" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"'" | tr -d '[:space:]')"
  export DA_INVENT_BRANCH
fi

if [ ! -d .git ]; then
  echo "[auto-update] '$APP_DIR' non è un repo Git: skip (installazione non-git)."
  exit 0
fi

# Lock: un solo auto-update per volta
LOCK="${DA_INVENT_LOCK:-/tmp/da-invent-auto-update.lock}"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "[auto-update] un altro update è già in corso: skip."
  exit 0
fi

BRANCH="${DA_INVENT_BRANCH:-main}"
CURRENT="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")"
MAX_TENTATIVI="${DA_INVENT_MAX_TENTATIVI:-3}"

stato() { node "$SCRIPT_DIR/stato-aggiornamento.mjs" "$@"; }

# «Aggiorna ora» dell'interfaccia lascia questo file e avvia il servizio: vale come
# DA_INVENT_FORZA_AGGIORNAMENTO=1, perché chi preme il pulsante vuole riprovare
# subito anche un commit già fallito. Si consuma qui, col lucchetto preso.
RICHIESTA="${DA_INVENT_DATA_DIR:-$APP_DIR/data}/aggiornamento-richiesto"
ORIGINE=""
if [ -f "$RICHIESTA" ]; then
  rm -f "$RICHIESTA"
  ORIGINE="interfaccia"
  DA_INVENT_FORZA_AGGIORNAMENTO=1
  echo "[auto-update] richiesto dall'interfaccia («Aggiorna ora»)."
fi

# Il commit che gira davvero: letto PRIMA del checkout, che sposta HEAD.
AVVIATO="$(stato leggi commit_avviato 2>/dev/null || true)"
if [ -z "$AVVIATO" ]; then
  AVVIATO="$(git rev-parse HEAD)"
  stato avviato "$AVVIATO" "primo giro con lo stato su file: si assume che HEAD giri" || true
fi

# Fetch sempre, così abbiamo origin/<branch> disponibile per checkout
# Tre tentativi: l'08/12/2026 «Aggiorna ora» è fallito due volte perché un altro `git fetch` sulla stessa cartella
# teneva `refs/remotes/origin/dev.lock` in quell'istante; un secondo dopo sarebbe passato.
fetch_ok=0
for _ in 1 2 3; do
  if git fetch --quiet origin "$BRANCH"; then fetch_ok=1; break; fi
  sleep 4
done
[ "$fetch_ok" = 1 ] || {
  stato controllo fetch_fallito $ORIGINE || true
  echo "[auto-update] git fetch fallito, riprovo al prossimo tick."
  exit 0
}

# Mai indietro (incidente del 22/10, 70151): se origin/<ramo> ha una versione più vecchia di quella installata, niente
# checkout né update.sh; il servizio esce 1 e resta «failed», così l'allarme sui job fermi e la pagina lo vedono.
# shellcheck source=lib/guardia-versione.sh
. "$SCRIPT_DIR/lib/guardia-versione.sh"
if ! MOTIVO="$(guardia_versione "$BRANCH")"; then
  stato controllo retrocessione_rifiutata $ORIGINE || true
  echo "[auto-update] $MOTIVO"
  exit 1
fi

# Firma del rilascio (analisi del 15/11/2026): prima di ogni checkout o fusione. In modo «avvisa» scrive
# e procede; in «blocca» il servizio esce 1 e resta «failed», come per la retrocessione.
# shellcheck source=lib/guardia-firma.sh
. "$SCRIPT_DIR/lib/guardia-firma.sh"
if ! MOTIVO="$(guardia_firma "$BRANCH")"; then
  stato controllo firma_rifiutata $ORIGINE || true
  echo "[auto-update] $MOTIVO"
  exit 1
fi
[ -z "$MOTIVO" ] || echo "[auto-update] $MOTIVO"

if [ "$CURRENT" != "$BRANCH" ]; then
  echo "[auto-update] branch corrente '$CURRENT' != target '$BRANCH': checkout in corso..."
  # Drift su tracked files: hard-reset (le appliance non devono avere mod locali;
  # data/, .env.local, tenants/ sono in .gitignore e non vengono toccati)
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "[auto-update] modifiche locali su tracked files: reset --hard per allineare l'appliance."
    git reset --hard HEAD
  fi
  git checkout -B "$BRANCH" "origin/$BRANCH"
fi

echo "[auto-update] $(date -Is) — branch $BRANCH"

LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse "origin/$BRANCH")"

# Build persa (13/11/2026, appliance 73322): una riconfigura aveva tolto .next-a/.next-b e
# .next-attiva lasciando la .next dell'immagine. Il commit avviato era ancora quello di origin,
# quindi «già aggiornato» a ogni giro, col programma di due giorni prima acceso e il codice
# nuovo sul disco. Ogni build attivata da update.sh porta DA_COMMIT: se questo aggiornatore
# ha già lavorato qui (c'è un tentativo nello stato) e la build in uso non ce l'ha, non è
# la sua e si ricostruisce. Un'immagine appena posata non ha tentativi e non entra qui.
DIR_IN_USO="$(cat .next-attiva 2>/dev/null || true)"
case "$DIR_IN_USO" in .next-a|.next-b) ;; *) DIR_IN_USO=".next" ;; esac
BUILD_PERSA=0
if [ -n "$(stato leggi commit_tentato 2>/dev/null || true)" ] && [ ! -s "$DIR_IN_USO/DA_COMMIT" ]; then
  BUILD_PERSA=1
  echo "[auto-update] la build in uso ($DIR_IN_USO) non è di questo aggiornatore (manca DA_COMMIT): si ricostruisce."
fi

if [ "$AVVIATO" = "$REMOTE" ] && [ "$BUILD_PERSA" != "1" ]; then
  stato controllo gia_aggiornato $ORIGINE || true
  echo "[auto-update] già aggiornato ($(git rev-parse --short "$AVVIATO")). Nessun downtime."
  exit 0
fi

# Un tentativo rimasto «in_corso» col lucchetto libero è morto a metà (timeout
# del servizio, riavvio della macchina): si registra come interrotto.
if [ "$(stato leggi esito || true)" = "in_corso" ]; then
  stato fine interrotto "il giro precedente si è fermato a metà (fase: $(stato leggi fase))" || true
fi

# Un commit che non si costruisce non si ritenta all'infinito: ogni giro è un
# build di minuti sulla macchina del cliente. Si riprova al commit successivo.
TENTATO="$(stato leggi commit_tentato || true)"
ESITO="$(stato leggi esito || true)"
TENTATIVI="$(stato leggi tentativi || true)"
if [ "${DA_INVENT_FORZA_AGGIORNAMENTO:-0}" != "1" ] \
  && [ "$TENTATO" = "$REMOTE" ] \
  && { [ "$ESITO" = "fallito" ] || [ "$ESITO" = "interrotto" ]; } \
  && [ "${TENTATIVI:-0}" -ge "$MAX_TENTATIVI" ]; then
  stato controllo commit_fallito_attendo $ORIGINE || true
  echo "[auto-update] $(git rev-parse --short "$REMOTE") è fallito $MAX_TENTATIVI volte (fase: $(stato leggi fase)): aspetto un commit nuovo. Gira ancora $(git rev-parse --short "$AVVIATO")."
  exit 0
fi

# Servizio fermo con la build di questo commit già pronta (analisi del 19/10, F03):
# rifarla ogni 15 minuti costa minuti di CPU e non cambia niente. Parte col servizio;
# quando il servizio torna attivo, il giro dopo la ricostruisce e la avvia con la salute.
if [ "${DA_INVENT_FORZA_AGGIORNAMENTO:-0}" != "1" ] \
  && [ "$TENTATO" = "$REMOTE" ] && [ "$ESITO" = "pronto_non_avviato" ] \
  && ! systemctl is-active --quiet da-invent 2>/dev/null \
  && ! systemctl is-active --quiet da-ipam 2>/dev/null; then
  stato controllo servizio_fermo $ORIGINE || true
  echo "[auto-update] il servizio non è attivo: la build di $(git rev-parse --short "$REMOTE") è già pronta. Nessun rebuild."
  exit 0
fi

# Solo documentazione: si aggiornano i file senza build né riavvio. Ogni commit di
# docs su dev riavviava l'appliance del cliente A e interrompeva il controllo host in corso (2026-10-12).
# L'app legge i .md dal disco a ogni richiesta, quindi non serve la build.
# Vale solo se la build accesa è quella di HEAD: dopo un build fallito si rifà tutto.
CAMBIATI="$(git diff --name-only "$AVVIATO" "$REMOTE" 2>/dev/null || echo "?")"
if [ "$LOCAL" = "$AVVIATO" ] && [ -n "$CAMBIATI" ] && ! printf '%s\n' "$CAMBIATI" | grep -q -v -E '^docs/|\.md$'; then
  if git merge --ff-only --quiet "origin/$BRANCH"; then
    stato avviato "$REMOTE" "solo documentazione, nessun riavvio" || true
    stato controllo solo_documentazione $ORIGINE || true
    echo "[auto-update] solo documentazione ($(git rev-parse --short HEAD)): file aggiornati, nessun riavvio."
    exit 0
  fi
fi

# Non si riavvia sopra una scansione. Il 10/11/2026 quattro Discovery lanciate a mano sull'hub sono
# morte col riavvio di un aggiornamento, senza traccia. Se l'app dice che un giro è in corso si
# rimanda al prossimo tick; dopo 3 ore si aggiorna comunque (un giro rimasto appeso non deve
# congelare gli aggiornamenti). «Aggiorna ora» dell'interfaccia non aspetta: l'ha chiesto una persona.
RIMANDATO="${DA_INVENT_DATA_DIR:-$APP_DIR/data}/aggiornamento-rimandato"
if [ "$ORIGINE" != "interfaccia" ]; then
  GIRI="$(curl -fsS --max-time 5 "http://127.0.0.1:${PORT:-3001}/api/health" 2>/dev/null | grep -o '"giri_in_corso":[0-9]*' | cut -d: -f2 || true)"
  if [ -n "$GIRI" ] && [ "$GIRI" -gt 0 ]; then
    ORA="$(date +%s)"
    [ -f "$RIMANDATO" ] || echo "$ORA" > "$RIMANDATO"
    DAL="$(cat "$RIMANDATO" 2>/dev/null || echo "$ORA")"
    case "$DAL" in ''|*[!0-9]*) DAL="$ORA" ;; esac
    if [ $((ORA - DAL)) -lt "${DA_INVENT_ATTESA_GIRI_S:-10800}" ]; then
      echo "[auto-update] $GIRI giri in corso: rimando l'aggiornamento a $(git rev-parse --short "$REMOTE") al prossimo tick."
      exit 0
    fi
    echo "[auto-update] $GIRI giri in corso da più di 3 ore: aggiorno comunque."
  fi
fi
rm -f "$RIMANDATO"

# Intervallo minimo fra due aggiornamenti automatici (Riccardo, 09/12/2026: «Sì a due ore», per
# l'hub che segue dev: con tante pubblicazioni si riavviava più volte in un'ora e ogni riavvio
# rimette le pagine a freddo). Spento di serie: si accende con DA_INVENT_INTERVALLO_MIN_S nel
# file .env.local di quell'installazione. «Aggiorna ora» non aspetta.
ULTIMO="${DA_INVENT_DATA_DIR:-$APP_DIR/data}/aggiornamento-ultimo-avvio"
if [ -z "${DA_INVENT_INTERVALLO_MIN_S:-}" ] && [ -f "$APP_DIR/.env.local" ]; then
  DA_INVENT_INTERVALLO_MIN_S="$(grep -E '^[[:space:]]*DA_INVENT_INTERVALLO_MIN_S=' "$APP_DIR/.env.local" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d "\"'" | tr -d '[:space:]')"
fi
case "${DA_INVENT_INTERVALLO_MIN_S:-0}" in ''|*[!0-9]*) DA_INVENT_INTERVALLO_MIN_S=0 ;; esac
ORA="$(date +%s)"
if [ "$ORIGINE" != "interfaccia" ] && [ "$DA_INVENT_INTERVALLO_MIN_S" -gt 0 ] && [ -f "$ULTIMO" ]; then
  PRIMA="$(cat "$ULTIMO" 2>/dev/null || echo 0)"
  case "$PRIMA" in ''|*[!0-9]*) PRIMA=0 ;; esac
  if [ $((ORA - PRIMA)) -lt "$DA_INVENT_INTERVALLO_MIN_S" ]; then
    echo "[auto-update] ultimo aggiornamento $(( (ORA - PRIMA) / 60 )) minuti fa, intervallo minimo $(( DA_INVENT_INTERVALLO_MIN_S / 60 )): rimando $(git rev-parse --short "$REMOTE"). «Aggiorna ora» non aspetta."
    exit 0
  fi
fi
echo "$ORA" > "$ULTIMO" || true

echo "[auto-update] nuovo commit su origin/$BRANCH ($(git rev-parse --short "$REMOTE")): aggiorno..."
stato controllo aggiornamento_avviato $ORIGINE || true
# update.sh eredita il descrittore 9 col lucchetto già preso: non lo riprende.
export DA_INVENT_LUCCHETTO_PRESO=1
exec "$SCRIPT_DIR/update.sh" --restart
