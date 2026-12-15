# Shrink the golden image after Windows Update: drop the superseded components it left behind and hand the
# freed blocks back to the virtual disk, so Packer's disk compaction can reclaim them.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less files in the system code page (CP932 on ja-JP).
$ErrorActionPreference = 'Stop'

Write-Host 'Remove superseded components (DISM /ResetBase: installed updates can no longer be uninstalled)'
Dism.exe /Online /Cleanup-Image /StartComponentCleanup /ResetBase /Quiet
# 3010: succeeded, reboot required
if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 3010) { throw "DISM failed: $LASTEXITCODE" }

Write-Host 'Remove downloaded update files'
Stop-Service -Name wuauserv, bits -Force
Remove-Item -Path C:\Windows\SoftwareDistribution\Download\* -Recurse -Force -ErrorAction SilentlyContinue

Write-Host 'Trim free space'
# Fusion 26H1's virtual NVMe disk refuses TRIM ("not supported by the hardware backing the volume")
try { Optimize-Volume -DriveLetter C -ReTrim -ErrorAction Stop } catch { Write-Host "Trim skipped: $($_.Exception.Message)" }
Get-PSDrive -Name C | ForEach-Object { Write-Host ('C: used {0:N1} GB, free {1:N1} GB' -f ($_.Used / 1GB), ($_.Free / 1GB)) }
