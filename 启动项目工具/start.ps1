param(
  [int]$Port = 3000,
  [switch]$ForceRestart
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$OutLog = Join-Path $ProjectRoot "server.out.log"
$ErrLog = Join-Path $ProjectRoot "server.err.log"
$PidFile = Join-Path $ProjectRoot "server.pid"
$Url = "http://localhost:$Port/"

function Test-ProjectHttp {
  param([string]$TargetUrl, [int]$TimeoutSec = 3)
  try {
    $r = Invoke-WebRequest -Uri $TargetUrl -UseBasicParsing -TimeoutSec $TimeoutSec
    return @{ Ok = $true; StatusCode = $r.StatusCode }
  } catch {
    return @{ Ok = $false; Error = $_.Exception.Message }
  }
}

function Get-PortPid {
  param([int]$TargetPort)
  $line = netstat -ano | Select-String ":$TargetPort\s" | Select-String "LISTENING" | Select-Object -First 1
  if (-not $line) { return $null }
  $parts = ($line.ToString().Trim() -split "\s+")
  return [int]$parts[-1]
}

Write-Host "== AI Digital Factory start check =="
Write-Host "Project: $ProjectRoot"
Write-Host "URL: $Url"
Write-Host ""

Write-Host "[1/4] Checking node processes..."
$nodeList = Get-Process -Name node -ErrorAction SilentlyContinue | Select-Object Id, StartTime
if ($nodeList) {
  $nodeList | Format-Table Id, StartTime -AutoSize
} else {
  Write-Host "No node process found."
}

Write-Host "[2/4] Probing $Url ..."
$health = Test-ProjectHttp -TargetUrl $Url -TimeoutSec 3
if ($health.Ok -and -not $ForceRestart) {
  $portPid = Get-PortPid -TargetPort $Port
  Write-Host "ALREADY UP - HTTP $($health.StatusCode)"
  if ($portPid) { Write-Host "PID: $portPid" }
  Write-Host "Open: $Url"
  exit 0
}

$oldPid = Get-PortPid -TargetPort $Port
if ($oldPid -and $ForceRestart) {
  $old = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
  if ($old -and $old.ProcessName -eq "node") {
    Write-Host "[3/4] ForceRestart: stopping node PID $oldPid ..."
    Stop-Process -Id $oldPid -Force
    Start-Sleep -Seconds 1
  } else {
    throw "Port $Port is used by a non-node process. PID=$oldPid. Please stop it manually."
  }
} elseif ($oldPid) {
  throw "Port $Port is already used but HTTP probe failed. PID=$oldPid. Run with -ForceRestart if it is the old app."
}

Write-Host "[3/4] Starting server in background..."
Set-Location $ProjectRoot
Set-Content -Path $OutLog -Value "" -Encoding UTF8
Set-Content -Path $ErrLog -Value "" -Encoding UTF8

$nodeCommand = Get-Command node -ErrorAction Stop
$nodePath = $nodeCommand.Source

try {
  $p = Start-Process -FilePath $nodePath `
    -ArgumentList "server/index.js" `
    -WorkingDirectory $ProjectRoot `
    -RedirectStandardOutput $OutLog `
    -RedirectStandardError $ErrLog `
    -WindowStyle Hidden `
    -PassThru
  Set-Content -Path $PidFile -Value $p.Id -Encoding UTF8
} catch {
  Write-Host "Start-Process failed. Trying cmd fallback..."
  $cmd = "cd /d `"$ProjectRoot`" && `"$nodePath`" server/index.js > server.out.log 2> server.err.log"
  Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $cmd -WindowStyle Hidden
}

Start-Sleep -Seconds 2

Write-Host "[4/4] Probing again..."
$health = Test-ProjectHttp -TargetUrl $Url -TimeoutSec 5
if ($health.Ok) {
  $portPid = Get-PortPid -TargetPort $Port
  Write-Host "STARTED - HTTP $($health.StatusCode)"
  if ($portPid) { Write-Host "PID: $portPid" }
  Write-Host "Open: $Url"
  exit 0
}

Write-Host "Start failed. stderr log:"
if (Test-Path $ErrLog) {
  Get-Content $ErrLog
}
throw "Server did not respond at $Url"
