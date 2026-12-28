#!/usr/bin/env bash
# Installa una sonda di traffico dal comando generato da IPAM (10/12/2026, ADR 0047 di DA-IPAM).
# NON si lancia a mano: IPAM lo serve coi dati dell'invito scritti qui sotto, e il comando della pagina «Traffico» è
#   curl -fsSk --pinnedpubkey 'sha256//…' https://<ipam>/api/traffico/sonde/invito/<codice>/script | bash
# TIPO=proxmox: gira da root su un nodo Proxmox; crea la VM, mette la copia del traffico, installa il collector
#   dentro la VM e la sonda si registra da sola in IPAM. Non tocca le VM che ci sono; si ferma se l'id o
#   l'indirizzo sono già usati. Fa UNA domanda di conferma (SI=1 davanti a bash la salta).
# TIPO=debian: gira da root su una Debian 12 o 13 già pronta, con l'indirizzo scritto nell'invito; chiede solo la
#   scheda in copia (SCHEDA=<nome> davanti a bash la dà senza domanda).
# Scelte che si possono dare davanti a bash, se quelle trovate non vanno: VMID, STORAGE, BRIDGE_VM,
#   BRIDGE_GESTIONE, VLAN_GESTIONE, DNS. Esempio:  curl … | BRIDGE_GESTIONE=vmbr1 VLAN_GESTIONE=20 bash
# A ogni passo fatto, e al primo errore, lo dice a IPAM: la pagina mostra dov'è arrivato.
# Parla solo con l'IPAM che ha quella chiave pubblica (--pinnedpubkey): un altro server non viene ascoltato.
set -Eeuo pipefail
# @DATI_INVITO@

OSPITA_ESCHE="${OSPITA_ESCHE:-}"  # 1 = la sonda ospita anche honeypot: una scheda in piu' sulle reti
BASE="$IPAM_URL/api/traffico/sonde/invito/$CODICE"
IP="${INDIRIZZO%/*}"
PASSO=2
VM_CREATA=""
LAVORO=""
IMMAGINE_URL="${IMMAGINE_URL:-https://cloud.debian.org/images/cloud/trixie/latest}"
IMMAGINE=debian-13-genericcloud-amd64.qcow2

ipam() { curl -fsSk --pinnedpubkey "$IPAM_PIN" --connect-timeout 10 "$@"; }
di() { echo "==> $*"; }
# Solo caratteri innocui, al più 280: il testo va in un JSON scritto a mano.
pulito() { printf '%s' "$1" | tr -cd 'A-Za-z0-9 .,:;_/()=+-' | cut -c1-280; }
# passo <numero> [errore]: senza errore il passo è fatto; con l'errore, è il passo che è andato storto.
passo() {
  local corpo="{\"passo\":$1}"
  [ $# -gt 1 ] && corpo="{\"passo\":$1,\"errore\":\"$(pulito "$2")\"}"
  ipam --max-time 20 -o /dev/null -H 'Content-Type: application/json' --data "$corpo" "$BASE/passo" 2>/dev/null || true
}
ferma() {
  trap - ERR
  echo >&2
  echo "FERMO: $1" >&2
  if [ -n "$VM_CREATA" ]; then
    echo "La VM $VM_CREATA e' stata creata ma la sonda non e' finita. Per toglierla: qm stop $VM_CREATA; qm destroy $VM_CREATA" >&2
  fi
  passo "$PASSO" "$1"
  exit 1
}
pulisci() { [ -n "$LAVORO" ] && rm -rf "$LAVORO"; return 0; }
trap pulisci EXIT
trap 'ferma "errore imprevisto alla riga $LINENO dello script"' ERR

# Una domanda sola. La risposta si legge dal terminale: lo stdin e' lo script che arriva da curl.
conferma() {
  [ "${SI:-}" = 1 ] && return 0
  local r=""
  if ! { exec 3</dev/tty; } 2>/dev/null; then
    ferma "serve una conferma ma non c'e' un terminale: rilanciare con SI=1 davanti a bash"
  fi
  printf '%s [s/N] ' "$1" >&2
  read -r r <&3 || true
  exec 3<&-
  case "$r" in
    s|S|si|SI|Si) return 0 ;;
    *) ferma "annullato alla conferma: non e' stato toccato niente" ;;
  esac
}

