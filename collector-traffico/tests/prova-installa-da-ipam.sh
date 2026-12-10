#!/bin/bash
# Prova dell'installazione dal comando di IPAM (10/12/2026) con un IPAM finto: un server HTTPS di questa prova, sulla
# macchina stessa. Non crea VM e non installa niente: lo script del nodo si ferma al primo controllo (qui non c'e'
# Proxmox), e proprio quello si guarda. Verifica che:
#   - con l'impronta della chiave sbagliata non si scarica e non si manda niente (--pinnedpubkey);
#   - un errore dice a IPAM il passo in cui e' nato;
#   - i gettoni della sonda arrivano a IPAM ma non compaiono in `ps` ne' in cio' che lo script stampa.
# Uso:  bash collector-traffico/tests/prova-installa-da-ipam.sh        (serve python3, openssl, curl; mai su un nodo Proxmox)
set -u
QUI="$(cd "$(dirname "$0")/.." && pwd)"
command -v qm >/dev/null 2>&1 && { echo "Questo e' un nodo Proxmox: la prova non si lancia qui."; exit 2; }
T="$(mktemp -d "${TMPDIR:-/tmp}/provaipam.XXXXXX")"; ROTTE=0; SERVER=""
pulisci() { [ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null; rm -rf "$T"; }
trap pulisci EXIT
ok() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "ROTTA $1: atteso «$3», visto «$2»"; ROTTE=$((ROTTE + 1)); fi; }

# --- l'IPAM finto: annota ogni richiesta, risponde come quello vero dove serve
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=ipam-finto" -keyout "$T/chiave.pem" -out "$T/cert.pem" 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=altro" -keyout "$T/altra-chiave.pem" -out "$T/altro-cert.pem" 2>/dev/null
pin() { echo "sha256//$(openssl x509 -in "$1" -pubkey -noout | openssl pkey -pubin -outform der 2>/dev/null | openssl dgst -sha256 -binary | openssl base64)"; }
PIN="$(pin "$T/cert.pem")"; PIN_SBAGLIATO="$(pin "$T/altro-cert.pem")"
cat > "$T/ipam.py" <<'PY'
import http.server, json, ssl, sys, time
cartella, porta = sys.argv[1], int(sys.argv[2])
class Finto(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def annota(self, corpo=""):
        with open(cartella + "/richieste.log", "a") as f:
            f.write(json.dumps({"metodo": self.command, "percorso": self.path, "corpo": corpo}) + "\n")
    def rispondi(self, stato, corpo):
        dati = json.dumps(corpo).encode()
        self.send_response(stato); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(dati))); self.end_headers(); self.wfile.write(dati)
    def do_GET(self):
        self.annota(); self.rispondi(401 if self.path == "/v1/stato" else 200, {})
    def do_POST(self):
        corpo = self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode()
        self.annota(corpo)
        if self.path.endswith("/registra"):
            time.sleep(3)  # il tempo di guardare `ps` mentre curl e' vivo
            if "/SCADUTO/" in self.path: return self.rispondi(404, {"error": "Non trovato"})
            return self.rispondi(201, {"registrata": True})
        self.rispondi(200, {"ok": True})
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(cartella + "/cert.pem", cartella + "/chiave.pem")
s = http.server.ThreadingHTTPServer(("127.0.0.1", porta), Finto); s.socket = ctx.wrap_socket(s.socket, server_side=True)
open(cartella + "/pronto", "w").close(); s.serve_forever()
PY
PORTA=$((20000 + RANDOM % 20000))
python3 "$T/ipam.py" "$T" "$PORTA" & SERVER=$!
for _ in $(seq 1 50); do [ -e "$T/pronto" ] && break; sleep 0.1; done
[ -e "$T/pronto" ] || { echo "L'IPAM finto non parte."; exit 2; }
BASE="https://127.0.0.1:$PORTA/api/traffico/sonde/invito"
richieste() { if [ -f "$T/richieste.log" ]; then grep -c "$1" "$T/richieste.log" || true; else echo 0; fi; }

# --- lo script del nodo, riempito come lo riempie IPAM
riempi() { # <pin> <codice> > script
  cat > "$T/dati" <<DATI
IPAM_URL='https://127.0.0.1:$PORTA'
IPAM_PIN='$1'
CODICE='$2'
TIPO='proxmox'
NOME='Sonda di prova'
INDIRIZZO='192.0.2.10/24'
GATEWAY='192.0.2.1'
VLAN_FUORI='16'
ESPORTATORI=''
DATI
  awk -v f="$T/dati" '$0=="# @DATI_INVITO@"{while ((getline riga < f) > 0) print riga; close(f); next} {print}' "$QUI/proxmox/installa-da-ipam.sh"
}
riempi "$PIN" ABCD-EFGH-JKLM > "$T/buono.sh"; riempi "$PIN_SBAGLIATO" WXYZ-2345-6789 > "$T/sbagliato.sh"
ok "il modello ha il segno dei dati, una volta" "$(grep -c '^# @DATI_INVITO@$' "$QUI/proxmox/installa-da-ipam.sh")" 1
bash -n "$T/buono.sh"; ok "lo script riempito e' bash valido" "$?" 0

