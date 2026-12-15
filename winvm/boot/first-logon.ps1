# Runs at the first logon of the golden build: bring up the network and OpenSSH so Packer can connect.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Start-Transcript -Path C:\Windows\Temp\winvm-first-logon.log
try {
  # Stop Store auto-updates before the network comes up. Apps updated per user during the build make
  # sysprep fail. prepare-sysprep.ps1 removes this policy again.
  New-Item -Path HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore -Force | Out-Null
  Set-ItemProperty -Path HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore -Name AutoDownload -Value 2 -Type DWord
  # Updates during the build come from windows-update.ps1 alone: Windows' own automatic updates restart the VM
  # under a running provisioner. prepare-sysprep.ps1 removes this policy again.
  New-Item -Path HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU -Force | Out-Null
  Set-ItemProperty -Path HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU -Name NoAutoUpdate -Value 1 -Type DWord

  Write-Host 'Install vmxnet3 driver'
  pnputil /add-driver (Join-Path $PSScriptRoot '*.inf') /install
  if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 3010) { throw "pnputil failed: $LASTEXITCODE" }

  Write-Host 'Wait for network'
  $deadline = (Get-Date).AddMinutes(10)
  while (-not (Resolve-DnsName -Name www.microsoft.com -ErrorAction SilentlyContinue)) {
    if ((Get-Date) -gt $deadline) { throw 'network did not come up' }
    Start-Sleep -Seconds 5
  }
  # DNS answers before Windows has identified the network, and the category cannot be set while it shows
  # 'Identifying...': retry for two minutes. sshd does not need it (its rule allows every profile), so go on without.
  foreach ($attempt in 1..24) {
    try {
      Get-NetConnectionProfile | ForEach-Object { Set-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -NetworkCategory Private }
      break
    } catch {
      if ($attempt -eq 24) { Write-Host "Network category left as is: $_" } else { Start-Sleep -Seconds 5 }
    }
  }

  Write-Host 'Install OpenSSH Server'
  # The capability downloads from Windows Update, which fails now and then on a fresh install: retry.
  $name = (Get-WindowsCapability -Online | Where-Object Name -Like 'OpenSSH.Server*').Name
  foreach ($attempt in 1..5) {
    $state = (Get-WindowsCapability -Online -Name $name).State
    Write-Host "$name is $state"
    if ($state -eq 'Installed') { break }
    if ($attempt -eq 5) { throw "$name is still $state" }
    try {
      Add-WindowsCapability -Online -Name $name | Out-Null
    } catch {
      Write-Host "Add-WindowsCapability failed: $_"
      Start-Sleep -Seconds 60
    }
  }
  if (-not (Get-NetFirewallRule -Name 'winvm-sshd' -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -Name 'winvm-sshd' -DisplayName 'OpenSSH Server (winvm)' -Direction Inbound -Protocol TCP -LocalPort 22 -Action Allow -Profile Any | Out-Null
  }
  Set-Service -Name sshd -StartupType Automatic
  Start-Service -Name sshd
} catch {
  # Packer only sees that SSH never comes up. Keep this window open with the error, so it can be read on
  # the console (Packer's VNC endpoint) as well as in the transcript.
  Write-Host "first-logon failed: $_" -ForegroundColor Red
  Write-Host $_.ScriptStackTrace
  Stop-Transcript
  while ($true) { Start-Sleep -Seconds 3600 }
}
Stop-Transcript