# ---------------------------------------------------------------- nodo Proxmox

# Lo storage attivo che tiene dischi di VM; fra piu' d'uno, quello dove stanno gia' piu' dischi delle VM del nodo.
scegli_storage() {
  local attivi s n meglio="" piu=-1
  attivi="$(pvesm status --content images 2>/dev/null | awk 'NR>1 && $3=="active"{print $1}')"
  for s in $attivi; do
    n="$(cat /etc/pve/qemu-server/*.conf 2>/dev/null | grep -Ec "^(scsi|virtio|sata|ide)[0-9]+: $s:" || true)"
    if [ "${n:-0}" -gt "$piu" ]; then piu="$n"; meglio="$s"; fi
  done
  echo "$meglio"
}
# Il bridge con piu' porte di VM (i bridge del firewall di Proxmox, fwbr*, non contano).
scegli_bridge() {
  local b p n meglio="" piu=0
  for b in /sys/class/net/*/bridge; do
    [ -e "$b" ] || continue
    b="${b%/bridge}"; b="${b##*/}"
    case "$b" in fwbr*) continue ;; esac
    n=0
    for p in /sys/class/net/"$b"/brif/*; do
      [ -e "$p" ] || continue
      case "${p##*/}" in tap*|veth*|fwpr*) n=$((n + 1)) ;; esac
    done
    if [ "$n" -gt "$piu" ]; then piu="$n"; meglio="$b"; fi
  done
  echo "$meglio"
}
# La scheda fisica (o il bond) di un bridge: la prima porta che non e' di una VM. Vuoto se non ne ha.
fisica_di() {
  local p
  for p in /sys/class/net/"$1"/brif/*; do
    [ -e "$p" ] || continue
    case "${p##*/}" in tap*|veth*|fwpr*|fwln*) ;; *) echo "${p##*/}"; return 0 ;; esac
  done
  return 0
}
# Un campo dello storage «local» in /etc/pve/storage.cfg (content, path).
campo_local() {
  awk -v campo="$1" '$1=="dir:" && $2=="local"{dentro=1; next} /^[a-z]+:/{dentro=0} dentro && $1==campo{print $2}' /etc/pve/storage.cfg
}