SI=1 bash "$T/buono.sh" < /dev/null > "$T/uscita-buono" 2>&1; ok "fuori da un nodo Proxmox lo script si ferma" "$?" 1
ok "e dice FERMO col motivo" "$(grep -c '^FERMO: ' "$T/uscita-buono")" 1
ok "l'errore arriva a IPAM col passo in cui e' nato" "$(grep 'ABCD-EFGH-JKLM/passo' "$T/richieste.log" | grep -c '\\"passo\\":2,\\"errore\\":')" 1

SI=1 bash "$T/sbagliato.sh" < /dev/null > "$T/uscita-sbagliato" 2>&1; ok "con l'impronta sbagliata lo script si ferma" "$?" 1
ok "a un server con un'altra chiave non arriva niente" "$(richieste WXYZ-2345-6789)" 0
curl -fsSk --pinnedpubkey "$PIN_SBAGLIATO" --max-time 10 -o "$T/scaricato" "$BASE/WXYZ-2345-6789/pacchetto" 2>/dev/null
ok "con l'impronta sbagliata non si scarica" "$([ -s "$T/scaricato" ] && echo scaricato || echo niente)" niente
curl -fsSk --pinnedpubkey "$PIN" --max-time 10 -o "$T/scaricato" "$BASE/ABCD-EFGH-JKLM/pacchetto" 2>/dev/null
ok "con quella giusta si'" "$([ -s "$T/scaricato" ] && echo scaricato || echo niente)" scaricato

# --- la registrazione: i gettoni arrivano a IPAM e non si vedono altrove
mkdir "$T/conf"; cp "$T/altro-cert.pem" "$T/conf/cert.pem"
G1="gettone-LETTURA-di-prova-$RANDOM$RANDOM"; G2="gettone-SCRITTURA-di-prova-$RANDOM$RANDOM"
printf '%s\n' "$G1" > "$T/conf/gettone"; printf '%s\n' "$G2" > "$T/conf/gettone-scrittura"
registra() { # <pin> <codice>
  COLLECTOR_CONF="$T/conf" COLLECTOR_PORTA="$PORTA" COLLECTOR_INDIRIZZO=192.0.2.10 IPAM_PIN="$1" TMPDIR="$T" \
    bash "$QUI/registra-da-ipam.sh" "$BASE/$2"
}
: > "$T/ps"
registra "$PIN" REGI-STRA-2345 > "$T/uscita-registra" 2>&1 & R=$!
while kill -0 "$R" 2>/dev/null; do ps -eo args >> "$T/ps" 2>/dev/null || ps ax -o command >> "$T/ps"; sleep 0.2; done
wait "$R"; ok "la registrazione riesce" "$?" 0
ok "ps ha visto curl al lavoro" "$([ "$(grep -c 'REGI-STRA-2345/registra' "$T/ps")" -gt 0 ] && echo si || echo no)" si
ok "i gettoni non compaiono in ps" "$(grep -c -e "$G1" -e "$G2" "$T/ps")" 0
ok "i gettoni non compaiono in cio' che lo script stampa" "$(grep -c -e "$G1" -e "$G2" "$T/uscita-registra")" 0
CORPO="$(grep 'REGI-STRA-2345/registra' "$T/richieste.log")"
ok "a IPAM arrivano i due gettoni" "$(printf '%s' "$CORPO" | grep -c "$G1.*$G2")" 1
IMPRONTA="$(openssl x509 -in "$T/conf/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)"
ok "e l'impronta del certificato della sonda" "$(printf '%s' "$CORPO" | grep -c "$IMPRONTA")" 1
ok "e l'indirizzo che la sonda dice di avere" "$(printf '%s' "$CORPO" | grep -c '192.0.2.10')" 1
ok "prima di registrarsi dice il passo 3" "$(grep 'REGI-STRA-2345/passo' "$T/richieste.log" | grep -c '\\"passo\\":3')" 1
ok "non resta nessun file coi gettoni" "$(grep -rl -e "$G1" -e "$G2" "$T" 2>/dev/null | grep -v -e /conf/ -e richieste.log | wc -l | tr -d ' ')" 0

registra "$PIN" SCADUTO > "$T/uscita-scaduto" 2>&1; ok "un codice che non vale piu': la registrazione fallisce" "$?" 1
ok "e lo dice" "$(grep -c 'il codice non vale piu' "$T/uscita-scaduto")" 1
registra "$PIN_SBAGLIATO" PINS-BAGL-2345 > "$T/uscita-pin" 2>&1; ok "con l'impronta sbagliata la sonda non si registra" "$?" 1
ok "e i gettoni non partono" "$(richieste PINS-BAGL-2345)" 0

echo; [ "$ROTTE" = 0 ] && echo "Tutto a posto." || echo "$ROTTE controlli rotti."
exit "$ROTTE"
