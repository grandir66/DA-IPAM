/**
 * Script di install dell'AGENTE Wazuh per Linux / macOS (equivalente del
 * "Deploy new agent" del dashboard Wazuh). Punta al manager configurato
 * (getWazuhConfig). L'agente auto-arruola via authd :1515 e connette via :1514.
 *
 * Linux: repo apt/yum/dnf/zypper + `WAZUH_MANAGER` → installa l'ultima 4.x
 * (come il dashboard). macOS: .pkg versionato (≤ manager, così non va in 403
 * come l'URL MSI generico su Windows).
 */

/** Versione pkg macOS pinnata (≤ manager da-wazuh). */
const WAZUH_MACOS_PKG_VERSION = "4.14.5-1";
/** URL MSI Windows VERSIONATO (l'URL generico wazuh-agent.msi → 403). */
export const WAZUH_WIN_MSI_VERSIONE = "4.14.5-1";
const msiUrl = (v: string) => `https://packages.wazuh.com/4.x/windows/wazuh-agent-${v}.msi`;
/** Gruppi per `WAZUH_AGENT_GROUP`: nomi separati da virgola, niente che possa uscire dagli apici di uno script. */
const GRUPPI_RE = /^[A-Za-z0-9._-]{1,64}(,[A-Za-z0-9._-]{1,64}){0,15}$/;
const VERSIONE_RE = /^\d{1,2}\.\d{1,3}\.\d{1,3}-\d{1,3}$/;

export interface OpzioniAgente {
  /** Uno o più gruppi separati da virgola (18/12/2026); senza, `default` come prima. */
  gruppi?: string;
  /** Versione del pacchetto MSI («4.14.5-1»): quella del server se la si conosce, altrimenti quella fissa. */
  versione?: string | null;
}

/** Controlla gruppi e versione prima che finiscano in uno script; lancia se non vanno. */
export function controllaOpzioni(o: OpzioniAgente = {}): { gruppi: string; versione: string } {
  const gruppi = o.gruppi ?? "default";
  if (!GRUPPI_RE.test(gruppi)) throw new Error(`Gruppi Wazuh non validi: ${gruppi}`);
  const versione = o.versione ?? WAZUH_WIN_MSI_VERSIONE;
  if (!VERSIONE_RE.test(versione)) throw new Error(`Versione Wazuh non valida: ${versione}`);
  return { gruppi, versione };
}

