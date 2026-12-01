param([switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.env'))) {
  throw 'Falta .env. Configura las variables de .env.example sin sobrescribir credenciales existentes.'
}
& node (Join-Path $PSScriptRoot 'verify-env.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Configuración inválida.' }
foreach ($folder in @('backend', 'frontend')) {
  Push-Location (Join-Path $projectRoot $folder)
  try {
    if (-not $SkipInstall -and -not (Test-Path -LiteralPath 'node_modules')) {
      & npm.cmd ci
      if ($LASTEXITCODE -ne 0) { throw "No se pudieron instalar dependencias de $folder" }
    }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Error al compilar $folder" }
  } finally { Pop-Location }
}
Push-Location (Join-Path $projectRoot 'backend')
try {
  & npm.cmd run migration:run
  if ($LASTEXITCODE -ne 0) { throw 'Falló la migración.' }
  & npm.cmd run seed
  if ($LASTEXITCODE -ne 0) { throw 'Falló la carga inicial.' }
} finally { Pop-Location }
$logDirectory = Join-Path $projectRoot '.local'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$backendMain = Join-Path $projectRoot 'backend/dist/main.js'
$backendProcess = Start-Process -FilePath 'node' -ArgumentList @(('"' + $backendMain + '"')) -WorkingDirectory (Join-Path $projectRoot 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'backend.log') -RedirectStandardError (Join-Path $logDirectory 'backend-error.log')
$frontendCli = Join-Path $projectRoot 'frontend/node_modules/@angular/cli/bin/ng.js'
$frontendProcess = Start-Process -FilePath 'node' -ArgumentList @(('"' + $frontendCli + '"'), 'serve', '--host', 'localhost', '--port', '4200') -WorkingDirectory (Join-Path $projectRoot 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'frontend.log') -RedirectStandardError (Join-Path $logDirectory 'frontend-error.log')
@{ backend = $backendProcess.Id; frontend = $frontendProcess.Id } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logDirectory 'processes.json') -Encoding UTF8
Write-Output 'Procesos iniciados. Angular: http://localhost:4200 | API: http://localhost:3000/api | Swagger: http://localhost:3000/api/docs'
Write-Output 'Los logs y PID se guardan en .local/. Para detenerlos: scripts/stop.ps1'
