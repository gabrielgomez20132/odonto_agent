# ---------------------------------------------------------------------------
# Levanta Odonto entero en Docker y deja el detalle en .docker-local.log
#
# Se corre parado en la carpeta del proyecto:
#     powershell -ExecutionPolicy Bypass -File .\probar-local.ps1
#
# Cuando termina, la app queda en http://localhost:3000
# Para apagar todo:            docker compose down
# Para apagar y borrar datos:  docker compose down -v
# ---------------------------------------------------------------------------

$ErrorActionPreference = "Continue"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $raiz
$log = Join-Path $raiz ".docker-local.log"
"Odonto - prueba local en Docker - $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Out-File -FilePath $log -Encoding utf8

function Paso($titulo) {
  Write-Host ""
  Write-Host "===== $titulo =====" -ForegroundColor Yellow
  Add-Content -Path $log -Value "`r`n===== $titulo ====="
}

function Correr($cmd) {
  Write-Host "> $cmd" -ForegroundColor Cyan
  Add-Content -Path $log -Value "> $cmd"
  & cmd /c "$cmd 2>&1" | Tee-Object -Variable salida | Write-Host
  if ($salida) { Add-Content -Path $log -Value $salida }
  return $LASTEXITCODE
}

function Anotar($texto) {
  Write-Host $texto
  Add-Content -Path $log -Value $texto
}

function PuertoOcupado($puerto) {
  $c = Get-NetTCPConnection -State Listen -LocalPort $puerto -ErrorAction SilentlyContinue
  return ($null -ne $c)
}

function Esperar($url, $segundos, $nombre) {
  Write-Host "Esperando a $nombre ($url)..." -NoNewline
  for ($i = 0; $i -lt $segundos; $i++) {
    try {
      $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
      if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400) {
        Write-Host " listo ($($r.StatusCode)) tras $i s" -ForegroundColor Green
        Anotar "OK  $nombre respondio $($r.StatusCode) tras $i s"
        return $true
      }
    } catch { }
    Start-Sleep -Seconds 1
    if ($i % 10 -eq 0) { Write-Host "." -NoNewline }
  }
  Write-Host " sin respuesta" -ForegroundColor Red
  Anotar "FALLA  $nombre no respondio en $segundos s"
  return $false
}

Paso "Docker"
if ((Correr "docker version --format `"cliente {{.Client.Version}} / servidor {{.Server.Version}}`"") -ne 0) {
  Anotar "No pude hablar con Docker. Abri Docker Desktop, espera a que diga 'Engine running' y volve a correr esto."
  exit 1
}
Correr "docker compose version" | Out-Null

Paso "Puertos"
foreach ($p in 3000, 4000, 55432, 6379) {
  if (PuertoOcupado $p) { Anotar "AVISO  el puerto $p ya esta ocupado por otro programa" }
  else { Anotar "libre  $p" }
}

Paso "Construir y levantar (la primera vez tarda varios minutos)"
$codigo = Correr "docker compose up -d --build"
if ($codigo -ne 0) {
  Anotar "El build o el arranque fallo. El detalle quedo en .docker-local.log"
  Correr "docker compose ps -a" | Out-Null
  exit 1
}

Paso "Estado de los contenedores"
Correr "docker compose ps" | Out-Null
Correr "docker compose logs --tail 30 migrate" | Out-Null

Paso "Esperando a la API y a la web"
$apiOk = Esperar "http://localhost:4000/api/v1/health" 180 "la API"
$webOk = Esperar "http://localhost:3000/login" 180 "la web"

if ($apiOk) {
  Paso "Datos de ejemplo"
  Correr "docker compose --profile seed run --rm seed" | Out-Null
}

Paso "Logs (ultimas lineas)"
Correr "docker compose logs --tail 40 api" | Out-Null
Correr "docker compose logs --tail 40 web" | Out-Null

Paso "Resultado"
if ($apiOk -and $webOk) {
  Anotar "Todo arriba."
  Anotar "  Web    http://localhost:3000"
  Anotar "  API    http://localhost:4000/api/v1"
  Anotar "  Docs   http://localhost:4000/docs"
  Anotar "  Entras con admin@odonto.local / admin1234"
} else {
  Anotar "Algo no levanto. Mira .docker-local.log"
}
Anotar ""
Anotar "Para apagar:  docker compose down     (con -v tambien borra la base)"
