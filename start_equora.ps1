<#
.SYNOPSIS
    EQUORA — Tek Komutla FastAPI Backend (:8000) ve Vite Frontend (:5173) Başlatıcı.
.DESCRIPTION
    Python 3.13 ve Node.js kurulumlarını doğrular, FastAPI ve React/Vite geliştirme
    sunucularını ayrı pencerelerde başlatır ve /api/health yanıt verene kadar bekler.
.EXAMPLE
    .\start_equora.ps1
    .\start_equora.ps1 -OpenBrowser
#>
param(
    [switch]$OpenBrowser,
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $ProjectRoot "frontend"

Write-Host ""
Write-Host "============================================================" -ForegroundColor DarkGreen
Write-Host "  EQUORA — Akilli Gida Kurtarma & B2B Market AI Paneli" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor DarkGreen

# 1) Python yolunu bul
$PythonCandidates = @(
    "C:\Users\$env:USERNAME\AppData\Local\Programs\Python\Python313\python.exe",
    "C:\Program Files\Python313\python.exe"
)
$PythonExe = $null
foreach ($cand in $PythonCandidates) {
    if (Test-Path $cand) {
        $PythonExe = $cand
        break
    }
}
if (-not $PythonExe) {
    $cmdPy = Get-Command python -ErrorAction SilentlyContinue
    if ($cmdPy) { $PythonExe = $cmdPy.Source }
}
if (-not $PythonExe) {
    throw "Python bulunamadi! Lutfen Python 3.11+ kurulu oldugundan emin olun."
}

# 2) Node.js / npm.cmd yolunu bul
$NodeDir = "C:\Program Files\nodejs"
if (Test-Path $NodeDir) {
    $env:PATH = "$NodeDir;$env:PATH"
}
$NpmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $NpmCmd) {
    throw "Node.js (npm.cmd) bulunamadi! Lutfen Node.js LTS kurulu oldugundan emin olun."
}

if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[1/3] Frontend bagimliliklari yukleniyor (npm install)..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    try {
        & $NpmCmd.Source install --no-audit --no-fund
    } finally {
        Pop-Location
    }
}

Write-Host "[1/3] FastAPI Backend baslatiliyor (http://127.0.0.1:$BackendPort)..." -ForegroundColor Cyan
$BackendCmd = "Set-Location '$ProjectRoot'; & '$PythonExe' -m uvicorn src.api.main:app --host 127.0.0.1 --port $BackendPort"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $BackendCmd | Out-Null

Write-Host "[2/3] React + Vite Frontend baslatiliyor (http://localhost:$FrontendPort)..." -ForegroundColor Cyan
$FrontendCmd = "`$env:PATH = '$NodeDir;' + `$env:PATH; Set-Location '$FrontendDir'; & '$($NpmCmd.Source)' run dev -- --port $FrontendPort"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $FrontendCmd | Out-Null

Write-Host "[3/3] FastAPI /api/health hazir olana kadar bekleniyor..." -ForegroundColor Yellow
$HealthUrl = "http://127.0.0.1:$BackendPort/api/health"
$Ready = $false
$HealthData = $null
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $HealthData = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2
        if ($HealthData.status -eq "ok") {
            $Ready = $true
            break
        }
    } catch {
        # Sunucu aciliyor...
    }
}

Write-Host ""
if ($Ready) {
    Write-Host "  [OK] EQUORA hazir!" -ForegroundColor Green
    Write-Host "  Veri Kaynagi : $($HealthData.data_source) | Aktif Parti: $($HealthData.active_batches) | Smart Reorder: $($HealthData.smart_reorder_pairs)" -ForegroundColor Gray
} else {
    Write-Host "  [UYARI] Backend 30 saniyede yanit vermedi; acilan terminalleri kontrol edin." -ForegroundColor Yellow
}
Write-Host "  Frontend     : http://localhost:$FrontendPort" -ForegroundColor White
Write-Host "  API Docs     : http://127.0.0.1:$BackendPort/docs" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor DarkGreen
Write-Host ""

if ($OpenBrowser) {
    Start-Process "http://localhost:$FrontendPort"
}
