# Install the pending Windows updates (software only: drivers come with VMware Tools) through the Windows
# Update Agent API. Packer runs this a few times with a restart in between.
# The agent refuses to download or install for a remote session such as SSH (E_ACCESSDENIED), so the work runs
# as SYSTEM in a scheduled task, and this script waits for it and relays its log.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'
# Japanese text reaches Packer garbled in the console code page (CP932)
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if ($env:WINVM_WINDOWS_UPDATE -eq 'false') {
  Write-Host 'Windows Update skipped (windows_update = false)'
  exit 0
}

$taskName = 'winvm-windows-update'
$worker = 'C:\Windows\Temp\winvm-windows-update.ps1'
$log = 'C:\Windows\Temp\winvm-windows-update.log'

Set-Content -Path $worker -Encoding ascii -Value @'
$ErrorActionPreference = 'Stop'
$log = 'C:\Windows\Temp\winvm-windows-update.log'
function Write-Log($message) { Add-Content -Path $log -Encoding UTF8 -Value ('{0:HH:mm:ss} {1}' -f (Get-Date), $message) }
try {
  $session = New-Object -ComObject Microsoft.Update.Session
  Write-Log 'searching'
  $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Software'").Updates
  $updates = New-Object -ComObject Microsoft.Update.UpdateColl
  foreach ($update in $found) {
    if ($update.InstallationBehavior.CanRequestUserInput) { Write-Log "skip, needs user input: $($update.Title)"; continue }
    if (-not $update.EulaAccepted) { $update.AcceptEula() }
    Write-Log "update: $($update.Title)"
    [void]$updates.Add($update)
  }
  if ($updates.Count -gt 0) {
    $downloader = $session.CreateUpdateDownloader()
    $downloader.Updates = $updates
    Write-Log "download result: $($downloader.Download().ResultCode) (2 = succeeded)"
    $installer = $session.CreateUpdateInstaller()
    $installer.Updates = $updates
    $result = $installer.Install()
    for ($i = 0; $i -lt $updates.Count; $i++) {
      Write-Log "result $($result.GetUpdateResult($i).ResultCode): $($updates.Item($i).Title)"
    }
    Write-Log "install result: $($result.ResultCode) (2 = succeeded), reboot required: $($result.RebootRequired)"
  }
  Write-Log "DONE $($updates.Count) update(s)"
} catch {
  Write-Log "FAILED $($_.Exception.Message)"
}
'@

Remove-Item -Path $log -ErrorAction SilentlyContinue
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File $worker"
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

# Relay the worker's log until it writes its last line. A big cumulative update takes tens of minutes.
$deadline = (Get-Date).AddHours(2)
$shown = 0
$final = $null
while (-not $final) {
  Start-Sleep -Seconds 15
  # Read the task state before the log: a worker that ended before this check has written its last line by now
  $state = (Get-ScheduledTask -TaskName $taskName).State
  $result = (Get-ScheduledTaskInfo -TaskName $taskName).LastTaskResult
  $lines = @(if (Test-Path $log) { Get-Content -Path $log -Encoding UTF8 })
  $lines | Select-Object -Skip $shown | ForEach-Object { Write-Host $_ }
  $shown = $lines.Count
  $final = $lines | Where-Object { $_ -match '^\S+ (DONE|FAILED)' } | Select-Object -Last 1
  # 267011: the task has not run yet
  if (-not $final -and $state -notin 'Running', 'Queued' -and $result -ne 267011) {
    throw "Windows Update task stopped without finishing (state $state, result $result)"
  }
  if ((Get-Date) -gt $deadline) { throw 'Windows Update did not finish in 2 hours' }
}
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
Remove-Item -Path $worker
if ($final -match '^\S+ FAILED') { throw "Windows Update failed: $final" }