su_proxmox() {
  [ "$(id -u)" = 0 ] || ferma "va lanciato da root"
  command -v qm >/dev/null 2>&1 && command -v pvesh >/dev/null 2>&1 && command -v pvesm >/dev/null 2>&1 \
    || ferma "questo non e' un nodo Proxmox (mancano qm, pvesh, pvesm). Su una Debian pronta il codice va generato scegliendo Debian"

  di "Controlli (non tocco ancora niente)"
  if ping -c1 -W1 "$IP" >/dev/null 2>&1; then ferma "l'indirizzo $IP risponde gia': lo usa un'altra macchina"; fi
  if ip neigh show "$IP" 2>/dev/null | grep -q lladdr && ! ip neigh show "$IP" 2>/dev/null | grep -Eq 'FAILED|INCOMPLETE'; then
    ferma "l'indirizzo $IP risponde ad ARP: lo usa un'altra macchina"
  fi
  local gia
  gia="$(grep -ls "ip=$IP/" /etc/pve/nodes/*/qemu-server/*.conf /etc/pve/nodes/*/lxc/*.conf 2>/dev/null | head -1 || true)"
  [ -z "$gia" ] || ferma "l'indirizzo $IP e' gia' scritto in $gia (se e' il resto di un tentativo fallito, togliere quella VM e rilanciare)"
  curl -fsS --max-time 20 -o /dev/null "$IMMAGINE_URL/SHA512SUMS" \
    || ferma "da questo nodo non si raggiunge cloud.debian.org: senza uscita verso Internet la sonda non si installa (immagine Debian, pacchetti, Zeek, regole)"
  curl -fsSI --max-time 20 -o /dev/null http://deb.debian.org/debian/dists/trixie/Release \
    || ferma "da questo nodo non si raggiunge deb.debian.org: senza uscita verso Internet la sonda non si installa"

  VMID="${VMID:-$(pvesh get /cluster/nextid 2>/dev/null || true)}"
  case "$VMID" in ''|*[!0-9]*) ferma "non trovo un id libero per la VM (pvesh get /cluster/nextid)" ;; esac
  if qm status "$VMID" >/dev/null 2>&1 || ls /etc/pve/nodes/*/qemu-server/"$VMID".conf /etc/pve/nodes/*/lxc/"$VMID".conf >/dev/null 2>&1; then
    ferma "l'id $VMID e' gia' usato"
  fi
  STORAGE="${STORAGE:-$(scegli_storage)}"
  [ -n "$STORAGE" ] || ferma "non trovo uno storage attivo che tenga dischi di VM (pvesm status --content images)"
  BRIDGE_VM="${BRIDGE_VM:-$(scegli_bridge)}"

  # La scheda di gestione: il bridge da cui il nodo raggiunge il gateway della sonda.
  local via dev
  via="$(ip -4 route get "$GATEWAY" 2>/dev/null | head -1 || true)"
  dev="$(printf '%s' "$via" | sed -n 's/.* dev \([^ ]*\).*/\1/p')"
  if [ -z "${BRIDGE_GESTIONE:-}" ]; then
    case "$via" in
      *" via "*|"") dev="" ;;
    esac
    if [ -n "$dev" ] && [ -d "/sys/class/net/$dev/bridge" ]; then
      BRIDGE_GESTIONE="$dev"; VLAN_GESTIONE="${VLAN_GESTIONE:-}"
    elif [ -n "$dev" ] && [ -d "/sys/class/net/${dev%.*}/bridge" ] && [ "${dev##*.}" != "$dev" ]; then
      BRIDGE_GESTIONE="${dev%.*}"; VLAN_GESTIONE="${VLAN_GESTIONE:-${dev##*.}}"
    else
      ferma "il nodo non ha un bridge nella rete della sonda ($INDIRIZZO): rilanciare dicendo dove va la scheda di gestione, con BRIDGE_GESTIONE=<bridge> VLAN_GESTIONE=<vlan> davanti a bash"
    fi
  fi
  VLAN_GESTIONE="${VLAN_GESTIONE:-}"
  [ -d "/sys/class/net/$BRIDGE_GESTIONE/bridge" ] || ferma "il bridge $BRIDGE_GESTIONE non esiste su questo nodo"
  case "$VLAN_GESTIONE" in *[!0-9]*) ferma "VLAN_GESTIONE deve essere un numero" ;; esac
  [ -n "$BRIDGE_VM" ] || BRIDGE_VM="$BRIDGE_GESTIONE"
  [ -d "/sys/class/net/$BRIDGE_VM/bridge" ] || ferma "il bridge $BRIDGE_VM non esiste su questo nodo"

  # La copia: una configurazione gia' scritta sul nodo non si tocca.
  local uplink modo conf=/etc/collector-mirror.conf scrivi_conf=""
  if [ -e "$conf" ]; then
    grep -q '^STACCA=1' "$conf" \
      || ferma "su questo nodo c'e' gia' $conf fatto a mano e senza STACCA=1: la sonda va creata a mano (README del collector, Su un nodo Proxmox)"
    modo="quella gia' scritta in $conf (non la tocco)"
  else
    scrivi_conf=1
    uplink="$(fisica_di "$BRIDGE_VM")"
    if [ -n "$uplink" ]; then modo="entrata e uscita di $uplink (la scheda fisica di $BRIDGE_VM)"
    else modo="cio' che entra in $BRIDGE_VM da ogni porta (il bridge non ha schede fisiche)"; fi
  fi

  # Hookscript e cloud-init stanno negli «snippets» dello storage local.
  local cartella_local contenuti aggiungi_snippets=""
  cartella_local="$(campo_local path)"; contenuti="$(campo_local content)"
  [ -n "$cartella_local" ] || ferma "non trovo lo storage «local» (dir) in /etc/pve/storage.cfg: serve per lo hookscript"
  case ",$contenuti," in *,snippets,*) ;; *) aggiungi_snippets=1 ;; esac
  local snippets="$cartella_local/snippets"

  local dns="${DNS:-$(awk '$1=="nameserver"{print $2; exit}' /etc/resolv.conf 2>/dev/null || true)}"
  [ -n "$dns" ] || dns="$GATEWAY"
  local nome_vm
  nome_vm="$(printf '%s' "$NOME" | tr -c 'A-Za-z0-9-' '-' | sed 's/--*/-/g; s/^-//; s/-$//' | cut -c1-60)"
  [ -n "$nome_vm" ] || nome_vm="sonda-$VMID"

  echo
  echo "Sto per creare la sonda «$NOME» su questo nodo ($(hostname)):"
  echo "  VM            id $VMID, nome $nome_vm, 2 vCPU, 4 GB, disco 16 GB su «$STORAGE», Debian 13, parte col nodo"
  echo "  gestione      $INDIRIZZO, gateway $GATEWAY, DNS $dns, su $BRIDGE_GESTIONE${VLAN_GESTIONE:+ VLAN $VLAN_GESTIONE}"
  echo "  copia         $modo"
  [ -z "$scrivi_conf" ] || echo "  VLAN escluse  ${VLAN_FUORI:-nessuna}"
  echo "  scheda copia  dichiarata su $BRIDGE_VM e staccata all'avvio: riceve solo la copia"
  [ "$OSPITA_ESCHE" != 1 ] || echo "  honeypot      una scheda in piu' su $BRIDGE_VM, senza tag: gli honeypot si mettono poi da IPAM"
  [ -z "$aggiungi_snippets" ] || echo "  storage       aggiungo «snippets» ai contenuti dello storage local (oggi: ${contenuti:-nessuno})"
  echo "  non tocco     le VM che ci sono"
  echo
  conferma "Procedo?"

  di "Scarico il collector da IPAM e l'immagine di Debian 13"
  LAVORO="$(mktemp -d "${TMPDIR:-/var/tmp}/sonda-da-ipam.XXXXXX")"
  ipam --max-time 120 -o "$LAVORO/collector.tar.gz" "$BASE/pacchetto" || ferma "non riesco a scaricare il collector da IPAM"
  tar -xzf "$LAVORO/collector.tar.gz" -C "$LAVORO"
  [ -f "$LAVORO/collector-traffico/proxmox/collector-mirror.sh" ] || ferma "il pacchetto scaricato da IPAM non contiene lo hookscript"
  curl -fsSL --max-time 900 -o "$LAVORO/$IMMAGINE" "$IMMAGINE_URL/$IMMAGINE" || ferma "non riesco a scaricare l'immagine di Debian 13"
  curl -fsS --max-time 60 -o "$LAVORO/SHA512SUMS" "$IMMAGINE_URL/SHA512SUMS" || ferma "non riesco a scaricare le impronte dell'immagine"
  ( cd "$LAVORO" && grep " $IMMAGINE\$" SHA512SUMS | sha512sum -c - >/dev/null ) || ferma "l'immagine di Debian scaricata non ha l'impronta giusta"

  di "Preparo hookscript e copia"
  if [ -n "$aggiungi_snippets" ]; then
    pvesm set local --content "${contenuti:+$contenuti,}snippets" || ferma "non riesco ad aggiungere «snippets» allo storage local"
  fi
  install -d "$snippets"
  install -m 755 "$LAVORO/collector-traffico/proxmox/collector-mirror.sh" "$snippets/collector-mirror.sh"
  install -m 644 "$LAVORO/collector-traffico/proxmox/collector-vendor.yaml" "$snippets/collector-vendor.yaml"
  if [ -n "$scrivi_conf" ]; then
    {
      echo "# Scritto da installa-da-ipam.sh il $(date +%F) per la VM $VMID. Si puo' correggere a mano: non viene riscritto."
      if [ -n "$uplink" ]; then echo "UPLINK=$uplink"; else echo "BRIDGE=$BRIDGE_VM"; fi
      echo "VLAN_FUORI=\"$VLAN_FUORI\""
      echo "STACCA=1"
    } > "$conf"
  fi

  di "Creo la VM $VMID"
  local scheda_esche=()
  [ "$OSPITA_ESCHE" != 1 ] || scheda_esche=(--net2 "virtio,bridge=$BRIDGE_VM")
  qm create "$VMID" --name "$nome_vm" --memory 4096 --cores 2 --cpu host --ostype l26 --scsihw virtio-scsi-single \
    --net0 "virtio,bridge=$BRIDGE_GESTIONE${VLAN_GESTIONE:+,tag=$VLAN_GESTIONE}" --net1 "virtio,bridge=$BRIDGE_VM" \
    ${scheda_esche[@]+"${scheda_esche[@]}"} \
    --agent enabled=1 --onboot 1 --description "Sonda di traffico (collector) creata dal comando di IPAM il $(date +%F)" \
    || ferma "qm create non riuscito"
  VM_CREATA="$VMID"
  qm set "$VMID" --scsi0 "$STORAGE:0,import-from=$LAVORO/$IMMAGINE" --boot order=scsi0 --ide2 "$STORAGE:cloudinit" >/dev/null \
    || ferma "non riesco a importare il disco su «$STORAGE»"
  qm resize "$VMID" scsi0 16G >/dev/null || ferma "non riesco a portare il disco a 16 GB"
  local chiavi=()
  [ -s /root/.ssh/id_rsa.pub ] && chiavi=(--ciuser root --sshkeys /root/.ssh/id_rsa.pub)
  qm set "$VMID" --ipconfig0 "ip=$INDIRIZZO,gw=$GATEWAY" --nameserver "$dns" ${chiavi[@]+"${chiavi[@]}"} \
    --cicustom "vendor=local:snippets/collector-vendor.yaml" --hookscript local:snippets/collector-mirror.sh >/dev/null \
    || ferma "non riesco a configurare la VM (cloud-init, hookscript)"
  qm start "$VMID" || ferma "la VM non parte"

  di "Aspetto che la VM sia pronta (primo avvio: qualche minuto)"
  local n=0
  until qm agent "$VMID" ping >/dev/null 2>&1; do
    n=$((n + 1))
    [ "$n" -le 90 ] || ferma "dopo 7 minuti la VM non risponde: di solito non esce verso Internet dalla sua rete ($INDIRIZZO via $GATEWAY)"
    sleep 5
  done
  # La copia: col bridge senza schede fisiche le porte nascono e muoiono con le VM, serve il giro al minuto.
  if grep -q '^BRIDGE=.' "$conf"; then
    sed "s#/var/lib/vz/snippets#$snippets#" "$LAVORO/collector-traffico/proxmox/collector-mirror@.service" > /etc/systemd/system/collector-mirror@.service
    install -m 644 "$LAVORO/collector-traffico/proxmox/collector-mirror@.timer" /etc/systemd/system/collector-mirror@.timer
    systemctl daemon-reload
    systemctl enable -q --now "collector-mirror@$VMID.timer"
    bash "$snippets/collector-mirror.sh" "$VMID" riallinea
  fi
  if ! tc filter show dev "tap${VMID}i1" >/dev/null 2>&1 || ! journalctl -t collector-mirror --since -15min 2>/dev/null | grep -q "VM $VMID: copia di .* attiva"; then
    ferma "la copia del traffico non risulta attiva (journalctl -t collector-mirror)"
  fi
  passo 2
  PASSO=3

  di "Installo collector, Zeek e Suricata dentro la VM (10-15 minuti)"
  local mac mac_esche=""
  mac="$(qm config "$VMID" | sed -n 's/^net1: [a-z0-9]*=\([0-9A-Fa-f:]*\).*/\1/p' | tr 'A-F' 'a-f')"
  [ -n "$mac" ] || ferma "non leggo il MAC della scheda in copia"
  if [ "$OSPITA_ESCHE" = 1 ]; then
    mac_esche="$(qm config "$VMID" | sed -n 's/^net2: [a-z0-9]*=\([0-9A-Fa-f:]*\).*/\1/p' | tr 'A-F' 'a-f')"
    [ -n "$mac_esche" ] || ferma "non leggo il MAC della scheda per gli honeypot"
  fi
  qm guest exec "$VMID" --pass-stdin 1 --timeout 30 -- tee /root/installa-sonda.sh >/dev/null <<DENTRO || ferma "non riesco a scrivere nella VM"
