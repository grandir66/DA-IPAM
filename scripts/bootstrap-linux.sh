#!/usr/bin/env bash
#
# DA-INVENT — Bootstrap su Debian/Ubuntu (VM, bare metal o LXC senza wizard Proxmox)
#
# Installa gli strumenti minimi (git, curl), clona il repository ed esegue
# scripts/install.sh che scarica Node.js, dipendenze npm e compila l’app in locale.
#
# Esegui come root. Comando unico (Debian/Ubuntu, script non interattivo):
#
#   curl -fsSL https://raw.githubusercontent.com/grandir66/DA-IPAM/main/scripts/bootstrap-linux.sh | sudo bash
#
# Se sei già root: ... | bash
# Alternativa (stesso effetto, script salvato su disco): curl ... -o /tmp/bootstrap.sh && sudo bash /tmp/bootstrap.sh
#
# Variabili d'ambiente (opzionali):
#   DA_INVENT_GIT_URL       — URL repository (default: repo pubblico)
#   DA_INVENT_BRANCH        — branch (default: main)
#   DA_INVENT_BOOTSTRAP_DIR — directory di installazione (default: /opt/da-invent)
#   DA_INVENT_SKIP_SYSTEMD  — se 1, non installa/avvia il servizio systemd
#   DA_INVENT_REINSTALLA    — se 1, reinstalla da zero anche sopra un'installazione con dati: la cartella
#                             di prima non si cancella, si sposta in <directory>.prima-<data>
#
set -euo pipefail

DEFAULT_GIT_URL="https://github.com/grandir66/DA-IPAM.git"
REPO="${DA_INVENT_GIT_URL:-$DEFAULT_GIT_URL}"
BRANCH="${DA_INVENT_BRANCH:-main}"
TARGET="${DA_INVENT_BOOTSTRAP_DIR:-/opt/da-invent}"

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'
die() { echo -e "${RED}Errore:${NC} $*" >&2; exit 1; }
info() { echo -e "${GREEN}==>${NC} $*"; }

require_root() {
  [[ "$(id -u)" -eq 0 ]] || die "Esegui come root (es. sudo bash $0)."
}

ensure_git_curl() {
  if command -v git >/dev/null 2>&1 && command -v curl >/dev/null 2>&1; then
    return 0
  fi
  info "Installazione di git e curl (apt)…"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq git curl ca-certificates
}

# Dice se nella cartella ci sono i dati di un'installazione: i database o la chiave che li cifra.
ha_dati() {
  [[ -f "$1/.env.local" ]] && return 0
  [[ -d "$1/data" ]] && [[ -n "$(find "$1/data/" -name '*.db' -print -quit)" ]]
}

# La riga del README rilanciata su una macchina in uso cancellava database e chiave (26/12/2026).
libera_target() {
  [[ -e "$TARGET" ]] || return 0
  if ! ha_dati "$TARGET"; then
    rm -rf "$TARGET"
    return 0
  fi
  if [[ "${DA_INVENT_REINSTALLA:-}" != "1" ]]; then
    die "in $TARGET c'è già un'installazione con i suoi dati: non la tocco.
  Per aggiornarla:        sudo bash $TARGET/scripts/update.sh
  Per ripartire da zero:  rilancia con DA_INVENT_REINSTALLA=1 (la cartella di adesso si sposta, non si cancella)"
  fi
  local prima
  prima="${TARGET%/}.prima-$(date +%Y%m%d-%H%M%S)"
  mv "$TARGET" "$prima" || die "non riesco a spostare $TARGET in $prima: non cancello niente."
  info "Installazione di prima spostata in $prima (database e chiave compresi)."
}

clone_repo() {
  info "Clonazione repository in $TARGET (branch: $BRANCH)…"
  libera_target
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$TARGET" || die "git clone fallito. Verifica URL e branch."
  [[ -f "$TARGET/scripts/install.sh" ]] || die "scripts/install.sh non trovato nel repository."
  chmod +x "$TARGET/scripts/install.sh"
}

main() {
  echo ""
  echo "DA-INVENT — Bootstrap Linux (Debian/Ubuntu)"
  echo ""
  require_root
  ensure_git_curl
  clone_repo
  export DA_INVENT_DIR="$TARGET"
  cd "$TARGET"
  info "Avvio installazione applicazione (dipendenze di sistema, Node, npm, build)…"
  if [[ "${DA_INVENT_SKIP_SYSTEMD:-}" == "1" ]]; then
    ./scripts/install.sh
  else
    ./scripts/install.sh --systemd
  fi
}

main "$@"
