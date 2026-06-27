$LabsyncRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$DistEntry = Join-Path $LabsyncRoot "dist\index.js"
if (-not (Test-Path $DistEntry)) {
    Write-Error "dist\index.js is missing. Run 'npm install' and 'npm run build' first."
    exit 1
}
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
chcp 65001 > $null
$env:LABSYNC_UTF8_CONSOLE = "1"
& node $DistEntry