#!/bin/bash
# Scritto dal nodo Proxmox (installa-da-ipam.sh): scarica il collector da IPAM, lo installa, registra la sonda.
set -euo pipefail
exec > /var/log/installa-sonda.log 2>&1
SCHEDA="\$(grep -il '^$mac\$' /sys/class/net/*/address | head -1 | cut -d/ -f5)"
[ -n "\$SCHEDA" ] || { echo "Non trovo la scheda in copia ($mac)"; exit 1; }
ESCHE_TRUNK=""
if [ -n '$mac_esche' ]; then
  ESCHE_TRUNK="\$(grep -il '^$mac_esche\$' /sys/class/net/*/address | head -1 | cut -d/ -f5)"
  [ -n "\$ESCHE_TRUNK" ] || { echo "Non trovo la scheda per gli honeypot ($mac_esche)"; exit 1; }
fi
export ESCHE_TRUNK
command -v curl >/dev/null 2>&1 || { apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q curl ca-certificates; }
cd /root
curl -fsSk --pinnedpubkey '$IPAM_PIN' --connect-timeout 10 --max-time 120 -o collector.tar.gz '$BASE/pacchetto'
rm -rf /root/collector-traffico
tar -xzf collector.tar.gz
IPAM_PIN='$IPAM_PIN' ESPORTATORI_INIZIALI='$ESPORTATORI' bash /root/collector-traffico/installa.sh --registra '$BASE' "\$SCHEDA" '$NOME'
DENTRO
  local pid uscita
  pid="$(qm guest exec "$VMID" --synchronous 0 -- bash /root/installa-sonda.sh | grep -Eo '[0-9]+' | head -1 || true)"
  [ -n "$pid" ] || ferma "non riesco a lanciare l'installazione nella VM"
  n=0
  while :; do
    uscita="$(qm guest exec-status "$VMID" "$pid" 2>/dev/null | tr -d ' \n' || true)"
    case "$uscita" in *'"exited":1'*|*'"exited":true'*) break ;; esac
    n=$((n + 1))
    [ "$n" -le 240 ] || ferma "dopo 40 minuti l'installazione nella VM non e' finita (registro: /var/log/installa-sonda.log nella VM $VMID)"
    sleep 10
  done
  case "$uscita" in
    *'"exitcode":0'*) ;;
    *)
      echo "Ultime righe di /var/log/installa-sonda.log nella VM $VMID:" >&2
      qm guest exec "$VMID" -- tail -n 15 /var/log/installa-sonda.log 2>/dev/null | sed 's/\\n/\n/g' >&2 || true
      ferma "l'installazione nella VM $VMID non e' riuscita: vedere /var/log/installa-sonda.log (qm guest exec $VMID -- tail -n 40 /var/log/installa-sonda.log)"
      ;;
  esac
  VM_CREATA=""
  echo
  di "Fatto. La sonda «$NOME» (VM $VMID, $IP) si e' registrata in IPAM: la trovi nella pagina Traffico, fra le sonde."
}