// hostname (con dot) o IPv4 — no injection nello script.
const SAFE_MANAGER_RE =
  /^(?:(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?|(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d))$/;

export type WazuhAgentPlatform = "linux" | "macos" | "windows";

export function isWazuhAgentPlatform(p: string): p is WazuhAgentPlatform {
  return p === "linux" || p === "macos" || p === "windows";
}

export function buildWazuhAgentScript(
  platform: WazuhAgentPlatform,
  managerHost: string,
  managerIp?: string,
  opzioni: OpzioniAgente = {},
): string {
  const { gruppi, versione } = controllaOpzioni(opzioni);
  const mgr = managerHost.trim();
  if (!SAFE_MANAGER_RE.test(mgr)) {
    throw new Error(`Manager Wazuh non valido: ${managerHost}`);
  }
  const ip = (managerIp ?? "").trim();
  const isIp = (s: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s);
  // Se il manager è un hostname e ne conosciamo l'IP, aggiungiamo /etc/hosts sul
  // target: molti host lab non risolvono i nomi domarc.it → l'agente installa ma
  // logga "Could not resolve hostname" e non si connette. Idempotente.
  const hostsFix =
    ip && ip !== mgr && isIp(ip) && !isIp(mgr)
      ? `if ! grep -q '${mgr}' /etc/hosts 2>/dev/null; then echo '${ip} ${mgr}' >> /etc/hosts; fi\n`
      : "";
  // Equivalente per Windows (hosts di sistema), stesso scopo.
  const hostsFixPs =
    ip && ip !== mgr && isIp(ip) && !isIp(mgr)
      ? `$hp = "$env:WINDIR\\System32\\drivers\\etc\\hosts"\nif (-not (Select-String -Path $hp -Pattern ([regex]::Escape('${mgr}')) -Quiet)) { Add-Content -Path $hp -Value '${ip} ${mgr}' }\n`
      : "";

  if (platform === "windows") {
    return `# Wazuh Agent (Windows) — manager ${mgr}
# Esegui in PowerShell come Amministratore.
$ErrorActionPreference = 'Stop'
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor 3072
${hostsFixPs}$msi = "$env:TEMP\\wazuh-agent.msi"
Write-Host '>>> Download MSI'
Invoke-WebRequest -Uri '${msiUrl(versione)}' -OutFile $msi -UseBasicParsing
Write-Host '>>> Installazione silenziosa'
$p = Start-Process msiexec.exe -Wait -PassThru -ArgumentList ('/i', $msi, '/qn', 'WAZUH_MANAGER=${mgr}', 'WAZUH_AGENT_GROUP=${gruppi}')
if ($p.ExitCode -ne 0) { throw "msiexec exit $($p.ExitCode)" }
Remove-Item $msi -Force -ErrorAction SilentlyContinue
Start-Service WazuhSvc -ErrorAction SilentlyContinue
Write-Host ">>> OK - Wazuh agent installato, manager ${mgr}. Comparira' in da-wazuh entro ~1 min."
`;
  }

  if (platform === "macos") {
    return `#!/bin/sh
# Wazuh Agent (macOS) — manager ${mgr}
set -e
if [ "$(id -u)" -ne 0 ]; then echo "Esegui come root: sudo sh questo-script.sh"; exit 1; fi
${hostsFix}ARCH=$(uname -m)
if [ "$ARCH" = "arm64" ]; then
  PKG="wazuh-agent-${WAZUH_MACOS_PKG_VERSION}.arm64.pkg"
else
  PKG="wazuh-agent-${WAZUH_MACOS_PKG_VERSION}.intel64.pkg"
fi
echo ">>> Download $PKG"
curl -so /tmp/wazuh-agent.pkg "https://packages.wazuh.com/4.x/macos/$PKG"
echo "WAZUH_MANAGER='${mgr}'" > /tmp/wazuh_envs
echo "WAZUH_AGENT_GROUP='${gruppi}'" >> /tmp/wazuh_envs
echo ">>> Install"
installer -pkg /tmp/wazuh-agent.pkg -target /
rm -f /tmp/wazuh-agent.pkg /tmp/wazuh_envs
/Library/Ossec/bin/wazuh-control start
echo ">>> OK — agente installato, manager ${mgr}. Comparira' in da-wazuh entro ~1 min."
`;
  }

  // Linux: apt / yum / dnf / zypper. Installa l'ultima 4.x (come il dashboard).
  return `#!/bin/sh
# Wazuh Agent (Linux) — manager ${mgr}
set -e
if [ "$(id -u)" -ne 0 ]; then echo "Esegui come root/sudo"; exit 1; fi
MGR='${mgr}'
${hostsFix}if command -v apt-get >/dev/null 2>&1; then
  echo ">>> APT"
  if ! command -v curl >/dev/null 2>&1 || ! command -v gpg >/dev/null 2>&1; then apt-get update && apt-get install -y curl gnupg; fi
  curl -s https://packages.wazuh.com/key/GPG-KEY-WAZUH | gpg --no-default-keyring --keyring gnupg-ring:/usr/share/keyrings/wazuh.gpg --import
  chmod 644 /usr/share/keyrings/wazuh.gpg
  echo "deb [signed-by=/usr/share/keyrings/wazuh.gpg] https://packages.wazuh.com/4.x/apt/ stable main" > /etc/apt/sources.list.d/wazuh.list
  apt-get update
  # Recupera uno stato dpkg interrotto (E: dpkg was interrupted) da operazioni apt
  # precedenti sull'host, altrimenti apt-get install rifiuta di procedere. Non
  # distruttivo: completa solo i configure lasciati a metà.
  dpkg --configure -a || true
  apt-get install -f -y || true
  WAZUH_MANAGER="$MGR" WAZUH_AGENT_GROUP='${gruppi}' apt-get install -y wazuh-agent
elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then
  echo ">>> YUM/DNF"
  rpm --import https://packages.wazuh.com/key/GPG-KEY-WAZUH
  cat > /etc/yum.repos.d/wazuh.repo <<'REPO'
[wazuh]
gpgcheck=1
gpgkey=https://packages.wazuh.com/key/GPG-KEY-WAZUH
enabled=1
name=Wazuh repository
baseurl=https://packages.wazuh.com/4.x/yum/
protect=1
REPO
  if command -v dnf >/dev/null 2>&1; then PM=dnf; else PM=yum; fi
  WAZUH_MANAGER="$MGR" WAZUH_AGENT_GROUP='${gruppi}' $PM install -y wazuh-agent
elif command -v zypper >/dev/null 2>&1; then
  echo ">>> ZYPPER"
  rpm --import https://packages.wazuh.com/key/GPG-KEY-WAZUH
  cat > /etc/zypp/repos.d/wazuh.repo <<'REPO'
[wazuh]
gpgcheck=1
gpgkey=https://packages.wazuh.com/key/GPG-KEY-WAZUH
enabled=1
name=Wazuh repository
baseurl=https://packages.wazuh.com/4.x/yum/
REPO
  WAZUH_MANAGER="$MGR" WAZUH_AGENT_GROUP='${gruppi}' zypper --non-interactive install wazuh-agent
else
  echo "Package manager non supportato (apt/yum/dnf/zypper)"; exit 1
fi
systemctl daemon-reload 2>/dev/null || true
systemctl enable wazuh-agent 2>/dev/null || true
systemctl start wazuh-agent 2>/dev/null || service wazuh-agent start 2>/dev/null || true
echo ">>> OK — Wazuh agent installato, manager $MGR. Comparira' in da-wazuh entro ~1 min."
`;
}

/**
 * In coda allo script mandato da IPAM (Linux e Mac). L'agente si registra col nome che il computer ha in IPAM: due macchine
 * con lo stesso hostname («pbs», 17/12/2026) sul server sono un doppione, e la seconda viene rifiutata ogni minuto per
 * sempre. Solo se non è ancora registrato: una registrazione buona non si tocca. Poi dice a chi punta e cosa risponde.
 */
export function registraColNome(platform: "linux" | "macos", nome: string | null): string {
  const base = platform === "macos" ? "/Library/Ossec" : "/var/ossec";
  const buono = nome && /^[A-Za-z0-9][A-Za-z0-9._-]{1,62}$/.test(nome) && !/^[\d.]+$/.test(nome) ? nome : null;
  const rinomina = buono === null ? "" : `if [ ! -s "$B/etc/client.keys" ]; then
  C="$B/etc/ossec.conf"
  T=$(mktemp)
  if grep -q '<agent_name>' "$C"; then sed 's#<agent_name>.*</agent_name>#<agent_name>${buono}</agent_name>#' "$C" > "$T"
  elif grep -q '<enrollment>' "$C"; then awk '{print} /<enrollment>/ && !f {print "      <agent_name>${buono}</agent_name>"; f=1}' "$C" > "$T"
  else awk '/<\\/client>/ && !f {print "    <enrollment>"; print "      <enabled>yes</enabled>"; print "      <agent_name>${buono}</agent_name>"; print "    </enrollment>"; f=1} {print}' "$C" > "$T"; fi
  if [ -s "$T" ]; then cat "$T" > "$C"; fi
  rm -f "$T"
  # Con systemd si passa da lui: wazuh-control da solo ferma il servizio e non lo fa ripartire.
  if command -v systemctl >/dev/null 2>&1; then systemctl restart wazuh-agent; else "$B/bin/wazuh-control" restart; fi >/dev/null 2>&1 || true
  echo ">>> Registrazione col nome ${buono}"
fi
`;
  return `
B='${base}'
${rinomina}sleep 15
echo "MANAGER_ATTUALE=$(sed -n 's#.*<address>\\(.*\\)</address>.*#\\1#p' "$B/etc/ossec.conf" | head -1)"
tail -40 "$B/logs/ossec.log" 2>/dev/null | grep 'ERROR' | tail -2 || true
`;
}

/**
 * Lo script da incollare in un terminale: passa da un file, così un errore non chiude la finestra di chi lo lancia e niente
 * legge dallo stdin il resto dello script. Da root non chiede sudo (su Proxmox e Debian spesso non c'è).
 */
export function comandoDaIncollare(platform: WazuhAgentPlatform, script: string): string {
  if (platform === "windows") return `& {\n${script.trimEnd()}\n}\n`;
  return `F=$(mktemp) && cat > "$F" <<'FINE_WAZUH'\n${script.trimEnd()}\nFINE_WAZUH\nif [ "$(id -u)" -eq 0 ]; then sh "$F"; else sudo sh "$F"; fi; rm -f "$F"\n`;
}

/**
 * Script di avvio per una GPO (Configurazione computer › Script › Avvio), 18/12/2026: gira a ogni accensione, quindi esce
 * subito se il servizio c'è già; altrimenti è lo stesso script di «Copia comando» per Windows, coi gruppi dentro.
 */
export function buildWazuhGpoScript(managerHost: string, managerIp: string | undefined, gruppi: string, versione?: string | null): string {
  const corpo = buildWazuhAgentScript("windows", managerHost, managerIp, { gruppi, versione });
  return `# Script di avvio GPO — Wazuh Agent, gruppi ${gruppi}
# Idempotente: se il servizio WazuhSvc esiste già non fa niente.
if (Get-Service WazuhSvc -ErrorAction SilentlyContinue) { exit 0 }
${corpo}`;
}

/**
 * Le righe per un'app Win32 di Intune, col file `wazuh-agent-<versione>.msi` dentro il pacchetto `.intunewin` (18/12/2026).
 * Niente password di registrazione: il server non la usa.
 */
export function righeIntune(managerHost: string, gruppi: string, versione?: string | null): { msi: string; installa: string; disinstalla: string; rilevamento: string; fileRilevamento: string } {
  const o = controllaOpzioni({ gruppi, versione });
  const mgr = managerHost.trim();
  if (!SAFE_MANAGER_RE.test(mgr)) throw new Error(`Manager Wazuh non valido: ${managerHost}`);
  const msi = `wazuh-agent-${o.versione}.msi`;
  return {
    msi,
    installa: `msiexec /i "${msi}" /qn WAZUH_MANAGER="${mgr}" WAZUH_AGENT_GROUP="${o.gruppi}"`,
    disinstalla: `msiexec /x "${msi}" /qn`,
    rilevamento: `if (Get-Service WazuhSvc -ErrorAction SilentlyContinue) { Write-Output "Wazuh installato"; exit 0 } else { exit 1 }`,
    fileRilevamento: "C:\\Program Files (x86)\\ossec-agent\\wazuh-agent.exe",
  };
}
