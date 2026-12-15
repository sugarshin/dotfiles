# Install the ARM64 VMware Tools from Broadcom (display, clipboard, and vmrun getGuestIPAddress need it).
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$installer = Join-Path $env:TEMP 'vmware-tools-arm.exe'
Invoke-WebRequest -Uri $env:VMWARE_TOOLS_URL -OutFile $installer -UseBasicParsing
$signature = Get-AuthenticodeSignature -FilePath $installer
if ($signature.Status -ne 'Valid') { throw "VMware Tools installer signature is $($signature.Status)" }
Write-Host "Signed by: $($signature.SignerCertificate.Subject)"

$process = Start-Process -FilePath $installer -ArgumentList '/S', '/v', '"/qn REBOOT=R"' -Wait -PassThru
# 3010: succeeded, reboot required
if ($process.ExitCode -ne 0 -and $process.ExitCode -ne 3010) { throw "VMware Tools setup failed: $($process.ExitCode)" }
Write-Host "VMware Tools setup exit code: $($process.ExitCode)"
Remove-Item $installer
