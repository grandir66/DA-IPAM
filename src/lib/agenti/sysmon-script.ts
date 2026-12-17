/**
 * Sysmon sui Windows (Riccardo, 17/12/2026: «prevedi anche sysmon per arricchire i dati di sistema di windows da mandare a
 * wazuh e da interrogare», tavola approvata). Lo script fa tre cose: mette Sysmon, gli dà la nostra configurazione, e dice
 * al Wazuh di quel computer di mandarne gli eventi.
 *
 * Da dove arriva: su Windows 11 e Server 2025 aggiornati è una funzione di Windows (da febbraio 2026); altrove si scarica
 * da Microsoft, sul computer, e si controlla la firma: la licenza non permette di ridistribuirlo da qui.
 *
 * File senza import: serve anche a chi compone il comando da incollare.
 */

export const CANALE = "Microsoft-Windows-Sysmon/Operational";
export const URL_SYSMON = "https://download.sysinternals.com/files/Sysmon.zip";

/**
 * Cosa registra: programmi avviati, connessioni in uscita, nomi cercati, avvio automatico. Niente contenuto dei file né
 * appunti. I browser verso il web non si registrano come connessioni (sarebbero la gran parte): restano i nomi cercati.
 */
export const CONFIGURAZIONE = `<Sysmon schemaversion="4.50">
  <HashAlgorithms>SHA256</HashAlgorithms>
  <DnsLookup>False</DnsLookup>
  <EventFiltering>
    <RuleGroup name="" groupRelation="or"><ProcessCreate onmatch="exclude">
      <ParentImage condition="end with">\\ossec-agent\\wazuh-agent.exe</ParentImage>
      <Image condition="is">C:\\Windows\\System32\\conhost.exe</Image>
      <Image condition="end with">\\SearchProtocolHost.exe</Image>
      <Image condition="end with">\\SearchFilterHost.exe</Image>
      <Image condition="end with">\\backgroundTaskHost.exe</Image>
      <Image condition="end with">\\RuntimeBroker.exe</Image>
      <CommandLine condition="contains"> --type=renderer</CommandLine>
      <CommandLine condition="contains"> --type=utility</CommandLine>
      <CommandLine condition="contains"> --type=gpu-process</CommandLine>
      <CommandLine condition="contains"> --type=crashpad-handler</CommandLine>
    </ProcessCreate></RuleGroup>
    <RuleGroup name="" groupRelation="or"><NetworkConnect onmatch="exclude">
      <Initiated condition="is">false</Initiated>
      <DestinationIp condition="begin with">127.</DestinationIp>
      <DestinationIp condition="is">0:0:0:0:0:0:0:1</DestinationIp>
      <DestinationPort condition="is">53</DestinationPort>
      <Image condition="end with">\\ossec-agent\\wazuh-agent.exe</Image>
      <Rule groupRelation="and"><Image condition="contains any">\\chrome.exe;\\msedge.exe;\\firefox.exe;\\brave.exe;\\msedgewebview2.exe</Image><DestinationPort condition="is">443</DestinationPort></Rule>
      <Rule groupRelation="and"><Image condition="contains any">\\chrome.exe;\\msedge.exe;\\firefox.exe;\\brave.exe;\\msedgewebview2.exe</Image><DestinationPort condition="is">80</DestinationPort></Rule>
    </NetworkConnect></RuleGroup>
    <RuleGroup name="" groupRelation="or"><DnsQuery onmatch="exclude">
      <QueryName condition="end with">.arpa</QueryName>
      <QueryName condition="is">localhost</QueryName>
      <QueryName condition="is">wpad</QueryName>
    </DnsQuery></RuleGroup>
    <RuleGroup name="" groupRelation="or"><RegistryEvent onmatch="include">
      <TargetObject condition="contains">\\CurrentVersion\\Run</TargetObject>
      <TargetObject condition="contains">\\CurrentVersion\\Policies\\Explorer\\Run</TargetObject>
      <TargetObject condition="contains">\\CurrentVersion\\Winlogon\\Shell</TargetObject>
      <TargetObject condition="contains">\\CurrentVersion\\Winlogon\\Userinit</TargetObject>
      <TargetObject condition="contains">\\CurrentVersion\\Image File Execution Options</TargetObject>
      <TargetObject condition="end with">\\ServiceDll</TargetObject>
      <TargetObject condition="end with">\\ImagePath</TargetObject>
    </RegistryEvent></RuleGroup>
    <RuleGroup name="" groupRelation="or"><FileCreate onmatch="include">
      <TargetFilename condition="contains">\\Start Menu\\Programs\\Startup\\</TargetFilename>
      <TargetFilename condition="begin with">C:\\Windows\\System32\\Tasks\\</TargetFilename>
    </FileCreate></RuleGroup>
    <RuleGroup name="" groupRelation="or"><WmiEvent onmatch="include"><Operation condition="is">Created</Operation></WmiEvent></RuleGroup>
    <RuleGroup name="" groupRelation="or"><ProcessTerminate onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><FileCreateTime onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><DriverLoad onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><ImageLoad onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><CreateRemoteThread onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><RawAccessRead onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><ProcessAccess onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><PipeEvent onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><FileCreateStreamHash onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><FileDelete onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><ClipboardChange onmatch="include" /></RuleGroup>
    <RuleGroup name="" groupRelation="or"><ProcessTampering onmatch="include" /></RuleGroup>
  </EventFiltering>
</Sysmon>`;

