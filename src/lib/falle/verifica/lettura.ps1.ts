/**
 * Lo script PowerShell della verifica (sola lettura: Get-*, Test-Path, Select-String; nessuna scrittura, nessuna
 * connessione verso altri). Restituisce un JSON compatto.
 */
export const SCRIPT_VERIFICA = String.raw`
$ErrorActionPreference='SilentlyContinue'
$r=@{}
$cv=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$r.build=[string]$cv.CurrentBuildNumber
$r.ubr=[int]$cv.UBR
$r.kb=@(Get-HotFix -EA 0 | ForEach-Object { $_.HotFixID })
$r.exchange=(Test-Path 'HKLM:\SOFTWARE\Microsoft\ExchangeServer\v15\Setup')
$ph=(Get-Command php.exe -EA 0).Source; if($ph){ $r.php=[string](& $ph -v 2>&1 | Select-Object -First 1) }
$jv=(Get-Command java.exe -EA 0).Source; if($jv){ $r.java=[string](& $jv -version 2>&1 | Select-Object -First 1) }
$r.sistema=[string](Get-CimInstance Win32_OperatingSystem).Caption
$r.iis=[bool](Get-Service W3SVC -EA 0)
$sw=@()
foreach($d in @("$env:windir\Microsoft.NET\Framework\v2.0.50727","$env:windir\Microsoft.NET\Framework64\v2.0.50727","$env:windir\Microsoft.NET\Framework\v4.0.30319","$env:windir\Microsoft.NET\Framework64\v4.0.30319","$env:windir\Microsoft.NET\assembly\GAC_32\System.Web","$env:windir\Microsoft.NET\assembly\GAC_64\System.Web","$env:windir\assembly\GAC_32\System.Web","$env:windir\assembly\GAC_64\System.Web")){
  foreach($f in @(Get-ChildItem -Path $d -Filter System.Web.dll -Recurse -EA 0 | Select-Object -First 6)){ $sw+=@{p=$f.DirectoryName;v=[string]$f.VersionInfo.FileVersionRaw} }
}
$r.systemWeb=$sw
$r.riavvio=(Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
$cartelle=@('C:\inetpub')
if($r.iis){ try{ Import-Module WebAdministration -EA 0; foreach($s in @(Get-Website -EA 0)){ $p=[Environment]::ExpandEnvironmentVariables($s.physicalPath); if($p -and ($cartelle -notcontains $p)){$cartelle+=$p} } }catch{} }
$lim=(Get-Date).AddDays(-14)
$fn=@()
foreach($c in $cartelle){ foreach($f in @(Get-ChildItem -Path $c -Recurse -File -Include *.aspx,*.ashx,*.asmx,*.asp,*.cshtml,*.config -EA 0 | Where-Object { $_.LastWriteTime -gt $lim -and $_.FullName -notmatch '\\inetpub\\(history|temp)\\' } | Select-Object -First 20)){ $fn+=@{p=$f.FullName;q=$f.LastWriteTime.ToString('yyyy-MM-dd HH:mm')} } }
$r.fileNuovi=$fn | Select-Object -First 20
$w=@(Get-CimInstance Win32_Process -Filter "Name='w3wp.exe'" | ForEach-Object { $_.ProcessId })
$r.figli=@(if($w.Count){ Get-CimInstance Win32_Process | Where-Object { $w -contains $_.ParentProcessId } | ForEach-Object { $_.Name } })
$r.defender=@(try{ Get-MpThreatDetection -EA 0 | Where-Object { $_.InitialDetectionTime -gt $lim } | Select-Object -First 200 | ForEach-Object { @{n=[string](Get-MpThreat -ThreatID $_.ThreatID -EA 0).ThreatName;q=$_.InitialDetectionTime.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss')} } }catch{})
$n=0
$logs=@(Get-ChildItem -Path 'C:\inetpub\logs\LogFiles' -Recurse -File -Filter *.log -EA 0 | Where-Object { $_.LastWriteTime -gt (Get-Date).AddDays(-3) } | Select-Object -First 30)
foreach($l in $logs){ $n+=@(Select-String -Path $l.FullName -Pattern '%22','%u2028','%E2%80%A8','%0a' -SimpleMatch -EA 0).Count }
$r.richieste=$n
$r | ConvertTo-Json -Depth 4 -Compress
`;

/** La lettura sui Linux (sola lettura): versioni di PHP e Java, se ci sono. */
export const COMANDO_LINUX = "echo \"PHP=$(php -v 2>/dev/null | head -n1)\"; echo \"JAVA=$(java -version 2>&1 | head -n1)\"; command -v java >/dev/null || echo JAVA=";