# ---------------------------------------------------------------- Debian pronta

su_debian() {
  [ "$(id -u)" = 0 ] || ferma "va lanciato da root"
  command -v qm >/dev/null 2>&1 && ferma "questo e' un nodo Proxmox: il codice va generato scegliendo Proxmox, non Debian"
  # shellcheck disable=SC1091
  local versione
  versione="$(. /etc/os-release 2>/dev/null && echo "${ID:-}-${VERSION_ID:-}" || true)"
  case "$versione" in debian-12|debian-13) ;; *) ferma "serve una Debian 12 o 13 (questa e' ${versione:-sconosciuta})" ;; esac
  ip -4 -o addr show | grep -q " $IP/" || ferma "questa macchina non ha l'indirizzo $IP scritto nel codice: IPAM richiama la sonda a quell'indirizzo"

  # Le schede senza indirizzo: una di quelle e' in copia.
  local s candidate="" quante=0
  for s in /sys/class/net/*; do
    s="${s##*/}"
    [ "$s" = lo ] && continue
    ip -4 -o addr show dev "$s" | grep -q inet && continue
    candidate="$candidate $s"; quante=$((quante + 1))
  done
  [ "$quante" -gt 0 ] || ferma "non c'e' una scheda senza indirizzo: quella in copia non deve averne"
  local proposta="${candidate# }"; proposta="${proposta%% *}"
  if [ -z "${SCHEDA:-}" ]; then
    if [ "${SI:-}" = 1 ] && [ "$quante" = 1 ]; then
      SCHEDA="$proposta"
    else
      { exec 3</dev/tty; } 2>/dev/null || ferma "serve dire la scheda in copia ma non c'e' un terminale: rilanciare con SCHEDA=<nome> davanti a bash"
      echo "Installo la sonda «$NOME» su questa macchina ($IP). Schede senza indirizzo:$candidate" >&2
      printf 'Scheda in copia [%s]: ' "$proposta" >&2
      read -r SCHEDA <&3 || true
      exec 3<&-
      SCHEDA="${SCHEDA:-$proposta}"
    fi
  fi
  [ -d "/sys/class/net/$SCHEDA" ] || ferma "la scheda $SCHEDA non esiste"
  local trunk=""
  if [ "$OSPITA_ESCHE" = 1 ]; then
    local altre="" n=0
    for s in $candidate; do [ "$s" = "$SCHEDA" ] || { altre="$altre $s"; n=$((n + 1)); }; done
    [ "$n" -gt 0 ] || ferma "per gli honeypot serve una seconda scheda senza indirizzo, attaccata alle reti: aggiungerla e rilanciare"
    trunk="${TRUNK:-${altre# }}"
    if [ -z "${TRUNK:-}" ] && [ "$n" -gt 1 ]; then
      { exec 3</dev/tty; } 2>/dev/null || ferma "ci sono piu' schede libere ($altre): rilanciare con TRUNK=<nome> davanti a bash"
      printf 'Scheda attaccata alle reti, per gli honeypot (%s): ' "${altre# }" >&2
      read -r trunk <&3 || true
      exec 3<&-
    fi
    [ -n "$trunk" ] && [ -d "/sys/class/net/$trunk" ] || ferma "la scheda ${trunk:-senza nome} non esiste"
  fi
  passo 2
  PASSO=3

  di "Scarico il collector da IPAM"
  command -v curl >/dev/null 2>&1 || ferma "manca curl"
  LAVORO="$(mktemp -d "${TMPDIR:-/var/tmp}/sonda-da-ipam.XXXXXX")"
  ipam --max-time 120 -o "$LAVORO/collector.tar.gz" "$BASE/pacchetto" || ferma "non riesco a scaricare il collector da IPAM"
  tar -xzf "$LAVORO/collector.tar.gz" -C "$LAVORO"
  di "Installo collector, Zeek e Suricata (10-15 minuti)"
  IPAM_PIN="$IPAM_PIN" ESPORTATORI_INIZIALI="$ESPORTATORI" ESCHE_TRUNK="$trunk" bash "$LAVORO/collector-traffico/installa.sh" --registra "$BASE" "$SCHEDA" "$NOME" \
    || ferma "l'installazione non e' riuscita (l'errore e' qui sopra)"
  echo
  di "Fatto. La sonda «$NOME» ($IP) si e' registrata in IPAM: la trovi nella pagina Traffico, fra le sonde."
}

principale() {
  command -v curl >/dev/null 2>&1 || { echo "FERMO: manca curl" >&2; exit 1; }
  case "$TIPO" in
    proxmox) su_proxmox ;;
    debian) su_debian ;;
    *) ferma "tipo di installazione sconosciuto: $TIPO" ;;
  esac
}
# Tutto lo script e' gia' stato letto quando parte: una scarica interrotta a meta' non esegue niente.
principale