/** Aggiunge il canale a `ossec.conf` dopo averne fatto una copia; se Wazuh non riparte rimette quella di prima. */
const AGGANCIO_WAZUH = `
function Aggancia-Wazuh([string]$dir) {
  $f = Join-Path $dir 'ossec.conf'
  $c = [IO.File]::ReadAllText($f)
  $comune = Join-Path (Join-Path $dir 'shared') 'agent.conf'
  if ($c.Contains('${CANALE}') -or ((Test-Path $comune) -and [IO.File]::ReadAllText($comune).Contains('${CANALE}'))) { Di 'WAZUH_GIA_AGGANCIATO'; return $true }
  $fine = $c.LastIndexOf('</ossec_config>')
  if ($fine -lt 0) { Di 'ERROR: ossec.conf senza chiusura, non toccato'; return $false }
  $blocco = "  <localfile>\`r\`n    <location>${CANALE}</location>\`r\`n    <log_format>eventchannel</log_format>\`r\`n  </localfile>\`r\`n"
  Copy-Item $f "$f.bak-sysmon" -Force
  [IO.File]::WriteAllText($f, $c.Insert($fine, $blocco))
  Restart-Service WazuhSvc -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 5
  $s = Get-Service WazuhSvc -ErrorAction SilentlyContinue
  if ($s -and $s.Status -eq 'Running') { Di 'WAZUH_AGGANCIATO'; return $true }
  Copy-Item "$f.bak-sysmon" $f -Force
  Start-Service WazuhSvc -ErrorAction SilentlyContinue
  Di 'ERROR: Wazuh non riparte con gli eventi di Sysmon, configurazione di prima rimessa'
  return $false
}`;

