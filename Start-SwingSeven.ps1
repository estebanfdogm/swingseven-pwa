param([int]$Port = 8765)
$ErrorActionPreference = 'Stop'
$appUrl = "http://127.0.0.1:$Port/"
try {
    $health = Invoke-RestMethod -Uri ($appUrl + 'api/health') -TimeoutSec 2
    if ($health.app -ne 'SwingSeven') { throw 'El puerto pertenece a otra aplicación.' }
} catch {
    $pythonCommand = (Get-Command python -ErrorAction Stop).Source
    $pythonWindowless = Join-Path (Split-Path $pythonCommand) 'pythonw.exe'
    if (-not (Test-Path -LiteralPath $pythonWindowless)) { $pythonWindowless = $pythonCommand }
    $serverScript = Join-Path $PSScriptRoot 'server.py'
    Start-Process -FilePath $pythonWindowless -ArgumentList @('"' + $serverScript + '"', '--port', $Port) -WindowStyle Hidden
    $ready = $false
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        Start-Sleep -Milliseconds 300
        try {
            $health = Invoke-RestMethod -Uri ($appUrl + 'api/health') -TimeoutSec 1
            if ($health.app -eq 'SwingSeven') { $ready = $true; break }
        } catch { }
    }
    if (-not $ready) { throw "No se pudo iniciar SwingSeven. Revisa si el puerto $Port está ocupado." }
}
Start-Process $appUrl
Write-Output "SwingSeven abierto en $appUrl"
