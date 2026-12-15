# Last provisioning step before sysprep. sysprep itself is Packer's shutdown_command: /generalize removes the
# NIC, which drops the SSH session, so it cannot run (and be checked) from a provisioner.
# The shutdown_command only starts the winvm-sysprep task registered here: sshd ends the processes a session
# started when that session closes, which killed sysprep part-way when it ran from the SSH session itself.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'

# Undo the update blocks from first-logon.ps1: the Store's auto-update, so clones update normally,
Remove-ItemProperty -Path HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore -Name AutoDownload -ErrorAction SilentlyContinue
# and the block on automatic Windows Update, so clones keep themselves patched
Remove-ItemProperty -Path HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU -Name NoAutoUpdate -ErrorAction SilentlyContinue
# The build ran with UAC off; clones get it back on
Set-ItemProperty -Path HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System -Name EnableLUA -Value 1 -Type DWord

# sysprep fails if the build user has apps that are not provisioned for all users
$provisioned = (Get-AppxProvisionedPackage -Online).DisplayName
Get-AppxPackage |
  Where-Object { -not $_.IsFramework -and -not $_.NonRemovable -and $_.SignatureKind -ne 'System' -and $provisioned -notcontains $_.Name } |
  ForEach-Object {
    Write-Host "Remove per-user package: $($_.PackageFullName)"
    try { Remove-AppxPackage -Package $_.PackageFullName } catch { Write-Warning $_ }
  }

# Setup leaves the answer file behind, with the build password in plain text
Remove-Item -Path C:\Windows\Panther\unattend.xml, C:\Windows\Panther\Autounattend.xml -ErrorAction SilentlyContinue
Remove-Item -Path C:\Windows\System32\Sysprep\Sysprep_succeeded.tag -ErrorAction SilentlyContinue

# Clones delete this task at their first logon (sysprep/unattend.xml.pkrtpl)
$action = New-ScheduledTaskAction -Execute C:\Windows\System32\Sysprep\sysprep.exe -Argument '/generalize /oobe /shutdown /quiet /unattend:C:\Windows\System32\Sysprep\winvm-unattend.xml'
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName winvm-sysprep -Action $action -Principal $principal -Settings $settings -Force | Out-Null
Write-Host 'ready for sysprep'