const INSTALLA = `
function Installa-Sysmon {
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $admin) { Di 'ERROR: serve PowerShell aperto come amministratore'; return 5 }
  $wazuh = @("\${env:ProgramFiles(x86)}\\ossec-agent", "$env:ProgramFiles\\ossec-agent") | Where-Object { Test-Path "$_\\ossec.conf" } | Select-Object -First 1
  if (-not $wazuh) { Di 'ERROR: prima serve Wazuh, senza gli eventi resterebbero sul computer'; return 6 }
  $lavoro = Join-Path $env:ProgramData 'DA-IPAM\\sysmon'
  New-Item -ItemType Directory -Force -Path $lavoro | Out-Null
  $cfg = Join-Path $lavoro 'config.xml'
  [IO.File]::WriteAllText($cfg, $configurazione)

  # C'è già: si aggiorna solo la configurazione
  $servizio = Get-Service Sysmon64, Sysmon64a, Sysmon -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($servizio) {
    $p = (Get-ItemProperty "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\$($servizio.Name)").ImagePath
    $exe = [Environment]::ExpandEnvironmentVariables(($p -replace '^"([^"]+)".*$', '$1'))
    Di "SYSMON_GIA_PRESENTE $exe"
    if ($servizio.Status -ne 'Running') { Start-Service $servizio.Name -ErrorAction SilentlyContinue }
    $o = & $exe -accepteula -c $cfg 2>&1 | Out-String
  } else {
    $exe = $null
    $f = Get-WindowsOptionalFeature -Online -FeatureName Sysmon -ErrorAction SilentlyContinue
    if ($f) {
      Di 'ORIGINE=funzione di Windows'
      if ("$($f.State)" -ne 'Enabled') {
        $e = Enable-WindowsOptionalFeature -Online -FeatureName Sysmon -NoRestart -ErrorAction SilentlyContinue
        if ($e -and $e.RestartNeeded) { Di 'RIAVVIO_RICHIESTO' }
      }
      $exe = @("$env:windir\\System32\\Sysmon.exe", "$env:windir\\Sysmon.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
      if (-not $exe) { $k = Get-Command sysmon.exe -ErrorAction SilentlyContinue; if ($k) { $exe = $k.Source } }
      if (-not $exe) { Di 'ERROR: la funzione Sysmon e accesa ma non pronta, serve un riavvio di Windows e poi Riprova'; return 7 }
    } else {
      Di 'ORIGINE=scaricato da Microsoft'
      $zip = Join-Path $lavoro 'Sysmon.zip'
      $qui = Join-Path $lavoro 'pacchetto'
      try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri '${URL_SYSMON}' -OutFile $zip -UseBasicParsing
        if (Test-Path $qui) { Remove-Item $qui -Recurse -Force }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $qui)
      } catch { Di "ERROR: Sysmon non scaricato da Microsoft: $($_.Exception.Message)"; return 1 }
      $nome = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'Sysmon64a.exe' } elseif ([Environment]::Is64BitOperatingSystem) { 'Sysmon64.exe' } else { 'Sysmon.exe' }
      $exe = Join-Path $qui $nome
      $firma = Get-AuthenticodeSignature $exe
      if ("$($firma.Status)" -ne 'Valid' -or $firma.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { Di "ERROR: firma di Sysmon non valida ($($firma.Status)), non installato"; return 8 }
    }
    $o = & $exe -accepteula -i $cfg 2>&1 | Out-String
  }
  $uscita = $LASTEXITCODE
  $o -split '\\r?\\n' | Where-Object { $_.Trim() } | Select-Object -Last 12 | ForEach-Object { Di $_.Trim() }
  if ($uscita -ne 0) { Di "ERROR: Sysmon ha risposto con errore $uscita"; return 9 }
  Start-Sleep -Seconds 3
  $servizio = Get-Service Sysmon64, Sysmon64a, Sysmon -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
  if (-not $servizio) { Di 'ERROR: Sysmon installato ma il servizio non parte'; return 2 }
  if (-not (Aggancia-Wazuh $wazuh)) { return 10 }
  Di 'SYSMON_INSTALLATO_E_ATTIVO'
  return 0
}`;

const DI = (log: string | null) => `$ErrorActionPreference = 'Continue'
function Di([string]$t) { Write-Host $t${log ? `; Add-Content -Path '${log}' -Value $t` : ""} }`;

const TESTA = (log: string | null) => `${DI(log)}
$configurazione = @'
${CONFIGURAZIONE}
'@
${AGGANCIO_WAZUH}
${INSTALLA}`;

/** Lo script che IPAM lancia via WinRM: il codice d'uscita è nell'ultima riga. */
export function scriptSysmon(log: string): string {
  if (!/^[A-Za-z]:\\[\w\\.-]+$/.test(log)) throw new Error("percorso del registro non valido");
  return `New-Item -ItemType Directory -Force -Path (Split-Path '${log}') | Out-Null
${TESTA(log)}
$codice = @(Installa-Sysmon)[-1]
Di "EXIT_CODE=$codice"
exit $codice`;
}

/** Lo stesso da incollare in PowerShell: un blocco solo, e non chiude la finestra. */
export function comandoSysmon(): string {
  return `& {\n${TESTA(null)}\n$codice = @(Installa-Sysmon)[-1]\nif ($codice -eq 0) { 'Fatto: Sysmon registra e Wazuh manda gli eventi.' } else { "Non riuscito (codice $codice): leggi la riga ERROR qui sopra." }\n}\n`;
}

/** I Windows dove Sysmon è una funzione del sistema, dalla build: 11 dalla 26100, Server 2025. */
export function origineSysmon(sistema: string | null): "funzione" | "scaricato" {
  return /windows 11|server 2025/i.test(sistema ?? "") ? "funzione" : "scaricato";
}
