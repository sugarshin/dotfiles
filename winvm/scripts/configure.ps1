# Shared settings baked into the golden image: let the clone's user (an Administrators member) log in over SSH with a key.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'
# Japanese text reaches Packer garbled in the console code page (CP932)
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if (-not $env:WINVM_SSH_PUBLIC_KEY) { throw 'WINVM_SSH_PUBLIC_KEY is empty' }

# The default sshd_config reads administrators_authorized_keys for members of Administrators
$keys = Join-Path $env:ProgramData 'ssh\administrators_authorized_keys'
Set-Content -Path $keys -Value $env:WINVM_SSH_PUBLIC_KEY -Encoding ascii
icacls.exe $keys /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "icacls failed: $LASTEXITCODE" }

# Use PowerShell as the default shell for SSH sessions
New-ItemProperty -Path HKLM:\SOFTWARE\OpenSSH -Name DefaultShell -Value 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' -PropertyType String -Force | Out-Null

# A sleeping guest drops SSH and vmrun guest operations, and a hibernation file takes as much disk as the memory
powercfg.exe /hibernate off
if ($LASTEXITCODE -ne 0) { throw "powercfg /hibernate off failed: $LASTEXITCODE" }
foreach ($setting in 'standby-timeout-ac', 'monitor-timeout-ac') {
  powercfg.exe /change $setting 0
  if ($LASTEXITCODE -ne 0) { throw "powercfg /change $setting failed: $LASTEXITCODE" }
}

Get-ComputerInfo -Property OsName, OsVersion, OsBuildNumber, OsArchitecture | Format-List
