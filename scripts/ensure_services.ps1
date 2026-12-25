param([int]$TimeoutSeconds = 60)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null

function Test-Port([int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(700)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch { return $false }
    finally { $client.Dispose() }
}

function Test-Healthy([string]$Url) {
    try {
        $response = Invoke-WebRequest -Uri $Url -TimeoutSec 2 -UseBasicParsing
        return ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400)
    } catch { return $false }
}

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
$services = @(
    @{ Name='ML service'; Port=5000; Url='http://127.0.0.1:5000/ml/health'; Exe=(Join-Path $root 'venv\Scripts\python.exe'); Args=@('-u','app.py'); Dir=(Join-Path $root 'ml'); Log='ml' },
    @{ Name='Backend API'; Port=4000; Url='http://127.0.0.1:4000/api/health'; Exe=$node; Args=@('--watch-path=src','src/server.js'); Dir=(Join-Path $root 'backend'); Log='backend' },
    @{ Name='Frontend'; Port=5173; Url='http://127.0.0.1:5173/'; Exe=$node; Args=@('node_modules/vite/bin/vite.js','--host','127.0.0.1'); Dir=(Join-Path $root 'frontend'); Log='frontend' }
)

$failed = $false
foreach ($service in $services) {
    if (Test-Healthy $service.Url) {
        Write-Output "$($service.Name): already healthy at $($service.Url)"
        continue
    }
    if (Test-Port $service.Port) {
        Write-Output "$($service.Name): port $($service.Port) is occupied but its health check failed; left the existing process untouched"
        $failed = $true
        continue
    }
    if (-not (Test-Path -LiteralPath $service.Exe)) {
        Write-Output "$($service.Name): executable not found: $($service.Exe)"
        $failed = $true
        continue
    }
    $stdout = Join-Path $logs ($service.Log + '.stdout.log')
    $stderr = Join-Path $logs ($service.Log + '.stderr.log')
    try {
        $process = Start-Process -FilePath $service.Exe -ArgumentList $service.Args -WorkingDirectory $service.Dir -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
        Write-Output "$($service.Name): started (pid $($process.Id)); checking health..."
    } catch {
        Write-Output "$($service.Name): failed to start: $($_.Exception.Message)"
        $failed = $true
        continue
    }
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Healthy $service.Url) { break }
        Start-Sleep -Seconds 2
    }
    if (Test-Healthy $service.Url) {
        Write-Output "$($service.Name): healthy at $($service.Url)"
    } else {
        Write-Output "$($service.Name): did not become healthy; logs: $stdout and $stderr"
        foreach ($log in @($stdout,$stderr)) {
            if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 12 }
        }
        $failed = $true
    }
}
if ($failed) { exit 1 }
exit 0